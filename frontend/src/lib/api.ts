import { API_BASE } from '@/lib/api-base';
import type { CustomDomainConfig, CanonicalPrd, UserFacingProposal, DesignPhilosophy } from '@/types';
import type { SlideSpec, SlideType } from '@/types/presentation-types';

const USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID || 'owner';

type GoalType = 'build' | 'grow' | 'operate' | 'pitch_deck' | 'custom' | 'plan_only';
type CheckpointMode = 'phase' | 'milestone';
type SecretProvider = 'anthropic' | 'openai' | 'github' | 'stripe' | 'resend';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export interface GoalObjectiveInput {
  metric: string;
  targetValue: number;
  unit?: string;
  deadlineDays?: number;
  successCriteria?: string;
}

export interface AgentSquadInput {
  enabled: boolean;
  desiredAgents: number;
}

export interface AutonomousIterationInput {
  enabled: boolean;
  maxCycles: number;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseEventData<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function request<T>(path: string, options: RequestInit = {}, attempts = 3): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const headers = new Headers(options.headers);
      if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      headers.set('x-user-id', USER_ID);

      const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Request failed' })) as {
          error?: string;
          message?: string;
          code?: string;
          plan?: string;
          minPlan?: string;
          limit?: number;
        };
        const retryable = method === 'GET' && (res.status === 429 || res.status >= 500);
        if (retryable && attempt < attempts) {
          await sleep(250 * attempt);
          continue;
        }
        // Surface payment-required and build-limit errors with structured metadata
        // so callers can render an UpgradePrompt component with the right context.
        if (res.status === 403 && (err.error === 'payment_required' || err.error === 'upgrade_required' || err.error === 'build_limit_reached')) {
          const upgradeErr = new ApiError(
            403,
            err.message ?? 'Complete a paid build to unlock this feature.',
            err.error
          ) as ApiError & { plan: string; minPlan: string };
          upgradeErr.plan = err.plan ?? 'free';
          upgradeErr.minPlan = err.minPlan ?? 'pro';
          throw upgradeErr;
        }
        throw new ApiError(res.status, err.error || err.message || `HTTP ${res.status}`, err.code);
      }

      return (await res.json()) as T;
    } catch (error) {
      const retryable =
        method === 'GET' &&
        attempt < attempts &&
        (!isApiError(error) || error.status === 429 || error.status >= 500);
      if (!retryable) throw error;
      await sleep(250 * attempt);
    }
  }

  throw new Error('Request failed after retries');
}

export interface CreateGoalResponse {
  id: string;
  status: string;
  goalType: GoalType;
  checkpointMode: CheckpointMode;
  requirements: {
    providerKeysRequired: string[];
    deployTarget: 'cloudflare_managed';
    objective?: GoalObjectiveInput;
    agentSquad?: AgentSquadInput;
    autonomousIteration?: AutonomousIterationInput;
  };
  message: string;
}

export async function createGoal(
  instruction: string,
  title?: string,
  goalType: GoalType = 'custom',
  checkpointMode: CheckpointMode = 'phase',
  requirements: {
    providerKeysRequired: SecretProvider[];
    deployTarget?: 'cloudflare_managed';
    objective?: GoalObjectiveInput;
    agentSquad?: AgentSquadInput;
    autonomousIteration?: AutonomousIterationInput;
  } = {
    providerKeysRequired: [],
    deployTarget: 'cloudflare_managed',
  },
  /** Optional: slug of a task_template to associate with this goal */
  templateSlug?: string
): Promise<CreateGoalResponse> {
  return request<CreateGoalResponse>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      instruction,
      title: title || instruction.slice(0, 80),
      goalType,
      checkpointMode,
      requirements,
      ...(templateSlug ? { templateSlug } : {}),
    }),
  });
}

