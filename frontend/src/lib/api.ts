import { API_BASE } from '@/lib/api-base';
import { STAGE2_ROUTE_MAP } from '@/lib/stage2-contracts';
import type {
  CreatePublishRequest,
  CreatePublishResponse,
  CreateRenderRequest,
  CreateRenderResponse,
  CreateStudioSessionRequest,
  CreateStudioSessionResponse,
  PublishResponse,
  RenderAssetDownloadResponse,
  RenderResponse,
  SaveStudioConfigRequest,
  SaveStudioConfigResponse,
  ShopifyConnectStartResponse,
  ShopifyConnectionResponse,
  ShopifyProductsResponse,
  ShopifyProductSummary,
  Stage2ErrorPayload,
  StudioSessionModelResponse,
} from '@/lib/stage2-contracts';

const USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID || 'owner';
const CLERK_AUTH_ENABLED = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';
type AuthTokenProvider = () => Promise<string | null>;
let authTokenProvider: AuthTokenProvider | null = null;

type GoalType = 'build' | 'grow' | 'operate' | 'custom';
type CheckpointMode = 'phase' | 'milestone';
type SecretProvider = 'anthropic' | 'openai' | 'github' | 'stripe' | 'resend';

export function setAuthTokenProvider(provider: AuthTokenProvider | null) {
  authTokenProvider = provider;
}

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

async function resolveAuthToken(maxWaitMs = 900): Promise<string | null> {
  if (!CLERK_AUTH_ENABLED) return null;

  const started = Date.now();
  while (Date.now() - started < maxWaitMs) {
    const provider = authTokenProvider;
    if (!provider) {
      await sleep(120);
      continue;
    }

    const token = await provider().catch(() => null);
    if (token) return token;
    await sleep(120);
  }

  return authTokenProvider ? authTokenProvider().catch(() => null) : null;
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
      const clerkToken = await resolveAuthToken();
      const headers = new Headers(options.headers);
      if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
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
  id: string;
  taskId: string;
  invitedByUserId: string;
  inviteeUserId: string;
  role: 'viewer' | 'editor';
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  note?: string | null;
  createdAt: string;
  expiresAt?: string | null;
  respondedAt?: string | null;
}

export interface AnalyticsFunnelResponse {
  from: string;
  to: string;
  steps: Array<{ name: string; count: number }>;
}

export interface AnalyticsRetentionResponse {
  from: string;
  to: string;
  windowDays: number;
  firstSeenAt: string | null;
  activeEventCount: number;
  returnedEventCount: number;
  retentionRatio: number;
}

