export type GoalStatus =
  | 'queued'
  | 'planning'
  | 'building'
  | 'deploying'
  | 'growing'
  | 'operating'
  | 'completed'
  | 'failed'
  | 'paused';

export type GoalType = 'build' | 'grow' | 'operate' | 'custom';
export type GoalPriority = 'critical' | 'high' | 'medium' | 'low';
export type CheckpointState = 'idle' | 'running' | 'awaiting_input' | 'replanning' | 'resumed';
export type DemoStage = 'sandbox_ready' | 'deliver_preview' | 'unknown';

export interface Goal {
  id: string;
  title: string;
  description: string;
  type: GoalType;
  status: GoalStatus;
  progress: number;
  currentStep: string;
  totalSteps?: number;
  previewUrl?: string;
  deliverableType?: string;
  deadline?: string;
  priority?: GoalPriority;
  checkpointState?: CheckpointState;
  activePhase?: 'define' | 'execute' | 'decide' | 'deliver';
  pendingCommentCount?: number;
  foundationStatus?: 'drafting' | 'needs_review' | 'approved' | 'superseded';
  foundationPackId?: string | null;
  outcomeStatus?: string | null;
  outcomeId?: string | null;
  latestDemoUrl?: string;
  createdAt: string;
  updatedAt: string;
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

export interface CoachRecommendation {
  id: string;
  taskId: string;
  userId: string;
  title: string;
  rationale: string;
  expectedImpact: string;
  actionType: string;
  payload: Record<string, unknown>;
  status: 'active' | 'applied' | 'dismissed' | string;
  appliedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OutcomeCreditEvent {
  id: string;
  userId: string;
  outcomeId?: string | null;
  taskId?: string | null;
  eventType: string;
  creditsDelta: number;
  status: string;
  metadata: Record<string, unknown>;
  createdAt: string;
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

export interface OutcomeAcceptance {
  accepted: boolean;
  outcomeId: string;
  taskId: string;
  chargeCreditsDelta: number;
  chargeEventType: string;
  idempotent: boolean;
}

export interface BuildComment {
  id: string;
  taskId: string;
  userId: string;
  message: string;
  intent: 'note' | 'change_request';
  appliedAtCheckpoint?: string | null;
  createdAt: string;
}

export interface SecretProfileStatus {
  provider: 'anthropic' | 'openai' | 'github' | 'stripe' | 'resend';
  configured: boolean;
  updatedAt?: string;
  version?: number;
}

export interface DeliverableItem {
  id: string;
  taskId: string;
  type: 'preview' | 'artifact';
  filename: string;
  mimeType: string;
  size: number;
  url: string;
  status: string;
  createdAt: string;
}

export interface DeliverablesPageState {
  items: DeliverableItem[];
  filter: 'all' | 'preview' | 'artifact';
  isLoading: boolean;
  error?: string;
  nextCursor?: string | null;
}

export interface SandboxLifecycleState {
  sandboxId?: string;
  namespace?: string;
  status?: string;
  orphanPreviewCount: number;
  updatedAt?: string;
}

export interface SyntheticAlertEvidence {
  eventId: string;
  environment: string;
  channel: 'cloudflare' | 'cloudflare+slack';
  status: 'logged' | 'triggered';
  createdAt: string;
}

export type HumanTaskPriority = 'critical' | 'high' | 'medium' | 'low';
export type HumanTaskStatus = 'pending' | 'completed';

export interface HumanTask {
  id: string;
  goalId: string;
  goalTitle: string;
  task: string;
  reason: string;
  context: string;
  afterCompletion: string;
  priority: HumanTaskPriority;
  timeSensitive: boolean;
  status: HumanTaskStatus;
  createdAt: string;
}

export type ActivityType = 'info' | 'success' | 'warning' | 'error' | 'step';

export type MilestoneType =
  | 'define'
  | 'plan'
  | 'execute'
  | 'preview'
  | 'approval'
  | 'deliver'
  | 'system';

export interface ActivityEvent {
  id: string;
  goalId?: string;
  goalTitle?: string;
  type: ActivityType;
  milestoneType?: MilestoneType;
  message: string;
  detail?: string;
  timestamp: string;
}