export interface GoalListItem {
  id: string;
  userId: string;
  goalType: GoalType;
  title: string;
  description: string;
  status: string;
  currentStep: number | null;
  totalSteps: number | null;
  artifacts: Array<{ id: string; filename: string }>;
  tokensUsed: number | null;
  checkpointMode: CheckpointMode;
  requirements: { providerKeysRequired?: string[]; deployTarget?: string };
  activePhase?: string;
  checkpointState?: string;
  pendingCommentCount?: number;
  previewUrl?: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface TaskCostEvent {
  id: string;
  stepNumber?: number | null;
  action?: string | null;
  agentRole?: string | null;
  tokenCount: number;
  costCents: number;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface TaskCostSummary {
  taskId: string;
  status: string;
  totalTokens: number;
  totalCostCents: number;
  totalCostUsd: number;
  byAgentRole: Record<string, { tokens: number; costCents: number }>;
}

export async function listGoals(limit = 50): Promise<{ tasks: GoalListItem[] }> {
  return request(`/api/tasks?limit=${limit}`);
}

export interface FactoryProductRow {
  id: string;
  title: string;
  description: string;
  status: string;
  stage: string;
  standing: string;
  health: string;
  healthNote: string;
  costCents: number | null;
  revenueCents: number | null;
  revenueNote: string;
  demandNote: string;
  gate: string;
  gateChecks: Array<{ id: string; name: string; result: string; detail: string }>;
  nextAction: string;
  owner: string;
  previewUrl: string | null;
  updatedAt: string;
  band: 'human' | 'releasing' | 'live' | 'closed';
}

export interface FactoryStanding {
  generatedAt: string;
  timeZone: string;
  day: string;
  releasesToday: number;
  releaseTarget: number;
  slots: Array<{
    id: string;
    label: string;
    deadline: string;
    released: number;
    target: number;
    standing: string;
  }>;
  humanQueue: FactoryProductRow[];
  products: FactoryProductRow[];
  platform: {
    standing: string;
    nextAction: string;
  };
}

export async function getFactoryStanding(): Promise<FactoryStanding> {
  return request('/api/factory/standing');
}

export interface FactoryGateRun {
  id: string;
  taskId: string;
  passed: boolean;
  checks: Array<{ id: string; name: string; result: string; detail: string }>;
  createdAt: string;
}

export async function runFactoryGate(taskId: string): Promise<FactoryGateRun> {
  return request(`/api/factory/gate/${taskId}`, { method: 'POST' });
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export interface AppTemplate {
  id: string;
  type: 'project' | 'task';
  name: string;
  slug: string;
  tagline: string;
  category: string;
  description: string;
  promptTemplate: string;
  difficulty: string;
  estimatedMinutes: number | null;
  estimatedSteps: number | null;
  estimatedSeconds: number | null;
  usageCount: number;
  iconEmoji: string;
  isPublic: boolean;
  isFeatured: boolean;
}

interface RawAppTemplate {
  id?: unknown;
  type?: unknown;
  name?: unknown;
  slug?: unknown;
  tagline?: unknown;
  category?: unknown;
  description?: unknown;
  promptTemplate?: unknown;
  prompt_template?: unknown;
  goal_prompt?: unknown;
  difficulty?: unknown;
  estimatedMinutes?: unknown;
  estimated_minutes?: unknown;
  estimatedSteps?: unknown;
  estimated_steps?: unknown;
  estimatedSeconds?: unknown;
  estimated_seconds?: unknown;
  usageCount?: unknown;
  usage_count?: unknown;
  iconEmoji?: unknown;
  icon_emoji?: unknown;
  isPublic?: unknown;
  is_public?: unknown;
  isFeatured?: unknown;
  is_featured?: unknown;
}

function coerceString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function coerceNullableNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function coerceNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function coerceBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'string') {
    if (value === '0' || value.toLowerCase() === 'false') return false;
    if (value === '1' || value.toLowerCase() === 'true') return true;
  }
  return fallback;
}

function normalizeTemplate(raw: RawAppTemplate): AppTemplate {
  return {
    id: coerceString(raw.id),
    type: raw.type === 'task' ? 'task' : 'project',
    name: coerceString(raw.name),
    slug: coerceString(raw.slug),
    tagline: coerceString(raw.tagline),
    category: coerceString(raw.category),
    description: coerceString(raw.description),
    promptTemplate: coerceString(raw.promptTemplate ?? raw.prompt_template ?? raw.goal_prompt),
    difficulty: coerceString(raw.difficulty),
    estimatedMinutes: coerceNullableNumber(raw.estimatedMinutes ?? raw.estimated_minutes),
    estimatedSteps: coerceNullableNumber(raw.estimatedSteps ?? raw.estimated_steps),
    estimatedSeconds: coerceNullableNumber(raw.estimatedSeconds ?? raw.estimated_seconds),
    usageCount: coerceNumber(raw.usageCount ?? raw.usage_count),
    iconEmoji: coerceString(raw.iconEmoji ?? raw.icon_emoji),
    isPublic: coerceBoolean(raw.isPublic ?? raw.is_public, true),
    isFeatured: coerceBoolean(raw.isFeatured ?? raw.is_featured, false),
  };
}

/**
 * Fetch public templates from the API.
 * Returns an empty array on any error so callers can fall back gracefully.
 */
export async function listTemplates(): Promise<AppTemplate[]> {
  const result = await request<{ templates: RawAppTemplate[] }>('/api/templates');
  return (result.templates ?? []).map(normalizeTemplate);
}

export interface BuildComment {
  id: string;
  taskId: string;
  userId: string;
  message: string;
  intent: 'note' | 'change_request';
  appliedAtCheckpoint: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function listGoalComments(goalId: string): Promise<{ comments: BuildComment[] }> {
  return request(`/api/tasks/${goalId}/comments`);
}

export async function getTaskCosts(goalId: string): Promise<{ summary: TaskCostSummary; events: TaskCostEvent[] }> {
  return request(`/api/tasks/${goalId}/costs`);
}

export async function createGoalComment(
  goalId: string,
  message: string,
  intent: 'note' | 'change_request' = 'note'
): Promise<{ id: string; taskId: string; message: string; intent: 'note' | 'change_request'; createdAt: string }> {
  return request(`/api/tasks/${goalId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ message, intent }),
  });
}

export async function sendIntakeAction(
  goalId: string,
  action: Record<string, unknown>
): Promise<{ ok: boolean }> {
  return request(`/api/tasks/${goalId}/intake`, {
    method: 'POST',
    body: JSON.stringify(action),
  });
}

// GAP-004: Approve a plan and continue building in the same project
export async function approvePlan(taskId: string): Promise<void> {
  await request(`/api/tasks/${taskId}/approve-plan`, {
    method: 'POST',
    body: JSON.stringify({ approved: true }),
  });
}

export async function createPaymentIntent(
  taskId: string,
  amountCents: number
): Promise<{ clientSecret: string; publishableKey: string }> {
  return request(`/api/tasks/${taskId}/payment-intent`, {
    method: 'POST',
    body: JSON.stringify({ amountCents }),
  });
}

export async function rollbackVersion(goalId: string): Promise<{ success: boolean; version: number }> {
  return request(`/api/tasks/${goalId}/rollback`, {
    method: 'POST',
  });
}

export interface SecretStatusItem {
  provider: SecretProvider;
  configured: boolean;
  updatedAt: string;
  version: number;
}

export async function getSecretStatus(): Promise<{ secrets: SecretStatusItem[] }> {
  return request('/api/secrets/status');
}

export interface HumanTaskApiItem {
  id: string;
  goalId: string;
  goalTitle: string;
  task: string;
  reason: string;
  context: string;
  afterCompletion: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  timeSensitive: boolean;
  status: 'pending' | 'completed';
  createdAt: string;
}

export async function completeHumanTask(id: string) {
  return request(`/api/human-tasks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'completed' }),
  });
}

