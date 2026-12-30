/**
 * Factory standing — one record per product, derived from the task the factory already stores.
 *
 * Assumptions:
 * - A task is the product record until a dedicated factory table exists.
 * - Gate, demand, and revenue are reported as missing until those checks write a record.
 * - Release slots use America/Los_Angeles. Slot A ends at 12:00, slot B ends at 18:00.
 * - A completed task with a preview counts as a completed build, not as a gated release.
 */

export type FactoryStage =
  | 'scout'
  | 'prove'
  | 'build'
  | 'gate'
  | 'release'
  | 'demand'
  | 'operate'
  | 'scale'
  | 'kill';

export type FactoryHealth = 'up' | 'degraded' | 'down' | 'unchecked';

export interface FactoryProductRow {
  id: string;
  title: string;
  description: string;
  status: string;
  stage: FactoryStage;
  standing: string;
  health: FactoryHealth;
  healthNote: string;
  costCents: number | null;
  revenueCents: number | null;
  revenueNote: string;
  demandNote: string;
  gate: 'missing' | 'waiting' | 'fail';
  nextAction: string;
  owner: 'factory' | 'human';
  previewUrl: string | null;
  updatedAt: string;
  band: 'human' | 'releasing' | 'live' | 'closed';
}

export interface FactorySlot {
  id: 'A' | 'B';
  label: string;
  deadline: string;
  released: number;
  target: number;
  standing: string;
}

export interface FactoryStanding {
  generatedAt: string;
  timeZone: 'America/Los_Angeles';
  day: string;
  releasesToday: number;
  releaseTarget: number;
  slots: FactorySlot[];
  humanQueue: FactoryProductRow[];
  products: FactoryProductRow[];
  platform: {
    standing: string;
    nextAction: string;
  };
}

interface TaskStandingRow {
  id: string;
  title: string | null;
  description: string | null;
  status: string | null;
  preview_url: string | null;
  cost_cents: number | null;
  error_message: string | null;
  updated_at: string | null;
  completed_at: string | null;
  created_at: string | null;
}

function pacificParts(date: Date): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return {
    day: `${read('year')}-${read('month')}-${read('day')}`,
    hour: Number(read('hour')),
  };
}

function stageFor(status: string, previewUrl: string | null): FactoryStage {
  if (status === 'failed' || status === 'cancelled') return 'kill';
  if (status === 'completed' && previewUrl) return 'operate';
  if (status === 'completed') return 'gate';
  if (status === 'deploying') return 'release';
  if (status === 'planning' || status === 'plan_review' || status === 'intake') return 'prove';
  if (status === 'pending' || status === 'queued') return 'scout';
  return 'build';
}

