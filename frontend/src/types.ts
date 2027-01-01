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
  | 'paused'
  | 'published'
  | 'plan_review';

export type GoalType = 'build' | 'grow' | 'operate' | 'pitch_deck' | 'custom' | 'plan_only';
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

// === Intake engine types ===

export type DesignPhilosophy = 'void_glass' | 'editorial_precision' | 'raw_signal' | 'terra_warmth' | 'neon_flux';

export interface IntakeOption {
  id: string;
  label: string;
  description: string;
  previewHtml?: string;
}


export interface PrdPage {
  name: string;
  route: string;
  sections: string[];
}

export interface PhaseGate {
  phase: number;
  name: string;
  acceptanceCriteria: string[];
}

export interface CanonicalPrd {
  productName: string;
  oneLiner: string;
  designPhilosophy: DesignPhilosophy;
  pages: PrdPage[];
  phaseGates: PhaseGate[];
  designTokens: Record<string, string>;
  fontImports: string;
  priceCents: number;
  estimatedTokens: number;
}

export interface PhaseCheckpointData {
  phase: number;
  phaseName: string;
  criteria: Array<{ criterion: string; status: 'pass' | 'warn' | 'fail'; detail: string }>;
  overallStatus: 'pass' | 'warn' | 'fail';
  previewUrl?: string;
}

export interface IntegrationLineItem {
  type: string;
  label: string;
  description: string;
  monthlyCents: number;
  included: boolean;
  requiresUserKey: boolean;
}

export interface UserFacingProposal {
  productName: string;
  theIdea: string;
  whoItsFor: string;
  whatItDoes: string[];
  notIncluded: Array<{ item: string; reason: string }>;
  howWeWillBuildIt: string[];
  whatSuccessLooksLike: string;
  ourAssumptions: string[];
  priceCents: number;
  integrations?: IntegrationLineItem[];
  addOnMonthlyCents?: number;
  basePriceCents?: number;
  totalMonthlyCents?: number;
  // Build plan fields — structured artifact from Round 2 discovery
  workflowBefore?: string;
  workflowAfter?: string;
  dataSources?: string[];
  coreFeatures?: string[];
  risks?: Array<{ risk: string; mitigation: string }>;
  mvpScope?: string;
  nextSteps?: string[];
  estimatedTokens?: number;
  restatedRequest?: string;
  requestType?: string;
  deliverable?: string;
  acceptanceChecks?: string[];
  specialistHours?: number;
  hourlyRateCents?: number;
  firstMilestoneCents?: number;
  secondMilestoneCents?: number;
  revisionsIncluded?: 3;
  returnAt?: string;
  returnTimeZone?: string;
  paymentDue?: 'half_upfront';
  alignmentBlueprint?: import('@features/concierge/shared/types').VividAlignmentBlueprint;
}

// === Builder UI types (new) ===

export type ChatMessageType =
  | 'user'
  | 'assistant'
  | 'progress'
  | 'approval'
  | 'version'
  | 'error'
  | 'variants'
  | 'intake_prd_review'
  | 'build_approval'
  | 'phase_checkpoint'
  | 'plan_review'
  | 'completion';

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
  // Intake fields
  intakePrd?: CanonicalPrd;
  intakeProposal?: UserFacingProposal;
  intakePriceCents?: number;
  intakeIsSmartShortcut?: boolean;
  phaseCheckpoint?: PhaseCheckpointData;
  // Build approval checkpoint
  buildApproval?: {
    message: string;
    totalSteps: number;
    steps?: Array<{ description: string; action: string }>;
  };
  // Plan review (plan_only mode)
  planReview?: {
    plan: { steps: Array<{ description: string; action: string }> };
    message?: string;
  };
  // Iteration / preview_updated fields
  changedFiles?: string[];
  // Completion fields
  hasPdf?: boolean;
  taskIdForPdf?: string;
  timestamp: string;
}

export interface IntakeQuestionOption {
  id: string;
  label: string;
  description?: string;
}

export interface IntakeQuestion {
  id: string;
  question: string;
  type: 'philosophy' | 'single_choice' | 'multi_choice' | 'freeform';
  required?: boolean;
  options?: IntakeQuestionOption[];
}

export interface IntakeAnswer {
  questionId: string;
  selectedOption: string;
  freeformNote?: string;
}

export interface ConsultantState {
  phase: string;
  requirements: Record<string, unknown>;
  assumptions: Array<{ field: string; assumption: string; confirmed: boolean }>;
  turnCount: number;
}

// === Operate workspace types ===

export interface SLO {
  metric: string;
  target: number;
  unit: string;
}
export interface ChecklistItem {
  phase: string;
  description: string;
  command?: string;
}
export interface Playbook {
  scenario: string;
  detect: string;
  mitigate: string;
}
export interface OperateData {
  runbookId: string;
  runbookMd: string;
  checklist: ChecklistItem[];
  playbooks: Playbook[];
  slos: SLO[];
  runbookUrl?: string;
}

// === Growth workspace types ===

export interface GrowthExperiment {
  title: string;
  hypothesis: string;
  primaryMetric: string;
  targetValue: string;
  baselineValue: string;
  impact: number;
  confidence: number;
  ease: number;
  iceScore: number;
  status: string;
}
export interface FunnelStage {
  stage: string;
  value: string;
  dropOffPct: number;
}
export interface GrowthData {
  experiments: GrowthExperiment[];
  funnelStages: FunnelStage[];
  biggestDropOff: string;
}

// === Custom Domain types ===

export type CustomDomainStatus = 'pending_verification' | 'verified' | 'failed';

export interface DnsInstruction {
  type: string;
  name: string;
  value: string;
  ttl: number;
}

export interface CustomDomainConfig {
  domain: string | null;
  status: CustomDomainStatus | null;
  previewId?: string;
  dnsInstructions: DnsInstruction[];
  verifiedAt: string | null;
  createdAt: string | null;
}