interface StreamHandlers {
  onStatus?: (data: {
    status: string;
    message?: string;
    stepNumber?: number;
    totalSteps?: number;
    activePhase?: string;
    checkpointState?: string;
  }) => void;
  onPlan?: (data: {
    plan: { steps: Array<{ description: string; action: string; stepNumber?: number }> };
    totalSteps?: number;
  }) => void;
  onStep?: (data: {
    stepNumber: number;
    totalSteps?: number;
    action: string;
    status: string;
    description: string;
    tokensUsed?: number;
    activePhase?: string;
    checkpointState?: string;
  }) => void;
  onOutput?: (data: { content: string }) => void;
  onArtifact?: (data: { id: string; filename: string; size: number }) => void;
  onPreview?: (data: { previewId: string; previewUrl: string; status: string; files: string[] }) => void;
  onHumanTask?: (data: HumanTaskApiItem) => void;
  onCheckpoint?: (data: {
    checkpointId: string;
    phase: string;
    status: string;
    pendingCommentCount: number;
    message?: string;
  }) => void;
  onCommentQueued?: (data: {
    commentId: string;
    message: string;
    intent: 'note' | 'change_request';
    queuedAt: string;
    applyAt: string;
  }) => void;
  onReplanApplied?: (data: {
    checkpointId: string;
    phase: string;
    appliedChangeCount: number;
    summary: string;
    newTotalSteps?: number;
  }) => void;
  onDemoStageReady?: (data: {
    stage: string;
    status: string;
    sandboxId?: string;
    namespace?: string;
    previewId?: string;
    previewUrl?: string;
  }) => void;
  onSecretsMissing?: (data: {
    requiredProviders: string[];
    missingProviders: string[];
    message?: string;
  }) => void;
  onCoordinatorStatus?: (data: {
    status: string;
    summary: string;
    eventId?: string;
    at?: string;
    [key: string]: unknown;
  }) => void;
  onCoordinatorEscalation?: (data: {
    status: string;
    reason?: string;
    recommended?: string;
    options?: Array<{ id: string; label: string; tradeoff: string }>;
    [key: string]: unknown;
  }) => void;
  onNodeStarted?: (data: {
    stepNumber: number;
    totalSteps?: number;
    action: string;
    capabilityNodeId?: string | null;
    runtimePolicyId?: string | null;
    evaluators?: string[];
    cycle?: number;
  }) => void;
  onNodeEvaluated?: (data: {
    stepNumber: number;
    action: string;
    capabilityNodeId?: string | null;
    runtimePolicyId?: string | null;
    score: number;
    minScore: number;
    passed: boolean;
    evaluators?: string[];
    summary?: string;
  }) => void;
  onNodeFailedQualityGate?: (data: {
    stepNumber: number;
    action: string;
    capabilityNodeId?: string | null;
    score: number;
    minScore: number;
    evaluators?: string[];
    summary?: string;
    attempt?: number;
    maxAttempts?: number;
  }) => void;
  onNodeRetried?: (data: {
    stepNumber: number;
    action: string;
    capabilityNodeId?: string | null;
    attempt: number;
    reason: string;
  }) => void;
  onRuntimePolicyViolation?: (data: {
    stepNumber: number;
    action: string;
    capabilityNodeId?: string | null;
    runtimePolicyId?: string | null;
    reason: string;
  }) => void;
  onPreviewUpdated?: (data: {
    previewUrl: string;
    changedFiles: string[];
    explanation: string;
    version?: number;
  }) => void;
  onVersionRollback?: (data: {
    previewUrl: string;
    rolledBackTo: number;
    reason: string;
  }) => void;
  onVariantsReady?: (data: {
    variantGroupId: string;
    variants: Array<{
      id: string;
      label: string;
      headline: string;
      approach: string;
      previewUrl: string;
    }>;
  }) => void;
  onComplete?: (data: {
    status: string;
    totalTokens: number;
    totalCostCents?: number;
    duration: number;
    stepNumber?: number;
    totalSteps?: number;
  }) => void;
  onError?: (data: { error: string }) => void;
  onIntakePrdReview?: (data: {
    prd?: CanonicalPrd;
    proposal?: UserFacingProposal;
    summary?: string;
    priceCents: number;
    isSmartShortcut?: boolean;
  }) => void;
  onIntakeConsultantState?: (data: {
    phase: string;
    requirements: Record<string, unknown>;
    assumptions: Array<{ field: string; assumption: string; confirmed: boolean }>;
    turnCount: number;
  }) => void;
  onBuildApprovalRequired?: (data: {
    plan?: { steps?: { description: string; action: string; }[] | undefined; };
    totalSteps: number;
    cycle: number;
    maxCycles: number;
    message: string;
  }) => void;
  onPhaseCheckpoint?: (data: {
    phase: number;
    phaseName: string;
    criteria: Array<{ criterion: string; status: 'pass' | 'warn' | 'fail'; detail: string }>;
    overallStatus: 'pass' | 'warn' | 'fail';
    previewUrl?: string;
  }) => void;
  onThemeSelected?: (data: { philosophy: DesignPhilosophy }) => void;
  onPdfReady?: (data: { downloadUrl: string }) => void;
  onNarrativeConflicts?: (data: {
    conflicts: Array<{ slides: string[]; issue: string; resolution: string }>;
    coherenceScore: number;
  }) => void;
  onInvestorReportCard?: (data: {
    slideRatings: Array<{ slide: string; credibility: number; issue: string; recommendation: string }>;
    dominantObjection: string;
    overallCredibility: number;
    raiseSuccessProbability: number;
    postRewriteProbability: number;
  }) => void;
  onDeckOutlineReady?: (data: {
    outline: Array<{ slideType: string; objective: string }>;
  }) => void;
  onDeckResearchReady?: (data: {
    research: Array<{ slideIndex: number; citations: Array<{ claim: string; source: string; url: string }> }>;
  }) => void;
  onDeckSlideDraft?: (data: {
    slide: {
      index: number;
      slideType: SlideType;
      headline: string;
      bullets: string[];
      visualSlot: string;
      speakerNotes: string;
      citations: Array<{ claim: string; source: string; url: string }>;
      lintStatus: 'pass' | 'warn' | 'needs_work';
      lintIssues: string[];
    };
    slideIndex: number;
  }) => void;
  onDeckDesignLint?: (data: {
    warnings: string[];
    fixesApplied: string[];
    requiresInput: boolean;
  }) => void;
  onExportProgress?: (data: {
    exportId: string;
    format: string;
    percent: number;
    warnings?: string[];
  }) => void;
  onSharePublished?: (data: {
    shareUrl: string;
    expiresAt?: string;
  }) => void;
  onShareTelemetryUpdate?: (data: {
    shareId: string;
    views: number;
    avgTimeSeconds: number;
    dropOffSlide?: number;
  }) => void;
  onPrdOutlineReady?: (data: { sections: string[] }) => void;
  onPrdDraftReady?: (data: { prdMarkdown: string }) => void;
  onScopeRisksReady?: (data: { risks: Array<{ id: string; description: string; severity: string }>; scopeWarnings: string[] }) => void;
  onPricingReady?: (data: { estimatedCostCents: number }) => void;
  onFunnelDiagnosisReady?: (data: { funnelStages: Array<{ stage: string; value: string; dropOffPct: number }>; biggestDropOff: string; diagnosis: string }) => void;
  onExperimentPlanReady?: (data: { experiments: Array<{ title: string; hypothesis: string; primaryMetric: string; targetValue: string; baselineValue: string; impact: number; confidence: number; ease: number; iceScore: number; status: string }> }) => void;
  onGrowthLabComplete?: (data: {
    funnelStages: Array<{ stage: string; value: string; dropOffPct: number }>;
    biggestDropOff: string;
    experiments: Array<{
      title: string; hypothesis: string; primaryMetric: string; targetValue: string;
      baselineValue: string; impact: number; confidence: number; ease: number;
      iceScore: number; status: string;
    }>;
  }) => void;
  onInstrumentationTasksReady?: (data: { tasks: Array<{ id: string; description: string; priority: string }> }) => void;
  onRunbookReady?: (data: { runbookUrl: string; sections: string[] }) => void;
  onOperateComplete?: (data: {
    runbookId: string;
    runbookMd: string;
    checklist: Array<{ phase: string; description: string; command?: string }>;
    playbooks: Array<{ scenario: string; detect: string; mitigate: string }>;
    slos: Array<{ metric: string; target: number; unit: string }>;
    runbookUrl?: string;
  }) => void;
  onDeployPlanReady?: (data: { checklist: Array<{ phase: string; description: string; command?: string; verifyCommand?: string }> }) => void;
  onOpsChecksReady?: (data: { playbooks: Array<{ scenario: string; detect: string; diagnose: string; mitigate: string; escalate: string; postIncident: string }>; slos: Array<{ metric: string; target: number; unit: string; window: string }> }) => void;
  onPlanReview?: (data: {
    plan: { steps: Array<{ description: string; action: string }> };
    message?: string;
  }) => void;
  onStepProgress?: (data: {
    subStep: 'decomposing' | 'batch_building' | 'batch_checkpoint';
    batchIndex?: number;
    totalBatches?: number;
    totalFiles?: number;
    files?: string[];
    filesGenerated?: number;
    message?: string;
  }) => void;
}

