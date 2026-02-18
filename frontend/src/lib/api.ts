const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787';
const USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID || 'owner';
type AuthTokenProvider = () => Promise<string | null>;
let authTokenProvider: AuthTokenProvider | null = null;

type GoalType = 'build' | 'grow' | 'operate' | 'custom';
type CheckpointMode = 'phase' | 'milestone';
type SecretProvider = 'anthropic' | 'openai' | 'github' | 'stripe' | 'resend';

export function setAuthTokenProvider(provider: AuthTokenProvider | null) {
  authTokenProvider = provider;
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
      const clerkToken = authTokenProvider ? await authTokenProvider().catch(() => null) : null;
      const headers = new Headers(options.headers);
      if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
      headers.set('x-user-id', USER_ID);
      if (clerkToken && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${clerkToken}`);
      }

      const res = await fetch(`${API_BASE}${path}`, {
        ...options,
        headers,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Request failed' }));
        const retryable = method === 'GET' && (res.status === 429 || res.status >= 500);
        if (retryable && attempt < attempts) {
          await sleep(250 * attempt);
          continue;
        }
        throw new Error(err.error || `HTTP ${res.status}`);
      }

      return (await res.json()) as T;
    } catch (error) {
      const retryable = method === 'GET' && attempt < attempts;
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
  }
): Promise<CreateGoalResponse> {
  return request<CreateGoalResponse>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({
      instruction,
      title: title || instruction.slice(0, 80),
      goalType,
      checkpointMode,
      requirements,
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
  foundationStatus?: 'drafting' | 'needs_review' | 'approved' | 'superseded';
  foundationPackId?: string | null;
  outcomeStatus?: string | null;
  outcomeId?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface TaskAgent {
  id: string;
  taskId: string;
  userId: string;
  role: string;
  assignedGoal: string;
  status: string;
  sandboxNamespace: string;
  latestOutput?: string | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface TaskObjectiveIteration {
  id: string;
  taskId: string;
  cycleNumber: number;
  targetValue?: number;
  currentValue?: number;
  reached: boolean;
  summary?: string;
  createdAt: string;
}

export interface TaskCollaborator {
  id: string;
  taskId: string;
  userId: string;
  role: 'viewer' | 'editor';
  createdAt: string;
}

export interface TaskCollaboratorInvite {
  inviteId: string;
  taskId: string;
  inviteeUserId: string;
  role: 'viewer' | 'editor';
  status: 'pending' | 'accepted' | 'revoked';
  createdAt?: string;
}

export interface TaskGraphNode {
  id?: string;
  nodeId: string;
  label: string;
  assignedAgent: string;
  objective: string;
  successCriteria: string;
  iterationBudget: number;
  status?: string;
  dependencies: string[];
  metadata?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

export interface TaskGraph {
  id: string;
  taskId: string;
  userId: string;
  version: number;
  objective: Record<string, unknown>;
  strategySummary: string;
  status: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface TaskMemoryEntry {
  id: string;
  taskId: string;
  userId: string;
  agentId: string;
  key: string;
  value: Record<string, unknown>;
  scope: 'task' | 'goal' | 'global';
  updatedAt: string;
  createdAt: string;
}

export interface TaskMessage {
  id: string;
  taskId: string;
  userId: string;
  fromAgentId: string;
  toAgentId: string;
  type: string;
  payload: Record<string, unknown>;
  status: string;
  createdAt: string;
  deliveredAt?: string | null;
}

export interface CoordinatorEvent {
  id: string;
  type: string;
  severity: string;
  summary: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface TaskCoordinatorSnapshot {
  status: string;
  coordinator: Record<string, unknown>;
  events: CoordinatorEvent[];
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

export interface SecretAuditEvent {
  id: string;
  provider: SecretProvider;
  action: 'upserted' | 'deleted' | string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface RuntimeParityMetrics {
  windowHours: number;
  mismatchCount: number;
  totalChecks: number;
  mismatchRate: number;
  healthy: boolean;
}

export interface ReliabilityMetrics {
  windowHours: number;
  metrics: Record<string, number>;
  summary: {
    syntheticFailureTriggered: number;
    parityMismatchShadow: number;
    parityMismatch: number;
    secretUpserts: number;
    messageReplays: number;
  };
}

export async function listTaskAgents(goalId: string): Promise<{ agents: TaskAgent[] }> {
  return request<{ agents: TaskAgent[] }>(`/api/tasks/${goalId}/agents`);
}

export async function listTaskObjectiveIterations(goalId: string): Promise<{ iterations: TaskObjectiveIteration[] }> {
  return request<{ iterations: TaskObjectiveIteration[] }>(`/api/tasks/${goalId}/objective`);
}

export async function listTaskCollaborators(goalId: string): Promise<{ collaborators: TaskCollaborator[] }> {
  return request<{ collaborators: TaskCollaborator[] }>(`/api/tasks/${goalId}/collaborators`);
}

export async function addTaskCollaborator(
  goalId: string,
  userId: string,
  role: 'viewer' | 'editor'
): Promise<{ taskId: string; userId: string; role: 'viewer' | 'editor'; added: boolean }> {
  return request(`/api/tasks/${goalId}/collaborators`, {
    method: 'POST',
    body: JSON.stringify({ userId, role }),
  });
}

export async function inviteTaskCollaborator(
  goalId: string,
  inviteeUserId: string,
  role: 'viewer' | 'editor'
): Promise<TaskCollaboratorInvite> {
  return request(`/api/tasks/${goalId}/collaborators/invite`, {
    method: 'POST',
    body: JSON.stringify({ inviteeUserId, role }),
  });
}

export async function acceptTaskCollaboratorInvite(
  goalId: string,
  inviteId: string
): Promise<{ accepted: boolean; taskId: string; inviteId: string; role: 'viewer' | 'editor'; acceptedAt: string }> {
  return request(`/api/tasks/${goalId}/collaborators/${inviteId}/accept`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function revokeTaskCollaboratorInvite(
  goalId: string,
  inviteId: string
): Promise<{ revoked: boolean; taskId: string; inviteId: string; revokedAt: string }> {
  return request(`/api/tasks/${goalId}/collaborators/${inviteId}/revoke`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function removeTaskCollaborator(goalId: string, userId: string): Promise<{ taskId: string; userId: string; removed: boolean }> {
  return request(`/api/tasks/${goalId}/collaborators/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

export async function getTaskGraph(goalId: string): Promise<{ graph: TaskGraph | null; nodes: TaskGraphNode[] }> {
  return request(`/api/tasks/${goalId}/graph`);
}

export async function decomposeTaskGraph(
  goalId: string,
  payload: {
    strategySummary?: string;
    objective?: Record<string, unknown>;
    nodes?: TaskGraphNode[];
  } = {}
): Promise<{ graph: TaskGraph; nodes: TaskGraphNode[] }> {
  return request(`/api/tasks/${goalId}/graph/decompose`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listTaskMemory(
  goalId: string,
  options: { agentId?: string; key?: string; limit?: number } = {}
): Promise<{ entries: TaskMemoryEntry[] }> {
  const params = new URLSearchParams();
  if (options.agentId) params.set('agentId', options.agentId);
  if (options.key) params.set('key', options.key);
  if (options.limit) params.set('limit', String(options.limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/tasks/${goalId}/memory${query}`);
}

export async function upsertTaskMemory(
  goalId: string,
  payload: {
    agentId: string;
    key: string;
    value: Record<string, unknown>;
    scope?: 'task' | 'goal' | 'global';
  }
): Promise<{ taskId: string; agentId: string; key: string; scope: string; updatedAt: string }> {
  return request(`/api/tasks/${goalId}/memory`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function setTaskMemoryRetention(
  goalId: string,
  payload: { retentionDays: number; applyImmediately?: boolean }
): Promise<{ taskId: string; retentionDays: number; applyImmediately: boolean; updatedAt: string }> {
  return request(`/api/tasks/${goalId}/memory/retention`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listTaskMessages(
  goalId: string,
  options: { fromAgentId?: string; toAgentId?: string; status?: string; limit?: number } = {}
): Promise<{ messages: TaskMessage[] }> {
  const params = new URLSearchParams();
  if (options.fromAgentId) params.set('fromAgentId', options.fromAgentId);
  if (options.toAgentId) params.set('toAgentId', options.toAgentId);
  if (options.status) params.set('status', options.status);
  if (options.limit) params.set('limit', String(options.limit));
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/tasks/${goalId}/messages${query}`);
}

export async function createTaskMessage(
  goalId: string,
  payload: {
    fromAgentId: string;
    toAgentId: string;
    type: string;
    payload?: Record<string, unknown>;
  }
): Promise<TaskMessage> {
  return request(`/api/tasks/${goalId}/messages`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function replayTaskMessages(
  goalId: string,
  limit = 25
): Promise<{ taskId: string; replayed: number; replayLimit: number; replayedAt: string }> {
  return request(`/api/tasks/${goalId}/messages/replay`, {
    method: 'POST',
    body: JSON.stringify({ limit }),
  });
}

export async function getTaskCoordinator(goalId: string): Promise<TaskCoordinatorSnapshot> {
  return request(`/api/tasks/${goalId}/coordinator`);
}

export async function getTaskCosts(goalId: string): Promise<{ summary: TaskCostSummary; events: TaskCostEvent[] }> {
  return request(`/api/tasks/${goalId}/costs`);
}

export async function listGoals(limit = 50): Promise<{ tasks: GoalListItem[] }> {
  return request(`/api/tasks?limit=${limit}`);
}

export async function getGoal(id: string) {
  return request(`/api/tasks/${id}`);
}

export async function cancelGoal(id: string) {
  return request(`/api/tasks/${id}`, { method: 'DELETE' });
}

export interface FoundationPack {
  id: string;
  taskId: string;
  userId: string;
  status: 'drafting' | 'needs_review' | 'approved' | 'superseded';
  objectiveStatement: string;
  assumptions: string[];
  constraints: string[];
  scopeBoundaries: string[];
  acceptanceCriteria: string[];
  riskRegister: string[];
  executionStrategySummary: string;
  revisionCount: number;
  approvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function createFoundationPack(payload: {
  taskId: string;
  objectiveStatement?: string;
  assumptions?: string[];
  constraints?: string[];
  scopeBoundaries?: string[];
  acceptanceCriteria?: string[];
  riskRegister?: string[];
  executionStrategySummary?: string;
  status?: 'drafting' | 'needs_review' | 'approved';
}): Promise<{ foundationPack: FoundationPack }> {
  return request('/api/foundation-packs', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getFoundationPack(goalId: string): Promise<{ foundationPack: FoundationPack | null }> {
  return request(`/api/tasks/${goalId}/foundation-pack`);
}

export async function reviseFoundationPack(
  goalId: string,
  payload: {
    objectiveStatement?: string;
    assumptions?: string[];
    constraints?: string[];
    scopeBoundaries?: string[];
    acceptanceCriteria?: string[];
    riskRegister?: string[];
    executionStrategySummary?: string;
    status?: 'drafting' | 'needs_review' | 'approved';
    note?: string;
  }
): Promise<{ foundationPack: FoundationPack }> {
  return request(`/api/tasks/${goalId}/foundation-pack`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function approveFoundationPack(goalId: string): Promise<{ foundationPack: FoundationPack }> {
  return request(`/api/tasks/${goalId}/foundation-pack/approve`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export interface CoachRecommendation {
  id: string;
  taskId: string;
  userId: string;
  title: string;
  rationale: string;
  expectedImpact: string;
  actionType: string;
  payload: Record<string, unknown>;
  status: 'active' | 'applied' | string;
  appliedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function listRecommendations(taskId: string): Promise<{ recommendations: CoachRecommendation[] }> {
  return request(`/api/recommendations/${taskId}`);
}

export async function applyRecommendation(
  recommendationId: string
): Promise<{ applied: boolean; recommendationId: string; taskId: string; idempotent?: boolean }> {
  return request(`/api/recommendations/${recommendationId}/apply`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export interface MobileProject {
  id: string;
  taskId: string;
  userId: string;
  name: string;
  templateSlug: string;
  status: string;
  config: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface MobileProjectBuild {
  id: string;
  projectId: string;
  taskId: string;
  status: string;
  buildLog: Array<{ at: string; status: string; message: string }>;
  artifact?: Record<string, unknown>;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
}

export async function createMobileProject(payload: {
  taskId: string;
  name?: string;
  templateSlug?: string;
  config?: Record<string, unknown>;
}): Promise<{ project: MobileProject }> {
  return request('/api/mobile/projects', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function buildMobileProject(projectId: string): Promise<{ build: MobileProjectBuild }> {
  return request(`/api/mobile/projects/${projectId}/build`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

export async function getMobileProjectStatus(
  projectId: string
): Promise<{ project: MobileProject; latestBuild: MobileProjectBuild | null }> {
  return request(`/api/mobile/projects/${projectId}/status`);
}

export interface BillingCreditsSnapshot {
  account: {
    userId: string;
    planName: string;
    creditsBalance: number;
    shadowMode: boolean;
    createdAt?: string | null;
    updatedAt?: string | null;
  };
  pendingChargePreview: number;
  chargeUnitCredits: number;
}

export interface OutcomeCreditLedgerEvent {
  id: string;
  userId: string;
  outcomeId?: string | null;
  taskId?: string | null;
  eventType: string;
  creditsDelta: number;
  idempotencyKey?: string | null;
  status: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export async function getBillingCredits(): Promise<BillingCreditsSnapshot> {
  return request('/api/billing/credits');
}

export async function getBillingLedger(limit = 80): Promise<{ ledger: OutcomeCreditLedgerEvent[] }> {
  return request(`/api/billing/ledger?limit=${Math.min(Math.max(limit, 1), 250)}`);
}

export async function acceptOutcome(outcomeId: string): Promise<{
  accepted: boolean;
  outcomeId: string;
  taskId: string;
  chargeCreditsDelta: number;
  chargeEventType: string;
  idempotent: boolean;
}> {
  return request(`/api/outcomes/${outcomeId}/accept`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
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

export async function replanGoal(goalId: string, prdDelta: string): Promise<{ accepted: boolean; id: string }> {
  return request(`/api/tasks/${goalId}/replan`, {
    method: 'POST',
    body: JSON.stringify({ prdDelta, applyAtCheckpoint: true }),
  });
}

export interface DeliverableItem {
  id: string;
  taskId: string;
  type: 'preview' | 'artifact';
  filename: string;
  mimeType: string;
  size: number;
  r2Key: string;
  url: string;
  status: string;
  framework?: string;
  createdAt: string;
  updatedAt?: string;
}

export async function listGoalDeliverables(
  goalId: string,
  options: { type?: 'preview' | 'artifact'; limit?: number; cursor?: string } = {}
) {
  const params = new URLSearchParams();
  if (options.type) params.set('type', options.type);
  if (options.limit) params.set('limit', String(options.limit));
  if (options.cursor) params.set('cursor', options.cursor);
  const query = params.toString() ? `?${params.toString()}` : '';
  return request<{ deliverables: DeliverableItem[]; nextCursor: string | null }>(
    `/api/tasks/${goalId}/deliverables${query}`
  );
}

export async function getSandboxStatus(userId: string) {
  return request<{
    sandbox: {
      id: string;
      userId: string;
      environment: string;
      namespace: string;
      status: string;
      metadata: Record<string, unknown>;
      createdAt: string;
      updatedAt: string;
    } | null;
    monitoring: { orphanPreviewCount: number };
  }>(`/api/sandboxes/${encodeURIComponent(userId)}/status`);
}

export async function reconcileSandbox(userId: string) {
  return request<{ sandboxId: string; namespace: string; status: string; created: boolean }>(
    `/api/sandboxes/${encodeURIComponent(userId)}/reconcile`,
    { method: 'POST' }
  );
}

export async function teardownSandbox(sandboxId: string) {
  return request<{ sandboxId: string; status: string; message: string }>(
    `/api/sandboxes/${encodeURIComponent(sandboxId)}/teardown`,
    { method: 'POST' }
  );
}

export async function trackAnalytics(events: Array<{ name: string; properties?: Record<string, unknown> }>) {
  return request('/api/analytics/events', {
    method: 'POST',
    body: JSON.stringify({ events }),
  });
}

export async function getRuntimeParityMetrics(windowHours = 24): Promise<RuntimeParityMetrics> {
  return request(`/api/ops/metrics/runtime-parity?windowHours=${Math.min(Math.max(Math.round(windowHours), 1), 168)}`);
}

export async function getReliabilityMetrics(windowHours = 24): Promise<ReliabilityMetrics> {
  return request(`/api/ops/metrics/reliability?windowHours=${Math.min(Math.max(Math.round(windowHours), 1), 168)}`);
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

export async function getSecretAuditEvents(limit = 30): Promise<{ events: SecretAuditEvent[] }> {
  return request(`/api/secrets/audit?limit=${Math.min(Math.max(limit, 1), 200)}`);
}

export async function exportSecretAuditCsv(limit = 500): Promise<string> {
  const clerkToken = authTokenProvider ? await authTokenProvider().catch(() => null) : null;
  const headers = new Headers();
  headers.set('x-user-id', USER_ID);
  if (clerkToken) headers.set('Authorization', `Bearer ${clerkToken}`);

  const response = await fetch(
    `${API_BASE}/api/secrets/audit/export?limit=${Math.min(Math.max(limit, 1), 5000)}`,
    { method: 'GET', headers }
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

export async function upsertSecret(provider: SecretProvider, value: string) {
  return request('/api/secrets', {
    method: 'POST',
    body: JSON.stringify({ provider, value }),
  });
}

export async function deleteSecret(provider: SecretProvider) {
  return request(`/api/secrets/${provider}`, { method: 'DELETE' });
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

export async function listHumanTasks(status?: 'pending' | 'completed') {
  const query = status ? `?status=${status}` : '';
  return request<{ humanTasks: HumanTaskApiItem[] }>(`/api/human-tasks${query}`);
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
  onFoundationState?: (data: {
    taskId?: string;
    foundationPackId?: string;
    foundationStatus?: string;
    blocked?: boolean;
    requiredStatus?: string;
    message?: string;
  }) => void;
  onCoachRecommendation?: (data: {
    recommendationId?: string;
    message?: string;
    recommendationType?: string;
    title?: string;
    rationale?: string;
    expectedImpact?: string;
    actionType?: string;
  }) => void;
  onMomentumNudge?: (data: {
    taskId?: string;
    message?: string;
    recommendationType?: string;
    recommendedActionType?: string;
    recommendationId?: string;
  }) => void;
  onOutcomeChargePreview?: (data: {
    taskId?: string;
    outcomeId?: string;
    creditsDelta?: number;
    message?: string;
  }) => void;
  onOutcomeCharged?: (data: {
    taskId?: string;
    outcomeId?: string;
    creditsDelta?: number;
    eventType?: string;
    message?: string;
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
  onConnectionState?: (state: {
    state: 'connecting' | 'open' | 'reconnecting' | 'closed';
    attempt: number;
    nextRetryMs?: number;
  }) => void;
}

export function streamGoal(goalId: string, handlers: StreamHandlers): () => void {
  let closed = false;
  let eventSource: EventSource | null = null;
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
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
    handlers.onConnectionState?.({ state: 'closed', attempt: reconnectAttempt });
  };

  const connect = () => {
    if (closed) return;

    handlers.onConnectionState?.({ state: 'connecting', attempt: reconnectAttempt });
    eventSource = new EventSource(`${API_BASE}/api/tasks/${goalId}/stream`);
    eventSource.onopen = () => {
      reconnectAttempt = 0;
      handlers.onConnectionState?.({ state: 'open', attempt: 0 });
    };

    eventSource.addEventListener('status', (e) => {
      const data = parseEventData(e.data, { status: 'pending' });
      if (remember('status', data)) handlers.onStatus?.(data);
    });

    eventSource.addEventListener('plan', (e) => {
      const data = parseEventData(e.data, { plan: { steps: [] } });
      if (remember('plan', data)) handlers.onPlan?.(data);
    });

    eventSource.addEventListener('step', (e) => {
      const data = parseEventData(e.data, {
        stepNumber: 0,
        totalSteps: 0,
        action: 'unknown',
        status: 'running',
        description: '',
      });
      if (remember('step', data)) handlers.onStep?.(data);
    });

    eventSource.addEventListener('output', (e) => {
      handlers.onOutput?.(parseEventData(e.data, { content: '' }));
    });

    eventSource.addEventListener('artifact', (e) => {
      const data = parseEventData(e.data, { id: '', filename: 'artifact', size: 0 });
      if (remember('artifact', data)) handlers.onArtifact?.(data);
    });

    eventSource.addEventListener('preview', (e) => {
      const data = parseEventData(e.data, { previewId: '', previewUrl: '', status: 'building', files: [] });
      if (remember('preview', data)) handlers.onPreview?.(data);
    });

    eventSource.addEventListener('human_task', (e) => {
      const data = parseEventData<HumanTaskApiItem>(e.data, {
        id: '',
        goalId: goalId,
        goalTitle: '',
        task: '',
        reason: '',
        context: '',
        afterCompletion: '',
        priority: 'medium' as const,
        timeSensitive: false,
        status: 'pending' as const,
        createdAt: new Date().toISOString(),
      });
      if (remember('human_task', data)) handlers.onHumanTask?.(data);
    });

    eventSource.addEventListener('checkpoint_reached', (e) => {
      const data = parseEventData(e.data, {
        checkpointId: '',
        phase: 'execute',
        status: 'awaiting_input',
        pendingCommentCount: 0,
      });
      if (remember('checkpoint_reached', data)) handlers.onCheckpoint?.(data);
    });

    eventSource.addEventListener('comment_queued', (e) => {
      const data = parseEventData<{
        commentId: string;
        message: string;
        intent: 'note' | 'change_request';
        queuedAt: string;
        applyAt: string;
      }>(e.data, {
        commentId: '',
        message: '',
        intent: 'note' as const,
        queuedAt: new Date().toISOString(),
        applyAt: 'next_checkpoint',
      });
      if (remember('comment_queued', data)) handlers.onCommentQueued?.(data);
    });

    eventSource.addEventListener('replan_applied', (e) => {
      const data = parseEventData(e.data, {
        checkpointId: '',
        phase: 'execute',
        appliedChangeCount: 0,
        summary: 'Replan applied',
        newTotalSteps: 0,
      });
      if (remember('replan_applied', data)) handlers.onReplanApplied?.(data);
    });

    eventSource.addEventListener('demo_stage_ready', (e) => {
      const data = parseEventData(e.data, { stage: '', status: 'ready' });
      if (remember('demo_stage_ready', data)) handlers.onDemoStageReady?.(data);
    });

    eventSource.addEventListener('secrets_missing', (e) => {
      const data = parseEventData(e.data, {
        requiredProviders: [],
        missingProviders: [],
        message: 'Missing secrets',
      });
      if (remember('secrets_missing', data)) handlers.onSecretsMissing?.(data);
    });

    eventSource.addEventListener('coordinator_status', (e) => {
      const data = parseEventData(e.data, { status: 'running', summary: 'Coordinator update' });
      if (remember('coordinator_status', data)) handlers.onCoordinatorStatus?.(data);
    });

    eventSource.addEventListener('coordinator_escalation', (e) => {
      const data = parseEventData(e.data, { status: 'BLOCKED' });
      if (remember('coordinator_escalation', data)) handlers.onCoordinatorEscalation?.(data);
    });

    eventSource.addEventListener('foundation_state', (e) => {
      const data = parseEventData(e.data, { foundationStatus: 'needs_review' });
      if (remember('foundation_state', data)) handlers.onFoundationState?.(data);
    });

    eventSource.addEventListener('coach_recommendation', (e) => {
      const data = parseEventData(e.data, { message: 'Recommendation available.' });
      if (remember('coach_recommendation', data)) handlers.onCoachRecommendation?.(data);
    });

    eventSource.addEventListener('momentum_nudge', (e) => {
      const data = parseEventData(e.data, { message: 'Momentum nudge available.' });
      if (remember('momentum_nudge', data)) handlers.onMomentumNudge?.(data);
    });

    eventSource.addEventListener('outcome_charge_preview', (e) => {
      const data = parseEventData(e.data, { creditsDelta: -1, message: 'Charge preview' });
      if (remember('outcome_charge_preview', data)) handlers.onOutcomeChargePreview?.(data);
    });

    eventSource.addEventListener('outcome_charged', (e) => {
      const data = parseEventData(e.data, { creditsDelta: -1, eventType: 'charge_applied' });
      if (remember('outcome_charged', data)) handlers.onOutcomeCharged?.(data);
    });

    eventSource.addEventListener('complete', (e) => {
      handlers.onComplete?.(parseEventData(e.data, { status: 'completed', totalTokens: 0, duration: 0 }));
      close();
    });

    eventSource.addEventListener('error', (e) => {
      if (closed) return;

      if (e instanceof MessageEvent && e.data) {
        handlers.onError?.(parseEventData(e.data, { error: 'Stream error' }));
      }

      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }

      reconnectAttempt += 1;
      const baseDelay = Math.min(5000, 300 * 2 ** reconnectAttempt);
      const jitter = Math.floor(Math.random() * 250);
      const nextRetryMs = baseDelay + jitter;
      handlers.onConnectionState?.({
        state: 'reconnecting',
        attempt: reconnectAttempt,
        nextRetryMs,
      });
      reconnectTimer = setTimeout(connect, nextRetryMs);
    });
  };

  connect();
  return close;
}

export { API_BASE };
export { USER_ID };
