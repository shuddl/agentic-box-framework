// === Goal & Task types (existing, preserved for API compat) ===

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
  latestDemoUrl?: string;
  createdAt: string;
  updatedAt: string;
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

// === Builder UI types (new) ===

export type ChatMessageType = 'user' | 'assistant' | 'progress' | 'approval' | 'version' | 'error' | 'variants';

export interface BuildStep {
  id: string;
  description: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  detail?: string;
}

export interface VariantInfo {
  id: string;
  label: string;
  headline: string;
  approach: string;
  previewUrl: string;
}

export interface ChatMessage {
  id: string;
  projectId: string;
  type: ChatMessageType;
  content: string;
  steps?: BuildStep[];
  humanTask?: HumanTask;
  approvalStatus?: 'pending' | 'approved' | 'denied';
  versionLabel?: string;
  previewUrl?: string;
  variants?: VariantInfo[];
  timestamp: string;
}