export function streamGoal(goalId: string, handlers: StreamHandlers): () => void {
  let closed = false;
  let abortController: AbortController | null = null;
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  const recentSignatures = new Set<string>();

  const remember = (eventName: string, payload: unknown) => {
    const signature = `${eventName}:${JSON.stringify(payload).slice(0, 240)}`;
    if (recentSignatures.has(signature)) return false;
    recentSignatures.add(signature);
    if (recentSignatures.size > 300) {
      const first = recentSignatures.values().next().value;
      if (first) recentSignatures.delete(first);
    }
    return true;
  };

  const close = () => {
    closed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (abortController) {
      abortController.abort();
      abortController = null;
    }
  };

  /* SSE event→handler dispatch map */
  type HandlerEntry = { key: keyof StreamHandlers; fallback: unknown; dedup?: boolean };
  const eventMap: Record<string, HandlerEntry> = {
    status: { key: 'onStatus', fallback: { status: 'pending' }, dedup: true },
    plan: { key: 'onPlan', fallback: { plan: { steps: [] } }, dedup: true },
    step: { key: 'onStep', fallback: { stepNumber: 0, totalSteps: 0, action: 'unknown', status: 'running', description: '' }, dedup: true },
    output: { key: 'onOutput', fallback: { content: '' } },
    artifact: { key: 'onArtifact', fallback: { id: '', filename: 'artifact', size: 0 }, dedup: true },
    preview: { key: 'onPreview', fallback: { previewId: '', previewUrl: '', status: 'building', files: [] }, dedup: true },
    human_task: { key: 'onHumanTask', fallback: { id: '', goalId, goalTitle: '', task: '', reason: '', context: '', afterCompletion: '', priority: 'medium', timeSensitive: false, status: 'pending', createdAt: new Date().toISOString() }, dedup: true },
    checkpoint_reached: { key: 'onCheckpoint', fallback: { checkpointId: '', phase: 'execute', status: 'awaiting_input', pendingCommentCount: 0 }, dedup: true },
    comment_queued: { key: 'onCommentQueued', fallback: { commentId: '', message: '', intent: 'note', queuedAt: new Date().toISOString(), applyAt: 'next_checkpoint' }, dedup: true },
    replan_applied: { key: 'onReplanApplied', fallback: { checkpointId: '', phase: 'execute', appliedChangeCount: 0, summary: 'Replan applied', newTotalSteps: 0 }, dedup: true },
    demo_stage_ready: { key: 'onDemoStageReady', fallback: { stage: '', status: 'ready' }, dedup: true },
    secrets_missing: { key: 'onSecretsMissing', fallback: { requiredProviders: [], missingProviders: [], message: 'Missing secrets' }, dedup: true },
    coordinator_status: { key: 'onCoordinatorStatus', fallback: { status: 'running', summary: 'Coordinator update' }, dedup: true },
    coordinator_escalation: { key: 'onCoordinatorEscalation', fallback: { status: 'BLOCKED' }, dedup: true },
    node_started: { key: 'onNodeStarted', fallback: { stepNumber: 0, action: 'generate' }, dedup: true },
    node_evaluated: { key: 'onNodeEvaluated', fallback: { stepNumber: 0, action: 'generate', score: 0, minScore: 0, passed: false }, dedup: true },
    node_failed_quality_gate: { key: 'onNodeFailedQualityGate', fallback: { stepNumber: 0, action: 'generate', score: 0, minScore: 0, summary: 'Quality gate failed' }, dedup: true },
    node_retried: { key: 'onNodeRetried', fallback: { stepNumber: 0, action: 'generate', attempt: 1, reason: 'retry' }, dedup: true },
    runtime_policy_violation: { key: 'onRuntimePolicyViolation', fallback: { stepNumber: 0, action: 'generate', reason: 'Runtime policy violation' }, dedup: true },
    preview_updated: { key: 'onPreviewUpdated', fallback: { previewUrl: '', changedFiles: [], explanation: '' }, dedup: true },
    version_rollback: { key: 'onVersionRollback', fallback: { previewUrl: '', rolledBackTo: 0, reason: '' }, dedup: true },
    variants_ready: { key: 'onVariantsReady', fallback: { variantGroupId: '', variants: [] }, dedup: true },
    intake_prd_review: { key: 'onIntakePrdReview', fallback: { prd: null, proposal: undefined, summary: '', priceCents: 0, isSmartShortcut: false }, dedup: true },
    intake_consultant_state: { key: 'onIntakeConsultantState', fallback: { phase: 'DISCOVER', requirements: {}, assumptions: [], turnCount: 0 }, dedup: true },
    build_approval_required: { key: 'onBuildApprovalRequired', fallback: { plan: null, totalSteps: 0, cycle: 1, maxCycles: 1, message: 'Plan ready — approve to start building.' }, dedup: true },
    phase_checkpoint: { key: 'onPhaseCheckpoint', fallback: { phase: 0, phaseName: '', criteria: [], overallStatus: 'pass' }, dedup: true },
    theme_selected: { key: 'onThemeSelected', fallback: { philosophy: '' } },
    pdf_ready: { key: 'onPdfReady', fallback: { downloadUrl: '' }, dedup: true },
    narrative_conflicts: { key: 'onNarrativeConflicts', fallback: { conflicts: [], coherenceScore: 0 }, dedup: true },
    investor_report_card: { key: 'onInvestorReportCard', fallback: { slideRatings: [], dominantObjection: '', overallCredibility: 0, raiseSuccessProbability: 0, postRewriteProbability: 0 }, dedup: true },
    deck_outline_ready: { key: 'onDeckOutlineReady', fallback: { outline: [] }, dedup: true },
    deck_research_ready: { key: 'onDeckResearchReady', fallback: { research: [] }, dedup: true },
    deck_slide_draft: { key: 'onDeckSlideDraft', fallback: { slide: { index: 0, slideType: '', headline: '', bullets: [], visualSlot: '', speakerNotes: '', citations: [], lintStatus: 'pass', lintIssues: [] }, slideIndex: 0 } },
    deck_design_lint: { key: 'onDeckDesignLint', fallback: { warnings: [], fixesApplied: [], requiresInput: false }, dedup: true },
    export_progress: { key: 'onExportProgress', fallback: { exportId: '', format: 'pdf', percent: 0 } },
    share_published: { key: 'onSharePublished', fallback: { shareUrl: '' }, dedup: true },
    share_telemetry_update: { key: 'onShareTelemetryUpdate', fallback: { shareId: '', views: 0, avgTimeSeconds: 0 } },
    prd_outline_ready: { key: 'onPrdOutlineReady', fallback: { sections: [] }, dedup: true },
    prd_draft_ready: { key: 'onPrdDraftReady', fallback: { prdMarkdown: '' }, dedup: true },
    scope_risks_ready: { key: 'onScopeRisksReady', fallback: { risks: [], scopeWarnings: [] }, dedup: true },
    pricing_ready: { key: 'onPricingReady', fallback: { estimatedCostCents: 0 }, dedup: true },
    funnel_diagnosis_ready: { key: 'onFunnelDiagnosisReady', fallback: { funnelStages: [], biggestDropOff: '', diagnosis: '' }, dedup: true },
    experiment_plan_ready: { key: 'onExperimentPlanReady', fallback: { experiments: [] }, dedup: true },
    growth_lab_complete: { key: 'onGrowthLabComplete', fallback: { funnelStages: [], biggestDropOff: '', experiments: [] }, dedup: true },
    instrumentation_tasks_ready: { key: 'onInstrumentationTasksReady', fallback: { tasks: [] }, dedup: true },
    runbook_ready: { key: 'onRunbookReady', fallback: { runbookUrl: '', sections: [] }, dedup: true },
    operate_complete: { key: 'onOperateComplete', fallback: { runbookId: '', runbookMd: '', checklist: [], playbooks: [], slos: [] }, dedup: true },
    deploy_plan_ready: { key: 'onDeployPlanReady', fallback: { checklist: [] }, dedup: true },
    ops_checks_ready: { key: 'onOpsChecksReady', fallback: { playbooks: [], slos: [] }, dedup: true },
    plan_review: { key: 'onPlanReview', fallback: { plan: { steps: [] }, message: '' }, dedup: true },
    step_progress: { key: 'onStepProgress', fallback: { subStep: 'batch_building', message: '' }, dedup: false },
  };

  const dispatchEvent = (eventName: string, rawData: string) => {
    if (closed) return;

    if (eventName === 'complete') {
      const completeData = parseEventData(rawData, { status: 'completed', totalTokens: 0, duration: 0 });
      if (remember('complete', completeData)) {
        handlers.onComplete?.(completeData);
      }
      // Keep SSE alive — do not close. Iterative updates (preview_updated, output)
      // must stream through after a build completes. Cleanup happens on unmount.
      return;
    }
    if (eventName === 'error') {
      handlers.onError?.(parseEventData(rawData, { error: 'Stream error' }));
      return;
    }

    const entry = eventMap[eventName];
    if (!entry) return;
    const handler = handlers[entry.key] as ((data: unknown) => void) | undefined;
    if (!handler) return;
    const data = parseEventData(rawData, entry.fallback);
    if (entry.dedup && !remember(eventName, data)) return;
    handler(data);
  };

  const connect = async () => {
    if (closed) return;

    try {
      abortController = new AbortController();
      const headers: Record<string, string> = { 'Accept': 'text/event-stream', 'x-user-id': USER_ID };

      const response = await fetch(`${API_BASE}/api/tasks/${goalId}/stream`, {
        headers,
        signal: abortController.signal,
      });

      if (closed) return;

      if (!response.ok) {
        handlers.onError?.({ error: `Stream HTTP ${response.status}` });
        scheduleReconnect();
        return;
      }

      reconnectAttempt = 0;

      const reader = response.body?.getReader();
      if (!reader) {
        scheduleReconnect();
        return;
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (!closed) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const part of parts) {
          if (closed) break;
          let currentEvent = 'message';
          const dataLines: string[] = [];

          for (const line of part.split('\n')) {
            if (line.startsWith('event:')) {
              currentEvent = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trimStart());
            }
          }

          if (dataLines.length > 0) {
            dispatchEvent(currentEvent, dataLines.join('\n'));
          }
        }
      }

      if (!closed) scheduleReconnect();
    } catch (err: unknown) {
      if (closed) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      scheduleReconnect();
    }
  };

  const scheduleReconnect = () => {
    if (closed) return;
    reconnectAttempt += 1;
    // Start at 200ms, max 8s. Previous 300ms*2^n meant 600/1200/2400/5000ms delays.
    const baseDelay = Math.min(8000, 200 * 2 ** reconnectAttempt);
    const jitter = Math.floor(Math.random() * 100);
    reconnectTimer = setTimeout(connect, baseDelay + jitter);
  };

  connect();
  return close;
}