function rowFor(task: TaskStandingRow): FactoryProductRow {
  const status = task.status || 'pending';
  const previewUrl = task.preview_url || null;
  const stage = stageFor(status, previewUrl);
  const storedTitle = task.title || '';
  const storedDescription = task.description || '';
  const title = storedDescription.length > storedTitle.length
    ? storedDescription
    : (storedTitle || storedDescription || 'Untitled');
  const failed = status === 'failed' || status === 'cancelled';
  const live = status === 'completed' && Boolean(previewUrl);

  let standing = `Status is ${status}.`;
  let nextAction = 'Wait for the current stage to write its record.';
  let owner: 'factory' | 'human' = 'factory';
  let health: FactoryHealth = 'unchecked';
  let healthNote = 'No health check has been recorded for this product.';
  let gate: FactoryProductRow['gate'] = 'missing';
  let band: FactoryProductRow['band'] = 'releasing';

  if (failed) {
    standing = task.error_message
      ? `Build failed: ${task.error_message}`
      : 'Build failed and no error message was stored.';
    nextAction = 'Open the product and decide whether to retry or kill it.';
    owner = 'human';
    health = 'down';
    healthNote = 'The build did not finish.';
    gate = 'fail';
    band = 'human';
  } else if (live) {
    standing = 'Build completed and a preview URL exists. Gate, demand, and revenue are not recorded yet.';
    nextAction = 'Run the quality gate before counting this as a release.';
    health = 'unchecked';
    healthNote = 'Preview URL is stored. The public URL has not been checked by the factory.';
    gate = 'missing';
    band = 'live';
  } else if (status === 'completed') {
    standing = 'Build completed with no preview URL.';
    nextAction = 'Publish a preview before this product can be judged.';
    owner = 'human';
    gate = 'fail';
    band = 'human';
  } else if (status === 'planning' || status === 'intake' || status === 'plan_review') {
    standing = 'Intake is open. The offer is not approved yet.';
    nextAction = 'Finish intake and approve the plan.';
    owner = 'human';
    band = 'human';
  } else {
    standing = `Build is in progress. Status is ${status}.`;
    nextAction = 'Let the build finish, then run the gate.';
    band = 'releasing';
  }

  return {
    id: task.id,
    title,
    description: task.description || '',
    status,
    stage,
    standing,
    health,
    healthNote,
    costCents: typeof task.cost_cents === 'number' ? task.cost_cents : null,
    revenueCents: null,
    revenueNote: 'Revenue is not recorded for this product yet.',
    demandNote: 'Demand signal is not recorded for this product yet.',
    gate,
    nextAction,
    owner,
    previewUrl,
    updatedAt: task.updated_at || task.created_at || '',
    band,
  };
}

export async function buildFactoryStanding(
  db: D1Database,
  userId: string,
  now = new Date(),
): Promise<FactoryStanding> {
  const result = await db
    .prepare(
      `SELECT t.id, t.title, t.description, t.status, t.cost_cents, t.error_message,
              t.updated_at, t.completed_at, t.created_at, p.preview_url
       FROM tasks t
       LEFT JOIN previews p ON p.task_id = t.id AND p.id = (
         SELECT id FROM previews WHERE task_id = t.id ORDER BY created_at DESC LIMIT 1
       )
       WHERE t.user_id = ?
       ORDER BY t.updated_at DESC
       LIMIT 100`,
    )
    .bind(userId)
    .all<TaskStandingRow>();

  const products = (result.results || []).map(rowFor);
  const { day, hour } = pacificParts(now);
  const completedToday = (result.results || []).filter((task) => {
    if (task.status !== 'completed' || !task.completed_at) return false;
    return pacificParts(new Date(task.completed_at)).day === day;
  });
  const morning = completedToday.filter((task) => pacificParts(new Date(task.completed_at as string)).hour < 12).length;
  const afternoon = completedToday.length - morning;

  const slotStanding = (count: number, deadlineHour: number, label: string) => {
    if (count > 0) return `${count} completed build${count === 1 ? '' : 's'} in the ${label} window. Gated release count is separate and still zero until the gate writes a record.`;
    if (hour >= deadlineHour) return `${label} slot has no completed build. The miss stays visible until a reason is recorded.`;
    return `${label} slot is open. No completed build yet.`;
  };

  return {
    generatedAt: now.toISOString(),
    timeZone: 'America/Los_Angeles',
    day,
    releasesToday: 0,
    releaseTarget: 2,
    slots: [
      {
        id: 'A',
        label: 'Morning',
        deadline: '12:00',
        released: 0,
        target: 1,
        standing: slotStanding(morning, 12, 'Morning'),
      },
      {
        id: 'B',
        label: 'Afternoon',
        deadline: '18:00',
        released: 0,
        target: 1,
        standing: slotStanding(afternoon, 18, 'Afternoon'),
      },
    ],
    humanQueue: products.filter((product) => product.band === 'human'),
    products,
    platform: {
      standing: 'Local factory API answered. Production deploy standing is separate and is not checked by this request.',
      nextAction: 'Use the product rows below. A gated release is not counted until the gate exists.',
    },
  };
}
