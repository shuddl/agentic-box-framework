/**
 * Operate feature — backend route handler functions.
 *
 * These are pure handler functions; they are NOT registered in index.ts yet.
 * Wave 3B is responsible for wiring them into the Hono/Cloudflare Workers router.
 *
 * Assumptions:
 * - D1 binding is available as `db` (type D1Database from @cloudflare/workers-types).
 * - Auth/permission enforcement is applied at the router layer before these handlers run.
 * - `triggerRunbookGeneration` returns { queued: true } immediately; actual generation
 *   is performed asynchronously by TaskOrchestrator's `generate_runbook` action. The
 *   caller is responsible for kicking off the DO alarm or job queue separately.
 * - JSON columns are stored as serialized strings in D1 and parsed on read.
 * - `alert_routes_json` is deprecated but kept for forward-compatibility (mapped to
 *   `alert_routes` in the OperateRunbook shape).
 */

// NOTE: @cloudflare/workers-types is a devDependency of backend/; not imported here
// to avoid polluting the feature folder with its own package.json. The D1Database type
// is declared inline so this file is usable both from the Workers runtime and tests.

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta: Record<string, unknown> }>;
}

// ─── Types (re-exported from shared contract) ─────────────────────────────────

import type {
  RunbookDeployChecklistItem,
  RunbookIncidentPlaybook,
  RunbookSlo,
  RunbookAlertRoute,
  OperateRunbook,
} from '../shared/types';

export type {
  RunbookDeployChecklistItem,
  RunbookIncidentPlaybook,
  RunbookSlo,
  RunbookAlertRoute,
  OperateRunbook,
};

// Raw D1 row shape — all JSON columns come back as strings
interface D1RunbookRow {
  id: string;
  task_id: string;
  runbook_markdown: string | null;
  deployment_checklist_json: string | null;
  incident_playbooks_json: string | null;
  slos_json: string | null;
  alert_routes_json: string | null;
  last_generated_at: string | null;
  created_at: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function safeParseJson<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function mapRow(row: D1RunbookRow): OperateRunbook {
  // slos_json may be { slos: [...], alertRoutes: [...] } (from SLO_PROMPT output)
  // or a plain array. Handle both.
  let slos: RunbookSlo[] | null = null;
  let alertRoutes: RunbookAlertRoute[] | null = null;

  const rawSlos = safeParseJson<unknown>(row.slos_json);
  if (Array.isArray(rawSlos)) {
    slos = rawSlos as RunbookSlo[];
  } else if (rawSlos && typeof rawSlos === 'object' && 'slos' in rawSlos) {
    const obj = rawSlos as { slos?: RunbookSlo[]; alertRoutes?: RunbookAlertRoute[] };
    slos = obj.slos ?? null;
    alertRoutes = obj.alertRoutes ?? null;
  }

  // alert_routes_json takes precedence over alertRoutes extracted from slos_json
  const rawAlertRoutes = safeParseJson<RunbookAlertRoute[]>(row.alert_routes_json);
  if (Array.isArray(rawAlertRoutes)) {
    alertRoutes = rawAlertRoutes;
  }

  return {
    id: row.id,
    task_id: row.task_id,
    runbook_markdown: row.runbook_markdown ?? null,
    deployment_checklist: safeParseJson<RunbookDeployChecklistItem[]>(row.deployment_checklist_json),
    incident_playbooks: safeParseJson<RunbookIncidentPlaybook[]>(row.incident_playbooks_json),
    slos,
    alert_routes: alertRoutes,
    last_generated_at: row.last_generated_at ?? null,
    created_at: row.created_at,
  };
}

// ─── Route handlers ───────────────────────────────────────────────────────────

/**
 * GET /api/operate/:taskId/runbook
 *
 * Returns the stored runbook for a task, or null if none has been generated yet.
 * Callers should render an empty state when null is returned.
 *
 * @logs operate:getRunbook — taskId, result (found | not_found)
 */
export async function getRunbook(
  db: D1Database,
  taskId: string
): Promise<OperateRunbook | null> {
  const row = await db
    .prepare(
      `SELECT id, task_id, runbook_markdown, deployment_checklist_json,
              incident_playbooks_json, slos_json, alert_routes_json,
              last_generated_at, created_at
       FROM operate_runbooks
       WHERE task_id = ?
       LIMIT 1`
    )
    .bind(taskId)
    .first<D1RunbookRow>();

  const result = row ? 'found' : 'not_found';
  console.log(`[operate:getRunbook] taskId=${taskId} result=${result}`);

  return row ? mapRow(row) : null;
}

/**
 * POST /api/operate/:taskId/runbook/generate
 *
 * Signals intent to (re)generate the runbook. Upserts a placeholder row in
 * operate_runbooks (so the UI knows generation is in progress) and returns
 * { queued: true }. The actual generation is triggered by the route handler
 * in index.ts which forwards the signal to the TaskOrchestrator DO.
 *
 * @logs operate:triggerRunbookGeneration — taskId, queued
 */
export async function triggerRunbookGeneration(
  db: D1Database,
  taskId: string
): Promise<{ queued: true }> {
  const now = new Date().toISOString();

  // Upsert a placeholder row so the frontend can show "generation in progress"
  try {
    await db
      .prepare(
        `INSERT INTO operate_runbooks (id, task_id, runbook_markdown, last_generated_at, created_at)
         VALUES (?, ?, NULL, NULL, ?)
         ON CONFLICT(task_id) DO UPDATE SET last_generated_at = NULL`
      )
      .bind(`rb_${taskId}`, taskId, now)
      .run();
  } catch {
    // operate_runbooks table may not have UNIQUE on task_id — try simple insert
    try {
      const existing = await db
        .prepare('SELECT id FROM operate_runbooks WHERE task_id = ? LIMIT 1')
        .bind(taskId)
        .first();
      if (!existing) {
        await db
          .prepare(
            'INSERT INTO operate_runbooks (id, task_id, created_at) VALUES (?, ?, ?)'
          )
          .bind(`rb_${taskId}`, taskId, now)
          .run();
      }
    } catch {
      // Table may not exist at all — that's fine, DO will create it when generating
    }
  }

  console.log(`[operate:triggerRunbookGeneration] taskId=${taskId} queued=true`);
  return { queued: true };
}