export async function createShareLink(
  taskId: string,
  module: string,
  options: {
    deliverableId?: string;
    requireEmail?: boolean;
    verifyEmail?: boolean;
    watermark?: boolean;
    downloadable?: boolean;
    expiresAt?: string;
  }
) {
  return request<{ id: string; token: string; shareUrl: string }>(
    '/api/share-links',
    {
      method: 'POST',
      body: JSON.stringify({ taskId, module, ...options }),
    }
  );
}

export async function getShareAnalytics(token: string) {
  return request<{
    totalViews: number;
    uniqueViewers: number;
    avgCompletion: number;
    forwardedCount: number;
    sectionDwell: Array<{
      sectionIndex: number;
      avgDwellMs: number;
      viewCount: number;
    }>;
  }>(`/api/share-links/${encodeURIComponent(token)}/analytics`);
}

export async function uploadBrandKit(taskId: string, data: FormData) {
  const headers: Record<string, string> = { 'x-user-id': USER_ID };

  const res = await fetch(`${API_BASE}/api/tasks/${encodeURIComponent(taskId)}/brand-kit`, {
    method: 'POST',
    headers,
    body: data,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Upload failed' }));
    throw new ApiError(res.status, err.error || `HTTP ${res.status}`, err.code);
  }

  return res.json() as Promise<{
    brandKit: {
      logoUrl?: string;
      primaryColor: string;
      accentColor: string;
      fontFamily: string;
    };
  }>;
}

export async function getHealthChecks(taskId: string) {
  return request<{
    checks: Array<{ endpoint: string; status_code: number; latency_ms: number; checked_at: string }>;
    uptimePct: number;
  }>(`/api/tasks/${encodeURIComponent(taskId)}/health-checks`);
}

export async function triggerRedeploy(taskId: string) {
  return request<{ ok: boolean; message: string }>(`/api/tasks/${encodeURIComponent(taskId)}/redeploy`, {
    method: 'POST',
  });
}

export async function getRunbook(taskId: string): Promise<{ runbookMd: string | null }> {
  const data = await request(`/api/operate/${encodeURIComponent(taskId)}/runbook`) as {
    runbook_markdown: string | null;
  } | null;
  return { runbookMd: data?.runbook_markdown ?? null };
}

export interface TaskAnalytics {
  previewId: string;
  totalViews: number;
  dailyViews: Array<{ day: string; views: number }>;
  topReferrers: Array<{ referrer: string; views: number }>;
}

export async function getTaskAnalytics(taskId: string) {
  return request<TaskAnalytics>(`/api/tasks/${encodeURIComponent(taskId)}/analytics`);
}

export interface AppError {
  id: string;
  path: string;
  method: string;
  message: string;
  created_at: string;
}

export async function getTaskErrors(taskId: string) {
  return request<{ errors: AppError[] }>(`/api/tasks/${encodeURIComponent(taskId)}/errors`);
}

export interface AutoFixEntry {
  id: string;
  task_id: string;
  app_id: string;
  errors_found: number;
  fix_applied: number;
  analysis: string;
  created_at: string;
}

export async function getAutoFixHistory(taskId: string) {
  return request<{ fixes: AutoFixEntry[] }>(`/api/tasks/${encodeURIComponent(taskId)}/auto-fix-history`);
}

// ── Logo / Image generation (Design Director Middleware) ──
export interface LogoGenerateResponse {
  image: string; // base64
  mimeType: string;
  text: string;
  philosophy: { id: string; name: string };
  enhancedPrompt: string;
  r2Key?: string;
}

export async function generateLogo(
  prompt: string,
  opts?: {
    brandName?: string;
    philosophyId?: string;
    referenceImageBase64?: string;
    aspectRatio?: '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
    imageSize?: '1K' | '2K' | '4K';
  }
): Promise<LogoGenerateResponse> {
  return request<LogoGenerateResponse>('/api/image/generate', {
    method: 'POST',
    body: JSON.stringify({
      prompt,
      ...(opts?.brandName ? { brandName: opts.brandName } : {}),
      ...(opts?.philosophyId ? { philosophyId: opts.philosophyId } : {}),
      ...(opts?.referenceImageBase64 ? { referenceImageBase64: opts.referenceImageBase64 } : {}),
      ...(opts?.aspectRatio ? { aspectRatio: opts.aspectRatio } : {}),
      ...(opts?.imageSize ? { imageSize: opts.imageSize } : {}),
    }),
  });
}

// --- Custom Domain API ---

export async function getCustomDomain(taskId: string): Promise<CustomDomainConfig> {
  return request<CustomDomainConfig>(`/api/tasks/${taskId}/custom-domain`);
}

export async function setCustomDomain(
  taskId: string,
  domain: string
): Promise<CustomDomainConfig> {
  return request<CustomDomainConfig>(`/api/tasks/${taskId}/custom-domain`, {
    method: 'POST',
    body: JSON.stringify({ domain }),
  });
}

export async function removeCustomDomain(
  taskId: string
): Promise<{ ok: boolean; message: string }> {
  return request<{ ok: boolean; message: string }>(`/api/tasks/${taskId}/custom-domain`, {
    method: 'DELETE',
  });
}

// --- App Users API (Task 9: Control Panel) ---
// Returns users who have signed up in the app deployed for a given task.
// Returns an empty array on any error so callers can degrade gracefully.

export interface AppUser {
  id: string;
  email: string;
  role: string;
  display_name: string | null;
  created_at: string;
}

export async function getAppUsers(taskId: string): Promise<AppUser[]> {
  try {
    const d = await request<{ users: AppUser[] }>(`/api/tasks/${encodeURIComponent(taskId)}/collaboration/users`);
    return d.users ?? [];
  } catch {
    return [];
  }
}


// --- Agency Delivery (Task 6) ---
// Returns the export manifest for a built app so it can be handed off to a client.
export async function exportProject(taskId: string): Promise<{
  files: Record<string, string>;
  runtimeConfig: unknown;
  exportedAt: string;
}> {
  return request<{ files: Record<string, string>; runtimeConfig: unknown; exportedAt: string }>(
    `/api/tasks/${encodeURIComponent(taskId)}/export`
  );
}

export async function createAddonCheckout(
  taskId: string,
  addonId: 'custom-domain' | 'real-database' | 'payments'
): Promise<{ checkoutUrl: string }> {
  return request<{ checkoutUrl: string }>('/api/billing/addon-checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ taskId, addonId }),
  });
}