export interface AnalyticsErrorsResponse {
  from: string;
  to: string;
  total: number;
  byEvent: Array<{ name: string; count: number }>;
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

export interface CapabilityGraphRun {
  id: string;
  taskId: string;
  userId: string;
  version: number;
  status: string;
  sourcePlanHash?: string | null;
  objective: Record<string, unknown>;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface CapabilityGraphNode {
  id?: string;
  nodeOrder: number;
  nodeKey: string;
  action: string;
  description: string;
  dependencies: string[];
  evaluatorPolicy: Record<string, unknown>;
  runtimePolicyRef?: string | null;
  status?: string;
  retryCount?: number;
  lastError?: string | null;
  outputSummary?: string | null;
  metadata?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
}

export interface ArtifactEvaluationResult {
  id: string;
  taskId: string;
  artifactId: string;
  graphNodeId?: string | null;
  evaluatorName: string;
  score: number;
  passed: boolean;
  summary?: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface AgentRuntimePolicyRecord {
  id: string;
  policyVersion: number;
  policy: Record<string, unknown>;
  enforcedAt?: string | null;
  createdAt: string;
}

export interface AgentRuntimeAuditEvent {
  id: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AgentRuntimeSnapshot {
  id?: string | null;
  taskId: string;
  userId: string;
  agentId: string;
  sandboxNamespace: string;
  filesystemRoot?: string | null;
  status: string;
  resourceBudget: Record<string, unknown>;
  egressPolicy: Record<string, unknown>;
  secretScopePolicy: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  lastHeartbeatAt?: string | null;
}

export interface SecretAuditEvent {
  id: string;
  provider: SecretProvider;
  action: 'upserted' | 'deleted' | string;
  metadata: Record<string, unknown>;
  createdAt: string;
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

export async function removeTaskCollaborator(goalId: string, userId: string): Promise<{ taskId: string; userId: string; removed: boolean }> {
  return request(`/api/tasks/${goalId}/collaborators/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

export async function listTaskCollaboratorInvites(goalId: string): Promise<{ invites: TaskCollaboratorInvite[] }> {
  return request(`/api/tasks/${goalId}/collaborators/invites`);
}

export async function createTaskCollaboratorInvite(
  goalId: string,
  payload: { inviteeUserId: string; role: 'viewer' | 'editor'; note?: string; expiresInHours?: number }
): Promise<TaskCollaboratorInvite> {
  return request(`/api/tasks/${goalId}/collaborators/invites`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function acceptTaskCollaboratorInvite(goalId: string, inviteId: string) {
  return request(`/api/tasks/${goalId}/collaborators/invites/${encodeURIComponent(inviteId)}/accept`, {
    method: 'POST',
  });
}

export async function revokeTaskCollaboratorInvite(goalId: string, inviteId: string) {
  return request(`/api/tasks/${goalId}/collaborators/invites/${encodeURIComponent(inviteId)}/revoke`, {
    method: 'POST',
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

export async function getTaskCoordinator(goalId: string): Promise<TaskCoordinatorSnapshot> {
  return request(`/api/tasks/${goalId}/coordinator`);
}

export async function getTaskCosts(goalId: string): Promise<{ summary: TaskCostSummary; events: TaskCostEvent[] }> {
  return request(`/api/tasks/${goalId}/costs`);
}

export async function getCapabilityGraph(
  goalId: string
): Promise<{ graph: CapabilityGraphRun | null; nodes: CapabilityGraphNode[] }> {
  return request(`/api/tasks/${goalId}/capability-graph`);
}

export async function compileCapabilityGraph(
  goalId: string,
  payload: {
    objective?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    nodes?: Array<{
      nodeKey?: string;
      action?: string;
      description?: string;
      dependencies?: string[];
      evaluatorPolicy?: Record<string, unknown>;
      runtimePolicyRef?: string;
      metadata?: Record<string, unknown>;
    }>;
  } = {}
): Promise<{ graph: CapabilityGraphRun; nodes: CapabilityGraphNode[] }> {
  return request(`/api/tasks/${goalId}/capability-graph/compile`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function retryCapabilityNode(
  goalId: string,
  nodeId: string
): Promise<{ id: string; nodeKey: string; status: string; retryCount: number; updatedAt: string }> {
  return request(`/api/tasks/${goalId}/capability-graph/${encodeURIComponent(nodeId)}/retry`, {
    method: 'POST',
  });
}

export async function getArtifactEvaluations(
  goalId: string,
  artifactId: string
): Promise<{
  taskId: string;
  artifactId: string;
  qualityGateStatus: 'pending' | 'pass' | 'partial' | 'fail' | string;
  evaluations: ArtifactEvaluationResult[];
  totals: { count: number; passed: number; failed: number };
}> {
  return request(`/api/tasks/${goalId}/artifacts/${encodeURIComponent(artifactId)}/evaluations`);
}

export async function getAgentRuntime(
  goalId: string,
  agentId: string
): Promise<{ runtime: AgentRuntimeSnapshot; policies: AgentRuntimePolicyRecord[]; auditEvents: AgentRuntimeAuditEvent[] }> {
  return request(`/api/tasks/${goalId}/agents/${encodeURIComponent(agentId)}/runtime`);
}

export async function upsertAgentRuntimePolicy(
  goalId: string,
  agentId: string,
  payload: {
    status?: string;
    reason?: string;
    policy?: Record<string, unknown>;
    resourceBudget?: Record<string, unknown>;
    egressPolicy?: Record<string, unknown>;
    secretScopePolicy?: Record<string, unknown>;
  } = {}
): Promise<{ runtimeInstanceId: string; policyId: string; policyVersion: number; status: string; enforcedAt: string }> {
  return request(`/api/tasks/${goalId}/agents/${encodeURIComponent(agentId)}/runtime/policy`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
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

export async function sendIntakeAction(
  goalId: string,
  action: Record<string, unknown>
): Promise<{ ok: boolean }> {
  return request(`/api/tasks/${goalId}/intake`, {
    method: 'POST',
    body: JSON.stringify(action),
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

export async function sendMeetingDebrief(
  taskId: string,
  meetingNotes: string,
  investorType: string
): Promise<{
  initialConviction: number;
  finalConviction: number;
  primaryShiftDriver: string;
  unresolvedObjection: string;
  recommendations: Array<{ slide: string; action: string; priority: string }>;
}> {
  return request(`/api/tasks/${taskId}/debrief`, {
    method: 'POST',
    body: JSON.stringify({ meetingNotes, investorType }),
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

export async function getAnalyticsFunnel(options: { from?: string; to?: string } = {}): Promise<AnalyticsFunnelResponse> {
  const params = new URLSearchParams();
  if (options.from) params.set('from', options.from);
  if (options.to) params.set('to', options.to);
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/analytics/funnel${query}`);
}

export async function getAnalyticsRetention(
  options: { from?: string; to?: string; windowDays?: number } = {}
): Promise<AnalyticsRetentionResponse> {
  const params = new URLSearchParams();
  if (options.from) params.set('from', options.from);
  if (options.to) params.set('to', options.to);
  if (options.windowDays) params.set('windowDays', String(options.windowDays));
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/analytics/retention${query}`);
}

export async function getAnalyticsErrors(options: { from?: string; to?: string } = {}): Promise<AnalyticsErrorsResponse> {
  const params = new URLSearchParams();
  if (options.from) params.set('from', options.from);
  if (options.to) params.set('to', options.to);
  const query = params.toString() ? `?${params.toString()}` : '';
  return request(`/api/analytics/errors${query}`);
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
  onIntakeQuestion?: (data: {
    round: number;
    totalRounds: number;
    questions: unknown[];
    progress?: string;
  }) => void;
  onIntakePrdReview?: (data: {
    prd: unknown;
    summary: string;
    priceCents: number;
    isSmartShortcut: boolean;
  }) => void;
  onPhaseCheckpoint?: (data: {
    phase: number;
    phaseName: string;
    criteria: Array<{ criterion: string; status: string; detail: string }>;
    overallStatus: string;
    previewUrl?: string;
  }) => void;
  onThemeSelected?: (data: { philosophy: string }) => void;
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
      slideType: string;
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
  onInstrumentationTasksReady?: (data: { tasks: Array<{ id: string; description: string; priority: string }> }) => void;
  onRunbookReady?: (data: { runbookUrl: string; sections: string[] }) => void;
  onDeployPlanReady?: (data: { checklist: Array<{ phase: string; description: string; command?: string; verifyCommand?: string }> }) => void;
  onOpsChecksReady?: (data: { playbooks: Array<{ scenario: string; detect: string; diagnose: string; mitigate: string; escalate: string; postIncident: string }>; slos: Array<{ metric: string; target: number; unit: string; window: string }> }) => void;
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
  };

  const connect = () => {
    if (closed) return;

    eventSource = new EventSource(`${API_BASE}/api/tasks/${goalId}/stream`);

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

    eventSource.addEventListener('node_started', (e) => {
      const data = parseEventData(e.data, { stepNumber: 0, action: 'generate' });
      if (remember('node_started', data)) handlers.onNodeStarted?.(data);
    });

    eventSource.addEventListener('node_evaluated', (e) => {
      const data = parseEventData(e.data, {
        stepNumber: 0,
        action: 'generate',
        score: 0,
        minScore: 0,
        passed: false,
      });
      if (remember('node_evaluated', data)) handlers.onNodeEvaluated?.(data);
    });

    eventSource.addEventListener('node_failed_quality_gate', (e) => {
      const data = parseEventData(e.data, {
        stepNumber: 0,
        action: 'generate',
        score: 0,
        minScore: 0,
        summary: 'Quality gate failed',
      });
      if (remember('node_failed_quality_gate', data)) handlers.onNodeFailedQualityGate?.(data);
    });

    eventSource.addEventListener('node_retried', (e) => {
      const data = parseEventData(e.data, {
        stepNumber: 0,
        action: 'generate',
        attempt: 1,
        reason: 'retry',
      });
      if (remember('node_retried', data)) handlers.onNodeRetried?.(data);
    });

    eventSource.addEventListener('runtime_policy_violation', (e) => {
      const data = parseEventData(e.data, {
        stepNumber: 0,
        action: 'generate',
        reason: 'Runtime policy violation',
      });
      if (remember('runtime_policy_violation', data)) handlers.onRuntimePolicyViolation?.(data);
    });

    eventSource.addEventListener('preview_updated', (e) => {
      const data = parseEventData(e.data, { previewUrl: '', changedFiles: [], explanation: '' });
      if (remember('preview_updated', data)) handlers.onPreviewUpdated?.(data);
    });

    eventSource.addEventListener('variants_ready', (e) => {
      const data = parseEventData(e.data, { variantGroupId: '', variants: [] });
      if (remember('variants_ready', data)) handlers.onVariantsReady?.(data);
    });

    eventSource.addEventListener('intake_question', (e) => {
      const data = parseEventData(e.data, { round: 1, totalRounds: 1, questions: [], progress: '' });
      if (remember('intake_question', data)) handlers.onIntakeQuestion?.(data);
    });

    eventSource.addEventListener('intake_prd_review', (e) => {
      const data = parseEventData(e.data, { prd: null, summary: '', priceCents: 0, isSmartShortcut: false });
      if (remember('intake_prd_review', data)) handlers.onIntakePrdReview?.(data);
    });

    eventSource.addEventListener('phase_checkpoint', (e) => {
      const data = parseEventData(e.data, { phase: 0, phaseName: '', criteria: [], overallStatus: 'pass' });
      if (remember('phase_checkpoint', data)) handlers.onPhaseCheckpoint?.(data);
    });

    eventSource.addEventListener('theme_selected', (e) => {
      const data = parseEventData(e.data, { philosophy: '' });
      handlers.onThemeSelected?.(data);
    });

    eventSource.addEventListener('pdf_ready', (e) => {
      const data = parseEventData(e.data, { downloadUrl: '' });
      if (remember('pdf_ready', data)) handlers.onPdfReady?.(data);
    });

    eventSource.addEventListener('narrative_conflicts', (e) => {
      const data = parseEventData(e.data, { conflicts: [], coherenceScore: 0 });
      if (remember('narrative_conflicts', data)) handlers.onNarrativeConflicts?.(data);
    });

    eventSource.addEventListener('investor_report_card', (e) => {
      const data = parseEventData(e.data, {
        slideRatings: [], dominantObjection: '', overallCredibility: 0,
        raiseSuccessProbability: 0, postRewriteProbability: 0,
      });
      if (remember('investor_report_card', data)) handlers.onInvestorReportCard?.(data);
    });

    eventSource.addEventListener('deck_outline_ready', (e) => {
      const data = parseEventData(e.data, { outline: [] });
      if (remember('deck_outline_ready', data)) handlers.onDeckOutlineReady?.(data);
    });

    eventSource.addEventListener('deck_research_ready', (e) => {
      const data = parseEventData(e.data, { research: [] });
      if (remember('deck_research_ready', data)) handlers.onDeckResearchReady?.(data);
    });

    eventSource.addEventListener('deck_slide_draft', (e) => {
      const data = parseEventData(e.data, {
        slide: {
          index: 0, slideType: '', headline: '', bullets: [],
          visualSlot: '', speakerNotes: '', citations: [],
          lintStatus: 'pass' as const, lintIssues: [],
        },
        slideIndex: 0,
      });
      handlers.onDeckSlideDraft?.(data);
    });

    eventSource.addEventListener('deck_design_lint', (e) => {
      const data = parseEventData(e.data, { warnings: [], fixesApplied: [], requiresInput: false });
      if (remember('deck_design_lint', data)) handlers.onDeckDesignLint?.(data);
    });

    eventSource.addEventListener('export_progress', (e) => {
      const data = parseEventData(e.data, { exportId: '', format: 'pdf', percent: 0 });
      handlers.onExportProgress?.(data);
    });

    eventSource.addEventListener('share_published', (e) => {
      const data = parseEventData(e.data, { shareUrl: '' });
      if (remember('share_published', data)) handlers.onSharePublished?.(data);
    });

    eventSource.addEventListener('share_telemetry_update', (e) => {
      const data = parseEventData(e.data, { shareId: '', views: 0, avgTimeSeconds: 0 });
      handlers.onShareTelemetryUpdate?.(data);
    });

    eventSource.addEventListener('prd_outline_ready', (e) => {
      const data = parseEventData(e.data, { sections: [] });
      if (remember('prd_outline_ready', data)) handlers.onPrdOutlineReady?.(data);
    });

    eventSource.addEventListener('prd_draft_ready', (e) => {
      const data = parseEventData(e.data, { prdMarkdown: '' });
      if (remember('prd_draft_ready', data)) handlers.onPrdDraftReady?.(data);
    });

    eventSource.addEventListener('scope_risks_ready', (e) => {
      const data = parseEventData(e.data, { risks: [], scopeWarnings: [] });
      if (remember('scope_risks_ready', data)) handlers.onScopeRisksReady?.(data);
    });

    eventSource.addEventListener('pricing_ready', (e) => {
      const data = parseEventData(e.data, { estimatedCostCents: 0 });
      if (remember('pricing_ready', data)) handlers.onPricingReady?.(data);
    });

    eventSource.addEventListener('funnel_diagnosis_ready', (e) => {
      const data = parseEventData(e.data, { funnelStages: [], biggestDropOff: '', diagnosis: '' });
      if (remember('funnel_diagnosis_ready', data)) handlers.onFunnelDiagnosisReady?.(data);
    });

    eventSource.addEventListener('experiment_plan_ready', (e) => {
      const data = parseEventData(e.data, { experiments: [] });
      if (remember('experiment_plan_ready', data)) handlers.onExperimentPlanReady?.(data);
    });

    eventSource.addEventListener('instrumentation_tasks_ready', (e) => {
      const data = parseEventData(e.data, { tasks: [] });
      if (remember('instrumentation_tasks_ready', data)) handlers.onInstrumentationTasksReady?.(data);
    });

    eventSource.addEventListener('runbook_ready', (e) => {
      const data = parseEventData(e.data, { runbookUrl: '', sections: [] });
      if (remember('runbook_ready', data)) handlers.onRunbookReady?.(data);
    });

    eventSource.addEventListener('deploy_plan_ready', (e) => {
      const data = parseEventData(e.data, { checklist: [] });
      if (remember('deploy_plan_ready', data)) handlers.onDeployPlanReady?.(data);
    });

    eventSource.addEventListener('ops_checks_ready', (e) => {
      const data = parseEventData(e.data, { playbooks: [], slos: [] });
      if (remember('ops_checks_ready', data)) handlers.onOpsChecksReady?.(data);
    });

    eventSource.addEventListener('complete', (e) => {
      handlers.onComplete?.(parseEventData(e.data, { status: 'completed', totalTokens: 0, duration: 0 }));
      close();
    });

    eventSource.addEventListener('error', (e) => {
      if (closed) return;

      try {
        if (e instanceof MessageEvent && e.data) {
          handlers.onError?.(parseEventData(e.data, { error: 'Stream error' }));
        }
      } catch {
        // Error event without parseable data — network error
      }

      if (eventSource) {
        eventSource.close();
        eventSource = null;
      }

      if (!closed) {
        reconnectAttempt += 1;
        const baseDelay = Math.min(5000, 300 * 2 ** reconnectAttempt);
        const jitter = Math.floor(Math.random() * 250);
        reconnectTimer = setTimeout(connect, baseDelay + jitter);
      }
    });

    eventSource.onerror = () => {
      // Prevent unhandled error — reconnection handled by addEventListener above
    };

    reconnectAttempt = 0;
  };

  connect();
  return close;
}

function buildStage2Path(template: string, params: Record<string, string>): string {
  let path = template;
  for (const [key, value] of Object.entries(params)) {
    path = path.replace(`:${key}`, encodeURIComponent(value));
  }
  return path;
}

export async function getShopifyConnection(): Promise<ShopifyConnectionResponse> {
  return request<ShopifyConnectionResponse>(STAGE2_ROUTE_MAP.shopifyConnection);
}

export async function startShopifyConnect(shopDomain?: string): Promise<ShopifyConnectStartResponse> {
  return request<ShopifyConnectStartResponse>(STAGE2_ROUTE_MAP.shopifyConnectStart, {
    method: 'POST',
    body: JSON.stringify({ shopDomain }),
  });
}

export async function listShopifyProducts(params: {
  query?: string;
  cursor?: string;
  limit?: number;
} = {}): Promise<ShopifyProductsResponse> {
  const query = new URLSearchParams();
  if (params.query) query.set('query', params.query);
  if (params.cursor) query.set('cursor', params.cursor);
  if (Number.isFinite(params.limit)) query.set('limit', String(params.limit));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return request<ShopifyProductsResponse>(`${STAGE2_ROUTE_MAP.shopifyProducts}${suffix}`);
}

export async function getShopifyProduct(productId: string): Promise<ShopifyProductSummary> {
  const path = buildStage2Path(STAGE2_ROUTE_MAP.shopifyProductById, { id: productId });
  return request<ShopifyProductSummary>(path);
}

export async function createStudioSession(payload: CreateStudioSessionRequest): Promise<CreateStudioSessionResponse> {
  return request<CreateStudioSessionResponse>(STAGE2_ROUTE_MAP.studioSessions, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getStudioSessionModel(sessionId: string): Promise<StudioSessionModelResponse> {
  const path = buildStage2Path(STAGE2_ROUTE_MAP.studioSessionModel, { id: sessionId });
  return request<StudioSessionModelResponse>(path);
}

export async function saveStudioSessionConfig(
  sessionId: string,
  payload: SaveStudioConfigRequest
): Promise<SaveStudioConfigResponse> {
  const path = buildStage2Path(STAGE2_ROUTE_MAP.studioSessionConfig, { id: sessionId });
  return request<SaveStudioConfigResponse>(path, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function createRenderJob(
  payload: CreateRenderRequest,
  options: { idempotencyKey?: string } = {}
): Promise<CreateRenderResponse> {
  const headers: HeadersInit = {};
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  return request<CreateRenderResponse>(STAGE2_ROUTE_MAP.renders, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}

export async function getRenderJob(renderId: string): Promise<RenderResponse> {
  const path = buildStage2Path(STAGE2_ROUTE_MAP.renderById, { id: renderId });
  return request<RenderResponse>(path);
}

export async function getRenderAssetDownload(renderId: string, assetId: string): Promise<RenderAssetDownloadResponse> {
  const path = buildStage2Path(STAGE2_ROUTE_MAP.renderAssetDownload, { id: renderId, assetId });
  return request<RenderAssetDownloadResponse>(path);
}

export async function createPublishJob(
  payload: CreatePublishRequest,
  options: { idempotencyKey?: string } = {}
): Promise<CreatePublishResponse> {
  const headers: HeadersInit = {};
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  return request<CreatePublishResponse>(STAGE2_ROUTE_MAP.publishShopify, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
}

export async function getPublishJob(publishJobId: string): Promise<PublishResponse> {
  const path = buildStage2Path(STAGE2_ROUTE_MAP.publishById, { id: publishJobId });
  return request<PublishResponse>(path);
}

export function toStage2ErrorPayload(error: unknown): Stage2ErrorPayload | null {
  if (!isApiError(error) || !error.code) return null;
  return {
    error: error.message,
    code: error.code as Stage2ErrorPayload['code'],
    retryable: error.status === 429 || error.status >= 500,
  };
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
  const clerkToken = await resolveAuthToken();
  const headers: Record<string, string> = { 'x-user-id': USER_ID };
  if (clerkToken) headers['Authorization'] = `Bearer ${clerkToken}`;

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

export { API_BASE };
export { USER_ID };