export async function exportProjectZip(taskId: string): Promise<{ downloadUrl: string }> {
  return request<{ downloadUrl: string }>(
    `/api/tasks/${encodeURIComponent(taskId)}/export-zip`,
    { method: 'POST' }
  );
}

export async function connectCustomDomain(
  taskId: string,
  domain: string
): Promise<{ status: 'pending_dns' | 'active'; cnameTarget: string }> {
  return request<{ status: 'pending_dns' | 'active'; cnameTarget: string }>(
    `/api/tasks/${encodeURIComponent(taskId)}/domain`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ domain }),
    }
  );
}

// Task 4: Publish flow — marks a project as published and returns the permanent live URL.
// Assumption: the existing preview_url IS the live URL; publish simply sets status=published
// and records published_at so the frontend can show the "Published" state permanently.
export async function publishProject(taskId: string): Promise<{ publishedUrl: string | null }> {
  const d = await request<{ success: boolean; publishedUrl: string | null }>(
    `/api/tasks/${encodeURIComponent(taskId)}/publish`,
    { method: 'POST' }
  );
  return { publishedUrl: d.publishedUrl ?? null };
}

// ---- M9.2 — Automation Agents (background scheduled jobs) ----
// These are distinct from AI Consultant agents. They are scheduled jobs
// stored in _runtime.json on R2, executed by the AppRuntime Durable Object.

export interface AgentJobStep {
  type: string;
  model?: string;
  prompt?: string;
  output?: string;
  to?: string;
  subject?: string;
  body?: string;
  [key: string]: unknown;
}

export interface AgentJob {
  id: string;
  label: string;
  schedule: string;
  enabled: boolean;
  disabled?: boolean;
  steps: AgentJobStep[];
}

export async function listAutomationAgents(taskId: string): Promise<AgentJob[]> {
  try {
    const d = await request<{ agents: AgentJob[] }>(
      `/api/tasks/${encodeURIComponent(taskId)}/automation-agents`
    );
    return d.agents ?? [];
  } catch {
    return [];
  }
}

export async function previewAutomationAgent(
  taskId: string,
  description: string
): Promise<{ config: AgentJob; plainEnglish: string }> {
  return request<{ config: AgentJob; plainEnglish: string }>(
    `/api/tasks/${encodeURIComponent(taskId)}/automation-agents/preview`,
    {
      method: 'POST',
      body: JSON.stringify({ description }),
    }
  );
}

export async function createAutomationAgent(
  taskId: string,
  description: string
): Promise<{ agent: AgentJob }> {
  return request<{ agent: AgentJob }>(
    `/api/tasks/${encodeURIComponent(taskId)}/automation-agents`,
    {
      method: 'POST',
      body: JSON.stringify({ description }),
    }
  );
}

export async function toggleAutomationAgent(
  taskId: string,
  jobId: string,
  enabled: boolean
): Promise<{ agent: AgentJob }> {
  return request<{ agent: AgentJob }>(
    `/api/tasks/${encodeURIComponent(taskId)}/automation-agents/${encodeURIComponent(jobId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    }
  );
}

export async function deleteAutomationAgent(taskId: string, jobId: string): Promise<void> {
  await request<{ ok: boolean }>(
    `/api/tasks/${encodeURIComponent(taskId)}/automation-agents/${encodeURIComponent(jobId)}`,
    { method: 'DELETE' }
  );
}

export async function runAutomationAgent(
  taskId: string,
  jobId: string
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    `/api/tasks/${encodeURIComponent(taskId)}/automation-agents/${encodeURIComponent(jobId)}/run`,
    { method: 'POST' }
  );
}

// M9.3 — Per-agent billing
export type AgentPlanType = 'agent_lite' | 'agent_standard' | 'agent_power';

export interface AgentSubscription {
  id: string;
  user_id: string;
  task_id: string;
  job_id: string;
  stripe_item_id: string | null;
  plan_type: AgentPlanType;
  status: 'active' | 'canceled' | 'pending';
  created_at: string;
}

export async function activateAutomationAgent(
  taskId: string,
  jobId: string,
  planType: AgentPlanType = 'agent_standard'
): Promise<{ agentSubscription: AgentSubscription }> {
  return request<{ agentSubscription: AgentSubscription }>(
    `/api/tasks/${encodeURIComponent(taskId)}/automation-agents/${encodeURIComponent(jobId)}/activate`,
    { method: 'POST', body: JSON.stringify({ planType }) }
  );
}

export async function getAutomationAgentSubscription(
  taskId: string,
  jobId: string
): Promise<AgentSubscription | null> {
  try {
    const data = await request<{ subscription: AgentSubscription | null }>(
      `/api/tasks/${encodeURIComponent(taskId)}/automation-agents/${encodeURIComponent(jobId)}/subscription`
    );
    return data.subscription;
  } catch {
    return null;
  }
}

// ── Billing / Plan ────────────────────────────────────────────────────────
// Mirrors the shape returned by GET /api/user/plan (per-build pricing model).

export interface UserPlan {
  billingModel: 'per_build';
  hasPaidAccess: boolean;
  hasInternalBypass: boolean;
  accessReason: AccessReason;
  buildsThisMonth: number;
  upgradeCta: string | null;
}

export async function getUserPlan(): Promise<UserPlan> {
  return request<UserPlan>('/api/user/plan');
}


export async function trackAnalytics(events: Array<{ name: string; properties?: Record<string, unknown> }>) {
  return request('/api/analytics/events', {
    method: 'POST',
    body: JSON.stringify({ events }),
  });
}

// ── Billing Access API ──────────────────────────────────────────────────────

export type AccessReason =
  | 'build_payment'
  | 'internal_dev_bypass'
  | 'admin_override'
  | 'no_payments';

export type PlanId = 'free' | 'pro' | 'team';

export interface BillingAccess {
  hasPaidAccess: boolean;
  hasInternalBypass: boolean;
  billingStatus: PlanId;
  accessReason: AccessReason;
  effectivePlan: PlanId;
}

/** Fetches billing access info for the current user (subscription + internal bypass). */
export async function getBillingAccess(): Promise<BillingAccess> {
  const res = await request<{ access: BillingAccess }>('/api/billing/access');
  return res.access;
}

// ── Per-Build Billing APIs ──────────────────────────────────────────────────

export interface UserBuild {
  taskId: string;
  projectName: string;
  date: string;
  costCents: number;
  status: 'paid' | 'refunded' | 'building';
}

export interface HostedApp {
  taskId: string;
  appName: string;
  status: 'active' | 'inactive';
  monthlyCostCents: number;
}

export interface UserBuildsResponse {
  builds: UserBuild[];
  hostedApps: HostedApp[];
}

/** Fetches all builds and hosted apps for the current user. */
export async function getUserBuilds(): Promise<UserBuildsResponse> {
  return request<UserBuildsResponse>('/api/user/builds');
}

/** Cancels hosting for a deployed app. */
export async function cancelHosting(taskId: string): Promise<{ success: boolean }> {
  return request<{ success: boolean }>(`/api/user/builds/${taskId}/cancel-hosting`, {
    method: 'POST',
  });
}

/** Opens the Stripe billing portal for managing payment methods and invoices. */
export async function openBillingPortal(): Promise<{ url: string }> {
  return request<{ url: string }>('/api/billing/portal', { method: 'POST' });
}


// ── Presentation / Deck APIs ──────────────────────────────────────────────

export type DeckSlideSpec = SlideSpec;

/**
 * POST /api/tasks/:id/export-pptx
 * Triggers PPTX generation from the stored deck spec and returns a download URL.
 */
export async function exportPptx(taskId: string): Promise<{ downloadUrl: string; deliverableId: string }> {
  return request<{ downloadUrl: string; deliverableId: string }>(
    `/api/tasks/${encodeURIComponent(taskId)}/export-pptx`,
    { method: 'POST' }
  );
}

/**
 * POST /api/tasks/:id/deck-action
 * Reruns the slide-composer for a single slide with a specific action.
 * Returns the updated slide.
 */
export async function deckAction(
  taskId: string,
  slideIndex: number,
  action: string
): Promise<{ slide: DeckSlideSpec }> {
  return request<{ slide: DeckSlideSpec }>(
    `/api/tasks/${encodeURIComponent(taskId)}/deck-action`,
    {
      method: 'POST',
      body: JSON.stringify({ slideIndex, action }),
    }
  );
}

// ── Video generation via Google Veo ──────────────────────────────────────

export interface GenerateVideoParams {
  taskId?: string;
  prompt: string;
  aspectRatio?: '9:16' | '16:9' | '1:1';
  duration?: 5 | 10;
}

export interface GenerateVideoResult {
  success: boolean;
  videoUrl: string;
  duration: number;
  aspectRatio: string;
}

/**
 * Generate a video using Google Veo.
 * If taskId is provided, the video is stored under that task's deliverables.
 * Note: This is a long-running operation — the request may take up to ~2 minutes.
 */
export async function generateVideo(params: GenerateVideoParams): Promise<GenerateVideoResult> {
  const url = params.taskId
    ? `/api/tasks/${encodeURIComponent(params.taskId)}/generate-video`
    : '/api/video/generate';
  return request<GenerateVideoResult>(url, {
    method: 'POST',
    body: JSON.stringify({
      prompt: params.prompt,
      aspectRatio: params.aspectRatio || '16:9',
      duration: params.duration || 5,
    }),
  });
}

export { API_BASE };
export { USER_ID };
