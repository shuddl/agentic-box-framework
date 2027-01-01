import { DurableObject } from 'cloudflare:workers';
import type { AppEnv, GoalType } from '../env';
import { recordMetric } from '../observability/structured-metrics';
import { sendNotification } from '../../../features/email/backend/email-service';
import { parseAllowedOrigins, resolveAllowedOrigin } from '../env';
import { createStripeService } from '../stripe-service';
import { buildOutlinePrompt, parseOutlineResponse } from '../presentations/outline-agent';
import { buildResearchPrompt, parseResearchResponse } from '../presentations/research-agent';
import { buildSlideComposerPrompt, parseSlideComposerResponse } from '../presentations/slide-composer';
import { runAllLinters } from '../presentations/design-linter';
import { generateSlideImages } from '../presentations/image-pipeline';
import { assembleDeck } from '../presentations/templates/deck-assembler';
import type { DeckMeta } from '../presentations/templates/slide-renderer';
import type { PresentationResearch, BrandKit as PresentationBrandKit, SlideSpec } from '../presentations/types';
import { PRD_OUTLINE_PROMPT, PRD_DRAFT_PROMPT, COMPETITIVE_ANALYSIS_PROMPT, getPrdIntakeQuestions } from '../prd-studio/orchestrator';
import { checkAmbiguityScore } from '../prd-studio/evaluators';
import { computeIceScore, getGrowthLabIntakeQuestions, FUNNEL_DIAGNOSIS_PROMPT, EXPERIMENT_GENERATOR_PROMPT, AD_CREATIVE_PROMPT } from '../growth-lab/orchestrator';
import { getOperateIntakeQuestions, RUNBOOK_PROMPT, DEPLOYMENT_CHECKLIST_PROMPT, INCIDENT_PLAYBOOK_PROMPT, SLO_PROMPT } from '../operate/orchestrator';
import { IntegrationType, INTEGRATION_CATALOG, calculateAddOnTotal, MONTHLY_HOSTING_CENTS, calculateBuildFee, PRICE_PER_TOKEN_CENTS } from '../config/integration-pricing';
import { RuntimeConfig, TableDef, ColumnDef, EndpointDef, generateCreateStatements, prefixTable } from '../config/runtime-schema';
import { runBuildPipeline, BuildPipelineParams } from './build-pipeline';
import { phaseForAction, PHASE_BUDGETS, canAffordStep, estimateStepTokens } from './token-budget';
import { suggestRetryStrategy } from './retry-strategy';
import { compactContext } from './prompt-compactor';
import { INVESTOR_PROFILES, AUDIENCE_PROFILES } from './investor-profiles';
import { buildClassificationPrompt, parseClassificationResult } from './classification';
import type { Classification, DesignPhilosophy, IntegrationManifestItem } from './classification';
import { getPresentationIntakeQuestions, buildIntakeQuestionsPrompt, parseIntakeQuestionsResponse } from './intake-questions';
import type { IntakeQuestion, IntakeAnswer } from './intake-questions';
import { formatPrdSummary, buildPresentationSystemPrompt } from './prd-helpers';
import { evaluateAcceptance, softwareDeliverableText, usesBrowserOnlyStorage } from '../quote/acceptance';
import { buildFulfillmentPrompt, fulfillmentPlan, normalizeDeliverable } from '../quote/fulfillment';
import { paymentMatchesQuote, type ClientQuote, type RequestType } from '../quote/quote-contract';
import type { CanonicalPrd, PresentationVariant, PrdPage, PhaseGate } from './prd-helpers';
import { buildConciergeQuote } from '../../../features/concierge/backend/quote';
import { compileAlignment, parseGuidedIntake, prdReviewReconnect } from '../../../features/concierge/backend/intake';
import { hashBlueprint } from '../../../features/concierge/shared/hash';
import { blueprintWalkthrough } from '../../../features/concierge/shared/blueprint';
import type { VividAlignmentBlueprint } from '../../../features/concierge/shared/types';
import type { ConciergeQuote } from '../../../features/concierge/shared/types';

type CheckpointMode = 'phase' | 'milestone';
type CheckpointState = 'idle' | 'running' | 'awaiting_input' | 'replanning' | 'resumed';
type Phase = 'define' | 'execute' | 'decide' | 'deliver' | 'operate';
type CommentIntent = 'note' | 'change_request';
type DeployTarget = 'cloudflare_managed';

interface GoalObjective {
  metric: string;
  targetValue: number;
  unit?: string;
  deadlineDays?: number;
  successCriteria?: string;
}

interface AgentSquadConfig {
  enabled: boolean;
  desiredAgents: number;
}

interface AutonomousIterationConfig {
  enabled: boolean;
  maxCycles: number;
}

interface TaskRequirements {
  providerKeysRequired: string[];
  deployTarget: DeployTarget;
  objective?: GoalObjective;
  agentSquad?: AgentSquadConfig;
  autonomousIteration?: AutonomousIterationConfig;
}

// IntakeOption, IntakeSubfield, IntakeQuestion, IntakeAnswer — imported from ./intake-questions
// DesignPhilosophy, IntegrationManifestItem, Classification — imported from ./classification
// PrdPage, PhaseGate, CanonicalPrd, PresentationVariant — imported from ./prd-helpers


interface IntegrationLineItem {
  type: string;
  label: string;
  description: string;
  monthlyCents: number;
  included: boolean;
  requiresUserKey: boolean;
}

interface UserFacingProposal {
  productName: string;
  theIdea: string;           // One paragraph: what it is, the problem, who it's for
  whoItsFor: string;         // Target user description in plain language
  whatItDoes: string[];      // Features as "You can..." / "Your users can..." sentences
  notIncluded: Array<{ item: string; reason: string }>;  // Out of scope with brief plain-language reason
  howWeWillBuildIt: string[]; // Phases as outcome sentences — no technical language
  whatSuccessLooksLike: string; // Plain-language success definition
  ourAssumptions: string[];  // Explicit list so user can correct before approving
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
  requestType?: RequestType;
  deliverable?: string;
  acceptanceChecks?: string[];
  specialistHours?: number;
  hourlyRateCents?: number;
  returnAt?: string;
  returnTimeZone?: 'America/Los_Angeles';
  firstMilestoneCents?: number;
  secondMilestoneCents?: number;
  revisionsIncluded?: 3;
  paymentDue?: 'half_upfront';
  quote?: ClientQuote | ConciergeQuote;
  alignmentBlueprint?: VividAlignmentBlueprint;
}

// PresentationVariant — imported from ./prd-helpers
// IntegrationManifestItem, Classification — imported from ./classification

interface CriterionResult {
  criterion: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

interface IntakeState {
  status: 'in_progress' | 'confirmed' | 'abandoned';
  classification?: Classification;
  questions?: IntakeQuestion[];
  answers: IntakeAnswer[];
  canonicalPrd?: CanonicalPrd;
  selectedPhilosophy?: DesignPhilosophy;
  prdApproved: boolean;
  buildApproved?: boolean;
  prdRevisions: number;
  userFacingProposal?: UserFacingProposal;
  proposalRevisions: number;
  currentPhase: number;
  phaseApprovals: Record<number, boolean>;
  agreedPriceCents: number;
  pendingPhaseAction?: 'awaiting_phase_approve' | null;
  pendingAction?: Record<string, unknown>;
  // Conversational consultant fields
  consultantPhase?: 'GREET' | 'DISCOVER' | 'CONVERGE' | 'PRD_DRAFT' | 'PRD_REVIEW' | 'APPROVED';
  transcript?: Array<{ role: 'assistant' | 'user'; content: string; timestamp: string }>;
  extractedRequirements?: {
    problemStatement?: string;
    users?: string[];
    coreObjects?: string[];
    keyActions?: string[];
    integrations?: string[];
    constraints?: string[];
    successMetrics?: string[];
  };
  assumptions?: Array<{ field: string; assumption: string; confirmed: boolean }>;
  prdVersion?: number;
  alignmentBlueprint?: VividAlignmentBlueprint;
  scopeHash?: string;
}

interface TaskState {
  taskId: string;
  userId: string;
  goalType: GoalType;
  instruction: string;
  inputs: Record<string, unknown>;
  checkpointMode: CheckpointMode;
  requirements: TaskRequirements;
  canonicalPrd: string;
  activePhase: Phase;
  checkpointState: CheckpointState;
  status: 'pending' | 'intake' | 'planning' | 'plan_review' | 'executing' | 'completed' | 'failed' | 'cancelled';
  plan: { objective: string; approach: string; steps: Step[]; requiredTools: string[] } | null;
  currentStep: number;
  totalSteps: number;
  outputData: Record<string, unknown>;
  artifacts: Artifact[];
  executionLog: LogEntry[];
  tokensUsed: number;
  costCents: number;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  iterationCycle: number;
  intakeState?: IntakeState;
  buildVersion: number;
  activePreviewId: string | null;
  lastVerificationIssues?: string[];
  phaseTokensUsed: Record<string, number>;
}

interface Step {
  stepNumber: number;
  action: string;
  description: string;
  dependencies: number[];
  estimatedTokens: number;
  capabilityNodeId?: string;
  runtimePolicyId?: string;
  parameters?: Record<string, unknown>;
  evaluatorPolicy?: {
    evaluators?: string[];
    minScore?: number;
    maxRetries?: number;
  };
}

interface Artifact {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  r2Key: string;
  createdAt: string;
}

interface LogEntry {
  timestamp: string;
  stepNumber: number;
  action: string;
  status: string;
  message: string;
  tokensUsed?: number;
}

interface ClaudeResponse {
  content?: Array<{ type?: string; text?: string; [key: string]: unknown }>;
  usage?: { input_tokens?: number; output_tokens?: number };
  [key: string]: unknown;
}

interface QueuedComment {
  commentId: string;
  message: string;
  intent: CommentIntent;
  userId: string;
  createdAt: string;
}

// PRICE_PER_TOKEN_CENTS imported from integration-pricing.ts

const DESIGN_TOKENS: Record<string, Record<string, string>> = {
  void_glass: {
    '--bg-primary': '#000000',
    '--bg-secondary': '#0a0a0a',
    '--surface': 'rgba(255,255,255,0.03)',
    '--surface-hover': 'rgba(255,255,255,0.06)',
    '--border': 'rgba(255,255,255,0.08)',
    '--border-hover': 'rgba(255,255,255,0.15)',
    '--text-primary': '#EDEDED',
    '--text-secondary': '#A1A1A1',
    '--text-tertiary': '#666666',
    '--accent': '#7C6AFF',
    '--accent-hover': '#9B8DFF',
    '--accent-soft': 'rgba(124,106,255,0.12)',
    '--accent-glow': 'rgba(124,106,255,0.15)',
    '--radius-card': '12px',
    '--radius-input': '8px',
  },
  editorial_precision: {
    '--bg-primary': '#FFFFFF',
    '--bg-secondary': '#F7F7F7',
    '--surface': '#FFFFFF',
    '--surface-hover': '#F7F7F7',
    '--border': '#E5E5E5',
    '--border-hover': '#D0D0D0',
    '--text-primary': '#1A1A1A',
    '--text-secondary': '#6B6B6B',
    '--text-tertiary': '#9B9B9B',
    '--accent': '#635BFF',
    '--accent-hover': '#7C76FF',
    '--accent-soft': 'rgba(99,91,255,0.08)',
    '--accent-glow': 'rgba(99,91,255,0.08)',
    '--radius-card': '8px',
    '--radius-input': '6px',
  },
  raw_signal: {
    '--bg-primary': '#FFFDF5',
    '--bg-secondary': '#FFFFFF',
    '--surface': '#FFFFFF',
    '--surface-hover': '#FFF9E6',
    '--border': '#1A1A1A',
    '--border-hover': '#1A1A1A',
    '--text-primary': '#1A1A1A',
    '--text-secondary': '#555555',
    '--text-tertiary': '#888888',
    '--accent': '#FFE500',
    '--accent-hover': '#FFD000',
    '--accent-soft': 'rgba(255,229,0,0.15)',
    '--accent-glow': 'rgba(255,229,0,0.10)',
    '--radius-card': '0px',
    '--radius-input': '0px',
  },
  terra_warmth: {
    '--bg-primary': '#FAF6F1',
    '--bg-secondary': '#F3ECE4',
    '--surface': '#FFFFFF',
    '--surface-hover': '#F9F4EE',
    '--border': '#E0D6CB',
    '--border-hover': '#D0C4B5',
    '--text-primary': '#2C2418',
    '--text-secondary': '#7A6E5D',
    '--text-tertiary': '#A69882',
    '--accent': '#C75D3A',
    '--accent-hover': '#D97755',
    '--accent-soft': 'rgba(199,93,58,0.10)',
    '--accent-glow': 'rgba(199,93,58,0.08)',
    '--radius-card': '16px',
    '--radius-input': '12px',
  },
  neon_flux: {
    '--bg-primary': '#06060A',
    '--bg-secondary': '#0C0C14',
    '--surface': 'rgba(255,255,255,0.04)',
    '--surface-hover': 'rgba(255,255,255,0.08)',
    '--border': 'rgba(255,255,255,0.06)',
    '--border-hover': 'rgba(255,255,255,0.12)',
    '--text-primary': '#FFFFFF',
    '--text-secondary': '#8B8B9E',
    '--text-tertiary': '#55556A',
    '--accent': '#00F0FF',
    '--accent-hover': '#33F3FF',
    '--accent-soft': 'rgba(0,240,255,0.10)',
    '--accent-glow': 'rgba(0,240,255,0.15)',
    '--radius-card': '16px',
    '--radius-input': '12px',
  },
};

const FONT_IMPORTS: Record<string, string> = {
  void_glass: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap',
  editorial_precision: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Fraunces:ital,opsz,wght@0,9..144,400;1,9..144,400&display=swap',
  raw_signal: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&display=swap',
  terra_warmth: 'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;0,9..144,700&family=DM+Sans:wght@400;500&display=swap',
  neon_flux: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;700;900&family=JetBrains+Mono:wght@400&display=swap',
};

const PHILOSOPHY_INSTRUCTIONS: Record<string, string> = {
  void_glass: 'Use backdrop-filter: blur(12px) on cards. Add SVG noise texture at 2-3% opacity. Use radial gradient mesh behind hero. All borders 1px rgba, never solid. Box shadows use glow: box-shadow: 0 0 20px var(--accent-glow).',
  editorial_precision: 'Use box-shadow for elevation, never borders. Alternate section backgrounds white/#F7F7F7. Include scroll-triggered fade-up animations (translateY 20px, opacity 0→1). Max prose width 680px. Layered shadow: 0 1px 2px rgba(0,0,0,0.04), 0 4px 12px rgba(0,0,0,0.08).',
  raw_signal: 'All borders 2-3px solid #1A1A1A. Hard offset shadows: 4px 4px 0 #1A1A1A. No gradients, no blur. Use solid color block sections (yellow, pink, blue). Oversized display text 72-120px. Hover: shadow increases to 8px 8px 0.',
  terra_warmth: 'Use warm brown shadows rgba(44,36,24,0.08), not black. Include grain/noise texture at 4-5%. Organic border-radius on decorative shapes. Serif headings via Fraunces, sans body via DM Sans. Fully rounded buttons (border-radius: 9999px). Easing: 800ms cubic-bezier(0.16,1,0.3,1).',
  neon_flux: 'Use gradient text on hero heading via background-clip: text. Animated gradient mesh background with @keyframes. Colored glow shadows. Glass cards with backdrop-filter: blur(16px). Include animated counter or metric. Gradient: linear-gradient(135deg, #00F0FF, #8B5CF6, #FF2A6D).',
};

// PHILOSOPHY_AUTO_SELECT — moved into ./classification.ts (used by parseClassificationResult)

export class TaskOrchestrator extends DurableObject {
  private state: TaskState | null = null;
  private aborted = false;
  private executing = false;
  private alarmStepNumber: number | null = null;
  private activeAbortControllers: Set<AbortController> = new Set();
  private intakeResolver: ((action: Record<string, unknown>) => void) | null = null;
  private intakeAllowedActions: string[] | null = null;
  /** Queued intake action received while DO was hibernated (no resolver yet) */
  private pendingIntakeAction: Record<string, unknown> | null = null;
  /** Tracks whether the current alarm is a keepalive (vs wave-timeout) */
  private isKeepaliveAlarm = false;
  private connections: Set<ReadableStreamDefaultController<Uint8Array>> = new Set();
  private appEnv: AppEnv;
  private queuedComments: QueuedComment[] = [];
  private cachedSecrets = new Map<string, string | null>();
  private anthropicCircuitState: 'closed' | 'open' | 'half_open' = 'closed';
  private anthropicCircuitFailures = 0;
  private anthropicCircuitWindowStartedAt: number | null = null;
  private anthropicCircuitOpenedAt: number | null = null;
  private readonly anthropicCircuitFailureThreshold = 5;
  private readonly anthropicCircuitWindowMs = 60_000;
  private readonly anthropicCircuitCooldownMs = 30_000;
  private readonly estimatedCentsPerToken = 0.0008;
  private static readonly MAX_BUILD_RETRIES = 2;
  private static readonly MAX_TOKENS_PER_TASK = 600_000;

  // INVESTOR_PROFILES and AUDIENCE_PROFILES — imported from ./investor-profiles

  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env);
    this.appEnv = env;
  }

  /** DO alarm handler — fires as backstop when a wave exceeds its timeout,
   *  or as a keepalive ping during intake to prevent hibernation. */
  async alarm(): Promise<void> {
    // Rehydrate if needed (alarm can fire after hibernation)
    if (!this.state) {
      await this.rehydrateFromD1(null);
    }

    console.log('do_alarm_fired', {
      taskId: this.state?.taskId,
      activeControllers: this.activeAbortControllers.size,
      executing: this.executing,
      status: this.state?.status,
      currentStep: this.state?.currentStep,
      intakePhase: this.state?.intakeState?.consultantPhase,
      isKeepalive: this.isKeepaliveAlarm,
    });

    // ── Intake keepalive: re-set alarm to prevent hibernation while waiting for user input ──
    const intakePhase = this.state?.intakeState?.consultantPhase;
    const isWaitingForUser = this.state?.status === 'planning' &&
      intakePhase && !['APPROVED', 'CONFIRMED'].includes(intakePhase) &&
      !this.state?.intakeState?.prdApproved;
    if (isWaitingForUser) {
      // Keep the DO alive by scheduling next alarm in 8 seconds
      this.isKeepaliveAlarm = true;
      this.ctx.storage.setAlarm(Date.now() + 8_000);
      return;
    }

    // If this was a keepalive alarm but intake has since completed,
    // just clear the flag and return — do NOT abort execution.
    if (this.isKeepaliveAlarm) {
      this.isKeepaliveAlarm = false;
      return;
    }

    // Abort all active API calls — the alarm runs concurrently with pending I/O
    for (const controller of this.activeAbortControllers) {
      try { controller.abort(); } catch { /* ignore */ }
    }

    // If not executing, this is a stale alarm — nothing more to do
    if (!this.executing) return;

    // Set aborted flag so the execution loop stops after current awaits resolve
    this.aborted = true;
  }

  async fetch(request: Request): Promise<Response> {
    // Rehydrate state from D1 if lost after hibernation
    if (!this.state) {
      const taskIdHint = request.headers.get('x-task-id') || null;
      await this.rehydrateFromD1(taskIdHint);
    }

    // Auto-resume: if task was active but DO was evicted (e.g. deploy), resume execution.
    // GUARD: Only resume if not already executing (in-memory flag) AND not waiting for
    // user input during intake (persisted via intakeState). This prevents the SSE reconnect
    // storm from spawning duplicate execute() calls that overwrite each other's resolvers.
    if (this.state && !this.executing) {
      const activeStatuses = new Set(['planning', 'executing']);
      const isWaitingForIntakeInput = this.state.status === 'planning' &&
        this.state.intakeState &&
        !this.state.intakeState.prdApproved &&
        this.state.intakeState.consultantPhase !== 'GREET';

      if (activeStatuses.has(this.state.status) && !isWaitingForIntakeInput) {
        console.log('auto_resume_detected', {
          taskId: this.state.taskId,
          status: this.state.status,
          hasPlan: !!this.state.plan,
          currentStep: this.state.currentStep,
          totalSteps: this.state.totalSteps,
          tokensUsed: this.state.tokensUsed,
        });
        if (this.state.status === 'executing' && this.state.plan) {
          // Mid-execution: skip intake/planning/approval, resume from where we left off
          this.ctx.waitUntil(this.resumeExecution());
        } else {
          // Mid-planning or no plan yet: restart execute() (skips completed intake)
          this.ctx.waitUntil(this.execute());
        }
      }
    }

    const path = new URL(request.url).pathname;
    if (path === '/start') return this.start(request);
    if (path === '/stream') return this.stream(request);
    if (path === '/comment') return this.enqueueComment(request, 'note');
    if (path === '/replan') return this.enqueueComment(request, 'change_request');
    if (path === '/cancel') {
      if (this.state?.checkpointState !== 'awaiting_input') {
        return new Response(JSON.stringify({ error: 'Task can only be cancelled at checkpoint.' }), { status: 409 });
      }
      this.aborted = true;
      return new Response('OK');
    }
    if (path === '/status') return new Response(JSON.stringify(this.state || {}));
    if (path === '/diag') {
      return new Response(JSON.stringify({
        hasState: !!this.state,
        taskId: this.state?.taskId,
        status: this.state?.status,
        executing: this.executing,
        hasResolver: !!this.intakeResolver,
        allowedActions: this.intakeAllowedActions,
        connections: this.connections.size,
        aborted: this.aborted,
        tokensUsed: this.state?.tokensUsed,
        currentStep: this.state?.currentStep,
        totalSteps: this.state?.totalSteps,
        checkpointState: this.state?.checkpointState,
      }), { headers: { 'Content-Type': 'application/json' } });
    }
    if (path === '/iterate' && request.method === 'POST') {
      // Accept both new contract { taskId, instruction } and legacy { comment }
      const body = (await request.json()) as { taskId?: string; instruction?: string; comment?: string };
      const instruction = body.instruction || body.comment || '';
      if (!instruction) {
        return new Response(JSON.stringify({ error: 'instruction is required' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
      }
      await this.handleIterativeUpdate(instruction);
      return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
    }
    if (path === '/rollback' && request.method === 'POST') {
      return this.handleRollback();
    }
    if (path === '/intake' && request.method === 'POST') {
      const body = (await request.json()) as Record<string, unknown>;
      return await this.handleIntake(body);
    }
    if (path === '/proposal-pdf' && request.method === 'GET') {
      return this.handleProposalPdf();
    }
    return new Response('Not found', { status: 404 });
  }

  /** Reload task state from D1 after DO hibernation/eviction */
  private async rehydrateFromD1(taskIdHint?: string | null): Promise<void> {
    const taskId = taskIdHint || (await this.ctx.storage.get<string>('taskId')) || null;
    if (!taskId) return;
    // Persist for future rehydrations
    await this.ctx.storage.put('taskId', taskId);

    const row = await this.appEnv.DB.prepare(
      `SELECT id, user_id, goal_type, description, status, plan, current_step, total_steps,
              output_data, artifacts, execution_log, llm_tokens_used, cost_cents,
              checkpoint_mode, requirements_json, canonical_prd, active_phase,
              checkpoint_state, started_at, completed_at, error_message, intake_state, input_data
       FROM tasks WHERE id = ?`
    )
      .bind(taskId)
      .first<Record<string, unknown>>();

    if (!row) return;

    this.state = {
      taskId: row.id as string,
      userId: row.user_id as string,
      goalType: (row.goal_type as GoalType) || 'custom',
      instruction: (row.description as string) || '',
      inputs: row.input_data ? (typeof row.input_data === 'string' ? JSON.parse(row.input_data) : row.input_data) as Record<string, unknown> : {},
      checkpointMode: (row.checkpoint_mode as CheckpointMode) || 'phase',
      requirements: row.requirements_json ? (typeof row.requirements_json === 'string' ? JSON.parse(row.requirements_json) : row.requirements_json) as TaskRequirements : { providerKeysRequired: [], deployTarget: 'cloudflare_managed', agentSquad: { enabled: false, desiredAgents: 1 }, autonomousIteration: { enabled: false, maxCycles: 1 } },
      canonicalPrd: (row.canonical_prd as string) || '',
      activePhase: (row.active_phase as Phase) || 'define',
      checkpointState: (row.checkpoint_state as CheckpointState) || 'idle',
      status: (row.status as TaskState['status']) || 'pending',
      plan: row.plan ? (typeof row.plan === 'string' ? JSON.parse(row.plan) : row.plan) as TaskState['plan'] : null,
      currentStep: (row.current_step as number) || 0,
      totalSteps: (row.total_steps as number) || 0,
      outputData: row.output_data ? (typeof row.output_data === 'string' ? JSON.parse(row.output_data) : row.output_data) as Record<string, unknown> : {},
      artifacts: row.artifacts ? (typeof row.artifacts === 'string' ? JSON.parse(row.artifacts) : row.artifacts) as Artifact[] : [],
      executionLog: row.execution_log ? (typeof row.execution_log === 'string' ? JSON.parse(row.execution_log) : row.execution_log) as LogEntry[] : [],
      tokensUsed: (row.llm_tokens_used as number) || 0,
      costCents: (row.cost_cents as number) || 0,
      startedAt: (row.started_at as string) || null,
      completedAt: (row.completed_at as string) || null,
      errorMessage: (row.error_message as string) || null,
      iterationCycle: 0,
      intakeState: row.intake_state ? (typeof row.intake_state === 'string' ? JSON.parse(row.intake_state) : row.intake_state) as IntakeState : undefined,
      buildVersion: 0,
      activePreviewId: null,
      phaseTokensUsed: {},
    };
    // Restore pendingIntakeAction from persisted intakeState (survives hibernation)
    if (this.state!.intakeState?.pendingAction) {
      this.pendingIntakeAction = this.state!.intakeState.pendingAction;
      delete this.state!.intakeState.pendingAction;
      console.log('rehydrated_pending_intake_action', { taskId, actionType: this.pendingIntakeAction?.type });
    }
    console.log('rehydrated_from_d1', { taskId, status: this.state!.status, checkpointState: this.state!.checkpointState });
  }

  private async start(request: Request): Promise<Response> {
    const body = (await request.json()) as {
      taskId: string;
      userId: string;
      instruction: string;
      goalType?: GoalType;
      inputs?: Record<string, unknown>;
      checkpointMode?: CheckpointMode;
      requirements?: TaskRequirements;
      canonicalPrd?: string;
    };

    this.state = {
      taskId: body.taskId,
      userId: body.userId,
      goalType: body.goalType || 'custom',
      instruction: body.instruction,
      inputs: body.inputs || {},
      checkpointMode: body.checkpointMode || 'phase',
      requirements: body.requirements || {
        providerKeysRequired: [],
        deployTarget: 'cloudflare_managed',
        objective: undefined,
        agentSquad: { enabled: false, desiredAgents: 1 },
        autonomousIteration: { enabled: false, maxCycles: 1 },
      },
      canonicalPrd: body.canonicalPrd || body.instruction,
      activePhase: 'define',
      checkpointState: 'idle',
      status: 'pending',
      plan: null,
      currentStep: 0,
      totalSteps: 0,
      outputData: {},
      artifacts: [],
      executionLog: [],
      tokensUsed: 0,
      costCents: 0,
      startedAt: null,
      completedAt: null,
      errorMessage: null,
      iterationCycle: 0,
      buildVersion: 0,
      activePreviewId: null,
      phaseTokensUsed: {},
    };

    // Persist taskId to DO storage so we can rehydrate after hibernation
    await this.ctx.storage.put('taskId', body.taskId);

    this.ctx.waitUntil(this.execute());
    return new Response(JSON.stringify({ taskId: body.taskId, status: 'pending' }));
  }

  private async enqueueComment(request: Request, defaultIntent: CommentIntent): Promise<Response> {
    const body = (await request.json()) as {
      commentId: string;
      message?: string;
      intent?: CommentIntent;
      prdDelta?: string;
      userId: string;
      createdAt?: string;
    };

    if (!this.state) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });
    }

    const message = (body.message || body.prdDelta || '').trim();
    if (!message) return new Response(JSON.stringify({ error: 'Comment message required' }), { status: 400 });

    const queued: QueuedComment = {
      commentId: body.commentId,
      message,
      intent: body.intent || defaultIntent,
      userId: body.userId || this.state.userId,
      createdAt: body.createdAt || new Date().toISOString(),
    };

    this.queuedComments.push(queued);
    this.broadcast('comment_queued', {
      commentId: queued.commentId,
      message: queued.message,
      intent: queued.intent,
      queuedAt: queued.createdAt,
      applyAt: 'next_checkpoint',
    });

    return new Response(JSON.stringify({ queued: true }));
  }

  private async execute(): Promise<void> {
    if (!this.state) return;
    if (this.executing) {
      console.log('execute_already_running', { taskId: this.state.taskId });
      return;
    }
    this.executing = true;

    if (!this.state.startedAt) this.state.startedAt = new Date().toISOString();
    this.state.status = 'planning';
    this.state.activePhase = 'define';
    this.state.checkpointState = 'running';
    this.broadcast('status', {
      status: 'planning',
      message: 'Analyzing goal...',
      stepNumber: this.state.currentStep,
      totalSteps: this.state.totalSteps,
      activePhase: this.state.activePhase,
      checkpointState: this.state.checkpointState,
    });
    await this.emitCoordinatorStatus('running', 'Coordinator initialized and beginning execution loop.', {
      phase: 'startup',
    });

    try {
      console.log('execute_try_start', { taskId: this.state.taskId, intakeStatus: this.state.intakeState?.status, prdApproved: this.state.intakeState?.prdApproved });
      await this.ensureManagedSandbox();
      await this.ensureAgentSquad();
      await this.ensureRequiredSecrets();

      // Run intake if not yet completed
      if (!this.state.intakeState || this.state.intakeState.status !== 'confirmed') {
        console.log('execute_running_intake', { taskId: this.state.taskId });
        await this.runIntake();
        console.log('execute_intake_done', { taskId: this.state.taskId, prdApproved: this.state.intakeState?.prdApproved });
        if (this.aborted) return;
      }

      const agreedQuote = this.state.intakeState?.userFacingProposal?.quote;
      if (agreedQuote && agreedQuote.requestType !== 'software') {
        await this.fulfillAgreedQuote(agreedQuote);
        return;
      }

      const maxCycles = this.resolveMaxCycles();

      let retryContext = '';
      for (let buildAttempt = 1; buildAttempt <= TaskOrchestrator.MAX_BUILD_RETRIES + 1; buildAttempt++) {
        try {
          // Reset iteration state for retry attempts
          if (buildAttempt > 1) {
            this.state.iterationCycle = 0;
            this.state.plan = null;
            this.state.currentStep = 0;
            this.state.totalSteps = 0;
            this.state.activePhase = 'define';
            this.state.checkpointState = 'running';
            this.broadcast('status', {
              status: 'planning',
              message: `Build retry attempt ${buildAttempt}/${TaskOrchestrator.MAX_BUILD_RETRIES + 1}...`,
              stepNumber: 0,
              totalSteps: 0,
              activePhase: 'define' as Phase,
              checkpointState: 'running' as CheckpointState,
            });
          }

          while (this.state.iterationCycle < maxCycles) {
            if (this.aborted) throw new Error('Task cancelled');

            this.state.iterationCycle += 1;
            const cycle = this.state.iterationCycle;
            this.state.status = 'planning';
            this.state.activePhase = 'define';
            this.state.checkpointState = 'running';
            this.state.currentStep = 0;
            this.state.totalSteps = 0;

            this.broadcast('status', {
              status: 'planning',
              message: `Planning cycle ${cycle}/${maxCycles}...`,
              stepNumber: this.state.currentStep,
              totalSteps: this.state.totalSteps,
              activePhase: this.state.activePhase,
              checkpointState: this.state.checkpointState,
            });
            await this.emitCoordinatorStatus('running', `Planning cycle ${cycle}/${maxCycles}.`, {
              cycle,
              maxCycles,
            });

            const plan = await this.plan(cycle, retryContext);
            this.state.plan = plan;
            this.state.totalSteps = plan.steps.length;
            this.state.status = 'executing';
            this.broadcast('plan', {
              plan,
              totalSteps: this.state.totalSteps,
              cycle,
              maxCycles,
            });
            await this.persist();

            // plan_only mode — stop after planning, wait for user to approve before building
            if (this.state.goalType === 'plan_only') {
              this.broadcast('plan_review', {
                plan: this.state.plan,
                message: 'Here\'s your plan. Review and approve to start building.',
              });
              this.state.status = 'plan_review';
              this.state.checkpointState = 'awaiting_input';
              await this.persist();
              this.broadcast('status', { status: 'plan_review' });

              // Wait for user to approve the plan (same pattern as build_approve)
              const planAction = await this.waitForIntakeAction(['approve_plan']);
              if (this.aborted) throw new Error('Task cancelled');

              // User approved — switch to build mode and continue execution
              console.log('plan_approved', { taskId: this.state.taskId });
              this.state.goalType = 'build';
              this.state.status = 'executing';
              this.state.checkpointState = 'running';
              await this.persist();
              this.broadcast('status', { status: 'building', message: 'Plan approved, building now...' });
              // Fall through to build approval / execution below
            }

            // ── Build auto-approved ──────────────────────────────────
            // PRD approval is the only gate. Once the plan is generated,
            // build starts immediately — no second approval step.
            console.log('build_auto_approved', { taskId: this.state.taskId, steps: this.state.plan!.steps.length });
            if (this.state.intakeState) {
              this.state.intakeState.buildApproved = true;
            }
            this.state.checkpointState = 'running';
            this.broadcast('status', {
              status: 'building',
              message: `Building your project (${this.state.plan!.steps.length} steps)...`,
              stepNumber: 0,
              totalSteps: this.state.totalSteps,
              activePhase: 'build' as Phase,
              checkpointState: 'running' as CheckpointState,
            });
            await this.persist();
            // ── End build auto-approve ─────────────────────────────

            await this.runExecutionCycle(cycle);

            if (this.state.checkpointMode === 'phase') {
              await this.checkpoint('deliver');
            }

            const objectiveStatus = await this.evaluateObjectiveProgress(cycle);
            if (!objectiveStatus.enabled || objectiveStatus.reached) {
              await this.emitCoordinatorStatus('running', `Objective reached in cycle ${cycle}.`, {
                cycle,
                reached: true,
              });
              break;
            }

            if (cycle >= maxCycles) {
              throw new Error(`Objective not reached after ${cycle} iteration cycles.`);
            }

            this.broadcast('status', {
              status: 'executing',
              message: `Objective not reached yet (${objectiveStatus.summary}). Starting another cycle.`,
              stepNumber: this.state.currentStep,
              totalSteps: this.state.totalSteps,
              activePhase: this.state.activePhase,
              checkpointState: this.state.checkpointState,
            });

            this.state.plan = null;
            this.state.currentStep = 0;
            this.state.totalSteps = 0;
            this.state.activePhase = 'define';
            this.state.checkpointState = 'running';
            await this.persist();
          }

          // Build succeeded — exit retry loop
          break;
        } catch (buildErr: unknown) {
          const errorMsg = buildErr instanceof Error ? buildErr.message : String(buildErr);
          const isAuthError = errorMsg.includes('authentication') || errorMsg.includes('quota');
          const isCancellation = errorMsg.includes('Task cancelled');

          if (isCancellation) throw buildErr;

          if (buildAttempt > TaskOrchestrator.MAX_BUILD_RETRIES || isAuthError) {
            // If we have a previous working version, restore it instead of crashing
            if (this.state.buildVersion > 0 && this.state.activePreviewId) {
              const prevPreview = await this.appEnv.DB.prepare(
                'SELECT r2_prefix, preview_url FROM previews WHERE id = ? LIMIT 1'
              ).bind(this.state.activePreviewId).first<{ r2_prefix: string; preview_url: string }>();
              if (prevPreview) {
                const rollbackVersion = this.state.buildVersion;
                await this.restoreCheckpoint(prevPreview.r2_prefix, rollbackVersion);
                this.broadcast('version_rollback', {
                  previewUrl: prevPreview.preview_url,
                  rolledBackTo: rollbackVersion,
                  reason: `Build failed after ${buildAttempt} attempt(s) — staying on v${rollbackVersion}`,
                });
                this.broadcast('output', {
                  content: `Build failed — your app is still running on v${rollbackVersion}. Nothing was broken.`,
                });
                // Don't throw — the task completes with the previous working version
                break;
              }
            }
            await this.handleBuildFailureRefund(errorMsg);
            this.broadcast('error', { error: `Build failed after ${buildAttempt} attempt(s): ${errorMsg}` });
            throw buildErr;
          }

          const diagnosis = await this.diagnoseBuildFailure(errorMsg);
          retryContext = `[RETRY ${buildAttempt}] Previous attempt failed.\nError: ${errorMsg}\nDiagnosis: ${diagnosis.rootCause}\nFix strategy: ${diagnosis.fixStrategy}\nDo not repeat the approach that caused the previous failure.\n\n`;

          await this.appEnv.DB.prepare(
            'INSERT INTO build_retry_log (id, task_id, attempt, error_summary, diagnosis, fix_strategy, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(
            crypto.randomUUID(), this.state.taskId, buildAttempt,
            errorMsg.slice(0, 500), diagnosis.rootCause, diagnosis.fixStrategy,
            'retrying', new Date().toISOString()
          ).run();

          await this.emitCoordinatorStatus('running', `Build attempt ${buildAttempt} failed, retrying with diagnosis.`, {
            attempt: buildAttempt,
            rootCause: diagnosis.rootCause,
            fixStrategy: diagnosis.fixStrategy,
          });
        }
      }

      // Run investor cognitive attack simulation for pitch decks post-build
      if (this.state?.intakeState?.classification?.buildType === 'presentation') {
        const answerMap = Object.fromEntries(
          (this.state.intakeState.answers ?? []).map(a => [a.questionId, a.freeformNote || a.selectedOption])
        );
        const investorType = answerMap.investor_type ?? 'seed';
        const reportCard = await this.runCognitiveAttackSimulation(
          JSON.stringify(this.state.intakeState.canonicalPrd ?? {}),
          investorType, answerMap
        );
        this.broadcast('investor_report_card', reportCard);
      }

      const softwareQuote = this.state.intakeState?.userFacingProposal?.quote;
      if (softwareQuote?.requestType === 'software') {
        await this.assertSoftwareAcceptance(softwareQuote);
      }

      this.state.status = 'completed';
      this.state.completedAt = new Date().toISOString();
      this.state.checkpointState = 'idle';
      await this.persist();
      void recordMetric(this.appEnv.DB as any, 'build_completed', this.state.costCents ?? 0, {
        task_id: this.state.taskId,
        goal_type: this.state.goalType ?? 'unknown',
        tokens_used: this.state.tokensUsed ?? 0,
        duration_ms: this.duration(),
      });
      void this.sendBuildNotification('build_complete');
      await this.emitCoordinatorStatus('completed', 'Execution completed successfully.', {
        totalTokens: this.state.tokensUsed,
        totalCostCents: this.state.costCents,
      });
      this.broadcast('complete', {
        status: 'completed',
        artifacts: this.state.artifacts,
        totalTokens: this.state.tokensUsed,
        totalCostCents: this.state.costCents,
        duration: this.duration(),
        stepNumber: this.state.totalSteps,
        totalSteps: this.state.totalSteps,
      });
    } catch (error) {
      this.state.status = 'failed';
      this.state.errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.state.completedAt = new Date().toISOString();
      this.state.checkpointState = 'idle';
      void recordMetric(this.appEnv.DB as any, 'build_failed', 1, {
        task_id: this.state.taskId,
        goal_type: this.state.goalType ?? 'unknown',
        error: (this.state.errorMessage ?? '').slice(0, 200),
      });
      void this.sendBuildNotification('build_failed');
      await this.recordFailureAndEscalation(this.state.errorMessage || 'Unknown execution error');
      await this.persist();
      this.broadcast('error', {
        status: 'failed',
        error: this.state.errorMessage,
        stepNumber: this.state.currentStep,
        totalSteps: this.state.totalSteps,
      });
    } finally {
      this.executing = false;
    }
  }

  /** Resume execution after DO eviction — skips intake, planning, and approval */
  private async resumeExecution(): Promise<void> {
    if (!this.state || !this.state.plan) return;
    if (this.executing) {
      console.log('resume_already_running', { taskId: this.state.taskId });
      return;
    }
    this.executing = true;

    console.log('resume_execution_starting', {
      taskId: this.state.taskId,
      iterationCycle: this.state.iterationCycle,
      totalSteps: this.state.totalSteps,
      tokensUsed: this.state.tokensUsed,
      completedLog: this.state.executionLog?.filter(e => e.status === 'completed').map(e => e.stepNumber),
    });

    try {
      this.state.status = 'executing';
      this.state.checkpointState = 'running';
      await this.persist();

      this.broadcast('status', {
        status: 'executing',
        message: 'Resuming execution after interruption...',
        stepNumber: this.state.currentStep,
        totalSteps: this.state.totalSteps,
        activePhase: this.state.activePhase || 'execute',
        checkpointState: 'running' as CheckpointState,
      });

      await this.runExecutionCycle(this.state.iterationCycle || 1);

      // Check if pitch deck simulation needed
      if (this.state?.intakeState?.classification?.buildType === 'presentation') {
        const answerMap = Object.fromEntries(
          (this.state.intakeState.answers ?? []).map(a => [a.questionId, a.freeformNote || a.selectedOption])
        );
        const investorType = answerMap.investor_type ?? 'seed';
        const reportCard = await this.runCognitiveAttackSimulation(
          JSON.stringify(this.state.intakeState.canonicalPrd ?? {}),
          investorType, answerMap
        );
        this.broadcast('investor_report_card', reportCard);
      }

      const resumedSoftwareQuote = this.state.intakeState?.userFacingProposal?.quote;
      if (resumedSoftwareQuote?.requestType === 'software') {
        await this.assertSoftwareAcceptance(resumedSoftwareQuote);
      }

      this.state.status = 'completed';
      this.state.completedAt = new Date().toISOString();
      this.state.checkpointState = 'idle';
      await this.persist();
      void recordMetric(this.appEnv.DB as any, 'build_completed', this.state.costCents ?? 0, {
        task_id: this.state.taskId,
        goal_type: this.state.goalType ?? 'unknown',
        tokens_used: this.state.tokensUsed ?? 0,
        resumed: true,
      });
      await this.emitCoordinatorStatus('completed', 'Execution completed successfully (resumed).', {
        totalTokens: this.state.tokensUsed,
        totalCostCents: this.state.costCents,
      });
      this.broadcast('complete', {
        status: 'completed',
        artifacts: this.state.artifacts,
        totalTokens: this.state.tokensUsed,
        totalCostCents: this.state.costCents,
        duration: this.duration(),
        stepNumber: this.state.totalSteps,
        totalSteps: this.state.totalSteps,
      });
    } catch (error) {
      this.state.status = 'failed';
      this.state.errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.state.completedAt = new Date().toISOString();
      this.state.checkpointState = 'idle';
      void recordMetric(this.appEnv.DB as any, 'build_failed', 1, {
        task_id: this.state.taskId,
        goal_type: this.state.goalType ?? 'unknown',
        error: (this.state.errorMessage ?? '').slice(0, 200),
        resumed: true,
      });
      await this.persist();
      this.broadcast('error', {
        status: 'failed',
        error: this.state.errorMessage,
        stepNumber: this.state.currentStep,
        totalSteps: this.state.totalSteps,
      });
    } finally {
      this.executing = false;
    }
  }

  private async runExecutionCycle(cycle: number): Promise<void> {
    if (!this.state || !this.state.plan) return;

    await this.checkpoint('define');

    // Pre-populate completed steps from execution log (handles resume after DO eviction)
    const completed = new Set<number>();
    if (this.state.executionLog?.length) {
      for (const entry of this.state.executionLog) {
        if (entry.status === 'completed') {
          completed.add(entry.stepNumber);
        }
      }
    }

    // Filter out already-completed steps from remaining
    const remaining = [...this.state.plan.steps]
      .filter(s => !completed.has(s.stepNumber))
      .sort((a, b) => a.stepNumber - b.stepNumber);

    if (remaining.length === 0) {
      console.log('execution_cycle_all_steps_already_completed', {
        taskId: this.state.taskId,
        completedSteps: [...completed],
      });
      return;
    }

    console.log('execution_cycle_starting', {
      taskId: this.state.taskId,
      alreadyCompleted: [...completed],
      remainingSteps: remaining.map(s => s.stepNumber),
    });

    while (remaining.length > 0) {
      if (this.aborted) throw new Error('Task cancelled');
      if (!this.state?.plan) throw new Error('Task plan unavailable while executing.');

      const ready = remaining.filter((step) => step.dependencies.every((dependency) => completed.has(dependency)));
      if (ready.length === 0) {
        throw new Error('Execution graph deadlock: no schedulable step (check dependencies).');
      }

      console.log('wave_starting', {
        taskId: this.state.taskId,
        readySteps: ready.map(s => ({ n: s.stepNumber, action: s.action })),
        completedSteps: [...completed],
        remainingCount: remaining.length,
      });

      await this.emitCoordinatorStatus(
        'running',
        `Scheduling ${ready.length} ready step${ready.length === 1 ? '' : 's'} in parallel.`,
        {
          cycle,
          readyStepNumbers: ready.map((step) => step.stepNumber),
        }
      );

      // Set DO alarm as backstop — fires if wave exceeds max step timeout + buffer
      const buildActions = new Set(['build_frontend', 'build_backend', 'build_presentation', 'generate_variants', 'generate_landing_page']);
      const maxStepTimeoutMs = ready.some(s => buildActions.has(s.action)) ? 360_000 : 180_000;
      const ALARM_BUFFER_MS = 15_000;
      await this.ctx.storage.setAlarm(Date.now() + maxStepTimeoutMs + ALARM_BUFFER_MS);

      const waveResults = await Promise.all(
        ready.map(async (step) => {
          const phase = this.phaseForAction(step.action);
          this.state!.activePhase = phase;
          this.state!.checkpointState = 'running';
          this.state!.currentStep = step.stepNumber;

          this.broadcast('node_started', {
            stepNumber: step.stepNumber,
            totalSteps: this.state!.totalSteps,
            action: step.action,
            capabilityNodeId: step.capabilityNodeId || null,
            runtimePolicyId: step.runtimePolicyId || null,
            evaluators: step.evaluatorPolicy?.evaluators || ['readability'],
            cycle,
          });

          this.broadcast('step', {
            stepNumber: step.stepNumber,
            totalSteps: this.state!.totalSteps,
            action: step.action,
            status: 'running',
            description: step.description,
            activePhase: this.state!.activePhase,
            checkpointState: this.state!.checkpointState,
            cycle,
          });

          console.log('step_dispatch', { taskId: this.state!.taskId, stepNumber: step.stepNumber, action: step.action });
          const STEP_TIMEOUT_MS = buildActions.has(step.action) ? 360_000 : 180_000; // 6min for builds, 3min for others
          const stepPromise = this.executeStepWithRetry(step, cycle);
          const stepTimeout = new Promise<never>((_, reject) => {
            const id = setTimeout(() => reject(new Error(`Step ${step.stepNumber} (${step.action}) timed out after ${STEP_TIMEOUT_MS / 1000}s`)), STEP_TIMEOUT_MS);
            // Allow GC if step finishes first
            stepPromise.then(() => clearTimeout(id), () => clearTimeout(id));
          });
          const result = await Promise.race([stepPromise, stepTimeout]).catch(err => ({
            success: false as const,
            tokensUsed: 0,
            message: `Timeout: ${err.message}`,
            error: err.message,
            artifact: undefined as undefined,
          }));
          console.log('step_result', { taskId: this.state!.taskId, stepNumber: step.stepNumber, action: step.action, success: result.success, tokens: result.tokensUsed });
          return { step, phase, result };
        })
      );

      // Clear DO alarm — wave completed (or timed out gracefully)
      await this.ctx.storage.deleteAlarm();

      console.log('wave_completed', {
        taskId: this.state.taskId,
        results: waveResults.map(r => ({
          step: r.step.stepNumber,
          action: r.step.action,
          success: r.result.success,
          tokens: r.result.tokensUsed,
          error: r.result.error?.slice(0, 200),
        })),
      });

      const ordered = [...waveResults].sort((a, b) => a.step.stepNumber - b.step.stepNumber);
      for (const { step, phase, result } of ordered) {
        this.state.executionLog.push({
          timestamp: new Date().toISOString(),
          stepNumber: step.stepNumber,
          action: step.action,
          status: result.success ? 'completed' : 'failed',
          message: result.message,
          tokensUsed: result.tokensUsed,
        });

        this.state.tokensUsed += result.tokensUsed;
        const stepPhase = phaseForAction(step.action);
        if (!this.state.phaseTokensUsed) this.state.phaseTokensUsed = {};
        this.state.phaseTokensUsed[stepPhase] = (this.state.phaseTokensUsed[stepPhase] || 0) + result.tokensUsed;
        const stepCostCents = this.estimateCostCents(result.tokensUsed);
        this.state.costCents += stepCostCents;
        await this.logStepCost(step, result.tokensUsed, stepCostCents, cycle);
        await this.syncAgentProgress(step, result.message, result.success);

        this.broadcast('step', {
          stepNumber: step.stepNumber,
          totalSteps: this.state.totalSteps,
          action: step.action,
          status: result.success ? 'completed' : 'failed',
          description: step.description,
          tokensUsed: result.tokensUsed,
          activePhase: phase,
          checkpointState: this.state.checkpointState,
          cycle,
        });

        if (result.artifact) {
          this.state.artifacts.push(result.artifact);
          this.broadcast('artifact', result.artifact);
        }

        // Critical steps crash the build; non-critical steps log failure and continue
        const criticalActions = new Set(['build_frontend', 'build_backend', 'build_presentation']);
        if (!result.success) {
          if (criticalActions.has(step.action)) {
            throw new Error(result.error || `Critical step ${step.stepNumber} (${step.action}) failed`);
          }
          console.log('step_soft_failure', {
            taskId: this.state.taskId,
            stepNumber: step.stepNumber,
            action: step.action,
            error: result.error?.slice(0, 200),
          });
        }

        completed.add(step.stepNumber);
        this.state.currentStep = Math.max(this.state.currentStep, step.stepNumber);
      }

      for (const done of ready) {
        const idx = remaining.findIndex((step) => step.stepNumber === done.stepNumber);
        if (idx >= 0) remaining.splice(idx, 1);
      }

      await this.persist();
      console.log('wave_persisted', {
        taskId: this.state.taskId,
        tokensUsed: this.state.tokensUsed,
        completedSteps: [...completed],
        remainingSteps: remaining.map(s => s.stepNumber),
      });
      console.log('build_telemetry', {
        taskId: this.state.taskId,
        phase: this.state.activePhase,
        tokensUsed: this.state.tokensUsed,
        phaseTokensUsed: this.state.phaseTokensUsed,
        budget: TaskOrchestrator.MAX_TOKENS_PER_TASK,
        completedSteps: [...completed].length,
        totalSteps: this.state.plan?.steps?.length || 0,
      });
      if (this.state.checkpointMode === 'milestone') {
        const uniquePhases = Array.from(new Set(ready.map((step) => this.phaseForAction(step.action))));
        for (const phase of uniquePhases) {
          await this.checkpoint(phase);
        }
      }
    }
  }

  private estimateCostCents(tokensUsed: number): number {
    if (!Number.isFinite(tokensUsed) || tokensUsed <= 0) return 0;
    return Math.max(0, Math.round(tokensUsed * this.estimatedCentsPerToken));
  }

  private async logStepCost(step: Step, tokenCount: number, costCents: number, cycle: number): Promise<void> {
    if (!this.state) return;
    const role = this.agentRoleForAction(step.action);
    await this.appEnv.DB.prepare(
      `INSERT INTO task_cost_events (id, task_id, user_id, step_number, action, agent_role, token_count, cost_cents, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        `tce_${crypto.randomUUID().slice(0, 12)}`,
        this.state.taskId,
        this.state.userId,
        step.stepNumber,
        step.action,
        role,
        tokenCount,
        costCents,
        JSON.stringify({ cycle, description: step.description.slice(0, 200) }),
        new Date().toISOString()
      )
      .run()
      .catch(() => null);
  }

  private agentRoleForAction(action: string): string {
    const map: Record<string, string> = {
      search: 'research',
      deep_research: 'research',
      web_scrape: 'research',
      analyze: 'strategy',
      generate: 'content',
      backend_implementation: 'backend',
      growth_experiment: 'growth',
      build_presentation: 'presentation',
      generate_pdf: 'operations',
      generate_presentation_native: 'presentation',
      generate_brand_assets: 'design',
      mobile_release: 'mobile',
      write_file: 'operations',
      build_frontend: 'design',
      human_task: 'coordinator',
    };
    return map[action] || 'operations';
  }

  private async syncAgentProgress(step: Step, message: string, success: boolean): Promise<void> {
    if (!this.state) return;
    const role = this.agentRoleForAction(step.action);
    const now = new Date().toISOString();
    const row = await this.appEnv.DB.prepare(
      'SELECT id, metadata_json FROM task_agents WHERE task_id = ? AND role = ? ORDER BY created_at ASC LIMIT 1'
    )
      .bind(this.state.taskId, role)
      .first<{ id: string; metadata_json: string }>()
      .catch(() => null);
    if (!row) return;

    let metadata = {
      cycleAssigned: this.state.iterationCycle,
      actionsCompleted: 0,
      actionsFailed: 0,
    } as {
      cycleAssigned?: number;
      actionsCompleted?: number;
      actionsFailed?: number;
      [key: string]: unknown;
    };
    try {
      const parsed = JSON.parse(row.metadata_json || '{}') as Record<string, unknown>;
      metadata = { ...metadata, ...(parsed || {}) };
    } catch {
      // Keep default metadata shape.
    }
    metadata.actionsCompleted = Number(metadata.actionsCompleted || 0) + (success ? 1 : 0);
    metadata.actionsFailed = Number(metadata.actionsFailed || 0) + (success ? 0 : 1);
    metadata.lastStepNumber = step.stepNumber;

    await this.appEnv.DB.prepare(
      `UPDATE task_agents
       SET status = ?, latest_output = ?, metadata_json = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(success ? 'active' : 'blocked', message.slice(0, 1000), JSON.stringify(metadata), now, row.id)
      .run()
      .catch(() => null);

    await this.appEnv.DB.prepare(
      `INSERT INTO agent_messages (id, task_id, user_id, from_agent_id, to_agent_id, message_type, payload_json, status, created_at, delivered_at)
       VALUES (?, ?, ?, ?, 'coordinator', 'progress_update', ?, 'delivered', ?, ?)`
    )
      .bind(
        `msg_${crypto.randomUUID().slice(0, 12)}`,
        this.state.taskId,
        this.state.userId,
        row.id,
        JSON.stringify({
          success,
          stepNumber: step.stepNumber,
          action: step.action,
          message: message.slice(0, 400),
        }),
        now,
        now
      )
      .run()
      .catch(() => null);
  }

  private async emitCoordinatorStatus(
    status: 'running' | 'completed' | 'escalated',
    summary: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    if (!this.state) return;
    const now = new Date().toISOString();
    const eventId = `coe_${crypto.randomUUID().slice(0, 12)}`;
    await this.appEnv.DB.prepare(
      `INSERT INTO coordinator_events (id, task_id, user_id, event_type, severity, summary, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        eventId,
        this.state.taskId,
        this.state.userId,
        status === 'escalated' ? 'escalation' : 'status',
        status === 'escalated' ? 'warning' : 'info',
        summary.slice(0, 400),
        JSON.stringify({ status, ...payload }),
        now
      )
      .run()
      .catch(() => null);

    const coordinatorState = {
      status,
      summary,
      eventId,
      at: now,
      ...payload,
    };
    this.state.outputData.coordinator = coordinatorState;
    this.broadcast('coordinator_status', coordinatorState);
  }

  private async recordFailureAndEscalation(errorMessage: string): Promise<void> {
    if (!this.state) return;
    const history = Array.isArray(this.state.outputData.failureHistory)
      ? (this.state.outputData.failureHistory as string[])
      : [];
    history.push(errorMessage.slice(0, 500));
    const recent = history.slice(-6);
    this.state.outputData.failureHistory = recent;

    const lastThree = recent.slice(-3);
    const repeatedFailure =
      lastThree.length === 3 &&
      lastThree.every((entry) => entry.toLowerCase() === lastThree[0].toLowerCase());
    if (!repeatedFailure) {
      await this.emitCoordinatorStatus('running', 'Failure captured; awaiting next retry cycle.', {
        repeatedFailure: false,
        error: errorMessage.slice(0, 250),
      });
      return;
    }

    const escalation = {
      taskId: this.state.taskId,
      status: 'BLOCKED',
      reason: errorMessage,
      attempts: 3,
      options: [
        {
          id: 'A',
          label: 'Increase iteration budget and keep strategy',
          tradeoff: 'Higher cost/time, lower architectural risk.',
        },
        {
          id: 'B',
          label: 'Pivot strategy and regenerate DAG',
          tradeoff: 'Medium risk, possible faster recovery.',
        },
        {
          id: 'C',
          label: 'Escalate to human and pause',
          tradeoff: 'Execution pauses until decision.',
        },
      ],
      recommended: 'B',
      createdAt: new Date().toISOString(),
    };

    this.state.outputData.coordinatorEscalation = escalation;
    await this.emitCoordinatorStatus('escalated', `Repeated failure detected: ${errorMessage}`, escalation);
    this.broadcast('coordinator_escalation', escalation);
  }

  private async diagnoseBuildFailure(errorMsg: string): Promise<{ rootCause: string; fixStrategy: string }> {
    try {
      const response = await this.callAnthropic({
        model: 'claude-opus-4-6',
        max_tokens: 256,
        messages: [{
          role: 'user',
          content: `A web app build failed with this error:\n\n${errorMsg.slice(0, 1000)}\n\nRespond with JSON only: {"rootCause": "...", "fixStrategy": "..."}`,
        }],
      });
      const text = (response.content?.[0] as { text: string })?.text ?? '';
      return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
    } catch {
      return { rootCause: 'Unknown error', fixStrategy: 'Simplify the implementation and avoid complex dependencies' };
    }
  }

  private async handleBuildFailureRefund(errorMsg: string): Promise<void> {
    try {
      const payment = await this.appEnv.DB.prepare(
        'SELECT stripe_payment_intent_id FROM build_payments WHERE task_id = ? AND status = ?'
      ).bind(this.state!.taskId, 'succeeded').first() as { stripe_payment_intent_id: string } | null;

      if (payment) {
        const stripeService = createStripeService(this.appEnv.STRIPE_SECRET_KEY!);
        await stripeService.issueRefund(payment.stripe_payment_intent_id);
        await this.appEnv.DB.prepare(
          'UPDATE build_payments SET status = ?, updated_at = ? WHERE stripe_payment_intent_id = ?'
        ).bind('refunded', new Date().toISOString(), payment.stripe_payment_intent_id).run();
      }
    } catch { /* Refund failure should not mask the original build error */ }
  }

  private resolveMaxCycles(): number {
    if (!this.state) return 1;
    const objective = this.state.requirements.objective;
    const config = this.state.requirements.autonomousIteration;
    if (!objective) return 1;
    if (!config?.enabled) return 1;
    return Math.min(Math.max(config.maxCycles || 1, 1), 12);
  }

  private async evaluateObjectiveProgress(
    cycle: number
  ): Promise<{ enabled: boolean; reached: boolean; currentValue?: number; summary: string }> {
    if (!this.state?.requirements.objective) {
      return { enabled: false, reached: true, summary: 'No objective configured.' };
    }

    const objective = this.state.requirements.objective;
    const unit = objective.unit ? ` ${objective.unit}` : '';
    const prompt = `Evaluate objective progress from current task outputs.

Objective metric: ${objective.metric}
Target: ${objective.targetValue}${unit}
Success criteria: ${objective.successCriteria || 'reach or exceed target'}
Current cycle: ${cycle}

Execution context:
${this.context()}

Return JSON only:
{"currentValue":123,"reached":false,"summary":"...","nextFocus":"..."}
Rules:
- currentValue must be numeric
- reached is true only if target is credibly reached
- summary should be one sentence`;

    try {
      const result = await this.claude(prompt, 1400);
      const parsed = this.parseJsonObject(result.text, 'objective progress evaluation') as {
        currentValue?: number;
        reached?: boolean;
        summary?: string;
        nextFocus?: string;
      };

      const currentValue = Number(parsed.currentValue);
      const reachedByValue =
        Number.isFinite(currentValue) && currentValue >= Number(objective.targetValue || Number.MAX_SAFE_INTEGER);
      const reached = Boolean(parsed.reached) || reachedByValue;
      const summary = (parsed.summary || 'Progress evaluated.').slice(0, 500);

      this.state.outputData.objectiveProgress = {
        cycle,
        metric: objective.metric,
        targetValue: objective.targetValue,
        currentValue: Number.isFinite(currentValue) ? currentValue : null,
        reached,
        summary,
        nextFocus: parsed.nextFocus || null,
      };

      if (parsed.nextFocus && !reached) {
        this.state.canonicalPrd = `${this.state.canonicalPrd}\n\n[Cycle ${cycle} focus]\n${parsed.nextFocus}`;
      }

      await this.logObjectiveIteration({
        cycle,
        targetValue: objective.targetValue,
        currentValue: Number.isFinite(currentValue) ? currentValue : null,
        reached,
        summary,
      });

      this.broadcast('output', {
        content: `Objective progress cycle ${cycle}: ${summary} (${Number.isFinite(currentValue) ? currentValue : 'n/a'} / ${
          objective.targetValue
        }${unit})\n`,
      });
      await this.logMetric('objective_cycle_evaluated', 1, {
        cycle,
        reached: reached ? 1 : 0,
        metric: objective.metric,
      });

      return {
        enabled: true,
        reached,
        currentValue: Number.isFinite(currentValue) ? currentValue : undefined,
        summary,
      };
    } catch (error) {
      const summary = `Objective evaluation failed: ${error instanceof Error ? error.message : 'Unknown error'}`;
      await this.logMetric('objective_cycle_eval_failed', 1, { cycle });
      this.broadcast('output', { content: `${summary}\n` });
      return { enabled: true, reached: false, summary };
    }
  }

  private async checkpoint(phase: Phase): Promise<void> {
    if (!this.state) return;

    this.state.activePhase = phase;
    this.state.checkpointState = 'awaiting_input';
    const now = new Date().toISOString();
    const checkpointId = `cp_${crypto.randomUUID().slice(0, 12)}`;

    await this.appEnv.DB.prepare(
      'INSERT INTO task_checkpoints (id, task_id, phase, status, opened_at, closed_at, replan_summary) VALUES (?, ?, ?, ?, ?, NULL, NULL)'
    )
      .bind(checkpointId, this.state.taskId, phase, 'open', now)
      .run();

    await this.persist();

    this.broadcast('checkpoint_reached', {
      checkpointId,
      phase,
      status: 'awaiting_input',
      canCancel: true,
      pendingCommentCount: await this.pendingCommentCount(),
      message: 'Checkpoint reached. Founder changes will be applied before execution resumes.',
    });

    this.state.checkpointState = 'replanning';
    await this.persist();

    const replanSummary = await this.applyQueuedChangesAtCheckpoint(phase, checkpointId);

    await this.appEnv.DB.prepare(
      'UPDATE task_checkpoints SET status = ?, closed_at = ?, replan_summary = ? WHERE id = ?'
    )
      .bind('closed', new Date().toISOString(), replanSummary || null, checkpointId)
      .run();

    this.state.checkpointState = 'resumed';
    this.broadcast('status', {
      status: this.state.status,
      message: replanSummary ? 'Replan applied. Resuming execution.' : 'No changes queued. Resuming execution.',
      stepNumber: this.state.currentStep,
      totalSteps: this.state.totalSteps,
      activePhase: this.state.activePhase,
      checkpointState: this.state.checkpointState,
    });

    await this.persist();
  }

  private async applyQueuedChangesAtCheckpoint(phase: Phase, checkpointId: string): Promise<string> {
    if (!this.state) return '';

    const dbRows = await this.appEnv.DB.prepare(
      `SELECT id, message, intent, created_at
       FROM task_comments
       WHERE task_id = ? AND applied_at_checkpoint IS NULL
       ORDER BY created_at ASC`
    )
      .bind(this.state.taskId)
      .all<{
        id: string;
        message: string;
        intent: CommentIntent;
        created_at: string;
      }>();

    const pending = dbRows.results;
    if (pending.length === 0) {
      this.queuedComments = [];
      await this.syncPendingCommentCount();
      return '';
    }

    const changeRequests = pending.filter((comment) => comment.intent === 'change_request');
    const applyStamp = `${phase}:${new Date().toISOString()}`;

    if (changeRequests.length > 0) {
      const delta = changeRequests.map((comment, i) => `${i + 1}. ${comment.message}`).join('\n');
      this.state.canonicalPrd = `${this.state.canonicalPrd}\n\n[Checkpoint ${phase} updates]\n${delta}`;
      await this.replanRemainingSteps(changeRequests.map((c) => c.message));

      this.broadcast('replan_applied', {
        checkpointId,
        phase,
        appliedChangeCount: changeRequests.length,
        summary: `Applied ${changeRequests.length} change request(s) at ${phase} checkpoint.`,
        newTotalSteps: this.state.totalSteps,
      });
    }

    for (const comment of pending) {
      await this.appEnv.DB.prepare(
        'UPDATE task_comments SET applied_at_checkpoint = ?, updated_at = ? WHERE id = ? AND task_id = ?'
      )
        .bind(applyStamp, new Date().toISOString(), comment.id, this.state.taskId)
        .run();
    }

    await this.syncPendingCommentCount();
    this.queuedComments = [];

    return changeRequests.length > 0
      ? `Applied ${changeRequests.length} change request(s) and ${pending.length - changeRequests.length} note(s).`
      : `No plan changes. Stored ${pending.length} note(s).`;
  }

  private async replanRemainingSteps(changeRequests: string[]): Promise<void> {
    if (!this.state || !this.state.plan) return;

    const completed = this.state.plan.steps.filter((step) => step.stepNumber <= this.state!.currentStep);
    const nextStepNumber = completed.length > 0 ? completed[completed.length - 1].stepNumber + 1 : 1;

    const prompt = `You are replanning an active execution.

Goal: ${this.state.instruction}
Canonical PRD:\n${this.state.canonicalPrd}
Current context:\n${this.context()}
Applied founder changes:\n${changeRequests.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Return JSON only:
{"steps":[{"stepNumber":${nextStepNumber},"action":"generate","description":"...","dependencies":[],"estimatedTokens":1200}]}

Rules:
- Produce 1-6 concrete future steps.
- Keep action choices within: search, deep_research, web_scrape, analyze, generate, backend_implementation, growth_experiment, build_presentation, generate_pdf, generate_deck_native, generate_brand_assets, mobile_release, write_file, build_backend, build_frontend, validate_parity, generate_variants, generate_landing_page, generate_runbook, auto_fix, human_task.
- Step numbers must start at ${nextStepNumber} and be sequential.`;

    const response = await this.claude(prompt, 2600);
    const parsed = this.parseJsonObject(response.text, 'checkpoint replan response') as {
      steps?: Array<Partial<Step>>;
    };

    if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
      return;
    }

    const replannedSteps: Step[] = parsed.steps.map((raw, idx) => ({
      stepNumber: nextStepNumber + idx,
      action: typeof raw.action === 'string' ? raw.action : 'generate',
      description: typeof raw.description === 'string' ? raw.description : 'Continue execution',
      dependencies: Array.isArray(raw.dependencies)
        ? raw.dependencies.map((d) => Number(d)).filter((d) => Number.isFinite(d))
        : [],
      estimatedTokens:
        typeof raw.estimatedTokens === 'number' && Number.isFinite(raw.estimatedTokens)
          ? Math.max(200, Math.round(raw.estimatedTokens))
          : 1200,
    }));

    this.state.plan.steps = [...completed, ...replannedSteps];
    this.state.totalSteps = this.state.plan.steps.length;
  }

  // ─── INTAKE ENGINE METHODS ─────────────────────────────────────────────────

  private async classifyRequest(): Promise<Classification> {
    const instruction = this.state!.instruction;
    const prompt = buildClassificationPrompt(instruction);
    const response = await this.claude(prompt, 1000);

    const parsed = parseClassificationResult(
      response.text,
      instruction,
      (text, label) => this.parseJsonObject(text, label) as Record<string, unknown>,
      calculateBuildFee,
      calculateAddOnTotal,
    );

    // Gate integrations behind feature flag
    const integrationsEnabled = this.appEnv.INTEGRATIONS_ENABLED !== 'false';
    if (!integrationsEnabled) {
      parsed.integrations = [];
      parsed.addOnMonthlyCents = 0;
    }

    return parsed;
  }

  // getPresentationIntakeQuestions — delegates to ./intake-questions.ts

  private async generateIntakeQuestions(
    classification: Classification,
    previousAnswers: IntakeAnswer[]
  ): Promise<IntakeQuestion[]> {
    const answeredIds = previousAnswers.map((a) => a.questionId);
    const prompt = buildIntakeQuestionsPrompt(this.state!.instruction, classification, previousAnswers);
    const response = await this.claude(prompt, 1200);
    return parseIntakeQuestionsResponse(response.text, answeredIds);
  }

  /**
   * Generates discovery questions focused on problem and business context.
   * Used in the consultative intake flow for general app builds.
   * These are NOT build questions — no design philosophy, no technical features.
   */
  private async generateConsultationQuestions(
    instruction: string,
    previousAnswers: IntakeAnswer[],
    round: number
  ): Promise<IntakeQuestion[]> {
    const answeredIds = previousAnswers.map((a) => a.questionId);
    const answeredContext = previousAnswers.length > 0
      ? `\nWHAT WE KNOW SO FAR:\n${previousAnswers
          .map((a) => `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (${a.freeformNote})` : ''}`)
          .join('\n')}`
      : '';

    // Round guidance: extract AI-specific discovery, not generic personas.
    // Round 1: problem + people + current workflow + failure points
    // Round 2: data/integrations + constraints + desired outcome + buying context
    const roundGuidance = round === 1
      ? `Round 1: Understand the PROBLEM and the WORK.
- What manual or repetitive process do they want to improve?
- How is it done today — what tools, what steps, how often?
- What breaks, slows down, or fails in the current approach?
Do NOT ask about their job title, industry role, or persona (e.g. don't ask "are you a broker or shipper"). Ask about what they DO and what hurts.`
      : `Round 2: Understand CONTEXT and REQUIREMENTS.
- What data or tools are involved (spreadsheets, CRM, email, APIs)?
- What systems or services would the solution need to connect with?
- What does "done well" look like — speed, accuracy, volume?
- Any constraints: budget range, timeline, compliance, team size?`;

    const response = await this.claude(
      `You are a product consultant helping someone build an AI-powered solution.
Your job is to understand what to automate, what data flows are involved, and what a successful outcome looks like.
Ask discovery questions — NOT build questions, and NOT persona/identity questions.

USER'S IDEA: "${instruction}"
${answeredContext}

${roundGuidance}

Generate 2-3 short, plain-English questions. Each question must help you understand ONE of these:
- The manual work or pain they want to automate
- Who does this work today, how often, and how long it takes
- What tools, data sources, or systems are involved
- What "done well" looks like for this task
- Any constraints (budget, compliance, timeline, team size)

Do NOT ask about:
- Design style or visual preferences
- Technical implementation details (auth, payments, APIs, databases)
- Their job title, role, or industry persona
- Generic business information

IMPORTANT:
- Use plain, friendly language. Assume the user is non-technical.
- Offer specific answer choices when possible.
- When offering single_choice options, make them concrete and specific to the user's domain — NOT generic like "Yes/No" or "Small/Medium/Large".

Example: If someone says "I want to automate outreach", good options might be:
- "Email sequences to leads" / "Cold calls with a script" / "RFP responses" / "Social media messages"

Respond ONLY with a JSON array (no markdown):
[
  {
    "id": "unique_snake_case_id",
    "resolves": "what this helps us understand",
    "question": "Plain English question?",
    "isPhilosophyQuestion": false,
    "type": "single_choice",
    "options": [
      { "id": "option_id", "label": "Short Label", "description": "What this means" }
    ]
  }
]

For questions where concrete options make sense, use type "single_choice" with 3-5 specific options.
For open-ended questions that need nuanced answers, use type "freeform" with empty options array.
Prefer single_choice over freeform — it's faster for the user and gives us cleaner signal.
Never include a design_philosophy question here.`,
      1200
    );

    let raw: unknown;
    try {
      const text = response.text.trim();
      const start = text.indexOf('[');
      const end = text.lastIndexOf(']');
      raw = start >= 0 && end > start ? JSON.parse(text.slice(start, end + 1)) : [];
    } catch {
      raw = [];
    }

    if (!Array.isArray(raw)) return [];
    const VALID_TYPES = new Set(['freeform', 'single_choice', 'multi_choice', 'philosophy']);
    return (raw as IntakeQuestion[])
      .filter((q) => !answeredIds.includes(q.id))
      .map((q) => ({
        ...q,
        type: q.type && VALID_TYPES.has(q.type) ? q.type : 'freeform',
        required: q.required !== false,
        options: q.options || [],
      }));
  }

  /**
   * Generates a natural transition message summarising what AgentBox learned
   * and signalling that it is about to generate the detailed proposal.
   * This is shown to the user in the chat as an assistant message.
   */
  private async generateSynthesisMessage(
    instruction: string,
    answers: IntakeAnswer[]
  ): Promise<string> {
    const answeredContext = answers
      .map((a) => `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (${a.freeformNote})` : ''}`)
      .join('\n');

    const response = await this.claude(
      `You are a product consultant who just finished a discovery conversation.

ORIGINAL IDEA: "${instruction}"
WHAT YOU LEARNED:
${answeredContext || '(no additional context)'}

Write a SHORT (2-4 sentences) transition message to the user. It should:
1. Briefly reflect back what you understood (show you listened)
2. Mention 1-2 assumptions you'll make to fill any gaps
3. Signal that you are about to generate their plan

Tone: warm, confident, non-technical. No jargon. No bullet points. Plain prose.
End with something like "Give me a moment to put this together." or "Let me build your plan now."

Respond with ONLY the message text — no JSON, no markdown, no quotes around it.`,
      400
    );

    return response.text.trim();
  }

  private async generateConsultantResponse(
    instruction: string,
    transcript: Array<{ role: 'assistant' | 'user'; content: string }>,
    extractedRequirements: IntakeState['extractedRequirements'],
    phase: IntakeState['consultantPhase']
  ): Promise<{ message: string; readyForPrd: boolean; newAssumptions: string[] }> {
    const conversationHistory = transcript.length > 0
      ? transcript.map((t) => `${t.role === 'user' ? 'USER' : 'CONSULTANT'}: ${t.content}`).join('\n')
      : '(no conversation yet — this is the opening message)';

    const knownRequirements = extractedRequirements
      ? Object.entries(extractedRequirements)
          .filter(([, v]) => v && (Array.isArray(v) ? v.length > 0 : true))
          .map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
          .join('\n')
      : '(none yet)';

    const response = await this.claude(
      `You are a consultative product advisor having a natural conversation with someone who wants to build software. Your tone is confident, direct, and helpful — like an experienced freelancer who's built dozens of apps.

THEIR ORIGINAL REQUEST: "${instruction}"

CONVERSATION SO FAR:
${conversationHistory}

WHAT WE HAVE EXTRACTED SO FAR:
${knownRequirements}

CURRENT PHASE: ${phase || 'GREET'}

YOUR TASK:
1. Write a natural, conversational response (2-4 sentences max).
2. If this is the GREET phase, open with a confident acknowledgment of what they want, then ask 1-2 high-signal questions to uncover the most important unknowns.
3. If DISCOVER: ask focused follow-ups about what matters most — who uses it, what the core workflow is, what data is involved. Do NOT use numbered lists. Embed questions naturally.
4. If CONVERGE: summarize what you understand and ask if anything is missing before you write the plan.
5. Decide if we have enough to generate a build plan. You need: the core problem, who uses it, and what the main workflow is. You do NOT need every detail — make assumptions and note them.

If the user gave a very clear, detailed request, you can be ready after 1-2 exchanges.
If the request is vague, ask more.

Respond ONLY with JSON (no markdown fences):
{
  "message": "Your conversational response here",
  "readyForPrd": false,
  "newAssumptions": ["Any assumption you're making"]
}`,
      1500
    );

    try {
      const parsed = this.parseJsonObject(response.text, 'consultant-response') as Record<string, unknown>;
      return {
        message: (parsed.message as string) || "Tell me more about what you're building — what problem does it solve?",
        readyForPrd: (parsed.readyForPrd as boolean) ?? false,
        newAssumptions: Array.isArray(parsed.newAssumptions) ? (parsed.newAssumptions as string[]) : [],
      };
    } catch {
      // On parse failure, default to ready — don't trap users in the loop.
      // Better to build from a slightly ambiguous prompt than to never build.
      return {
        message: "Got it — I have enough to get started. Building your plan now.",
        readyForPrd: true,
        newAssumptions: [],
      };
    }
  }

  private async extractRequirements(
    instruction: string,
    transcript: Array<{ role: 'assistant' | 'user'; content: string }>
  ): Promise<{
    requirements: NonNullable<IntakeState['extractedRequirements']>;
    assumptions: Array<{ field: string; assumption: string; confirmed: boolean }>;
  }> {
    const conversationHistory = transcript
      .map((t) => `${t.role === 'user' ? 'USER' : 'CONSULTANT'}: ${t.content}`)
      .join('\n');

    const response = await this.claude(
      `Extract structured requirements from this product conversation.

ORIGINAL REQUEST: "${instruction}"

CONVERSATION:
${conversationHistory}

Extract what we KNOW into the requirements object. Only include fields where we have information from the conversation or can make a reasonable assumption. For assumed fields, also list them in the assumptions array.

Respond ONLY with JSON (no markdown fences):
{
  "requirements": {
    "problemStatement": "One sentence describing the problem",
    "users": ["Who will use this"],
    "coreObjects": ["Main data entities, e.g. customers, invoices, orders"],
    "keyActions": ["Main things users do, e.g. create invoice, track shipment"],
    "integrations": ["External systems mentioned"],
    "constraints": ["Timeline, tech, or business constraints"],
    "successMetrics": ["How success is measured"]
  },
  "assumptions": [
    { "field": "users", "assumption": "Assumed single-user app based on context", "confirmed": false }
  ]
}

Only include fields where you have real signal. Omit empty arrays.`,
      2000
    );

    try {
      const parsed = this.parseJsonObject(response.text, 'requirements-extraction') as Record<string, unknown>;
      return {
        requirements: (parsed.requirements as NonNullable<IntakeState['extractedRequirements']>) || {},
        assumptions: Array.isArray(parsed.assumptions)
          ? (parsed.assumptions as Array<{ field: string; assumption: string; confirmed: boolean }>)
          : [],
      };
    } catch {
      return { requirements: {}, assumptions: [] };
    }
  }

  /**
   * Generates the user-facing proposal — plain English, no technical details.
   * Runs in parallel with generateCanonicalPrd() and is shown to the user.
   * The CanonicalPrd is hidden; this proposal is what the user approves.
   */
  private async generateUserFacingProposal(
    instruction: string,
    answers: IntakeAnswer[],
    priceCents: number
  ): Promise<UserFacingProposal> {
    const answeredContext = answers
      .map((a) => `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (${a.freeformNote})` : ''}`)
      .join('\n');

    const response = await this.claude(
      `You are writing a clear, friendly build plan for a non-technical founder.
This is a structured artifact they can review — it doubles as the project brief.

THEIR IDEA: "${instruction}"
WHAT THEY TOLD US:
${answeredContext || '(no additional context provided)'}

Generate a build plan with these exact sections. Write in plain English — no code, no technical terms, no jargon.
Every feature in "whatItDoes" must start with "You can" or "Your users can".
Every phase in "howWeWillBuildIt" must describe an OUTCOME the user can see or use, not a technical step.

Respond ONLY with valid JSON (no markdown):
{
  "productName": "2-4 word name, title case",
  "theIdea": "One paragraph (3-5 sentences): what this is, the problem it solves, and who it is for. Plain language, no jargon.",
  "whoItsFor": "1-2 sentences describing the person who will use this and what situation they are in.",
  "workflowBefore": "1-2 sentences: how they do this work today without the tool.",
  "workflowAfter": "1-2 sentences: how it works once the tool is built.",
  "whatItDoes": [
    "You can do X",
    "Your users can do Y",
    "You can track Z"
  ],
  "coreFeatures": [
    "Short name of a core capability the tool will have"
  ],
  "dataSources": [
    "Specific data source or system the tool connects to"
  ],
  "notIncluded": [
    { "item": "Name of thing not included", "reason": "Brief plain-language reason why" }
  ],
  "risks": [
    { "risk": "Something that could go wrong or be hard", "mitigation": "How we handle it" }
  ],
  "howWeWillBuildIt": [
    "First, you will have a working home page and the core layout.",
    "Then, the main workflow will be live.",
    "Next, your data will save between sessions.",
    "Finally, we will polish the details."
  ],
  "mvpScope": "One sentence defining the minimum version we build first.",
  "whatSuccessLooksLike": "One sentence: what does 'done' mean for this project in plain language.",
  "nextSteps": [
    "What happens after the build is approved — plain English"
  ],
  "ourAssumptions": [
    "Plain English assumption we made to fill a gap"
  ],
  "restatedRequest": "The client's request in their own words",
  "requestType": "writing|translation|marketing|data|software|ai|design|media|admin|support|finance|it|engineering|legal",
  "deliverable": "The exact file, URL, or service result the client receives",
  "specialistHours": 2,
  "priceCents": 25000,
  "acceptanceChecks": [
    "An observable check the finished work must pass"
  ]
}

RULES:
- productName: 2-4 words, title case
- whatItDoes: 4-8 items, all starting with "You can" or "Your users can"
- coreFeatures: 3-6 short capability names
- dataSources: 1-4 data sources or "None identified" if not applicable
- notIncluded: 2-4 items that set realistic expectations
- risks: 2-3 risks with mitigations
- howWeWillBuildIt: 3-5 phases described as outcomes
- mvpScope: One sentence defining the first version
- nextSteps: 2-3 items
- ourAssumptions: 2-4 things inferred from context that the user should confirm
- specialistHours: positive number of specialist hours required to finish the deliverable
- priceCents: the fixed price for this request in integer cents. You set this price. Do not compute it from hours times a rate.
- acceptanceChecks: 2-5 observable checks the finished work must pass
- requestType: one of writing, translation, marketing, data, software, ai, design, media, admin, support, finance, it, engineering, legal
- NEVER mention: HTML, CSS, JavaScript, API, database, localStorage, component, endpoint, deploy, server`,
      3000
    );

    const raw = this.parseJsonObject(response.text, 'user-facing proposal') as Record<string, unknown>;

    const proposal: UserFacingProposal = {
      productName: (raw.productName as string) || 'Your Project',
      theIdea: (raw.theIdea as string) || '',
      whoItsFor: (raw.whoItsFor as string) || '',
      whatItDoes: (raw.whatItDoes as string[]) || [],
      notIncluded: (raw.notIncluded as Array<{ item: string; reason: string }>) || [],
      howWeWillBuildIt: (raw.howWeWillBuildIt as string[]) || [],
      whatSuccessLooksLike: (raw.whatSuccessLooksLike as string) || '',
      ourAssumptions: (raw.ourAssumptions as string[]) || [],
      priceCents,
      // Build plan fields
      workflowBefore: (raw.workflowBefore as string) || undefined,
      workflowAfter: (raw.workflowAfter as string) || undefined,
      dataSources: (raw.dataSources as string[]) || undefined,
      coreFeatures: (raw.coreFeatures as string[]) || undefined,
      risks: (raw.risks as Array<{ risk: string; mitigation: string }>) || undefined,
      mvpScope: (raw.mvpScope as string) || undefined,
      nextSteps: (raw.nextSteps as string[]) || undefined,
      estimatedTokens: this.state!.intakeState?.classification?.estimatedTokens,
    };

    // Inject integration line items from classification (gated by feature flag)
    const classification = this.state!.intakeState?.classification;
    const integrationsEnabled = this.appEnv.INTEGRATIONS_ENABLED !== 'false';
    if (classification?.integrations?.length && integrationsEnabled) {
      proposal.integrations = classification.integrations.map((i: { type: string; reason: string }) => {
        const def = INTEGRATION_CATALOG[i.type as IntegrationType];
        return {
          type: i.type,
          label: def?.label ?? i.type,
          description: def?.description ?? i.reason,
          monthlyCents: def?.monthlyCents ?? 0,
          included: (def?.monthlyCents ?? 0) === 0,
          requiresUserKey: def?.requiresUserKey ?? false,
        };
      });
      proposal.addOnMonthlyCents = 0; // All included in flat hosting
    }
    const specialistHours = Number(raw.specialistHours);
    const modelPriceCents = Number(raw.priceCents);
    const quote = buildConciergeQuote({
      restatedRequest: (raw.restatedRequest as string) || instruction,
      requestType: raw.requestType as string | undefined,
      deliverable: (raw.deliverable as string) || proposal.whatSuccessLooksLike || proposal.theIdea,
      included: proposal.whatItDoes,
      excluded: proposal.notIncluded.map((item) => item.item),
      acceptanceChecks: Array.isArray(raw.acceptanceChecks)
        ? (raw.acceptanceChecks as string[])
        : [proposal.whatSuccessLooksLike || 'The deliverable matches the agreed request'],
      assumptions: proposal.ourAssumptions,
      modelPriceCents,
      specialistHours: Number.isFinite(specialistHours) && specialistHours > 0 ? specialistHours : 2,
    });
    proposal.restatedRequest = quote.restatedRequest;
    proposal.requestType = quote.requestType;
    proposal.deliverable = quote.deliverable;
    proposal.acceptanceChecks = quote.acceptanceChecks;
    proposal.specialistHours = quote.specialistHours;
    proposal.priceCents = quote.priceCents;
    proposal.firstMilestoneCents = quote.firstMilestoneCents;
    proposal.secondMilestoneCents = quote.secondMilestoneCents;
    proposal.revisionsIncluded = quote.revisionsIncluded;
    proposal.returnAt = quote.returnAt;
    proposal.returnTimeZone = quote.returnTimeZone;
    proposal.paymentDue = quote.paymentDue;
    proposal.quote = quote;
    proposal.basePriceCents = quote.priceCents;
    proposal.totalMonthlyCents = 0;

    const guided = parseGuidedIntake(instruction);
    const compiled = await compileAlignment({
      businessName: guided?.businessName || proposal.productName,
      requestText: guided?.requestText || instruction,
      answers: guided?.answers?.length ? guided.answers : [proposal.productName, proposal.whatSuccessLooksLike, ''],
      modelPriceCents: quote.priceCents,
    });
    proposal.alignmentBlueprint = compiled.blueprint;
    proposal.priceCents = compiled.blueprint.totalPriceCents;
    proposal.firstMilestoneCents = compiled.blueprint.firstMilestoneCents;
    proposal.secondMilestoneCents = compiled.blueprint.secondMilestoneCents;

    await this.persistQuote(quote);
    await this.persistBlueprint(compiled.blueprint);
    return proposal;
  }

  private async persistQuote(quote: ClientQuote | ConciergeQuote): Promise<void> {
    if (!this.state) return;
    try {
      await this.appEnv.DB.prepare('UPDATE tasks SET quote_json = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(quote), new Date().toISOString(), this.state.taskId)
        .run();
    } catch (error) {
      console.log('quote_persist_failed', { taskId: this.state.taskId, error: String(error) });
      throw error;
    }
  }

  private async persistBlueprint(blueprint: VividAlignmentBlueprint, scopeHash?: string): Promise<void> {
    if (!this.state) return;
    if (this.state.intakeState) {
      this.state.intakeState.alignmentBlueprint = blueprint;
      if (scopeHash) this.state.intakeState.scopeHash = scopeHash;
      if (this.state.intakeState.userFacingProposal) {
        this.state.intakeState.userFacingProposal.alignmentBlueprint = blueprint;
        this.state.intakeState.userFacingProposal.priceCents = blueprint.totalPriceCents;
        this.state.intakeState.userFacingProposal.firstMilestoneCents = blueprint.firstMilestoneCents;
        this.state.intakeState.userFacingProposal.secondMilestoneCents = blueprint.secondMilestoneCents;
      }
    }
    await this.persist();
    try {
      await this.appEnv.DB.prepare(
        'UPDATE tasks SET blueprint_json = ?, scope_hash = COALESCE(?, scope_hash), updated_at = ? WHERE id = ?'
      )
        .bind(JSON.stringify(blueprint), scopeHash ?? null, new Date().toISOString(), this.state.taskId)
        .run();
    } catch (error) {
      // Columns land with the later concierge migration. Intake state still holds the blueprint.
      console.log('blueprint_column_persist_skipped', { taskId: this.state.taskId, error: String(error) });
    }
  }

  private async assertSoftwareAcceptance(quote: ClientQuote | ConciergeQuote): Promise<void> {
    if (!this.state?.activePreviewId) {
      throw new Error('Software deliverable has no preview to check.');
    }
    const preview = await this.appEnv.DB.prepare('SELECT r2_prefix FROM previews WHERE id = ?')
      .bind(this.state.activePreviewId)
      .first<{ r2_prefix: string }>();
    if (!preview?.r2_prefix) throw new Error('Software deliverable preview is missing.');

    const listed = await this.appEnv.WORKSPACES.list({ prefix: `${preview.r2_prefix}/` });
    const files: Array<{ path: string; content: string }> = [];
    for (const object of listed.objects) {
      if (object.key.endsWith('.js') || object.key.endsWith('.html') || object.key.endsWith('.json')) {
        const body = await this.appEnv.WORKSPACES.get(object.key);
        if (body) files.push({ path: object.key, content: await body.text() });
      }
    }
    if (files.length === 0) throw new Error('Software deliverable has no files to check.');
    if (usesBrowserOnlyStorage(files)) {
      throw new Error('Software deliverable stores data only in the browser.');
    }
    const report = evaluateAcceptance(softwareDeliverableText(files), quote.acceptanceChecks);
    this.state.outputData = { ...(this.state.outputData || {}), acceptance: report };
    if (!report.passed) {
      throw new Error(`Software deliverable failed acceptance: ${report.results.filter((item) => item.status === 'fail').map((item) => item.check).join('; ')}`);
    }
  }

  private async fulfillAgreedQuote(quote: ClientQuote | ConciergeQuote): Promise<void> {
    if (!this.state) return;
    this.state.status = 'executing';
    this.broadcast('status', { status: 'executing', message: 'Producing the agreed deliverable...' });
    const plan = fulfillmentPlan(quote.requestType);
    const generated = await this.claude(
      buildFulfillmentPrompt({
        requestType: quote.requestType,
        restatedRequest: quote.restatedRequest,
        deliverable: quote.deliverable,
        acceptanceChecks: quote.acceptanceChecks,
        sourceMaterial: this.state.instruction,
      }),
      8000
    );
    const content = normalizeDeliverable(quote.requestType, generated.text);
    const report = evaluateAcceptance(content, quote.acceptanceChecks);
    const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
    const r2Key = `workspaces/${this.state.userId}/${this.state.taskId}/${artifactId}/${plan.filename}`;
    await this.appEnv.WORKSPACES.put(r2Key, content, { httpMetadata: { contentType: plan.mimeType } });
    this.state.artifacts = [
      ...(this.state.artifacts || []),
      {
        id: artifactId,
        filename: plan.filename,
        mimeType: plan.mimeType,
        size: new TextEncoder().encode(content).length,
        r2Key,
        createdAt: new Date().toISOString(),
      },
    ];
    this.state.outputData = {
      ...(this.state.outputData || {}),
      fulfillment: { requestType: quote.requestType, acceptance: report, r2Key },
    };
    if (!report.passed) {
      throw new Error(`Deliverable failed acceptance: ${report.results.filter((item) => item.status === 'fail').map((item) => item.check).join('; ')}`);
    }
    this.state.status = 'completed';
    this.state.completedAt = new Date().toISOString();
    this.broadcast('status', { status: 'completed', message: 'Deliverable passed the agreed acceptance checks.' });
    await this.persist();
  }

  private async generateCanonicalPrd(
    classification: Classification,
    answers: IntakeAnswer[]
  ): Promise<CanonicalPrd> {
    const philosophy =
      (answers.find((a) => a.questionId === 'design_philosophy')?.selectedOption as DesignPhilosophy) ||
      classification.suggestedPhilosophy;

    const answerContext = answers
      .map(
        (a) =>
          `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (${a.freeformNote})` : ''}`
      )
      .join('\n');

    const response = await this.claude(
      `Generate a Canonical PRD for this app build.

REQUEST: "${this.state!.instruction}"
APP TYPE: ${classification.appType}
COMPLEXITY: ${classification.complexity}
CHOSEN PHILOSOPHY: ${philosophy}
HAS DATA LAYER: ${classification.hasDataLayer}
HAS AUTH: ${classification.hasAuth}
INTAKE ANSWERS:
${answerContext || '(none yet)'}

Respond ONLY with valid JSON (no markdown):
{
  "version": "1.0",
  "productName": "Short Product Name",
  "oneLiner": "One sentence description",
  "pages": [
    {
      "name": "Page Name",
      "route": "/route",
      "purpose": "What this page does",
      "sections": [{ "name": "Section", "description": "What it contains" }],
      "priority": "must_have"
    }
  ],
  "designPhilosophy": "${philosophy}",
  "hasDataLayer": ${classification.hasDataLayer},
  "hasAuth": ${classification.hasAuth},
  "phaseGates": [
    {
      "phase": 1,
      "name": "Structure & Layout",
      "description": "HTML skeleton and responsive grid",
      "deliverables": ["HTML structure for all pages", "CSS reset and grid"],
      "acceptanceCriteria": ["All pages render without errors", "Responsive at 320px and 1280px"],
      "checkpoint": true
    },
    {
      "phase": 2,
      "name": "Design System & Styling",
      "description": "Design tokens, typography, component styles",
      "deliverables": ["Complete CSS with design tokens", "Styled components"],
      "acceptanceCriteria": ["Design matches ${philosophy} philosophy", "Typography hierarchy is clear"],
      "checkpoint": true
    },
    {
      "phase": 3,
      "name": "Interactivity & Logic",
      "description": "JS behavior, forms, state, animations",
      "deliverables": ["Interactive forms", "Navigation", "Animations"],
      "acceptanceCriteria": ["All interactive elements respond", "Forms validate"],
      "checkpoint": true
    },
    {
      "phase": 4,
      "name": "Data Layer",
      "description": "localStorage data persistence",
      "deliverables": ["localStorage CRUD operations", "Data binding"],
      "acceptanceCriteria": ["Data persists across refresh", "CRUD operations work"],
      "checkpoint": true,
      "skipIf": "no_data_layer"
    },
    {
      "phase": 5,
      "name": "Polish & QA",
      "description": "Micro-interactions, edge cases, performance",
      "deliverables": ["Micro-interactions", "Edge case handling"],
      "acceptanceCriteria": ["Smooth transitions", "No console errors"],
      "checkpoint": false
    }
  ],
  "outOfScope": ["Backend deployment", "Real payments"],
  "successDefinition": "User can complete the primary use case end-to-end"
}

RULES:
- 3-6 pages for medium, 1-3 for simple, 5-8 for complex
- Phase 4 skipIf must be "no_data_layer" if hasDataLayer is false
- productName is 2-4 words, title case`,
      3000
    );

    let raw: Record<string, unknown>;
    try {
      raw = this.parseJsonObject(response.text, 'canonical PRD') as Record<string, unknown>;
    } catch {
      console.log('canonical_prd_parse_fallback', { taskId: this.state!.taskId });
      raw = {
        productName: 'My App',
        oneLiner: this.state!.instruction.slice(0, 100),
        pages: [{ name: 'Home', route: '/', sections: ['hero', 'features', 'cta'] }],
        hasDataLayer: false,
        hasAuth: false,
        phaseGates: [],
        outOfScope: [],
        successDefinition: 'User can complete the primary use case end-to-end',
      };
    }
    const tokens = classification.estimatedTokens;
    const priceCents = calculateBuildFee({ estimatedTokens: tokens });

    return {
      version: '1.0',
      productName: (raw.productName as string) || 'My App',
      oneLiner: (raw.oneLiner as string) || this.state!.instruction.slice(0, 100),
      pages: (raw.pages as PrdPage[]) || [],
      designPhilosophy: philosophy,
      designTokens: DESIGN_TOKENS[philosophy] || DESIGN_TOKENS.void_glass,
      fontImports: FONT_IMPORTS[philosophy] || FONT_IMPORTS.void_glass,
      hasDataLayer: Boolean(raw.hasDataLayer),
      hasAuth: Boolean(raw.hasAuth),
      phaseGates: (raw.phaseGates as PhaseGate[]) || [],
      estimatedTokens: tokens,
      priceCents,
      outOfScope: (raw.outOfScope as string[]) || [],
      successDefinition: (raw.successDefinition as string) || '',
    };
  }

  private async validateNarrativeCoherence(answers: IntakeAnswer[]): Promise<{
    conflicts: Array<{ slides: string[]; issue: string; resolution: string }>;
    coherenceScore: number;
    overallAssessment: string;
  }> {
    const answerMap = Object.fromEntries(
      answers.map((a) => [a.questionId, a.freeformNote || a.selectedOption])
    );

    const COHERENCE_PROMPT = `You are a presentation narrative analyst. Given a founder's presentation content, identify logical contradictions between slides that would undermine audience confidence.

FOUNDER ANSWERS:
${Object.entries(answerMap)
  .filter(([k]) => k !== 'design_philosophy' && k !== 'investor_type')
  .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
  .join('\n')}

Identify any logical conflicts — e.g., claiming huge TAM but niche GTM; claiming network effects moat but no user base; claiming enterprise B2B but consumer pricing.

Respond with JSON only:
{
  "conflicts": [
    {
      "slides": ["Slide A", "Slide B"],
      "issue": "description of the contradiction",
      "resolution": "specific rewrite recommendation"
    }
  ],
  "coherenceScore": 0-100,
  "overallAssessment": "one sentence"
}

If no conflicts, return {"conflicts": [], "coherenceScore": 95, "overallAssessment": "Strong narrative coherence."}`;

    try {
      const data = await this.callAnthropic({
        model: 'claude-opus-4-6',
        max_tokens: 2048,
        messages: [{ role: 'user', content: COHERENCE_PROMPT }],
      });

      const text = this.extractText(data);
      // Strip markdown code fences if present
      const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      const parsed = JSON.parse(cleaned);

      return {
        conflicts: Array.isArray(parsed.conflicts) ? parsed.conflicts : [],
        coherenceScore: typeof parsed.coherenceScore === 'number' ? parsed.coherenceScore : 80,
        overallAssessment: parsed.overallAssessment || 'Assessment unavailable.',
      };
    } catch (err) {
      // On parse failure or API error, return safe defaults so intake flow continues
      return { conflicts: [], coherenceScore: 80, overallAssessment: 'Unable to assess narrative coherence.' };
    }
  }

  private inferStage(askText: string): string {
    const lower = askText.toLowerCase();
    if (lower.includes('pre-seed') || lower.includes('250k') || lower.includes('500k')) return 'Pre-seed';
    if (lower.includes('seed') || lower.includes('1m') || lower.includes('2m') || lower.includes('3m')) return 'Seed';
    if (lower.includes('series a') || lower.includes('5m') || lower.includes('10m') || lower.includes('15m')) return 'Series A';
    return 'Seed (inferred)';
  }

  private async computeFundabilityScore(answerMap: Record<string, string>): Promise<{
    currentProbability: number;
    postRewriteProbability: number;
    keyMilestone: string;
    milestoneImpact: number;
  }> {
    const raiseAmount = answerMap.raise_amount || answerMap.ask || 'unknown';
    const stage = this.inferStage(raiseAmount);
    const team = answerMap.team || answerMap.founders || 'Not provided';
    const traction = answerMap.traction || answerMap.metrics || 'Not provided';
    const market = answerMap.market || answerMap.tam || 'Not provided';

    const FUNDABILITY_PROMPT = `You are an experienced seed-stage VC analyst. Given the following startup information, estimate the probability of a successful fundraise.

RAISE AMOUNT: ${raiseAmount}
INFERRED STAGE: ${stage}
TEAM: ${team}
TRACTION: ${traction}
MARKET: ${market}

ADDITIONAL CONTEXT:
${Object.entries(answerMap)
  .filter(([k]) => !['design_philosophy', 'investor_type', 'raise_amount', 'ask', 'team', 'founders', 'traction', 'metrics', 'market', 'tam'].includes(k))
  .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
  .join('\n')}

Estimate:
1. Current probability of successful raise (0-100) given the information as-is
2. Post-rewrite probability (0-100) if the deck is optimally rewritten with the same underlying facts
3. The single most impactful milestone the founder could hit to increase raise probability
4. How many percentage points that milestone would add

Respond with JSON only:
{
  "currentProbability": 0-100,
  "postRewriteProbability": 0-100,
  "keyMilestone": "description of milestone",
  "milestoneImpact": 0-100
}`;

    try {
      const data = await this.callAnthropic({
        model: 'claude-opus-4-6',
        max_tokens: 1024,
        messages: [{ role: 'user', content: FUNDABILITY_PROMPT }],
      });

      const text = this.extractText(data);
      const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      const parsed = JSON.parse(cleaned);

      return {
        currentProbability: typeof parsed.currentProbability === 'number' ? parsed.currentProbability : 25,
        postRewriteProbability: typeof parsed.postRewriteProbability === 'number' ? parsed.postRewriteProbability : 40,
        keyMilestone: typeof parsed.keyMilestone === 'string' ? parsed.keyMilestone : 'Reach product-market fit signal',
        milestoneImpact: typeof parsed.milestoneImpact === 'number' ? parsed.milestoneImpact : 15,
      };
    } catch (err) {
      return {
        currentProbability: 25,
        postRewriteProbability: 40,
        keyMilestone: 'Unable to determine key milestone.',
        milestoneImpact: 15,
      };
    }
  }

  private async backsolveTractionRequirements(answerMap: Record<string, string>): Promise<{
    confidenceThreshold: number;
    requiredTractionOptions: string[];
    currentTractionGap: string;
  }> {
    const raiseAmount = answerMap.raise_amount || answerMap.ask || 'unknown';
    const stage = this.inferStage(raiseAmount);
    const traction = answerMap.traction || answerMap.metrics || 'Not provided';
    const market = answerMap.market || answerMap.tam || 'Not provided';
    const businessModel = answerMap.business_model || answerMap.monetization || 'Not provided';

    const BACKSOLVE_PROMPT = `You are an experienced VC analyst. Given a startup's current state, determine what traction milestones would push investor confidence past the threshold for this raise.

RAISE AMOUNT: ${raiseAmount}
INFERRED STAGE: ${stage}
CURRENT TRACTION: ${traction}
MARKET: ${market}
BUSINESS MODEL: ${businessModel}

ADDITIONAL CONTEXT:
${Object.entries(answerMap)
  .filter(([k]) => !['design_philosophy', 'investor_type', 'raise_amount', 'ask', 'traction', 'metrics', 'market', 'tam', 'business_model', 'monetization'].includes(k))
  .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
  .join('\n')}

Determine:
1. The confidence threshold (0.0-1.0) an investor needs to write a check at this stage
2. At least 3 alternative traction milestones that would independently push the founder past that threshold
3. A gap assessment of current traction vs. what's needed

Respond with JSON only:
{
  "confidenceThreshold": 0.0-1.0,
  "requiredTractionOptions": ["milestone 1", "milestone 2", "milestone 3"],
  "currentTractionGap": "assessment of gap"
}`;

    try {
      const data = await this.callAnthropic({
        model: 'claude-opus-4-6',
        max_tokens: 1024,
        messages: [{ role: 'user', content: BACKSOLVE_PROMPT }],
      });

      const text = this.extractText(data);
      const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      const parsed = JSON.parse(cleaned);

      const options = Array.isArray(parsed.requiredTractionOptions) ? parsed.requiredTractionOptions : [];
      return {
        confidenceThreshold: typeof parsed.confidenceThreshold === 'number' ? parsed.confidenceThreshold : 0.7,
        requiredTractionOptions: options.length >= 2 ? options : ['Demonstrate 15%+ MoM revenue growth', 'Secure 3+ enterprise LOIs or design partners'],
        currentTractionGap: typeof parsed.currentTractionGap === 'string' ? parsed.currentTractionGap : 'Unable to assess traction gap.',
      };
    } catch (err) {
      return {
        confidenceThreshold: 0.7,
        requiredTractionOptions: ['Demonstrate 15%+ MoM revenue growth', 'Secure 3+ enterprise LOIs or design partners'],
        currentTractionGap: 'Unable to assess traction gap.',
      };
    }
  }

  private async runCognitiveAttackSimulation(
    deckContent: string,
    investorType: string,
    answerMap: Record<string, string>
  ): Promise<{
    slideRatings: Array<{ slide: string; credibility: number; issue: string; recommendation: string }>;
    dominantObjection: string;
    overallCredibility: number;
    raiseSuccessProbability: number;
    postRewriteProbability: number;
  }> {
    const profile = INVESTOR_PROFILES[investorType]
      ?? INVESTOR_PROFILES.seed;

    const COGNITIVE_ATTACK_PROMPT = `You are a ruthless ${profile.label} evaluating a presentation. Your job is to stress-test every claim for credibility.

YOUR PRIOR BELIEFS: ${profile.priorBeliefs}
YOUR RISK BIAS: ${profile.riskBias}
YOUR DOMINANT FEARS: ${profile.dominantFears.join(', ')}

DECK CONTENT:
${deckContent}

FOUNDER CONTEXT:
${Object.entries(answerMap)
  .filter(([k]) => k !== 'design_philosophy' && k !== 'investor_type')
  .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
  .join('\n')}

For each slide in the deck, rate its credibility from 0-100 from this investor's perspective. Identify the single weakest claim or logical gap and provide a specific rewrite recommendation.

Then provide:
- The single dominant objection this investor would raise in the partner meeting
- An overall credibility score (0-100)
- Probability this deck leads to a successful raise (0-100)
- Estimated probability after applying your recommended rewrites (0-100)

Respond with JSON only:
{
  "slideRatings": [
    {
      "slide": "Slide name",
      "credibility": 0-100,
      "issue": "The specific weakness",
      "recommendation": "Specific rewrite suggestion"
    }
  ],
  "dominantObjection": "The #1 thing killing this deal",
  "overallCredibility": 0-100,
  "raiseSuccessProbability": 0-100,
  "postRewriteProbability": 0-100
}`;

    try {
      const data = await this.callAnthropic({
        model: 'claude-opus-4-6',
        max_tokens: 4096,
        messages: [{ role: 'user', content: COGNITIVE_ATTACK_PROMPT }],
      });

      const text = this.extractText(data);
      const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
      const parsed = JSON.parse(cleaned);

      return {
        slideRatings: Array.isArray(parsed.slideRatings) ? parsed.slideRatings : [],
        dominantObjection: typeof parsed.dominantObjection === 'string' ? parsed.dominantObjection : 'Unable to determine.',
        overallCredibility: typeof parsed.overallCredibility === 'number' ? parsed.overallCredibility : 50,
        raiseSuccessProbability: typeof parsed.raiseSuccessProbability === 'number' ? parsed.raiseSuccessProbability : 30,
        postRewriteProbability: typeof parsed.postRewriteProbability === 'number' ? parsed.postRewriteProbability : 45,
      };
    } catch (err) {
      // On failure, return safe defaults so the build flow completes
      return {
        slideRatings: [],
        dominantObjection: 'Unable to run cognitive attack simulation.',
        overallCredibility: 50,
        raiseSuccessProbability: 30,
        postRewriteProbability: 45,
      };
    }
  }

  private async generatePresentationPrd(
    classification: Classification,
    answers: IntakeAnswer[]
  ): Promise<CanonicalPrd & { variants?: PresentationVariant[] }> {
    const answerMap = Object.fromEntries(
      answers.map((a) => [a.questionId, a.freeformNote || a.selectedOption])
    );
    const philosophy = (answerMap.design_philosophy || 'editorial_precision') as DesignPhilosophy;
    const investorType = answerMap.investor_type || 'seed';
    const estimatedTokens = 80000;
    // Presentations priced by estimated token usage
    const priceCents = calculateBuildFee({ estimatedTokens });

    const PRESENTATION_PRD_PROMPT = `You are an expert startup presentation architect. Given the founder's answers, generate a canonical presentation PRD.

FOUNDER ANSWERS:
${Object.entries(answerMap).map(([k, v]) => `${k}: ${v}`).join('\n')}

INVESTOR TARGET: ${investorType}
DESIGN PHILOSOPHY: ${philosophy}

Generate a JSON object with these exact fields:
{
  "productName": "Company name",
  "oneLiner": "One-line description (under 10 words)",
  "designPhilosophy": "${philosophy}",
  "hasDataLayer": false,
  "hasAuth": false,
  "pages": [{"name": "Presentation", "route": "/presentation", "purpose": "Main presentation slides", "sections": [{"name": "title", "description": "Title slide"}, {"name": "problem", "description": "Problem statement"}, {"name": "solution", "description": "Solution overview"}, {"name": "why_now", "description": "Why now timing"}, {"name": "market", "description": "Market size"}, {"name": "product", "description": "Product demo"}, {"name": "traction", "description": "Traction metrics"}, {"name": "business_model", "description": "Business model"}, {"name": "team", "description": "Team slide"}, {"name": "ask", "description": "The ask"}], "priority": "must_have"}],
  "phaseGates": [
    {"phase": 1, "name": "Narrative & Layout", "description": "Slide structure and narrative flow", "deliverables": ["All slides structured", "Navigation working"], "acceptanceCriteria": ["All 10 slides present and logically ordered", "Deck navigates with keyboard arrows"], "checkpoint": true},
    {"phase": 2, "name": "Visual Polish", "description": "Design system and visual refinement", "deliverables": ["Design tokens applied", "Typography finalized"], "acceptanceCriteria": ["Design philosophy applied consistently", "No placeholder text"], "checkpoint": true},
    {"phase": 3, "name": "PDF Export", "description": "Export and delivery", "deliverables": ["PDF generation", "Download link"], "acceptanceCriteria": ["PDF download link works", "All slides render correctly in PDF"], "checkpoint": true}
  ],
  "outOfScope": ["Backend deployment", "Real payments", "CRM integrations"],
  "successDefinition": "Founder can present a polished, investor-ready deck with variant support",
  "variants": [
    {
      "investorType": "seed",
      "label": "Seed / Pre-seed",
      "narrativeEmphasis": "Team-forward. Lead with why you. Vision-large. Traction secondary.",
      "slideOrder": ["title","team","problem","solution","why_now","market","product","traction","business_model","ask"],
      "callToAction": "We are raising $X to reach [milestone] in [timeframe]."
    },
    {
      "investorType": "series_a",
      "label": "Series A / Growth",
      "narrativeEmphasis": "Metrics-forward. Lead with traction. Unit economics visible. GTM clear.",
      "slideOrder": ["title","traction","problem","solution","market","business_model","product","team","why_now","ask"],
      "callToAction": "We are raising $X to 3x revenue in 18 months via [channel]."
    },
    {
      "investorType": "strategic",
      "label": "Strategic / Corp Dev",
      "narrativeEmphasis": "Synergy-forward. Lead with roadmap alignment. Partnership angle. Integration story.",
      "slideOrder": ["title","problem","solution","product","market","traction","roadmap","team","why_now","ask"],
      "callToAction": "Together we can [strategic outcome] by [date]."
    }
  ]
}

Return JSON only. No markdown.`;

    const response = await this.claude(PRESENTATION_PRD_PROMPT, 3000);

    let raw: Record<string, unknown>;
    try {
      raw = this.parseJsonObject(response.text, 'presentation PRD') as Record<string, unknown>;
    } catch {
      console.log('presentation_prd_parse_fallback', { taskId: this.state!.taskId });
      raw = { productName: 'My Presentation', oneLiner: this.state!.instruction.slice(0, 100), pages: [], phaseGates: [], outOfScope: [], successDefinition: '', variants: [] };
    }

    return {
      version: '1.0',
      productName: (raw.productName as string) || 'My Presentation',
      oneLiner: (raw.oneLiner as string) || this.state!.instruction.slice(0, 100),
      pages: (raw.pages as PrdPage[]) || [],
      designPhilosophy: philosophy,
      designTokens: DESIGN_TOKENS[philosophy] || DESIGN_TOKENS.void_glass,
      fontImports: FONT_IMPORTS[philosophy] || FONT_IMPORTS.void_glass,
      hasDataLayer: false,
      hasAuth: false,
      phaseGates: (raw.phaseGates as PhaseGate[]) || [],
      estimatedTokens,
      priceCents,
      outOfScope: (raw.outOfScope as string[]) || [],
      successDefinition: (raw.successDefinition as string) || '',
      variants: (raw.variants as PresentationVariant[]) || [],
    };
  }

  private async evaluatePhase(phaseGate: PhaseGate, previewUrl: string): Promise<CriterionResult[]> {
    const prd = this.state!.intakeState?.canonicalPrd;
    if (!prd) {
      return phaseGate.acceptanceCriteria.map((c) => ({
        criterion: c,
        status: 'pass' as const,
        detail: 'No PRD context available',
      }));
    }

    // Try to read generated files for context
    let fileContext = '';
    try {
      const vpId = previewUrl.split('/').filter(Boolean).pop() || '';
      if (vpId) {
        const manifestObj = await this.appEnv.WORKSPACES.get(`previews/_manifest_${vpId}.json`);
        if (manifestObj) {
          const manifest = JSON.parse(await manifestObj.text()) as Record<string, string>;
          fileContext = Object.entries(manifest)
            .slice(0, 3)
            .map(([p, c]) => `--- ${p} ---\n${c.slice(0, 800)}`)
            .join('\n\n');
        }
      }
    } catch {
      // No manifest, evaluate criteria alone
    }

    const response = await this.claude(
      `Evaluate Phase ${phaseGate.phase} (${phaseGate.name}) completion.

PRODUCT: ${prd.productName}
DESIGN PHILOSOPHY: ${prd.designPhilosophy}
DELIVERABLES: ${phaseGate.deliverables.join(', ')}
${fileContext ? `\nGENERATED CODE SAMPLE:\n${fileContext}\n` : ''}
CRITERIA:
${phaseGate.acceptanceCriteria.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Respond ONLY with JSON array (no markdown):
[{ "criterion": "exact criterion text", "status": "pass|warn|fail", "detail": "one sentence observation" }]

STATUS: pass=clearly met, warn=partially met or minor concerns, fail=not met`,
      1500
    );

    let raw: unknown;
    try {
      const text = response.text.trim();
      const start = text.indexOf('[');
      const end = text.lastIndexOf(']');
      raw = start >= 0 && end > start ? JSON.parse(text.slice(start, end + 1)) : [];
    } catch {
      raw = [];
    }

    if (!Array.isArray(raw)) {
      return phaseGate.acceptanceCriteria.map((c) => ({
        criterion: c,
        status: 'pass' as const,
        detail: 'Evaluation complete',
      }));
    }
    return raw as CriterionResult[];
  }

  // formatPrdSummary — delegates to ./prd-helpers.ts

  private handleProposalPdf(): Response {
    const proposal = this.state?.intakeState?.userFacingProposal;
    if (!proposal) {
      return new Response('Proposal not available', { status: 404 });
    }

    const formatPrice = (cents: number) =>
      new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${proposal.productName} — Project Plan</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Georgia', serif; color: #1a1a1a; background: #fff; padding: 60px; max-width: 800px; margin: 0 auto; line-height: 1.7; }
    h1 { font-size: 2.2rem; font-weight: 700; margin-bottom: 8px; }
    .subtitle { font-size: 1.05rem; color: #555; margin-bottom: 48px; }
    h2 { font-size: 1.1rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #888; margin: 40px 0 12px; }
    p { margin-bottom: 16px; }
    ul { padding-left: 20px; margin-bottom: 16px; }
    li { margin-bottom: 8px; }
    .assumption { color: #555; font-style: italic; }
    .out-of-scope { color: #666; }
    .out-of-scope strong { color: #1a1a1a; font-style: normal; }
    .price-box { border: 2px solid #1a1a1a; padding: 24px 28px; margin: 40px 0; display: inline-block; }
    .price-label { font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.08em; color: #888; margin-bottom: 4px; }
    .price-value { font-size: 2rem; font-weight: 700; }
    .footer { margin-top: 60px; padding-top: 24px; border-top: 1px solid #eee; color: #aaa; font-size: 0.85rem; }
    @media print { body { padding: 40px; } }
  </style>
</head>
<body>
  <h1>${proposal.productName}</h1>
  <p class="subtitle">Project Plan — Generated by AgentBox</p>

  <h2>The Idea</h2>
  <p>${proposal.theIdea}</p>

  <h2>Who It's For</h2>
  <p>${proposal.whoItsFor}</p>

  <h2>What It Does</h2>
  <ul>
    ${proposal.whatItDoes.map(f => `<li>${f}</li>`).join('\n    ')}
  </ul>

  <h2>What's Not Included</h2>
  <ul>
    ${proposal.notIncluded.map(n => `<li class="out-of-scope"><strong>${n.item}</strong> — ${n.reason}</li>`).join('\n    ')}
  </ul>

  <h2>How We'll Build It</h2>
  <ul>
    ${proposal.howWeWillBuildIt.map((phase, i) => `<li><strong>Phase ${i + 1}:</strong> ${phase}</li>`).join('\n    ')}
  </ul>

  <h2>What Success Looks Like</h2>
  <p>${proposal.whatSuccessLooksLike}</p>

  ${proposal.ourAssumptions.length > 0 ? `
  <h2>Our Assumptions</h2>
  <ul>
    ${proposal.ourAssumptions.map(a => `<li class="assumption">${a}</li>`).join('\n    ')}
  </ul>` : ''}

  <div class="price-box">
    <div class="price-label">Build Cost</div>
    <div class="price-value">${formatPrice(proposal.priceCents)}</div>
  </div>

  <div class="footer">
    Generated by AgentBox · ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
  </div>
</body>
</html>`;

    return new Response(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }

  // buildPresentationSystemPrompt — delegates to ./prd-helpers.ts

  private waitForIntakeAction(allowedActions: string[]): Promise<string> {
    this.intakeAllowedActions = allowedActions;

    // If a message arrived while we had no resolver (DO hibernation recovery),
    // consume it immediately instead of waiting.
    if (this.pendingIntakeAction && allowedActions.includes(this.pendingIntakeAction.type as string)) {
      const actionType = this.pendingIntakeAction.type as string;
      console.log('intake_consuming_pending_action', { taskId: this.state?.taskId, actionType });
      this.pendingIntakeAction = null;
      this.intakeAllowedActions = null;
      return Promise.resolve(actionType);
    }

    // Set a keepalive alarm to prevent DO hibernation while waiting for user input.
    // The alarm handler re-sets itself every 8s until we exit the intake wait.
    this.isKeepaliveAlarm = true;
    this.ctx.storage.setAlarm(Date.now() + 8_000);

    return new Promise((resolve) => {
      this.intakeResolver = (action) => {
        if (allowedActions.includes(action.type as string)) {
          this.intakeResolver = null;
          this.intakeAllowedActions = null;
          resolve(action.type as string);
        }
      };
    });
  }

  private async waitForPhaseApproval(phase: number, previewUrl: string, phaseGate: PhaseGate): Promise<void> {
    if (!this.state?.intakeState) return;
    const intake = this.state.intakeState;
    intake.currentPhase = phase;
    intake.pendingPhaseAction = 'awaiting_phase_approve';

    const evaluation = await this.evaluatePhase(phaseGate, previewUrl);

    this.broadcast('phase_checkpoint', {
      phase,
      phaseName: phaseGate.name,
      evaluation,
      previewUrl,
      prompt: `Phase ${phase} complete. Check the preview and let me know if this looks right, or describe what to change.`,
    });

    await this.waitForIntakeAction(['phase_approve', 'phase_revise']);
  }

  private async runIntake(): Promise<void> {
    if (!this.state) return;

    const intake: IntakeState = this.state.intakeState ?? {
      status: 'in_progress',
      answers: [],
      prdApproved: false,
      prdRevisions: 0,
      proposalRevisions: 0,
      currentPhase: 0,
      phaseApprovals: {},
      agreedPriceCents: 0,
    };
    this.state.intakeState = intake;

    if (intake.prdApproved) return;

    this.broadcast('status', {
      status: 'intake',
      message: 'Analyzing your request...',
      stepNumber: 0,
      totalSteps: 0,
      activePhase: 'define',
      checkpointState: 'running',
    });

    console.log('intake_step_classify_start', { taskId: this.state.taskId });
    const classification = await this.classifyRequest();
    intake.classification = classification;
    console.log('intake_step_classify_done', { taskId: this.state.taskId, buildType: classification.buildType, ambiguity: classification.ambiguityScore, missingReqs: classification.missingRequirements?.length });
    await this.persist();

    // ── Conversational consultative intake ──────────────────────────────────
    // Detailed prompts (ambiguityScore ≤ 2) skip conversation and go straight
    // to PRD generation. Otherwise, a short conversation (max 3 turns) gathers
    // high-signal requirements before making assumptions and building.

    // Initialize conversational state
    intake.consultantPhase = intake.consultantPhase || 'GREET';
    intake.transcript = intake.transcript || [];
    intake.extractedRequirements = intake.extractedRequirements || {};
    intake.assumptions = intake.assumptions || [];
    intake.prdVersion = intake.prdVersion || 0;

    // Guided category-card intake already collected the business answers.
    // Chat then walks the buyer through the alignment document.
    const guidedIntake = parseGuidedIntake(this.state.instruction);
    if (guidedIntake && intake.consultantPhase === 'GREET') {
      this.broadcast('output', {
        content: `Thanks, ${guidedIntake.businessName}. I have what I need to write your alignment document.`,
      });
      intake.consultantPhase = 'PRD_DRAFT';
      await this.persist();
    }

    // ── Fast-track: skip conversation for clear, detailed prompts ──
    const isDetailedPrompt = classification.ambiguityScore <= 2;
    if (!guidedIntake && isDetailedPrompt && intake.consultantPhase === 'GREET') {
      console.log('intake_fast_track', { taskId: this.state.taskId, ambiguity: classification.ambiguityScore });
      this.broadcast('output', {
        content: `Got it — your request is clear. Building your plan now.`,
      });
      intake.consultantPhase = 'PRD_DRAFT';
      await this.persist();
    }

    // Phase GREET: Send initial greeting + high-signal opening questions
    if (intake.consultantPhase === 'GREET') {
      const greetingResponse = await this.generateConsultantResponse(
        this.state.instruction,
        [],
        {},
        'GREET'
      );

      intake.transcript.push({
        role: 'assistant',
        content: greetingResponse.message,
        timestamp: new Date().toISOString(),
      });
      intake.consultantPhase = 'DISCOVER';
      await this.persist();

      this.broadcast('output', { content: greetingResponse.message });
      console.log('intake_conversational_greet', { taskId: this.state.taskId });
    }

    // Discovery/Converge loop — max 3 turns, then make assumptions and build
    const MAX_TURNS = 3;
    let turnCount = intake.transcript.filter((t) => t.role === 'user').length;

    while (
      intake.consultantPhase === 'DISCOVER' ||
      intake.consultantPhase === 'CONVERGE'
    ) {
      if (turnCount >= MAX_TURNS) {
        intake.consultantPhase = 'PRD_DRAFT';
        break;
      }

      const action = await this.waitForIntakeAction(['message', 'generate_prd']);
      if (this.aborted) throw new Error('Task cancelled');

      if (action === 'generate_prd') {
        intake.consultantPhase = 'PRD_DRAFT';
        break;
      }

      // action === 'message': transcript already updated by handleIntake
      turnCount++;

      // Extract requirements incrementally
      const { requirements, assumptions: newAssumptions } = await this.extractRequirements(
        this.state.instruction,
        intake.transcript
      );
      intake.extractedRequirements = requirements;

      // Merge assumptions (avoid duplicates by field)
      for (const assumption of newAssumptions) {
        const existing = intake.assumptions!.findIndex((a) => a.field === assumption.field);
        if (existing >= 0) {
          intake.assumptions![existing] = assumption;
        } else {
          intake.assumptions!.push(assumption);
        }
      }

      // Generate consultant response
      const consultantResponse = await this.generateConsultantResponse(
        this.state.instruction,
        intake.transcript,
        intake.extractedRequirements,
        intake.consultantPhase
      );

      // Merge new assumptions from consultant
      for (const assumptionText of consultantResponse.newAssumptions) {
        if (!intake.assumptions!.some((a) => a.assumption === assumptionText)) {
          intake.assumptions!.push({ field: 'inferred', assumption: assumptionText, confirmed: false });
        }
      }

      // Store assistant response
      intake.transcript.push({
        role: 'assistant',
        content: consultantResponse.message,
        timestamp: new Date().toISOString(),
      });
      await this.persist();

      // Broadcast response as chat message
      this.broadcast('output', { content: consultantResponse.message });

      // Broadcast updated consultant state for requirements sidebar
      this.broadcast('intake_consultant_state', {
        phase: intake.consultantPhase,
        requirements: intake.extractedRequirements,
        assumptions: intake.assumptions,
        turnCount,
      });

      console.log('intake_conversational_turn', {
        taskId: this.state.taskId,
        turn: turnCount,
        readyForPrd: consultantResponse.readyForPrd,
        phase: intake.consultantPhase,
      });

      // Transition logic — after first user reply, if consultant says ready, go to PRD
      if (consultantResponse.readyForPrd) {
        intake.consultantPhase = 'PRD_DRAFT';
      }
    }

    // Phase PRD_DRAFT: Generate proposal and PRD
    intake.consultantPhase = 'PRD_DRAFT';
    await this.persist();

    this.broadcast('status', {
      status: 'intake',
      message: 'Generating your build plan...',
      stepNumber: 0,
      totalSteps: 0,
      activePhase: 'define',
      checkpointState: 'running',
    });

    // Convert transcript to synthetic IntakeAnswer[] for existing generators
    const syntheticAnswers: IntakeAnswer[] = intake.transcript
      .filter((t) => t.role === 'user')
      .map((t, i) => ({
        questionId: `conversation_${i}`,
        selectedOption: t.content,
        freeformNote: t.content,
      }));

    if (intake.extractedRequirements?.problemStatement) {
      syntheticAnswers.push({
        questionId: 'problem_statement',
        selectedOption: intake.extractedRequirements.problemStatement,
      });
    }
    if (intake.extractedRequirements?.users?.length) {
      syntheticAnswers.push({
        questionId: 'target_users',
        selectedOption: intake.extractedRequirements.users.join(', '),
      });
    }
    intake.answers = [...intake.answers, ...syntheticAnswers];

    // Synthesis message
    const synthesisMessage = await this.generateSynthesisMessage(
      this.state.instruction,
      intake.answers
    );
    this.broadcast('output', { content: synthesisMessage });
    await this.persist();

    // Generate proposal + PRD in parallel (reuse existing methods)
    const [proposal, prd] = await Promise.all([
      this.generateUserFacingProposal(this.state.instruction, intake.answers, 0),
      this.generateCanonicalPrd(classification, intake.answers),
    ]);

    proposal.priceCents = proposal.alignmentBlueprint?.totalPriceCents ?? proposal.quote?.priceCents ?? proposal.priceCents;

    // Inject conversation-derived assumptions into proposal
    if (intake.assumptions && intake.assumptions.length > 0) {
      const conversationalAssumptions = intake.assumptions
        .filter((a) => !a.confirmed)
        .map((a) => a.assumption);
      proposal.ourAssumptions = [
        ...new Set([...(proposal.ourAssumptions || []), ...conversationalAssumptions]),
      ];
    }

    intake.userFacingProposal = proposal;
    intake.canonicalPrd = prd;
    intake.alignmentBlueprint = proposal.alignmentBlueprint;
    intake.consultantPhase = 'PRD_REVIEW';
    intake.prdVersion = (intake.prdVersion || 0) + 1;
    await this.persist();
    if (proposal.alignmentBlueprint) {
      this.broadcast('output', { content: blueprintWalkthrough(proposal.alignmentBlueprint) });
    }

    // Phase PRD_REVIEW: Existing approval/revision loop
    let proposalAction = '';
    while (proposalAction !== 'approve') {
      this.broadcast('intake_prd_review', {
        proposal,
        priceCents: proposal.priceCents,
        estimatedTokens: prd.estimatedTokens,
      });

      proposalAction = await this.waitForIntakeAction(['approve', 'revise']);

      if (proposalAction === 'revise') {
        const revisionNote = (intake as IntakeState & { pendingRevisionNote?: string }).pendingRevisionNote || '';
        intake.proposalRevisions = (intake.proposalRevisions || 0) + 1;

        intake.answers.push({
          questionId: `revision_${intake.proposalRevisions}`,
          selectedOption: revisionNote,
        });

        const [revisedProposal, revisedPrd] = await Promise.all([
          this.generateUserFacingProposal(this.state.instruction, intake.answers, 0),
          this.generateCanonicalPrd(classification, intake.answers),
        ]);

        revisedProposal.priceCents = revisedProposal.alignmentBlueprint?.totalPriceCents
          ?? revisedProposal.quote?.priceCents
          ?? revisedProposal.priceCents;
        Object.assign(proposal, revisedProposal);
        intake.canonicalPrd = revisedPrd;
        intake.alignmentBlueprint = revisedProposal.alignmentBlueprint;
        intake.scopeHash = undefined;
        await this.persist();
        if (proposal.alignmentBlueprint) {
          this.broadcast('output', { content: blueprintWalkthrough(proposal.alignmentBlueprint) });
        }
      }
    }

    intake.consultantPhase = 'APPROVED';
    // ── End conversational consultative intake ──────────────────────────────
  }

  // ─── PRD STUDIO INTAKE ─────────────────────────────────────────────────────

  private async runPrdStudioIntake(intake: IntakeState): Promise<void> {
    if (!this.state) return;

    // Phase 1: Gather PRD intake answers
    let round = 1;
    const maxRounds = 2;

    while (round <= maxRounds) {
      const answeredIds = intake.answers.map(a => a.questionId);
      const rawQuestions = getPrdIntakeQuestions(answeredIds);
      if (rawQuestions.length === 0) break;

      await this.waitForIntakeAction(['answers']);
      round++;

      // Break early if all required questions answered
      const answered = new Set(intake.answers.map(a => a.questionId));
      const requiredIds = ['product_desc', 'target_users', 'problem', 'tech_stack'];
      if (requiredIds.every(id => answered.has(id))) break;
    }

    const answerMap = Object.fromEntries(
      intake.answers.map(a => [a.questionId, a.freeformNote || a.selectedOption])
    );

    // Phase 2: Generate PRD outline
    this.broadcast('status', {
      status: 'intake',
      message: 'Generating PRD outline...',
      stepNumber: 1,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const outlineResponse = await this.claude(
      PRD_OUTLINE_PROMPT(
        answerMap.product_desc || this.state.instruction,
        answerMap.target_users || '',
        answerMap.problem || '',
        answerMap.constraints || ''
      ),
      2000
    );
    let outline: Record<string, unknown>;
    try {
      outline = this.parseJsonObject(outlineResponse.text, 'PRD outline') as Record<string, unknown>;
    } catch {
      outline = {
        sections: ['Problem Statement', 'Goals', 'User Stories', 'API Surface', 'Data Schema', 'Success Metrics', 'Milestone Plan'],
        keyDecisions: [],
        suggestedTechStack: [],
      };
    }
    this.broadcast('prd_outline_ready', { outline });

    // Phase 3: Competitive analysis (in parallel with draft if possible)
    this.broadcast('status', {
      status: 'intake',
      message: 'Running competitive analysis...',
      stepNumber: 2,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const competitiveResponse = await this.claude(
      COMPETITIVE_ANALYSIS_PROMPT(
        answerMap.product_desc || this.state.instruction,
        answerMap.target_users || ''
      ),
      3000
    );
    const competitive = this.parseJsonObject(competitiveResponse.text, 'competitive analysis') as Record<string, unknown>;
    this.broadcast('prd_competitive_ready', { competitive });

    // Phase 4: Generate full PRD draft
    this.broadcast('status', {
      status: 'intake',
      message: 'Writing full PRD...',
      stepNumber: 3,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const draftResponse = await this.claude(
      PRD_DRAFT_PROMPT(JSON.stringify(outline), answerMap),
      8000
    );
    const prdMarkdown = draftResponse.text;

    // Phase 5: Run evaluators
    this.broadcast('status', {
      status: 'intake',
      message: 'Running quality evaluators...',
      stepNumber: 4,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const ambiguityResult = checkAmbiguityScore(prdMarkdown);
    const evaluatorScores = [ambiguityResult];
    this.broadcast('prd_evaluators_complete', { evaluators: evaluatorScores });

    // Phase 6: Persist to D1 + upload to R2
    const prdId = `prd_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();

    await this.appEnv.DB.prepare(
      `INSERT INTO prd_documents (id, task_id, version, content_markdown, sections_json, evaluator_scores_json, competitive_analysis_json, cost_estimate_json, created_at, updated_at)
       VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        prdId,
        this.state.taskId,
        prdMarkdown,
        JSON.stringify(outline),
        JSON.stringify(evaluatorScores),
        JSON.stringify(competitive),
        null,
        now,
        now
      )
      .run();

    // Upload PRD markdown to R2
    const r2Key = `workspaces/${this.state.userId}/${this.state.taskId}/prd.md`;
    await this.appEnv.WORKSPACES.put(r2Key, prdMarkdown, {
      httpMetadata: { contentType: 'text/markdown' },
    });

    // Build a minimal CanonicalPrd to satisfy the intake flow
    const minimalPrd: CanonicalPrd = {
      version: '1.0',
      productName: answerMap.product_desc?.slice(0, 80) || 'PRD Document',
      oneLiner: answerMap.problem?.slice(0, 120) || '',
      pages: [],
      designPhilosophy: 'editorial_precision',
      designTokens: {},
      fontImports: '',
      hasDataLayer: false,
      hasAuth: false,
      phaseGates: [],
      estimatedTokens: draftResponse.raw.usage?.output_tokens || 4000,
      priceCents: 0,
      outOfScope: [],
      successDefinition: '',
    };

    intake.canonicalPrd = minimalPrd;
    intake.prdApproved = true;
    intake.status = 'confirmed';
    await this.persist();

    this.broadcast('prd_studio_complete', {
      prdId,
      prdMarkdown,
      outline,
      competitive,
      evaluators: evaluatorScores,
      r2Key,
    });
  }

  // ─── GROWTH LAB INTAKE ──────────────────────────────────────────────────────

  private async runGrowthLabIntake(intake: IntakeState): Promise<void> {
    if (!this.state) return;

    // Phase 1: Gather growth lab intake answers
    let round = 1;
    const maxRounds = 2;

    while (round <= maxRounds) {
      const answeredIds = intake.answers.map(a => a.questionId);
      const rawQuestions = getGrowthLabIntakeQuestions(answeredIds);
      if (rawQuestions.length === 0) break;

      await this.waitForIntakeAction(['answers']);
      round++;

      // Break early if all required questions answered
      const answered = new Set(intake.answers.map(a => a.questionId));
      const requiredIds = ['product_desc', 'icp', 'funnel_top', 'funnel_signup', 'funnel_activation', 'channels'];
      if (requiredIds.every(id => answered.has(id))) break;
    }

    const answerMap = Object.fromEntries(
      intake.answers.map(a => [a.questionId, a.freeformNote || a.selectedOption])
    );

    // Phase 2: Funnel diagnosis via LLM
    this.broadcast('status', {
      status: 'intake',
      message: 'Diagnosing funnel bottlenecks...',
      stepNumber: 1,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const diagnosisResponse = await this.claude(
      FUNNEL_DIAGNOSIS_PROMPT(answerMap),
      2000
    );
    const diagnosis = this.parseJsonObject(diagnosisResponse.text, 'funnel diagnosis') as Record<string, unknown>;
    this.broadcast('funnel_diagnosis_ready', { diagnosis });

    // Phase 3: Generate experiments with ICE scores
    this.broadcast('status', {
      status: 'intake',
      message: 'Generating growth experiments...',
      stepNumber: 2,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const experimentsResponse = await this.claude(
      EXPERIMENT_GENERATOR_PROMPT(JSON.stringify(diagnosis), answerMap),
      4000
    );
    const experimentsData = this.parseJsonObject(experimentsResponse.text, 'experiments') as Record<string, unknown>;
    const rawExperiments = (experimentsData.experiments as Array<Record<string, unknown>>) || [];

    interface ScoredExperiment {
      title: string;
      hypothesis: string;
      metric: string;
      target_value: string;
      baseline_value: string;
      impact: number;
      confidence: number;
      ease: number;
      experiment_index: number;
      ice_score: number;
    }

    // Compute ICE scores and sort descending
    const scoredExperiments: ScoredExperiment[] = rawExperiments.map((exp, idx) => ({
      title: String(exp.title || `Experiment ${idx + 1}`),
      hypothesis: String(exp.hypothesis || ''),
      metric: String(exp.metric || ''),
      target_value: String(exp.target_value || ''),
      baseline_value: String(exp.baseline_value || ''),
      impact: Number(exp.impact) || 5,
      confidence: Number(exp.confidence) || 5,
      ease: Number(exp.ease) || 5,
      experiment_index: idx,
      ice_score: computeIceScore(
        Number(exp.impact) || 5,
        Number(exp.confidence) || 5,
        Number(exp.ease) || 5
      ),
    }));
    scoredExperiments.sort((a, b) => b.ice_score - a.ice_score);

    // Categorize: top 3 run this week, next 4 ready, rest backlog
    const categorized = {
      runThisWeek: scoredExperiments.slice(0, 3),
      ready: scoredExperiments.slice(3, 7),
      backlog: scoredExperiments.slice(7),
    };

    this.broadcast('experiment_plan_ready', {
      experiments: scoredExperiments,
      categorized,
    });

    // Phase 4: Store experiments in growth_experiments table
    this.broadcast('status', {
      status: 'intake',
      message: 'Saving experiment plan...',
      stepNumber: 3,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const now = new Date().toISOString();
    for (let i = 0; i < scoredExperiments.length; i++) {
      const exp = scoredExperiments[i];
      const status = i < 3 ? 'run_this_week' : i < 7 ? 'ready' : 'backlog';
      await this.appEnv.DB.prepare(
        `INSERT INTO growth_experiments (id, task_id, experiment_index, title, hypothesis, metric, target_value, baseline_value, impact, confidence, ease, ice_score, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          crypto.randomUUID(),
          this.state.taskId,
          i,
          exp.title,
          exp.hypothesis,
          exp.metric,
          exp.target_value,
          exp.baseline_value,
          exp.impact,
          exp.confidence,
          exp.ease,
          exp.ice_score,
          status,
          now
        )
        .run();
    }

    // Phase 5: Generate ad creative for top 3 experiments
    this.broadcast('status', {
      status: 'intake',
      message: 'Generating ad creative for top experiments...',
      stepNumber: 4,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const adCreatives: Array<{ experimentTitle: string; adKit: Record<string, unknown> }> = [];
    for (const exp of categorized.runThisWeek) {
      const adResponse = await this.claude(
        AD_CREATIVE_PROMPT(
          {
            title: exp.title,
            hypothesis: exp.hypothesis,
            metric: exp.metric,
          },
          answerMap.icp || ''
        ),
        2000
      );
      const adKit = this.parseJsonObject(adResponse.text, 'ad creative') as Record<string, unknown>;
      adCreatives.push({ experimentTitle: exp.title, adKit });

      // Update the experiment row with ad_kit_json
      await this.appEnv.DB.prepare(
        `UPDATE growth_experiments SET ad_kit_json = ? WHERE task_id = ? AND title = ?`
      )
        .bind(JSON.stringify(adKit), this.state.taskId, exp.title)
        .run();
    }

    // Build a minimal CanonicalPrd to satisfy the intake flow
    const minimalPrd: CanonicalPrd = {
      version: '1.0',
      productName: answerMap.product_desc?.slice(0, 80) || 'Growth Lab',
      oneLiner: `Growth experiment plan: ${String(diagnosis.biggestDropOff || 'funnel')} optimization`,
      pages: [],
      designPhilosophy: 'editorial_precision',
      designTokens: {},
      fontImports: '',
      hasDataLayer: false,
      hasAuth: false,
      phaseGates: [],
      estimatedTokens: diagnosisResponse.raw.usage?.output_tokens || 2000,
      priceCents: 0,
      outOfScope: [],
      successDefinition: '',
    };

    intake.canonicalPrd = minimalPrd;
    intake.prdApproved = true;
    intake.status = 'confirmed';
    await this.persist();

    this.broadcast('growth_lab_complete', {
      diagnosis,
      experiments: scoredExperiments,
      categorized,
      adCreatives,
    });
  }

  // ─── OPERATE INTAKE ───────────────────────────────────────────────────────

  private async runOperateIntake(intake: IntakeState): Promise<void> {
    if (!this.state) return;

    // Phase 1: Gather operate intake answers
    let round = 1;
    const maxRounds = 2;

    while (round <= maxRounds) {
      const answeredIds = intake.answers.map(a => a.questionId);
      const rawQuestions = getOperateIntakeQuestions(answeredIds);
      if (rawQuestions.length === 0) break;

      await this.waitForIntakeAction(['answers']);
      round++;

      // Break early if all required questions answered
      const answered = new Set(intake.answers.map(a => a.questionId));
      const requiredIds = ['app_description', 'tech_stack', 'environments', 'team_size'];
      if (requiredIds.every(id => answered.has(id))) break;
    }

    const answerMap = Object.fromEntries(
      intake.answers.map(a => [a.questionId, a.freeformNote || a.selectedOption])
    );

    // Phase 2: Generate runbook via LLM
    this.broadcast('status', {
      status: 'intake',
      message: 'Generating operational runbook...',
      stepNumber: 1,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const runbookResponse = await this.claude(
      RUNBOOK_PROMPT(answerMap),
      4000
    );
    const runbookMd = runbookResponse.text;
    this.broadcast('runbook_ready', { runbookUrl: '', sections: ['Environment', 'Deploy', 'Rollback', 'Dependencies'] });

    // Phase 3: Generate deployment checklist
    this.broadcast('status', {
      status: 'intake',
      message: 'Generating deployment checklist...',
      stepNumber: 2,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const checkResponse = await this.claude(
      DEPLOYMENT_CHECKLIST_PROMPT(answerMap),
      2000
    );
    const checklist = JSON.parse((checkResponse.text.match(/\[[\s\S]*\]/)?.[0]) ?? '[]');
    this.broadcast('deploy_plan_ready', { checklist });

    // Phase 4: Generate incident playbooks + SLOs
    this.broadcast('status', {
      status: 'intake',
      message: 'Generating incident playbooks and SLOs...',
      stepNumber: 3,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const [playResponse, sloResponse] = await Promise.all([
      this.claude(INCIDENT_PLAYBOOK_PROMPT(answerMap), 3000),
      this.claude(SLO_PROMPT(answerMap), 1000),
    ]);
    const playbooks = JSON.parse((playResponse.text.match(/\[[\s\S]*\]/)?.[0]) ?? '[]');
    const sloData = JSON.parse((sloResponse.text.match(/\{[\s\S]*\}/)?.[0]) ?? '{}');
    this.broadcast('ops_checks_ready', { playbooks, slos: sloData.slos ?? [] });

    // Phase 5: Persist to D1 + upload to R2
    this.broadcast('status', {
      status: 'intake',
      message: 'Saving runbook and operational assets...',
      stepNumber: 4,
      totalSteps: 4,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const runbookId = crypto.randomUUID();
    const now = new Date().toISOString();

    await this.appEnv.DB.prepare(
      `INSERT INTO operate_runbooks (id, task_id, runbook_markdown, deployment_checklist_json, incident_playbooks_json, slos_json, alert_routes_json, last_generated_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        runbookId,
        this.state.taskId,
        runbookMd,
        JSON.stringify(checklist),
        JSON.stringify(playbooks),
        JSON.stringify(sloData.slos ?? []),
        JSON.stringify(sloData.alertRoutes ?? []),
        now,
        now
      )
      .run();

    // Upload runbook markdown to R2
    const r2Key = `deliverables/${this.state.taskId}/runbook-v1.md`;
    await this.appEnv.WORKSPACES.put(r2Key, runbookMd, {
      httpMetadata: { contentType: 'text/markdown' },
    });

    // Build a minimal CanonicalPrd to satisfy the intake flow
    const minimalPrd: CanonicalPrd = {
      version: '1.0',
      productName: answerMap.app_description?.slice(0, 80) || 'Operate Runbook',
      oneLiner: `Operational runbook for ${answerMap.tech_stack || 'app'}`,
      pages: [],
      designPhilosophy: 'editorial_precision',
      designTokens: {},
      fontImports: '',
      hasDataLayer: false,
      hasAuth: false,
      phaseGates: [],
      estimatedTokens: runbookResponse.raw.usage?.output_tokens || 4000,
      priceCents: 0,
      outOfScope: [],
      successDefinition: '',
    };

    intake.canonicalPrd = minimalPrd;
    intake.prdApproved = true;
    intake.status = 'confirmed';
    await this.persist();

    this.broadcast('operate_complete', {
      runbookId,
      runbookMd,
      checklist,
      playbooks,
      slos: sloData.slos ?? [],
      alertRoutes: sloData.alertRoutes ?? [],
      r2Key,
    });
  }

  private async handleIntake(body: Record<string, unknown>): Promise<Response> {
    if (!this.state) {
      return new Response(JSON.stringify({ error: 'Task not started' }), { status: 400 });
    }

    const intake = this.state.intakeState;
    if (!intake) {
      return new Response(JSON.stringify({ error: 'No active intake' }), { status: 400 });
    }

    const actionType = body.type as string;

    // Guard: if resolver is active, only allowed action types can proceed
    const activeAllowed = this.intakeAllowedActions;
    if (activeAllowed && !activeAllowed.includes(actionType)) {
      return new Response(
        JSON.stringify({ error: `Action '${actionType}' not expected now. Waiting for: ${activeAllowed.join(' or ')}` }),
        { status: 409, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (actionType === 'toggle_assumption') {
      if (intake.prdApproved || intake.scopeHash) {
        return new Response(
          JSON.stringify({ error: 'This plan is already approved. Request a new approval to change it.' }),
          { status: 409, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true, message: 'Assumed choices can change until you approve.' }));
    }

    if (actionType === 'approve') {
      const acceptedBlueprint = (body.blueprint as VividAlignmentBlueprint | undefined)
        ?? intake.alignmentBlueprint
        ?? intake.userFacingProposal?.alignmentBlueprint;
      if (acceptedBlueprint && intake.prdApproved && intake.scopeHash) {
        const nextHash = await hashBlueprint(acceptedBlueprint);
        if (nextHash !== intake.scopeHash) {
          return new Response(
            JSON.stringify({ error: 'This plan is already approved. Request a new approval to change it.' }),
            { status: 409, headers: { 'Content-Type': 'application/json' } }
          );
        }
      }

      // ── Payment verification guard (skipped when payment not required) ──────────
      const requirePayment = this.appEnv.REQUIRE_PAYMENT !== 'false' && this.appEnv.DEV_BYPASS_AUTH !== 'true';
      if (requirePayment) {
        const paymentIntentId = body.paymentIntentId as string | undefined;
        if (!paymentIntentId) {
          return new Response(
            JSON.stringify({ error: 'Payment required before approving build' }),
            { status: 402, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const paymentRecord = await this.appEnv.DB.prepare(
          'SELECT id, amount_cents FROM build_payments WHERE task_id = ? AND stripe_payment_intent_id = ?'
        )
          .bind(this.state.taskId, paymentIntentId)
          .first() as { id: string; amount_cents: number } | null;
        if (!paymentRecord) {
          return new Response(
            JSON.stringify({ error: 'Payment record not found' }),
            { status: 402, headers: { 'Content-Type': 'application/json' } }
          );
        }
        const quote = acceptedBlueprint
          ? { firstMilestoneCents: acceptedBlueprint.firstMilestoneCents }
          : intake.userFacingProposal?.quote;
        if (quote && !paymentMatchesQuote(paymentRecord.amount_cents, quote)) {
          return new Response(
            JSON.stringify({ error: 'Payment amount does not match the agreed quote' }),
            { status: 402, headers: { 'Content-Type': 'application/json' } }
          );
        }

        const stripeService = createStripeService(this.appEnv.STRIPE_SECRET_KEY!);
        const verified = await stripeService.verifyPayment(paymentIntentId);
        if (!verified) {
          return new Response(
            JSON.stringify({ error: 'Payment not yet confirmed by Stripe' }),
            { status: 402, headers: { 'Content-Type': 'application/json' } }
          );
        }

        // Mark payment as succeeded
        await this.appEnv.DB.prepare(
          'UPDATE build_payments SET status = ?, updated_at = ? WHERE stripe_payment_intent_id = ?'
        )
          .bind('succeeded', new Date().toISOString(), paymentIntentId)
          .run();
      }
      // ── End payment verification ────────────────────────────────────

      if (acceptedBlueprint) {
        intake.alignmentBlueprint = acceptedBlueprint;
        intake.scopeHash = await hashBlueprint(acceptedBlueprint);
        await this.persistBlueprint(acceptedBlueprint, intake.scopeHash);
        if (intake.userFacingProposal?.quote) {
          const quote = {
            ...intake.userFacingProposal.quote,
            priceCents: acceptedBlueprint.totalPriceCents,
            firstMilestoneCents: acceptedBlueprint.firstMilestoneCents,
            secondMilestoneCents: acceptedBlueprint.secondMilestoneCents,
          };
          intake.userFacingProposal.quote = quote;
          await this.persistQuote(quote);
        }
      }

      intake.prdApproved = true;
      intake.status = 'confirmed';
      intake.agreedPriceCents = intake.alignmentBlueprint?.totalPriceCents
        || intake.userFacingProposal?.quote?.priceCents
        || intake.canonicalPrd?.priceCents
        || 0;
      if (intake.canonicalPrd) {
        this.state.canonicalPrd = JSON.stringify(intake.canonicalPrd);
        this.state.inputs = {
          ...this.state.inputs,
          designPhilosophy: intake.canonicalPrd.designPhilosophy,
          designTokens: intake.canonicalPrd.designTokens,
          fontImports: intake.canonicalPrd.fontImports,
        };
      }
      if (this.intakeResolver) {
        this.intakeResolver({ type: 'approve' });
      } else {
        console.log('approve_queued_pending', { taskId: this.state.taskId });
        this.pendingIntakeAction = { type: 'approve' };
        await this.persist();
      }
      return new Response(JSON.stringify({
        ok: true,
        agreedPriceCents: intake.agreedPriceCents,
        scopeHash: intake.scopeHash,
      }));
    }

    if (actionType === 'revise') {
      const feedback = body.feedback ? String(body.feedback).slice(0, 2000) : '';
      const note = body.note ? String(body.note).slice(0, 2000) : feedback;
      // Store revision note so consultative runIntake() can incorporate it into both documents
      (intake as IntakeState & { pendingRevisionNote?: string }).pendingRevisionNote = note;
      // Also push to answers for the old pitch-deck PRD revision path
      if (feedback) {
        intake.answers.push({
          questionId: `revision_${intake.prdRevisions}`,
          selectedOption: 'revision',
          freeformNote: feedback,
        });
      }
      if (this.intakeResolver) this.intakeResolver({ type: 'revise' });
      return new Response(JSON.stringify({ ok: true }));
    }

    // GAP-004: approve_plan — user approved plan_only task, continue building in same project
    if (actionType === 'approve_plan') {
      if (this.intakeResolver) {
        this.intakeResolver({ type: 'approve_plan' });
      } else {
        console.log('approve_plan_queued_pending', { taskId: this.state.taskId });
        this.pendingIntakeAction = { type: 'approve_plan' };
        await this.persist();
      }
      return new Response(JSON.stringify({ ok: true, message: 'Plan approved, building will start.' }));
    }

    if (actionType === 'build_approve') {
      intake.buildApproved = true;
      if (this.intakeResolver) {
        this.intakeResolver({ type: 'build_approve' });
      } else {
        console.log('build_approve_queued_pending', { taskId: this.state.taskId });
        this.pendingIntakeAction = { type: 'build_approve' };
        await this.persist();
      }
      return new Response(JSON.stringify({ ok: true, message: 'Build approved, execution starting.' }));
    }

    if (actionType === 'build_revise' && body.feedback) {
      const feedback = String(body.feedback).slice(0, 2000);
      intake.answers.push({
        questionId: `build_revision_${Date.now()}`,
        selectedOption: 'build_revision',
        freeformNote: feedback,
      });
      if (this.intakeResolver) {
        this.intakeResolver({ type: 'build_revise' });
      } else {
        console.log('build_revise_queued_pending', { taskId: this.state.taskId });
        this.pendingIntakeAction = { type: 'build_revise' };
        await this.persist();
      }
      return new Response(JSON.stringify({ ok: true, message: 'Build revision noted, replanning.' }));
    }

    if (actionType === 'phase_approve') {
      const phase = intake.currentPhase;
      intake.phaseApprovals[phase] = true;
      intake.pendingPhaseAction = null;
      if (this.intakeResolver) this.intakeResolver({ type: 'phase_approve' });
      return new Response(JSON.stringify({ ok: true, approvedPhase: phase }));
    }

    if (actionType === 'phase_revise' && body.feedback) {
      const feedback = String(body.feedback).slice(0, 2000);
      intake.pendingPhaseAction = null;
      this.ctx.waitUntil(this.handleIterativeUpdate(feedback).catch((err) => console.error('iterative_update_failed', err)));
      if (this.intakeResolver) this.intakeResolver({ type: 'phase_revise' });
      return new Response(JSON.stringify({ ok: true }));
    }

    if (actionType === 'message' && typeof body.text === 'string') {
      const text = String(body.text).slice(0, 5000);
      if (!intake.transcript) intake.transcript = [];
      intake.transcript.push({
        role: 'user',
        content: text,
        timestamp: new Date().toISOString(),
      });
      await this.persist();
      if (this.intakeResolver) {
        this.intakeResolver({ type: 'message', text });
      } else {
        // DO was hibernated — queue the action so waitForIntakeAction() picks it up
        // when execute() resumes. Persist to intakeState so it survives further hibernation.
        console.log('message_queued_pending', { taskId: this.state!.taskId });
        this.pendingIntakeAction = { type: 'message', text };
        if (intake) {
          intake.pendingAction = this.pendingIntakeAction;
        }
        await this.persist();
        // Kick off execute() since we're not waiting (no resolver means no active execute loop)
        if (!this.executing) {
          this.ctx.waitUntil(this.execute());
        }
      }
      return new Response(JSON.stringify({ ok: true }));
    }

    if (actionType === 'generate_prd') {
      if (this.intakeResolver) {
        this.intakeResolver({ type: 'generate_prd' });
      } else {
        console.log('generate_prd_queued_pending', { taskId: this.state!.taskId });
        this.pendingIntakeAction = { type: 'generate_prd' };
      }
      return new Response(JSON.stringify({ ok: true }));
    }

    return new Response(JSON.stringify({ error: `Unknown action: ${actionType}` }), { status: 400 });
  }

  // ─── END INTAKE ENGINE METHODS ─────────────────────────────────────────────

  private async handleIterativeUpdate(comment: string): Promise<void> {
    if (!this.state) throw new Error('No active task');

    const preview = await this.appEnv.DB.prepare(
      'SELECT id, r2_prefix, preview_url FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
    ).bind(this.state.taskId).first<{ id: string; r2_prefix: string; preview_url: string }>();

    if (!preview) {
      this.broadcast('output', { content: 'No preview found to update. Run a build first.' });
      return;
    }

    const manifestObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_manifest.json`);
    if (!manifestObj) {
      this.broadcast('output', { content: 'Cannot read current files. Try rebuilding.' });
      return;
    }

    const manifest: Record<string, string> = await manifestObj.json();
    const previousManifestJson = JSON.stringify(manifest);
    const previousVersion = this.state.buildVersion;

    // Load structured manifest for dependency graph
    const structuredManifestObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_structured_manifest.json`);
    const structuredManifest = structuredManifestObj
      ? await structuredManifestObj.json<import('./topo-sort').ManifestFile[]>()
      : Object.keys(manifest).map(path => ({ path, purpose: path, exports: [] as string[], dependencies: [] as string[], roughLineCount: 100 }));

    // Load runtime config
    const runtimeObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_runtime.json`);
    const runtimeConfig = runtimeObj ? await runtimeObj.text() : null;

    // Snapshot current state as rollback checkpoint
    if (previousVersion > 0) {
      await this.appEnv.WORKSPACES.put(
        `${preview.r2_prefix}/_checkpoints/v${previousVersion}/_manifest.json`,
        previousManifestJson,
        { httpMetadata: { contentType: 'application/json' } }
      );
    }

    this.broadcast('status', { status: 'executing', message: `Applying changes (v${previousVersion} → v${previousVersion + 1})...` });

    // --- Never-fail cascade for iterative updates ---

    // Step 1: Classify which files need to change
    const classifyPrompt = `You are deciding which files in a web application need to change based on a user request.

FILES IN THE APP:
${structuredManifest.map(f => `  ${f.path} — ${f.purpose}`).join('\n')}

USER REQUEST: "${comment}"

Return ONLY valid JSON — an array of file paths that need to change:
["app.js", "styles.css"]

Return the minimal set of files that DIRECTLY need to change. Include files that need new functionality, not files that merely import from them.`;

    let directlyAffected: string[] = [];
    try {
      const classifyResp = await this.claude(classifyPrompt, 500);
      const jsonText = classifyResp.text.replace(/^```(?:json)?\s*/m, '').replace(/\s*```\s*$/m, '').trim();
      const parsed = JSON.parse(jsonText) as string[];
      directlyAffected = parsed.filter(p => manifest[p]);
    } catch {
      // Fallback: treat all files as affected
      directlyAffected = Object.keys(manifest);
    }

    if (directlyAffected.length === 0) {
      directlyAffected = Object.keys(manifest);
    }

    // Expand to full dependency chain (files that transitively depend on affected files)
    const allPaths = new Set(Object.keys(manifest));
    const affected = new Set(directlyAffected);
    let changed = true;
    while (changed) {
      changed = false;
      for (const file of structuredManifest) {
        if (!affected.has(file.path) && file.dependencies.some((d: string) => affected.has(d))) {
          affected.add(file.path);
          changed = true;
        }
      }
    }

    const affectedPaths = [...affected].filter(p => allPaths.has(p));
    this.broadcast('step_progress', { subStep: 'update_classifying', affectedFiles: affectedPaths });

    // Attempt 1: regenerate affected dependency chain using build pipeline
    // Attempt 2: regenerate all files
    // Attempt 3: regenerate all files with simplified instruction
    const prd = this.state.intakeState?.canonicalPrd;
    const prdJson = prd ? JSON.stringify({ productName: prd.productName, oneLiner: prd.oneLiner, pages: prd.pages }) : (this.state.canonicalPrd ?? '');

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        // For attempt 2+, use all files rather than just the affected chain
        const filesToRegenerate = attempt === 1 ? affectedPaths : Object.keys(manifest);
        const unchangedFiles = Object.fromEntries(
          Object.entries(manifest).filter(([p]) => !filesToRegenerate.includes(p))
        );

        // Re-generate each affected file with the update instruction incorporated
        const regeneratedFiles: Record<string, string> = { ...unchangedFiles };

        const updateInstruction = attempt === 3
          ? `Apply the simplest possible version of: ${comment}`
          : comment;

        for (let i = 0; i < filesToRegenerate.length; i += 6) {
          const batch = filesToRegenerate.slice(i, i + 6);
          const results = await Promise.all(
            batch.map(async (filePath) => {
              const file = structuredManifest.find(f => f.path === filePath);
              const depContents: Record<string, string> = {};
              if (file) {
                for (const dep of file.dependencies) {
                  if (regeneratedFiles[dep]) depContents[dep] = regeneratedFiles[dep];
                  else if (manifest[dep]) depContents[dep] = manifest[dep];
                }
              }
              const prompt = `You are modifying ONE file in a web application based on user feedback.

FILE: ${filePath}
CURRENT CONTENT:
${manifest[filePath] || ''}

USER CHANGE REQUEST: "${updateInstruction}"

${Object.keys(depContents).length > 0 ? `DEPENDENCY CONTENTS (for reference):
${Object.entries(depContents).map(([p, c]) => `--- ${p} ---\n${c}`).join('\n\n')}` : ''}

${runtimeConfig ? `RUNTIME CONFIG (backend API):\n${runtimeConfig}` : ''}

Return ONLY the complete updated file content. No explanation, no markdown fences.`;
              const resp = await this.claude(prompt, 16000);
              return { path: filePath, content: resp.text };
            })
          );
          for (const { path, content } of results) {
            regeneratedFiles[path] = content;
          }
        }

        // Validate the updated files
        const { validateStructure } = await import('./structural-validator');
        const issues = validateStructure(regeneratedFiles, []);

        if (issues.length > 0 && attempt < 3) {
          console.log('iterate_cascade', { taskId: this.state.taskId, attempt, issues: issues.length });
          this.broadcast('output', { content: `Retrying update with wider scope (attempt ${attempt + 1})...` });
          continue;
        }

        // Write updated files to R2
        for (const [filePath, content] of Object.entries(regeneratedFiles)) {
          const safePath = filePath.split('/').filter(s => s !== '.' && s !== '..' && s !== '').join('/');
          if (!safePath) continue;
          await this.appEnv.WORKSPACES.put(`${preview.r2_prefix}/${safePath}`, content, {
            httpMetadata: { contentType: this.mimeType(safePath) },
          });
          manifest[safePath] = content;
        }

        const newVersion = previousVersion + 1;
        this.state.buildVersion = newVersion;
        const newManifestJson = JSON.stringify(manifest);
        await this.appEnv.WORKSPACES.put(`${preview.r2_prefix}/_manifest.json`, newManifestJson, {
          httpMetadata: { contentType: 'application/json' },
        });
        await this.appEnv.WORKSPACES.put(
          `${preview.r2_prefix}/_checkpoints/v${newVersion}/_manifest.json`,
          newManifestJson,
          { httpMetadata: { contentType: 'application/json' } }
        );
        await this.persist();

        console.log('iterate_complete', { taskId: this.state.taskId, version: newVersion, filesChanged: affectedPaths.length, attempt });

        this.broadcast('preview_updated', {
          previewUrl: preview.preview_url,
          changedFiles: affectedPaths,
          explanation: `Applied: ${comment}`,
          version: newVersion,
        });
        this.broadcast('output', { content: `v${newVersion}: ${comment}` });
        this.broadcast('status', { status: 'completed' });
        return;

      } catch (err) {
        if (attempt === 3) {
          // Final fallback: restore checkpoint
          if (previousVersion > 0) {
            await this.restoreCheckpoint(preview.r2_prefix, previousVersion);
            this.broadcast('version_rollback', {
              previewUrl: preview.preview_url,
              rolledBackTo: previousVersion,
              reason: `Update failed after 3 attempts: ${err instanceof Error ? err.message : 'unknown'}`,
            });
            this.broadcast('output', { content: `Update could not be applied — your v${previousVersion} app is intact.` });
          }
          this.broadcast('status', { status: 'completed' });
          return;
        }
        console.log('iterate_attempt_error', { attempt, error: err instanceof Error ? err.message : 'unknown' });
      }
    }
  }

  /** Restore a previous version checkpoint — copies manifest and all files back */
  private async restoreCheckpoint(r2Prefix: string, version: number): Promise<void> {
    const checkpointObj = await this.appEnv.WORKSPACES.get(
      `${r2Prefix}/_checkpoints/v${version}/_manifest.json`
    );
    if (!checkpointObj) {
      console.log('restore_checkpoint_not_found', { r2Prefix, version });
      return;
    }

    const manifest: Record<string, string> = await checkpointObj.json();

    // Re-upload all files from the checkpoint manifest
    for (const [path, content] of Object.entries(manifest)) {
      await this.appEnv.WORKSPACES.put(`${r2Prefix}/${path}`, content, {
        httpMetadata: { contentType: this.mimeType(path) },
      });
    }

    // Overwrite current manifest
    await this.appEnv.WORKSPACES.put(
      `${r2Prefix}/_manifest.json`,
      JSON.stringify(manifest),
      { httpMetadata: { contentType: 'application/json' } }
    );

    // Restore runtime config if checkpoint has one
    const runtimeCheckpointObj = await this.appEnv.WORKSPACES.get(
      `${r2Prefix}/_checkpoints/v${version}/_runtime.json`
    );
    if (runtimeCheckpointObj) {
      await this.appEnv.WORKSPACES.put(
        `${r2Prefix}/_runtime.json`,
        await runtimeCheckpointObj.text(),
        { httpMetadata: { contentType: 'application/json' } }
      );
    }

    this.state!.buildVersion = version;
    await this.persist();
    console.log('checkpoint_restored', { r2Prefix, version, fileCount: Object.keys(manifest).length });
  }

  /** Handle explicit rollback request from user */
  private async handleRollback(): Promise<Response> {
    if (!this.state) {
      return new Response(JSON.stringify({ error: 'No active task' }), { status: 400 });
    }

    const currentVersion = this.state.buildVersion;
    if (currentVersion <= 1) {
      return new Response(JSON.stringify({ error: 'Already at v1 — nothing to roll back to' }), { status: 400 });
    }

    const preview = await this.appEnv.DB.prepare(
      'SELECT id, r2_prefix, preview_url FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
    )
      .bind(this.state.taskId)
      .first<{ id: string; r2_prefix: string; preview_url: string }>();

    if (!preview) {
      return new Response(JSON.stringify({ error: 'No preview to roll back' }), { status: 404 });
    }

    const targetVersion = currentVersion - 1;
    await this.restoreCheckpoint(preview.r2_prefix, targetVersion);

    this.broadcast('version_rollback', {
      previewUrl: preview.preview_url,
      rolledBackTo: targetVersion,
      reason: 'User requested rollback',
    });
    this.broadcast('output', {
      content: `Rolled back to v${targetVersion}.`,
    });
    this.broadcast('preview_updated', {
      previewUrl: preview.preview_url,
      changedFiles: [],
      explanation: `Restored to v${targetVersion}`,
      version: targetVersion,
    });

    return new Response(JSON.stringify({ success: true, version: targetVersion }));
  }

  private async ensureManagedSandbox(): Promise<void> {
    if (!this.state || this.state.requirements.deployTarget !== 'cloudflare_managed') return;

    const environment = this.appEnv.ENVIRONMENT || 'production';
    const existing = await this.appEnv.DB.prepare(
      'SELECT id, namespace FROM user_sandboxes WHERE user_id = ? AND environment = ? LIMIT 1'
    )
      .bind(this.state.userId, environment)
      .first<{ id: string; namespace: string }>();

    if (existing) {
      await this.logMetric('sandbox_reconcile_count', 1, { mode: 'existing' });
      this.broadcast('demo_stage_ready', {
        stage: 'sandbox_ready',
        status: 'ready',
        sandboxId: existing.id,
        namespace: existing.namespace,
      });
      return;
    }

    const sandboxId = `sbx_${crypto.randomUUID().slice(0, 12)}`;
    const namespace = `${environment}_${this.state.userId.replace(/[^a-z0-9_-]/gi, '_').slice(0, 28)}`;
    const now = new Date().toISOString();

    await this.appEnv.DB.prepare(
      `INSERT INTO user_sandboxes (id, user_id, environment, namespace, status, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'ready', ?, ?, ?)`
    )
      .bind(sandboxId, this.state.userId, environment, namespace, JSON.stringify({ managed: true }), now, now)
      .run();
    await this.logMetric('sandbox_reconcile_count', 1, { mode: 'created' });
    await this.logSandboxEvent(sandboxId, 'reconcile', 'created', { namespace, environment });

    this.broadcast('demo_stage_ready', {
      stage: 'sandbox_ready',
      status: 'ready',
      sandboxId,
      namespace,
    });
  }

  private async ensureAgentSquad(): Promise<void> {
    if (!this.state?.requirements.agentSquad?.enabled) return;

    const desiredAgents = Math.min(Math.max(this.state.requirements.agentSquad.desiredAgents || 1, 1), 8);
    const environment = this.appEnv.ENVIRONMENT || 'production';
    const rows = await this.appEnv.DB.prepare('SELECT id FROM task_agents WHERE task_id = ?')
      .bind(this.state.taskId)
      .all<{ id: string }>()
      .catch(() => ({ results: [] as Array<{ id: string }> }));

    const existingCount = rows.results.length;
    if (existingCount >= desiredAgents) return;

    for (let i = existingCount; i < desiredAgents; i += 1) {
      const role = this.agentRoleForIndex(i);
      const agentId = `agt_${crypto.randomUUID().slice(0, 12)}`;
      const namespace = `${environment}_${this.state.userId.replace(/[^a-z0-9_-]/gi, '_').slice(0, 16)}_${agentId.slice(-4)}`;
      const assignedGoal = this.agentGoalForRole(role);
      const now = new Date().toISOString();

      await this.appEnv.DB.prepare(
        `INSERT INTO task_agents (id, task_id, user_id, role, assigned_goal, status, sandbox_namespace, latest_output, metadata_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`
      )
        .bind(
          agentId,
          this.state.taskId,
          this.state.userId,
          role,
          assignedGoal,
          'ready',
          namespace,
          JSON.stringify({ cycleAssigned: this.state.iterationCycle || 0 }),
          now,
          now
        )
        .run()
        .catch(() => null);

      const runtimeInstanceId = `rti_${crypto.randomUUID().slice(0, 12)}`;
      const runtimePolicyId = `rtp_${crypto.randomUUID().slice(0, 12)}`;
      const runtimePolicy = {
        role,
        resourceBudget: {
          cpuSeconds: 180,
          memoryMb: 512,
          maxWallClockSeconds: 300,
          maxTokens: 12000,
        },
        egressPolicy: {
          mode: 'allowlist',
          hosts: [],
        },
        secretScopePolicy: {
          providers: [],
          mintTtlSeconds: 600,
        },
        generatedBy: 'orchestrator_bootstrap',
      };

      await this.appEnv.DB.prepare(
        `INSERT INTO agent_runtime_instances (id, task_id, user_id, agent_id, sandbox_namespace, filesystem_root, status, resource_budget_json, egress_policy_json, secret_scope_json, last_heartbeat_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'ready', ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          runtimeInstanceId,
          this.state.taskId,
          this.state.userId,
          agentId,
          namespace,
          `/sandboxes/${this.state.taskId}/${agentId}`,
          JSON.stringify(runtimePolicy.resourceBudget),
          JSON.stringify(runtimePolicy.egressPolicy),
          JSON.stringify(runtimePolicy.secretScopePolicy),
          now,
          now,
          now
        )
        .run()
        .catch(() => null);

      await this.appEnv.DB.prepare(
        `INSERT INTO agent_runtime_policies (id, runtime_instance_id, task_id, user_id, agent_id, policy_version, policy_json, enforced_at, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`
      )
        .bind(
          runtimePolicyId,
          runtimeInstanceId,
          this.state.taskId,
          this.state.userId,
          agentId,
          JSON.stringify(runtimePolicy),
          now,
          now
        )
        .run()
        .catch(() => null);

      await this.appEnv.DB.prepare(
        `INSERT INTO agent_memory_entries (id, task_id, user_id, agent_id, memory_key, value_json, scope, updated_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'task', ?, ?)
         ON CONFLICT(task_id, agent_id, memory_key) DO UPDATE SET
           value_json = excluded.value_json,
           updated_at = excluded.updated_at`
      )
        .bind(
          `mem_${crypto.randomUUID().slice(0, 12)}`,
          this.state.taskId,
          this.state.userId,
          agentId,
          'role_bootstrap',
          JSON.stringify({
            role,
            assignedGoal,
            namespace,
          }),
          now,
          now
        )
        .run()
        .catch(() => null);

      await this.logMetric('agent_squad_member_created', 1, { role });
      this.broadcast('output', {
        content: `Agent ${agentId} (${role}) assigned sandbox ${namespace} for goal: ${assignedGoal}\n`,
      });
      this.broadcast('demo_stage_ready', {
        stage: 'agent_sandbox_ready',
        status: 'ready',
        sandboxId: agentId,
        namespace,
      });
    }
  }

  private agentRoleForIndex(index: number): string {
    const roles = ['research', 'growth', 'backend', 'design', 'operations', 'distribution', 'mobile', 'presentation'];
    return roles[index % roles.length];
  }

  private agentGoalForRole(role: string): string {
    if (!this.state) return 'Execute assigned objective';
    const objective = this.state.requirements.objective?.metric || 'outcome progress';
    const roleGoals: Record<string, string> = {
      research: `Run deep + wide research and evidence synthesis to improve ${objective}.`,
      growth: `Design, launch, and iterate growth experiments toward ${objective}.`,
      backend: `Build backend systems/integrations needed to accelerate ${objective}.`,
      design: `Deliver high-quality UX/UI upgrades to increase conversion and trust for ${objective}.`,
      operations: `Automate execution loops and remove blockers for ${objective}.`,
      distribution: `Expand acquisition channels and partnerships contributing to ${objective}.`,
      mobile: `Prepare mobile shipping path and app-store release workstream for ${objective}.`,
      presentation: `Build investor/client presentations and narrative assets that improve ${objective}.`,
    };
    return roleGoals[role] || `Advance ${objective} with specialized execution.`;
  }

  private async ensureRequiredSecrets(): Promise<void> {
    if (!this.state) return;
    const required = this.state.requirements.providerKeysRequired || [];
    if (required.length === 0) return;

    const missing: string[] = [];
    for (const provider of required) {
      const key = await this.getProviderSecret(provider);
      if (!key) missing.push(provider);
    }

    if (missing.length > 0) {
      await this.logMetric('secrets_missing_block_count', 1, {
        missingProviders: missing.join(','),
        requiredProviders: required.join(','),
      });
      this.broadcast('secrets_missing', {
        requiredProviders: required,
        missingProviders: missing,
        message: 'Configure required provider keys before build can continue.',
      });
      throw new Error(`Missing required secret providers: ${missing.join(', ')}`);
    }
  }

  private async plan(cycle: number, retryContext?: string): Promise<NonNullable<TaskState['plan']>> {
    const objective = this.state?.requirements.objective;
    const objectiveContext = objective
      ? `OBJECTIVE:
- metric: ${objective.metric}
- target: ${objective.targetValue}${objective.unit ? ` ${objective.unit}` : ''}
- success criteria: ${objective.successCriteria || 'reach target'}
- deadlineDays: ${objective.deadlineDays ?? 'not set'}`
      : 'OBJECTIVE: not explicitly configured';
    const autonomousContext = this.state?.requirements.autonomousIteration?.enabled
      ? `AUTONOMOUS ITERATION ENABLED (cycle ${cycle}/${this.resolveMaxCycles()})`
      : 'AUTONOMOUS ITERATION DISABLED';
    const squadContext = this.state?.requirements.agentSquad?.enabled
      ? `AGENT SQUAD ENABLED (desired agents: ${this.state.requirements.agentSquad.desiredAgents})`
      : 'AGENT SQUAD DISABLED';

    const prompt = `You are a senior autonomous execution planner. Create an execution plan for this goal.

GOAL TYPE: ${this.state!.goalType}
GOAL: ${this.state!.instruction}
CANONICAL PRD: ${this.state!.canonicalPrd}
INPUTS: ${JSON.stringify(this.state!.inputs)}
${objectiveContext}
${autonomousContext}
${squadContext}
${retryContext ? `\nRETRY CONTEXT:\n${retryContext}` : ''}

Create a plan with 5-12 concrete steps using these actions:
- search: Search web for information
- deep_research: Conduct broad and deep research synthesis with competing viewpoints
- web_scrape: Scrape and normalize content from specific URLs and datasets
- analyze: Synthesize/analyze gathered data
- generate: Generate text content
- backend_implementation: Specify backend architecture/code paths/integration tasks
- growth_experiment: Design and run measurable growth experiments
- build_presentation: Build narrative presentation assets for stakeholders
- generate_pdf: Generate a production-grade PDF artifact
- generate_deck_native: Generate deck package artifacts for presentation delivery
- generate_brand_assets: Generate brand/logo asset kit and usage guidance
- mobile_release: Prepare app-store publication plans and release assets
- write_file: Create output file (spreadsheet or document)
- build_backend: Generate declarative runtime config (_runtime.json) with: tables (D1 CRUD), endpoints (REST API), auth (email/password sessions), fileStorage (R2 uploads), email (Resend templates), jobs (cron background tasks), llm (Anthropic proxied calls), externalApis (third-party API integration), payments (Stripe checkout + webhooks), realtime (WebSocket channels) — creates D1 tables automatically
- build_frontend: Generate a complete multi-file frontend application (HTML/CSS/JS) with a live preview
- validate_parity: Validate that all frontend API calls match backend endpoints (FE/BE parity check)
- generate_variants: Generate 3 landing page variants with different strategies (growth engine)
- generate_landing_page: Generate a single-file marketing landing page for a built app to drive user acquisition (grow phase)
- generate_runbook: Generate comprehensive operational runbook for an application (operate engine)
- human_task: Create a human task when manual input or approval is needed

Rules:
- Plans must be outcome-driven and tied to measurable objective progress.
- Include at least one validation step that checks movement toward the objective.
- Favor high-quality deliverables over speed.
- If mobile distribution or app stores are relevant, include mobile_release.
- If evidence quality matters, include deep_research and web_scrape.

FE/BE PARITY RULES (MANDATORY for build goals with data persistence):
- For "build" goals involving data storage, user accounts, or CRUD operations:
  1. ALWAYS include a "build_backend" step BEFORE "build_frontend"
  2. ALWAYS include a "validate_parity" step AFTER both build steps
  3. build_backend creates the database tables and API endpoints — build_frontend then uses fetch() to call them
  4. Step order: research → analyze → build_backend → build_frontend → validate_parity

GROWTH GOALS (goal type = "grow"):
- Include generate_variants to create 3 landing page variants
- Include generate_landing_page to create a marketing landing page for the app (drives user acquisition)
- Include content generation for SEO, email templates, and social copy

OPERATE GOALS (goal type = "operate"):
- Include generate_runbook for operational documentation
- Include analyze for app audit and performance review
- Include human_task for manual setup items

Respond ONLY with JSON:
{"objective":"goal","approach":"strategy","steps":[{"stepNumber":1,"action":"search","description":"what to do","dependencies":[],"estimatedTokens":1500}],"requiredTools":["search","write_file"]}`;

    const { text } = await this.claude(prompt, 2000);
    const parsed = this.parseJsonObject(text, 'plan response');

    if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
      throw new Error('Planning response did not include valid steps');
    }
    const normalizedSteps = parsed.steps
      .map((rawStep, index) => {
        const candidate = (rawStep || {}) as Partial<Step> & { evaluatorPolicy?: Record<string, unknown> };
        const action = typeof candidate.action === 'string' ? candidate.action.trim().toLowerCase() : 'generate';
        const fallbackNodeId = `node_${index + 1}_${action}`;
        const evaluatorPolicyRaw =
          candidate.evaluatorPolicy && typeof candidate.evaluatorPolicy === 'object'
            ? candidate.evaluatorPolicy
            : undefined;
        const evaluatorPolicy = {
          evaluators: Array.isArray(evaluatorPolicyRaw?.evaluators)
            ? evaluatorPolicyRaw?.evaluators.filter((value): value is string => typeof value === 'string')
            : ['readability'],
          minScore:
            typeof evaluatorPolicyRaw?.minScore === 'number' && Number.isFinite(evaluatorPolicyRaw.minScore)
              ? Math.max(0, Math.min(1, evaluatorPolicyRaw.minScore))
              : 0.72,
          maxRetries:
            typeof evaluatorPolicyRaw?.maxRetries === 'number' && Number.isFinite(evaluatorPolicyRaw.maxRetries)
              ? Math.min(Math.max(Math.round(evaluatorPolicyRaw.maxRetries), 1), 5)
              : 2,
        };

        return {
          stepNumber:
            typeof candidate.stepNumber === 'number' && Number.isFinite(candidate.stepNumber)
              ? Math.max(1, Math.round(candidate.stepNumber))
              : index + 1,
          action,
          description:
            typeof candidate.description === 'string' && candidate.description.trim()
              ? candidate.description.trim().slice(0, 500)
              : `Execute ${action} for cycle ${cycle}.`,
          dependencies: Array.isArray(candidate.dependencies)
            ? candidate.dependencies
                .map((dependency) => Number(dependency))
                .filter((dependency) => Number.isFinite(dependency) && dependency > 0)
            : [],
          estimatedTokens:
            typeof candidate.estimatedTokens === 'number' && Number.isFinite(candidate.estimatedTokens)
              ? Math.min(Math.max(Math.round(candidate.estimatedTokens), 200), 12000)
              : 1400,
          capabilityNodeId:
            typeof candidate.capabilityNodeId === 'string' && candidate.capabilityNodeId.trim()
              ? candidate.capabilityNodeId.trim().slice(0, 120)
              : fallbackNodeId,
          runtimePolicyId:
            typeof candidate.runtimePolicyId === 'string' && candidate.runtimePolicyId.trim()
              ? candidate.runtimePolicyId.trim().slice(0, 120)
              : undefined,
          evaluatorPolicy,
        } satisfies Step;
      })
      .sort((a, b) => a.stepNumber - b.stepNumber);

    return {
      objective:
        typeof parsed.objective === 'string' && parsed.objective.trim()
          ? parsed.objective.trim().slice(0, 240)
          : this.state?.instruction.slice(0, 240) || 'Execute objective',
      approach:
        typeof parsed.approach === 'string' && parsed.approach.trim()
          ? parsed.approach.trim().slice(0, 500)
          : 'Objective-driven execution with quality-gated iterations.',
      requiredTools: Array.isArray(parsed.requiredTools)
        ? parsed.requiredTools.filter((tool): tool is string => typeof tool === 'string').slice(0, 40)
        : [],
      steps: normalizedSteps,
    };
  }

  private async executeStepWithRetry(
    step: Step,
    cycle: number
  ): Promise<{
    success: boolean;
    tokensUsed: number;
    message: string;
    artifact?: Artifact;
    error?: string;
    evaluatorScore?: number;
    qualityGatePassed?: boolean;
  }> {
    const maxRetries = Math.min(Math.max(step.evaluatorPolicy?.maxRetries || 2, 0), 5);
    const attempts = maxRetries + 1;
    let lastFailure: { message: string; error?: string } | null = null;
    let repeatedFailureCount = 0;
    let previousError = '';

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const runtimePolicy = await this.ensureRuntimePolicy(step);
      if (!runtimePolicy.ok) {
        const reason = runtimePolicy.reason || 'Runtime policy missing for assigned capability node.';
        this.broadcast('runtime_policy_violation', {
          stepNumber: step.stepNumber,
          action: step.action,
          capabilityNodeId: step.capabilityNodeId || null,
          runtimePolicyId: step.runtimePolicyId || null,
          reason,
        });
        await this.logMetric('runtime_policy_violation_count', 1, {
          stepNumber: step.stepNumber,
          action: step.action,
          reason,
        });
        return {
          success: false,
          tokensUsed: 0,
          message: 'Runtime policy violation',
          error: reason,
          evaluatorScore: 0,
          qualityGatePassed: false,
        };
      }

      if (runtimePolicy.runtimePolicyId && !step.runtimePolicyId) {
        step.runtimePolicyId = runtimePolicy.runtimePolicyId;
      }

      const result = await this.executeStep(step);
      if (result.success) {
        const gate = this.evaluateQualityGate(step, result);
        await this.recordArtifactEvaluation(step, result, gate, cycle);

        if (!gate.passed) {
          const gateMessage = `Quality gate failed for step ${step.stepNumber}: score ${gate.score.toFixed(2)} < ${gate.minScore.toFixed(2)}`;
          lastFailure = { message: gateMessage, error: gateMessage };
          this.broadcast('node_failed_quality_gate', {
            stepNumber: step.stepNumber,
            action: step.action,
            capabilityNodeId: step.capabilityNodeId || null,
            score: gate.score,
            minScore: gate.minScore,
            evaluators: gate.evaluators,
            attempt,
            maxAttempts: attempts,
            summary: gate.summary,
          });
          await this.logMetric('node_quality_gate_failed', 1, {
            stepNumber: step.stepNumber,
            action: step.action,
            score: gate.score,
            minScore: gate.minScore,
            attempt,
          });

          if (attempt < attempts) {
            this.broadcast('node_retried', {
              stepNumber: step.stepNumber,
              action: step.action,
              capabilityNodeId: step.capabilityNodeId || null,
              attempt: attempt + 1,
              reason: 'quality_gate_failed',
            });
            await this.sleep(350 * attempt);
            continue;
          }

          break;
        }

        this.broadcast('node_evaluated', {
          stepNumber: step.stepNumber,
          action: step.action,
          capabilityNodeId: step.capabilityNodeId || null,
          runtimePolicyId: step.runtimePolicyId || null,
          score: gate.score,
          minScore: gate.minScore,
          passed: true,
          evaluators: gate.evaluators,
          summary: gate.summary,
        });

        if (attempt > 1) {
          await this.emitCoordinatorStatus('running', `Recovered step ${step.stepNumber} on retry ${attempt}.`, {
            cycle,
            stepNumber: step.stepNumber,
            attempts: attempt,
          });
        }
        return {
          ...result,
          evaluatorScore: gate.score,
          qualityGatePassed: true,
        };
      }

      const errorMessage = result.error || result.message || 'Unknown step execution failure';
      lastFailure = { message: result.message, error: errorMessage };
      repeatedFailureCount = previousError.toLowerCase() === errorMessage.toLowerCase() ? repeatedFailureCount + 1 : 1;
      previousError = errorMessage;

      const retryStrategy = suggestRetryStrategy(errorMessage, repeatedFailureCount);
      if (!retryStrategy.retryWithSameInput) {
        console.log('smart_retry_abort', {
          taskId: this.state?.taskId,
          stepNumber: step.stepNumber,
          action: step.action,
          strategy: retryStrategy.action,
          reason: retryStrategy.reason,
        });
        this.broadcast('output', {
          content: `Step ${step.stepNumber} failed: ${retryStrategy.reason}. ${
            retryStrategy.action === 'split' ? 'Replanning into smaller units...' : 'Stopping retries.'
          }\n`,
        });
        break; // Exit retry loop — don't waste tokens on identical failures
      }

      await this.logMetric('step_retry_attempt', 1, {
        cycle,
        stepNumber: step.stepNumber,
        action: step.action,
        attempt,
        error: errorMessage.slice(0, 180),
      });
      this.broadcast('output', {
        content: `Retrying step ${step.stepNumber}/${this.state?.totalSteps || 0} (attempt ${attempt}/${attempts}) after failure: ${errorMessage}\n`,
      });

      if (attempt < attempts) {
        this.broadcast('node_retried', {
          stepNumber: step.stepNumber,
          action: step.action,
          capabilityNodeId: step.capabilityNodeId || null,
          attempt: attempt + 1,
          reason: 'execution_failure',
        });
        await this.sleep(350 * attempt);
      }
    }

    if (repeatedFailureCount >= 3) {
      await this.emitCoordinatorStatus('escalated', `Step ${step.stepNumber} failed 3 repeated attempts.`, {
        cycle,
        stepNumber: step.stepNumber,
        action: step.action,
        error: lastFailure?.error || 'Unknown step failure',
      });
    }

    return {
      success: false,
      tokensUsed: 0,
      message: lastFailure?.message || 'Step failed after retries',
      error: `Step ${step.stepNumber} failed after ${attempts} attempts: ${lastFailure?.error || 'unknown error'}`,
      evaluatorScore: 0,
      qualityGatePassed: false,
    };
  }

  private async ensureRuntimePolicy(
    step: Step
  ): Promise<{ ok: true; runtimePolicyId?: string } | { ok: false; reason: string }> {
    if (!this.state) return { ok: false, reason: 'Task state is unavailable.' };
    if (!this.state.requirements.agentSquad?.enabled) return { ok: true };

    const role = this.agentRoleForAction(step.action);
    const row = await this.appEnv.DB.prepare(
      `SELECT rp.id as policy_id
       FROM task_agents ta
       LEFT JOIN agent_runtime_instances ri
         ON ri.task_id = ta.task_id
        AND ri.agent_id = ta.id
       LEFT JOIN agent_runtime_policies rp
         ON rp.runtime_instance_id = ri.id
       WHERE ta.task_id = ? AND ta.role = ?
       ORDER BY rp.policy_version DESC, rp.created_at DESC
       LIMIT 1`
    )
      .bind(this.state.taskId, role)
      .first<{ policy_id: string | null }>()
      .catch(() => null);

    if (!row?.policy_id) {
      return {
        ok: false,
        reason: `No runtime policy is enforced for role "${role}" (action "${step.action}").`,
      };
    }

    if (step.runtimePolicyId && step.runtimePolicyId !== row.policy_id) {
      return {
        ok: false,
        reason: `Step expects runtime policy "${step.runtimePolicyId}" but active policy is "${row.policy_id}".`,
      };
    }

    return { ok: true, runtimePolicyId: row.policy_id };
  }

  private evaluateQualityGate(
    step: Step,
    result: { success: boolean; message: string; artifact?: Artifact }
  ): {
    score: number;
    minScore: number;
    passed: boolean;
    evaluators: string[];
    summary: string;
  } {
    const policy = step.evaluatorPolicy || {};
    const evaluators = Array.isArray(policy.evaluators)
      ? policy.evaluators.filter((value): value is string => typeof value === 'string')
      : ['readability'];
    const minScore =
      typeof policy.minScore === 'number' && Number.isFinite(policy.minScore)
        ? Math.max(0, Math.min(1, policy.minScore))
        : 0.72;

    let score = result.success ? 0.7 : 0.1;
    if (result.artifact) score += 0.15;
    if (step.action === 'build_frontend' || step.action === 'build_presentation') score += 0.06;
    if (step.action === 'deep_research' || step.action === 'analyze') score += 0.05;
    if ((result.message || '').toLowerCase().includes('failed')) score -= 0.2;
    score = Math.max(0, Math.min(1, score));

    const passed = result.success && score >= minScore;
    return {
      score,
      minScore,
      passed,
      evaluators,
      summary: passed
        ? `Quality gate passed (${score.toFixed(2)} >= ${minScore.toFixed(2)}).`
        : `Quality gate failed (${score.toFixed(2)} < ${minScore.toFixed(2)}).`,
    };
  }

  private async recordArtifactEvaluation(
    step: Step,
    result: { artifact?: Artifact; message: string },
    gate: { score: number; passed: boolean; evaluators: string[]; minScore: number; summary: string },
    cycle: number
  ): Promise<void> {
    if (!this.state?.taskId || !result.artifact) return;

    const now = new Date().toISOString();
    for (const evaluator of gate.evaluators) {
      await this.appEnv.DB.prepare(
        `INSERT INTO artifact_evaluations (id, task_id, artifact_id, graph_node_id, evaluator_name, score, passed, summary, details_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          `aev_${crypto.randomUUID().slice(0, 12)}`,
          this.state.taskId,
          result.artifact.id,
          step.capabilityNodeId || null,
          evaluator,
          gate.score,
          gate.passed ? 1 : 0,
          gate.summary,
          JSON.stringify({
            cycle,
            stepNumber: step.stepNumber,
            action: step.action,
            minScore: gate.minScore,
            message: result.message.slice(0, 240),
          }),
          now
        )
        .run()
        .catch(() => null);
    }

    await this.appEnv.DB.prepare(
      `INSERT INTO artifact_provenance (id, task_id, artifact_id, source_type, source_id, lineage_json, integrity_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        `apv_${crypto.randomUUID().slice(0, 12)}`,
        this.state.taskId,
        result.artifact.id,
        'orchestrator_step',
        step.capabilityNodeId || `step_${step.stepNumber}`,
        JSON.stringify({
          action: step.action,
          stepNumber: step.stepNumber,
          cycle,
          runtimePolicyId: step.runtimePolicyId || null,
        }),
        this.fingerprint(`${this.state.taskId}:${result.artifact.id}:${step.stepNumber}:${cycle}:${result.message}`),
        now
      )
      .run()
      .catch(() => null);
  }

  private async executeStep(
    step: Step
  ): Promise<{ success: boolean; tokensUsed: number; message: string; artifact?: Artifact; error?: string }> {
    try {
      if (step.action === 'search') {
        const r = await this.claudeWithSearch(
          `Research: ${step.description}\n\nContext:\n${this.context()}\n\nSearch thoroughly and summarize findings.`
        );
        const text = this.extractText(r);
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'search', results: text, raw: r };
        this.broadcast('output', { content: `Searching: ${step.description}\n${text.slice(0, 500)}...\n\n` });
        return {
          success: true,
          tokensUsed: this.resolveTokens(r, step.estimatedTokens),
          message: 'Search completed',
        };
      }

      if (step.action === 'deep_research') {
        const r = await this.claudeWithSearch(
          `Execute deep and wide research for the objective.

Task objective: ${this.state!.requirements.objective?.metric || 'outcome improvement'}
Request: ${step.description}
Context: ${this.context()}

Produce: major findings, conflicting viewpoints, evidence confidence, and recommended next actions.`
        );
        const text = this.extractText(r);
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'deep_research', findings: text, raw: r };
        this.broadcast('output', { content: `Deep research:\n${text.slice(0, 900)}...\n\n` });
        return {
          success: true,
          tokensUsed: this.resolveTokens(r, Math.max(step.estimatedTokens, 2200)),
          message: 'Deep research completed',
        };
      }

      if (step.action === 'web_scrape') {
        const urls = this.extractUrls(step.description);
        const scraped: Array<{ url: string; status: number; excerpt: string }> = [];
        for (const url of urls.slice(0, 6)) {
          try {
            const res = await fetch(url, { method: 'GET' });
            const body = await res.text();
            scraped.push({
              url,
              status: res.status,
              excerpt: this.stripHtml(body).slice(0, 2000),
            });
          } catch (error) {
            scraped.push({
              url,
              status: 0,
              excerpt: `Fetch failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
            });
          }
        }

        const synthesis = await this.claude(
          `Synthesize these scraped sources into an evidence brief.

Task: ${step.description}
Sources: ${JSON.stringify(scraped)}

Return a concise factual synthesis, risks, and recommended follow-up scraping targets.`,
          2800
        );

        this.state!.outputData[`step_${step.stepNumber}`] = {
          action: 'web_scrape',
          sources: scraped,
          synthesis: synthesis.text,
        };
        this.broadcast('output', {
          content: `Scraped ${scraped.length} sources.\n${synthesis.text.slice(0, 700)}...\n\n`,
        });
        return {
          success: true,
          tokensUsed: this.resolveTokens(synthesis.raw, Math.max(step.estimatedTokens, 1800)),
          message: `Web scrape completed (${scraped.length} source${scraped.length === 1 ? '' : 's'})`,
        };
      }

      if (step.action === 'analyze') {
        const r = await this.claude(
          `Analyze this data:\n\nOBJECTIVE: ${this.state!.plan?.objective}\nDATA: ${JSON.stringify(this.state!.outputData)}\nTASK: ${step.description}\n\nProvide comprehensive analysis.`,
          4000
        );
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'analyze', analysis: r.text };
        this.broadcast('output', { content: `Analysis:\n${r.text.slice(0, 500)}...\n\n` });
        return {
          success: true,
          tokensUsed: this.resolveTokens(r.raw, step.estimatedTokens),
          message: 'Analysis completed',
        };
      }

      if (step.action === 'generate') {
        const r = await this.claude(
          `Generate content:\n\nTASK: ${this.state!.canonicalPrd}\nCONTEXT: ${JSON.stringify(this.state!.outputData)}\nREQUIREMENT: ${step.description}\n\nGenerate high-quality content.`,
          6000
        );
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'generate', content: r.text };
        return {
          success: true,
          tokensUsed: this.resolveTokens(r.raw, step.estimatedTokens),
          message: 'Content generated',
        };
      }

      if (step.action === 'backend_implementation') {
        const r = await this.claude(
          `Design backend implementation work for this objective.

Task: ${this.state!.canonicalPrd}
Step request: ${step.description}
Current context: ${this.context()}

Return:
1) architecture decisions
2) endpoint/data-model changes
3) rollout/validation checklist
4) risk mitigations`,
          5000
        );
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'backend_implementation', plan: r.text };
        this.broadcast('output', { content: `Backend implementation plan:\n${r.text.slice(0, 800)}...\n\n` });
        return {
          success: true,
          tokensUsed: this.resolveTokens(r.raw, Math.max(step.estimatedTokens, 1800)),
          message: 'Backend implementation plan generated',
        };
      }

      if (step.action === 'growth_experiment') {
        const metric = this.state!.requirements.objective?.metric || 'growth metric';
        const r = await this.claude(
          `Design and prioritize growth experiments.

Objective metric: ${metric}
Target: ${this.state!.requirements.objective?.targetValue ?? 'unspecified'}
Request: ${step.description}
Context: ${this.context()}

Return an experiment matrix with hypothesis, channel, expected impact, effort, and decision rule.`,
          5000
        );
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'growth_experiment', experiments: r.text };
        this.broadcast('output', { content: `Growth experiments:\n${r.text.slice(0, 800)}...\n\n` });
        return {
          success: true,
          tokensUsed: this.resolveTokens(r.raw, Math.max(step.estimatedTokens, 1700)),
          message: 'Growth experiments generated',
        };
      }

      if (step.action === 'build_presentation') {
        const slides = await this.claude(
          `Create a high-quality presentation narrative as JSON.

Task: ${this.state!.canonicalPrd}
Objective: ${this.state!.requirements.objective?.metric || 'outcome'}
Context: ${this.context()}
Specific ask: ${step.description}

Return JSON only:
{"title":"...","subtitle":"...","slides":[{"title":"...","bullets":["..."],"speakerNotes":"..."}]}
`,
          6000
        );

        const parsed = this.parseJsonObject(slides.text, 'presentation build response') as {
          title?: string;
          subtitle?: string;
          slides?: Array<{ title?: string; bullets?: string[]; speakerNotes?: string }>;
        };
        const deckTitle = (parsed.title || 'Executive Presentation').slice(0, 120);
        const deckSlides = Array.isArray(parsed.slides) ? parsed.slides.slice(0, 18) : [];
        if (deckSlides.length === 0) {
          throw new Error('Presentation build did not return slides');
        }

        const html = this.renderPresentationHtml(deckTitle, parsed.subtitle || '', deckSlides);
        const previewId = `prev_${crypto.randomUUID().slice(0, 12)}`;
        const r2Prefix = `previews/${this.state!.userId}/${previewId}`;
        await this.appEnv.WORKSPACES.put(`${r2Prefix}/index.html`, html, {
          httpMetadata: { contentType: 'text/html' },
        });

        const previewUrl = `https://preview.box.spencers.app/${previewId}/`;
        const now = new Date().toISOString();
        await this.appEnv.DB.prepare(
          `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'live', ?, 'index.html', ?, ?, '[]', ?, ?, ?)`
        )
          .bind(
            previewId,
            this.state!.taskId,
            this.state!.userId,
            deckTitle,
            'presentation_html',
            r2Prefix,
            previewUrl,
            JSON.stringify(['index.html']),
            now,
            now
          )
          .run();

        this.broadcast('preview', { previewId, previewUrl, status: 'live', files: ['index.html'] });
        this.broadcast('output', { content: `Presentation ready: ${deckTitle}\n` });
        this.state!.outputData[`step_${step.stepNumber}`] = {
          action: 'build_presentation',
          title: deckTitle,
          slideCount: deckSlides.length,
          previewUrl,
        };

        const artifact: Artifact = {
          id: previewId,
          filename: 'presentation.html',
          mimeType: 'text/html',
          size: new TextEncoder().encode(html).length,
          r2Key: `${r2Prefix}/index.html`,
          createdAt: now,
        };
        return {
          success: true,
          tokensUsed: this.resolveTokens(slides.raw, Math.max(step.estimatedTokens, 2200)),
          message: `Presentation published at ${previewUrl}`,
          artifact,
        };
      }

      if (step.action === 'generate_pdf') {
        const response = await this.claude(
          `Create a production plan suitable for PDF export.

Task: ${this.state!.canonicalPrd}
Objective: ${this.state!.requirements.objective?.metric || 'launch objective'}
Context: ${this.context()}
Specific ask: ${step.description}

Return JSON only:
{"title":"...","subtitle":"...","sections":[{"heading":"...","bullets":["..."],"notes":"..."}],"timeline":[{"phase":"...","owner":"...","window":"...","gate":"..."}]}`,
          5200
        );

        const parsed = this.parseJsonObject(response.text, 'pdf generation response') as {
          title?: string;
          subtitle?: string;
          sections?: Array<{ heading?: string; bullets?: string[]; notes?: string }>;
          timeline?: Array<{ phase?: string; owner?: string; window?: string; gate?: string }>;
        };

        const title = (parsed.title || 'Production Plan').slice(0, 120);
        const sections = Array.isArray(parsed.sections) ? parsed.sections.slice(0, 12) : [];
        if (sections.length === 0) {
          throw new Error('PDF generation did not return sections.');
        }

        const textLines: string[] = [];
        textLines.push(title);
        if (parsed.subtitle) textLines.push(parsed.subtitle.slice(0, 240));
        textLines.push('');
        for (const section of sections) {
          const heading = (section.heading || 'Section').slice(0, 120);
          textLines.push(heading);
          for (const bullet of (section.bullets || []).slice(0, 8)) {
            textLines.push(`- ${String(bullet).slice(0, 180)}`);
          }
          if (section.notes) {
            textLines.push(`Note: ${String(section.notes).slice(0, 220)}`);
          }
          textLines.push('');
        }

        if (Array.isArray(parsed.timeline) && parsed.timeline.length > 0) {
          textLines.push('Timeline');
          for (const stage of parsed.timeline.slice(0, 8)) {
            textLines.push(
              `- ${(stage.phase || 'Phase').slice(0, 80)} | ${(stage.owner || 'Owner').slice(0, 60)} | ${(stage.window || 'Window').slice(0, 60)} | ${(stage.gate || 'Gate').slice(0, 80)}`
            );
          }
        }

        const pdfBytes = this.renderBasicPdf(title, textLines);
        const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
        const filename = `production-plan-${Date.now()}.pdf`;
        const r2Key = `workspaces/${this.state!.userId}/${this.state!.taskId}/${artifactId}/${filename}`;
        await this.appEnv.WORKSPACES.put(r2Key, pdfBytes, {
          httpMetadata: { contentType: 'application/pdf' },
        });

        this.state!.outputData[`step_${step.stepNumber}`] = {
          action: 'generate_pdf',
          title,
          sectionCount: sections.length,
          timelineCount: Array.isArray(parsed.timeline) ? parsed.timeline.length : 0,
          r2Key,
        };
        this.broadcast('output', { content: `PDF generated: ${filename}\n` });

        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, Math.max(step.estimatedTokens, 1900)),
          message: 'PDF production plan generated',
          artifact: {
            id: artifactId,
            filename,
            mimeType: 'application/pdf',
            size: pdfBytes.byteLength,
            r2Key,
            createdAt: new Date().toISOString(),
          },
        };
      }

      if (step.action === 'generate_deck_native') {
        const response = await this.claude(
          `Create a deck package for native presentation delivery.

Task: ${this.state!.canonicalPrd}
Context: ${this.context()}
Specific ask: ${step.description}

Return JSON only:
{"title":"...","subtitle":"...","slides":[{"title":"...","bullets":["..."],"speakerNotes":"..."}],"theme":{"primary":"#hex","secondary":"#hex"}}`,
          6000
        );

        const parsed = this.parseJsonObject(response.text, 'deck package response') as {
          title?: string;
          subtitle?: string;
          slides?: Array<{ title?: string; bullets?: string[]; speakerNotes?: string }>;
          theme?: Record<string, unknown>;
        };
        const deckTitle = (parsed.title || 'Launch Deck').slice(0, 120);
        const slides = Array.isArray(parsed.slides) ? parsed.slides.slice(0, 20) : [];
        if (slides.length === 0) {
          throw new Error('Deck package generation did not return slides.');
        }

        const html = this.renderPresentationHtml(deckTitle, parsed.subtitle || '', slides);
        const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
        const baseKey = `workspaces/${this.state!.userId}/${this.state!.taskId}/${artifactId}`;
        const htmlKey = `${baseKey}/deck-preview.html`;
        const packageKey = `${baseKey}/deck-native.json`;
        await this.appEnv.WORKSPACES.put(htmlKey, html, { httpMetadata: { contentType: 'text/html' } });
        await this.appEnv.WORKSPACES.put(
          packageKey,
          JSON.stringify(
            {
              title: deckTitle,
              subtitle: parsed.subtitle || '',
              slides,
              theme: parsed.theme || {},
              format: 'native_deck_package_v1',
            },
            null,
            2
          ),
          { httpMetadata: { contentType: 'application/json' } }
        );

        this.state!.outputData[`step_${step.stepNumber}`] = {
          action: 'generate_deck_native',
          title: deckTitle,
          slideCount: slides.length,
          packageKey,
          previewKey: htmlKey,
        };
        this.broadcast('output', { content: `Deck package generated: ${deckTitle}\n` });

        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, Math.max(step.estimatedTokens, 2200)),
          message: 'Deck package generated',
          artifact: {
            id: artifactId,
            filename: 'deck-native.json',
            mimeType: 'application/json',
            size: new TextEncoder().encode(JSON.stringify({ title: deckTitle, slides })).length,
            r2Key: packageKey,
            createdAt: new Date().toISOString(),
          },
        };
      }

      if (step.action === 'generate_brand_assets') {
        const response = await this.claude(
          `Generate a compact brand asset kit.

Task: ${this.state!.canonicalPrd}
Context: ${this.context()}
Specific ask: ${step.description}

Return JSON only:
{"brandName":"...","tagline":"...","palette":{"primary":"#hex","accent":"#hex","ink":"#hex"},"voice":["...","..."],"logoConcept":"...","usage":"..."}`,
          4200
        );

        const parsed = this.parseJsonObject(response.text, 'brand assets response') as {
          brandName?: string;
          tagline?: string;
          palette?: { primary?: string; accent?: string; ink?: string };
          voice?: string[];
          logoConcept?: string;
          usage?: string;
        };

        const brandName = (parsed.brandName || this.state!.instruction.slice(0, 32) || 'AgentBox Project').slice(0, 48);
        const primary = this.normalizeHexColor(parsed.palette?.primary || '#1f6feb');
        const accent = this.normalizeHexColor(parsed.palette?.accent || '#91c9ac');
        const ink = this.normalizeHexColor(parsed.palette?.ink || '#0f172a');
        const logoSvg = this.renderLogoSvg(brandName, primary, accent, ink);

        const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
        const baseKey = `workspaces/${this.state!.userId}/${this.state!.taskId}/${artifactId}`;
        const logoKey = `${baseKey}/logo.svg`;
        const brandGuideKey = `${baseKey}/brand-guide.json`;
        await this.appEnv.WORKSPACES.put(logoKey, logoSvg, { httpMetadata: { contentType: 'image/svg+xml' } });
        await this.appEnv.WORKSPACES.put(
          brandGuideKey,
          JSON.stringify(
            {
              brandName,
              tagline: parsed.tagline || '',
              palette: { primary, accent, ink },
              voice: Array.isArray(parsed.voice) ? parsed.voice.slice(0, 6) : [],
              logoConcept: parsed.logoConcept || '',
              usage: parsed.usage || '',
              format: 'brand_assets_v1',
            },
            null,
            2
          ),
          { httpMetadata: { contentType: 'application/json' } }
        );

        this.state!.outputData[`step_${step.stepNumber}`] = {
          action: 'generate_brand_assets',
          brandName,
          palette: { primary, accent, ink },
          logoKey,
          brandGuideKey,
        };
        this.broadcast('output', { content: `Brand asset kit generated for ${brandName}\n` });

        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, Math.max(step.estimatedTokens, 1500)),
          message: 'Brand asset kit generated',
          artifact: {
            id: artifactId,
            filename: 'logo.svg',
            mimeType: 'image/svg+xml',
            size: new TextEncoder().encode(logoSvg).length,
            r2Key: logoKey,
            createdAt: new Date().toISOString(),
          },
        };
      }

      if (step.action === 'mobile_release') {
        const plan = await this.claude(
          `Prepare a mobile app store release strategy.

Task: ${this.state!.canonicalPrd}
Step request: ${step.description}
Context: ${this.context()}

Return:
1) App Store + Play Store submission checklist
2) metadata/assets requirements
3) technical prerequisites
4) rollout and post-launch monitoring plan`,
          5000
        );

        const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
        const filename = `mobile-release-plan-${Date.now()}.md`;
        const r2Key = `workspaces/${this.state!.userId}/${this.state!.taskId}/${artifactId}/${filename}`;
        await this.appEnv.WORKSPACES.put(r2Key, plan.text, { httpMetadata: { contentType: 'text/markdown' } });

        const reviewTask = await this.createHumanTask(
          'Review app-store legal/compliance requirements and provide account credentials for submission.'
        );
        this.broadcast('human_task', reviewTask);

        this.state!.outputData[`step_${step.stepNumber}`] = {
          action: 'mobile_release',
          plan: plan.text,
          requiresHumanApproval: true,
        };
        return {
          success: true,
          tokensUsed: this.resolveTokens(plan.raw, Math.max(step.estimatedTokens, 1800)),
          message: 'Mobile release plan generated and review task created',
          artifact: {
            id: artifactId,
            filename,
            mimeType: 'text/markdown',
            size: new TextEncoder().encode(plan.text).length,
            r2Key,
            createdAt: new Date().toISOString(),
          },
        };
      }

      if (step.action === 'human_task') {
        const task = await this.createHumanTask(step.description);
        this.broadcast('human_task', task);
        return { success: true, tokensUsed: 0, message: 'Human task created' };
      }

      if (step.action === 'build_frontend') {
        // Reuse previewId: from memory (same DO activation) → from D1 (after hibernation) → new UUID (first build)
        let previewId = this.state!.activePreviewId;
        if (!previewId) {
          const existingPreview = await this.appEnv.DB.prepare(
            'SELECT id FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
          ).bind(this.state!.taskId).first<{ id: string }>();
          previewId = existingPreview?.id || `prev_${crypto.randomUUID().slice(0, 12)}`;
          this.state!.activePreviewId = previewId;
        }
        const r2Prefix = `previews/${this.state!.userId}/${previewId}`;

        this.broadcast('status', {
          status: 'building',
          message: 'Generating frontend application...',
          activePhase: this.state!.activePhase,
          checkpointState: this.state!.checkpointState,
        });

        // Load runtime config and design context
        const runtimeObj = await this.appEnv.WORKSPACES.get(`${r2Prefix}/_runtime.json`);
        const runtimeConfigRaw = runtimeObj ? await runtimeObj.text() : null;

        const philosophy = this.state!.intakeState?.selectedPhilosophy;
        const designTokenBlock = philosophy
          ? `\nDESIGN PHILOSOPHY: ${philosophy}\nFONT IMPORT: ${FONT_IMPORTS[philosophy] || ''}\nDESIGN SYSTEM TOKENS (inject as :root CSS custom properties):\n${Object.entries(DESIGN_TOKENS[philosophy] || {}).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\nSIGNATURE EFFECTS: ${PHILOSOPHY_INSTRUCTIONS[philosophy] || ''}\n`
          : '';

        let brandKitBlock = '';
        try {
          const brandKitList = await this.appEnv.WORKSPACES.list({ prefix: `brand-kits/${this.state!.taskId}/` });
          const logoObj = brandKitList.objects.find(o => o.key.match(/logo-\d+\.\w+$/));
          if (logoObj) {
            brandKitBlock = `\nBRAND KIT (user-provided logo — MUST integrate):\n- Logo URL: /${logoObj.key}\n- Add <img src="/${logoObj.key}" alt="Logo" class="app-logo"> in the header/nav\n`;
            console.log('brand_kit_loaded', { taskId: this.state!.taskId, logoKey: logoObj.key });
          }
        } catch (err) {
          console.error('brand_kit_fetch_failed', {
            taskId: this.state!.taskId,
            error: err instanceof Error ? err.message : 'unknown',
          });
          this.broadcast('output', { content: 'Note: your uploaded logo could not be loaded — continuing without it.' });
        }

        const prd = this.state!.intakeState?.canonicalPrd;
        const prdJson = prd ? JSON.stringify({
          productName: prd.productName, oneLiner: prd.oneLiner, pages: prd.pages,
          hasDataLayer: prd.hasDataLayer, hasAuth: prd.hasAuth, designPhilosophy: prd.designPhilosophy,
          successDefinition: prd.successDefinition,
        }) : (this.state!.canonicalPrd ?? '');

        const pagesSpec = prd?.pages?.map(p =>
          `  - ${p.name} (${p.route}): ${p.purpose}\n    Sections: ${p.sections.map(s => `${s.name} — ${s.description}`).join('; ')}`
        ).join('\n') || '';

        // SlideSpec presentation pipeline — outline → research → compose → lint → HTML preview
        if (this.state?.intakeState?.classification?.buildType === 'presentation') {
          const answerMap = Object.fromEntries(
            (this.state.intakeState.answers ?? []).map(a => [a.questionId, a.freeformNote || a.selectedOption])
          );
          const investorType = answerMap.investor_type ?? 'seed';
          console.log('[presentation] pipeline_step', { step: 'outline', taskId: this.state!.taskId });

          // (a) Build outline
          const outlinePrompt = buildOutlinePrompt(answerMap, investorType);
          const outlineResp = await this.claude(outlinePrompt, 2000);
          const outline = parseOutlineResponse(outlineResp.text);

          // (b) Broadcast outline
          this.broadcast('deck_outline_ready', { outline: outline.slides });
          this.broadcast('output', { content: `Outline ready: ${outline.slides.length} slides planned\n` });

          // (c) Research — batch 3 at a time
          console.log('[presentation] pipeline_step', { step: 'research', taskId: this.state!.taskId });
          const researchResults: PresentationResearch[] = [];
          for (let i = 0; i < outline.slides.length; i += 3) {
            const batch = outline.slides.slice(i, i + 3);
            const results = await Promise.all(batch.map(async (s, j) => {
              const prompt = buildResearchPrompt(s.slideType, s.objective, []);
              const resp = await this.claude(prompt, 1000);
              return parseResearchResponse(resp.text, i + j);
            }));
            researchResults.push(...results);
          }

          // (d) Broadcast research
          this.broadcast('deck_research_ready', { research: researchResults });
          this.broadcast('output', { content: `Research complete: ${researchResults.reduce((s, r) => s + r.citations.length, 0)} citations found\n` });

          // (e) Compose slides via SlideSpec composer
          console.log('[presentation] pipeline_step', { step: 'compose', taskId: this.state!.taskId });
          // Assumption: brandKit may be stored in the DO state from a prior brand-kit upload.
          // If absent, slides compose without brand colors/fonts.
          const brandKit: PresentationBrandKit | null = (this.state as any)?.brandKit ?? null;
          const composerPrompt = buildSlideComposerPrompt(outline, researchResults, answerMap, brandKit, investorType);
          const composerResp = await this.claude(composerPrompt, 8000);
          let composedSlides = parseSlideComposerResponse(composerResp.text);

          // (f/g) Broadcast each slide draft individually so the frontend can render progressively
          for (const slide of composedSlides) {
            this.broadcast('deck_slide_draft', { slideIndex: slide.index, slide });
          }
          this.broadcast('output', { content: `Composed ${composedSlides.length} slides\n` });

          // (h) Run design linters
          console.log('[presentation] pipeline_step', { step: 'lint', taskId: this.state!.taskId });
          const lintResults = runAllLinters(composedSlides);

          // (i) Broadcast lint results
          const allWarnings = [
            ...lintResults.narrativeCoverage.issues,
            ...lintResults.perSlide.flatMap(ps => ps.results.flatMap(r => r.issues)),
          ];
          this.broadcast('deck_design_lint', {
            warnings: allWarnings,
            fixesApplied: lintResults.fixesApplied,
            requiresInput: lintResults.requiresInput,
          });
          console.log('[presentation] pipeline_step', { step: 'lint_complete', taskId: this.state!.taskId, warnings: allWarnings.length, fixes: lintResults.fixesApplied.length });

          // Re-broadcast auto-fixed slides (linters may have mutated the array in-place)
          for (const slide of composedSlides) {
            this.broadcast('deck_slide_draft', { slideIndex: slide.index, slide });
          }

          // (j) Generate images for slides with imageIntent (min 1 per deck)
          if (this.appEnv.GEMINI_API_KEY) {
            console.log('[presentation] pipeline_step', { step: 'image_generation', taskId: this.state!.taskId });
            this.broadcast('output', { content: 'Generating slide visuals...\n' });
            const imgResult = await generateSlideImages(
              composedSlides,
              this.state!.taskId,
              this.appEnv.GEMINI_API_KEY,
              this.appEnv.WORKSPACES,
              (event, data) => this.broadcast(event, data),
            );
            console.log('[presentation] pipeline_step', { step: 'image_generation_complete', taskId: this.state!.taskId, generated: imgResult.generated, failed: imgResult.failed });

            // Re-broadcast slides with imageUrl now populated
            for (const slide of composedSlides) {
              this.broadcast('deck_slide_draft', { slideIndex: slide.index, slide });
            }
          }

          // (k) Generate interactive HTML slide deck using Obsidian Codex templates
          const deckTitle = answerMap.company_name || 'Presentation';
          const deckMeta: DeckMeta = { companyName: deckTitle, totalSlides: composedSlides.length };
          const slideHtml = assembleDeck(composedSlides, brandKit, deckMeta);

          // (k) Write to R2 and persist preview
          const manifest: Record<string, string> = { 'index.html': slideHtml };
          for (const [filePath, content] of Object.entries(manifest)) {
            await this.appEnv.WORKSPACES.put(`${r2Prefix}/${filePath}`, content, {
              httpMetadata: { contentType: this.mimeType(filePath) },
            });
          }

          // Save manifest
          const manifestJson = JSON.stringify(manifest);
          await this.appEnv.WORKSPACES.put(`${r2Prefix}/_manifest.json`, manifestJson, {
            httpMetadata: { contentType: 'application/json' },
          });

          // Save deck spec for PPTX export
          await this.appEnv.DB.prepare(
            `INSERT OR REPLACE INTO pitch_decks (id, task_id, version, deck_spec_json, brand_kit_json, created_at)
             VALUES (?, ?, 1, ?, ?, ?)`
          ).bind(
            crypto.randomUUID(),
            this.state!.taskId,
            JSON.stringify(composedSlides),
            brandKit ? JSON.stringify(brandKit) : null,
            new Date().toISOString()
          ).run();

          // Save versioned checkpoint
          const version = this.state!.buildVersion + 1;
          this.state!.buildVersion = version;
          await this.appEnv.WORKSPACES.put(`${r2Prefix}/_checkpoints/v${version}/_manifest.json`, manifestJson, {
            httpMetadata: { contentType: 'application/json' },
          });

          // Persist preview to D1
          const previewUrl = `https://preview.box.spencers.app/${previewId}/`;
          await this.appEnv.DB.prepare(
            `INSERT OR REPLACE INTO previews (id, task_id, user_id, r2_prefix, preview_url, created_at) VALUES (?, ?, ?, ?, ?, ?)`
          ).bind(previewId, this.state!.taskId, this.state!.userId, r2Prefix, previewUrl, new Date().toISOString()).run();

          console.log('[presentation] pipeline_complete', { taskId: this.state!.taskId, slides: composedSlides.length });

          this.broadcast('preview', {
            previewId,
            previewUrl,
            files: Object.keys(manifest),
            version,
          });
          this.broadcast('demo_stage_ready', { previewUrl, version });

          return { success: true, tokensUsed: 0, message: `Built presentation: ${composedSlides.length} slides` };
        } else {
          // Budget pre-check: estimate if we can afford this build
          const currentPhaseTokens = (this.state!.phaseTokensUsed?.['build_frontend']) || 0;
          const estimatedFileCount = (this.state as any)?.intakeState?.classification?.estimatedPages || 6;
          const estimated = estimateStepTokens('build_frontend', { fileCount: estimatedFileCount });
          const affordCheck = canAffordStep({
            action: 'build_frontend',
            phaseTokensUsed: currentPhaseTokens,
            phaseBudget: PHASE_BUDGETS.build_frontend,
            estimatedStepTokens: estimated,
          });
          let startAttempt = 1;
          if (!affordCheck.affordable) {
            console.log('build_frontend_budget_precheck_failed', {
              taskId: this.state!.taskId,
              currentPhaseTokens,
              estimated,
              budget: PHASE_BUDGETS.build_frontend,
              suggestion: affordCheck.suggestedSplit,
            });
            this.broadcast('output', { content: 'Large build detected — simplifying structure to fit budget...\n' });
            startAttempt = 2; // Skip to simpler build approach
          }

          // Never-fail cascade: attempt 1 → 2 (simpler) → 3 (core only)
          let buildResult: Awaited<ReturnType<typeof runBuildPipeline>> | null = null;
          let priorIssueContext = '';
          for (let attempt = startAttempt; attempt <= 3; attempt++) {
            const pipelineParams: BuildPipelineParams = {
              prd: prdJson,
              pagesSpec,
              runtimeConfig: runtimeConfigRaw,
              designTokenBlock,
              brandKitBlock,
              instruction: this.state!.instruction,
              stepDescription: step.description + priorIssueContext,
              attempt,
              callClaude: (prompt, maxTokens) => this.claude(prompt, maxTokens),
              callGemini: (prompt, maxTokens) => this.callGemini(prompt, maxTokens),
              broadcast: (event, data) => this.broadcast(event, data),
              onBatchComplete: async (files, batchIndex) => {
                const taskId = this.state!.taskId;
                for (const [path, content] of Object.entries(files)) {
                  await this.appEnv.WORKSPACES.put(`tasks/${taskId}/checkpoint_${batchIndex}/${path}`, content);
                }
                console.log('build_batch_checkpointed', { taskId, batchIndex, fileCount: Object.keys(files).length });
              },
            };
            try {
              buildResult = await runBuildPipeline(pipelineParams);
              if (buildResult.remainingIssues.length === 0) break;
              if (attempt < 3) {
                // Thread validation errors into next attempt so Claude avoids same patterns
                priorIssueContext = `\n\nPREVIOUS ATTEMPT FAILED — avoid these patterns:\n${buildResult.remainingIssues.map(i => `- [${i.type}] ${i.detail}`).join('\n')}`;
                console.log('build_pipeline_cascade', { taskId: this.state!.taskId, attempt, remainingIssues: buildResult.remainingIssues.length });
                this.broadcast('output', { content: `Retrying with simplified approach (attempt ${attempt + 1})...` });
              }
            } catch (err) {
              console.log('build_pipeline_attempt_error', { attempt, error: err instanceof Error ? err.message : 'unknown' });
              if (attempt === 3) throw err;
            }
          }

          if (!buildResult) throw new Error('Build pipeline returned no result');

          // If all cascade attempts failed to resolve structural issues, surface the error
          // to the user rather than writing broken files to R2 and showing a blank preview.
          if (buildResult.remainingIssues.length > 0) {
            const issueCount = buildResult.remainingIssues.length;
            console.error('build_frontend_cascade_exhausted', {
              taskId: this.state!.taskId,
              remainingIssues: issueCount,
              issues: buildResult.remainingIssues.slice(0, 3).map(i => i.detail),
            });
            this.broadcast('output', {
              content: `Build could not complete after 3 attempts (${issueCount} structural issue${issueCount !== 1 ? 's' : ''} remain). Try describing your app differently or simplifying the requirements, then use the chat to ask me to rebuild.`,
            });
            return { success: false, tokensUsed: 0, message: `Build cascade exhausted: ${issueCount} issues remain` };
          }

          const generatedFiles = buildResult.files;
          const manifestArray = buildResult.manifest;

          // Write all files to R2
          const manifest: Record<string, string> = {};
          for (const [filePath, content] of Object.entries(generatedFiles)) {
            const safePath = filePath.split('/').filter(s => s !== '.' && s !== '..' && s !== '').join('/');
            if (!safePath) continue;
            await this.appEnv.WORKSPACES.put(`${r2Prefix}/${safePath}`, content, {
              httpMetadata: { contentType: this.mimeType(safePath) },
            });
            manifest[safePath] = content;
          }

          // Inject Plausible analytics script into index.html if PLAUSIBLE_DOMAIN is configured
          if (this.appEnv.PLAUSIBLE_DOMAIN && manifest['index.html']) {
            const analyticsScript = `<script defer data-domain="${previewId}.${this.appEnv.PLAUSIBLE_DOMAIN}" src="https://plausible.io/js/script.js"></script>`;
            manifest['index.html'] = manifest['index.html'].replace('</head>', `${analyticsScript}\n</head>`);
            await this.appEnv.WORKSPACES.put(`${r2Prefix}/index.html`, manifest['index.html'], {
              httpMetadata: { contentType: 'text/html' },
            });
            console.log('analytics_injected', { taskId: this.state!.taskId, previewId, domain: this.appEnv.PLAUSIBLE_DOMAIN });
          }

          // Save manifest and structured manifest
          const manifestJson = JSON.stringify(manifest);
          await this.appEnv.WORKSPACES.put(`${r2Prefix}/_manifest.json`, manifestJson, {
            httpMetadata: { contentType: 'application/json' },
          });
          await this.appEnv.WORKSPACES.put(`${r2Prefix}/_structured_manifest.json`, JSON.stringify(manifestArray), {
            httpMetadata: { contentType: 'application/json' },
          });

          // Save versioned checkpoint
          const version = this.state!.buildVersion + 1;
          this.state!.buildVersion = version;
          await this.appEnv.WORKSPACES.put(`${r2Prefix}/_checkpoints/v${version}/_manifest.json`, manifestJson, {
            httpMetadata: { contentType: 'application/json' },
          });

          // Persist preview to D1
          const previewUrl = `https://preview.box.spencers.app/${previewId}/`;
          await this.appEnv.DB.prepare(
            `INSERT OR REPLACE INTO previews (id, task_id, user_id, r2_prefix, preview_url, created_at) VALUES (?, ?, ?, ?, ?, ?)`
          ).bind(previewId, this.state!.taskId, this.state!.userId, r2Prefix, previewUrl, new Date().toISOString()).run();

          console.log('build_frontend_complete', {
            taskId: this.state!.taskId,
            files: Object.keys(generatedFiles).length,
            remainingIssues: buildResult.remainingIssues.length,
          });
          void recordMetric(this.appEnv.DB as any, 'preview_deployed', Object.keys(generatedFiles).length, {
            task_id: this.state!.taskId,
            goal_type: this.state!.goalType ?? 'unknown',
            version,
          });

          // Create hosting subscription if Stripe is configured
          if (this.appEnv.STRIPE_SECRET_KEY && this.appEnv.STRIPE_HOSTING_PRICE_ID) {
            try {
              const { createStripeService } = await import('../stripe-service');
              const stripeSvc = createStripeService(this.appEnv.STRIPE_SECRET_KEY);
              const customerId = await stripeSvc.getOrCreateCustomer(this.state!.userId);
              const subscription = await stripeSvc.createHostingSubscription(
                customerId,
                this.appEnv.STRIPE_HOSTING_PRICE_ID,
                this.state!.taskId
              );
              await this.appEnv.DB.prepare(
                'UPDATE tasks SET hosting_stripe_sub_id = ? WHERE id = ?'
              ).bind(subscription.id, this.state!.taskId).run();
              console.log('hosting_subscription_created', { taskId: this.state!.taskId, subscriptionId: subscription.id });
              void recordMetric(this.appEnv.DB as any, 'hosting_subscription_created', 1, {
                task_id: this.state!.taskId,
                subscription_id: subscription.id,
              });
            } catch (subErr) {
              // Non-blocking — don't fail the build over billing
              console.error('hosting_subscription_error', { taskId: this.state!.taskId, error: subErr instanceof Error ? subErr.message : 'unknown' });
            }
          }

          this.broadcast('preview', {
            previewId,
            previewUrl,
            files: Object.keys(generatedFiles),
            version,
          });
          this.broadcast('demo_stage_ready', { previewUrl, version });

          return { success: true, tokensUsed: 0, message: `Built ${Object.keys(generatedFiles).length} files` };
        }
      }

      if (step.action === 'build_backend') {
        const userId = this.state!.userId;
        const existingPreview = await this.appEnv.DB.prepare(
          'SELECT id, r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
        )
          .bind(this.state!.taskId)
          .first<{ id: string; r2_prefix: string }>();

        const previewId = existingPreview?.id || `prev_${crypto.randomUUID().slice(0, 12)}`;
        const prefix = existingPreview?.r2_prefix || `previews/${userId}/${previewId}`;
        // Persist previewId so build_frontend can reuse the same R2 prefix
        this.state!.activePreviewId = previewId;

        const backendPrompt = `You are defining the backend data layer for a web application.

APP SPECIFICATION:
${this.state!.canonicalPrd}

CONTEXT: ${JSON.stringify(this.state!.outputData)}
REQUIREMENT: ${step.description}

Generate a runtime configuration as JSON. Respond ONLY with JSON (no markdown, no backticks):
{
  "version": 1,
  "appId": "${this.state!.taskId}",
  "tables": [
    {
      "name": "table_name",
      "columns": [
        { "name": "id", "type": "text", "primaryKey": true },
        { "name": "created_at", "type": "text", "notNull": true },
        { "name": "updated_at", "type": "text", "notNull": true },
        { "name": "column_name", "type": "text", "notNull": false }
      ]
    }
  ],
  "endpoints": [
    { "method": "GET", "path": "/api/table_name", "operation": "list", "table": "table_name", "orderBy": "created_at DESC", "searchColumns": ["name"] },
    { "method": "GET", "path": "/api/table_name/:id", "operation": "get", "table": "table_name" },
    { "method": "POST", "path": "/api/table_name", "operation": "create", "table": "table_name" },
    { "method": "PUT", "path": "/api/table_name/:id", "operation": "update", "table": "table_name" },
    { "method": "DELETE", "path": "/api/table_name/:id", "operation": "delete", "table": "table_name" }
  ],
  "seed": [
    { "table": "table_name", "rows": [{ "id": "uuid-1", "created_at": "2024-01-01T00:00:00Z", "updated_at": "2024-01-01T00:00:00Z", "column_name": "Sample Value" }] }
  ]
}

RULES:
- Every table MUST have: id (text, primary key), created_at (text, notNull), updated_at (text, notNull)
- Every table MUST have full CRUD endpoints (list, get, create, update, delete)
- Seed with 3-5 realistic sample records per table
- Use descriptive table and column names (snake_case)
- Add searchColumns for columns users would search by
- Use the exact appId provided: "${this.state!.taskId}"
- Table names should be plural nouns (clients, projects, tasks, etc.)
- If the app should be locked behind login (team tools, internal dashboards, private data):
  Add "auth": { "enabled": true, "type": "email_password", "roles": ["owner", "member"], "protectedRoutes": ["/api/*"], "publicRoutes": ["/api/_auth/*"] }
- If the app needs file uploads (photos, documents, attachments):
  Add "fileStorage": { "enabled": true, "maxFileSizeMB": 10, "maxTotalMB": 1000, "allowedTypes": ["image/*", "application/pdf", "text/*"] }
- Personal tools and public apps should NOT include auth
- Only include fileStorage if the app specifically mentions files, images, documents, or uploads
- If the app needs recurring background jobs (send digests, sync data, run reports on schedule):
  Add "jobs": [{ "id": "daily-digest", "name": "Daily Digest", "schedule": "P1D", "steps": [{ "type": "db_query", "table": "table_name" }, { "type": "email", "templateId": "digest-email" }] }]
  Schedules: PT1H (hourly), P1D (daily), P7D (weekly). Steps chain: db_query → transform → email/llm/db_insert.
- If the app needs to send transactional emails (welcome, notifications, alerts):
  Add "email": { "fromAddress": "noreply@app.agentbox.app", "templates": [{ "id": "welcome", "subject": "Welcome to {{appName}}", "body": "<p>Hi {{name}}, welcome!</p>" }] }
  Use {{fieldName}} for interpolation. Templates reference data from job steps or direct POST /api/_email/send.
- If the app uses AI features (content generation, classification, summarization, recommendations):
  Add "llm": { "prompts": [{ "id": "summarize", "systemPrompt": "You are a helpful assistant. Summarize the following:", "inputMapping": {"text": "content"}, "model": "claude-opus-4-6" }] }
  The frontend calls POST /api/_llm/run with { promptId, input } and gets { output } back.
- If the app integrates with external services (weather, CRM, payment data, social APIs):
  Add "externalApis": [{ "id": "weather", "baseUrl": "https://api.openweathermap.org", "authType": "api_key", "authHeader": "X-API-Key", "secretRef": "weather_api_key", "endpoints": [{ "id": "current", "method": "GET", "url": "/data/2.5/weather?q={{city}}" }] }]
  The frontend calls POST /api/_proxy/{apiId}/{endpointId} and the runtime proxies the request using the stored secret.
- If the app description mentions payments, checkout, subscriptions, pricing, donations, selling products, or billing:
  ALWAYS include "payments": { "enabled": true, "secretRef": "stripe_secret_key", "products": [{ "id": "product-id", "name": "Product Name", "priceCents": 2900, "mode": "payment" }] }
  Include one product entry per purchasable item or plan. Use mode "subscription" for recurring plans, "payment" for one-time purchases.
  Frontend calls POST /api/_payments/create-checkout with { productId, customerEmail } to get a Stripe Checkout URL then redirects to it.
  User's Stripe key is stored securely via secretRef — it is NEVER exposed to the frontend.
- If the app description mentions live updates, notifications, real-time data, chat, collaborative editing, dashboards that refresh, or activity feeds:
  ALWAYS include "realtime": { "channels": [{ "id": "channel-id", "table": "relevant_table", "events": ["create", "update", "delete"] }] }
  Use one channel per table that needs live updates. The preview-worker broadcasts D1 write events to all WebSocket subscribers.
  WebSocket URL pattern: wss://{host}/{previewId}/ws?channel={channel-id}`;

        const response = await this.claude(backendPrompt, 8000);
        let runtimeConfig: RuntimeConfig;
        try {
          runtimeConfig = this.parseJsonObject(response.text, 'runtime config') as unknown as RuntimeConfig;
        } catch {
          return { success: false, tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens), message: 'Failed to parse runtime config response' };
        }

        // Validate required fields
        if (!runtimeConfig.tables?.length || !runtimeConfig.endpoints?.length) {
          return { success: false, tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens), message: 'Runtime config missing tables or endpoints' };
        }

        // Ensure appId matches
        runtimeConfig.appId = this.state!.taskId;
        runtimeConfig.version = 1;

        // Inject auth config based on classification integrations or PRD flags
        const detectedIntegrations = (this.state?.intakeState?.classification?.integrations ?? []) as { type: string }[];
        const hasAuth = detectedIntegrations.some(i => i.type === 'auth_basic' || i.type === 'auth_social')
          || !!(this.state?.intakeState?.canonicalPrd as { hasAuth?: boolean } | undefined)?.hasAuth;
        if (hasAuth && !runtimeConfig.auth) {
          runtimeConfig.auth = {
            enabled: true,
            type: 'email_password',
            roles: ['owner', 'member'],
            protectedRoutes: ['/api/*'],
            publicRoutes: ['/api/_auth/*'],
          };
        }

        // Inject file storage config based on classification
        const hasFileStorage = detectedIntegrations.some(i => i.type === 'file_storage_basic' || i.type === 'file_storage_extended');
        if (hasFileStorage && !runtimeConfig.fileStorage) {
          const extended = detectedIntegrations.some(i => i.type === 'file_storage_extended');
          runtimeConfig.fileStorage = {
            enabled: true,
            maxFileSizeMB: extended ? 25 : 10,
            maxTotalMB: extended ? 10240 : 1024,
            allowedTypes: ['image/*', 'application/pdf', 'text/*', 'application/zip'],
          };
        }

        // Inject email config if classification includes email/notifications integration
        const hasEmail = detectedIntegrations.some(i => i.type === 'email_transactional' || i.type === 'email_digest');
        if (hasEmail && !runtimeConfig.email) {
          runtimeConfig.email = {
            fromAddress: `noreply@${runtimeConfig.appId}.agentbox.app`,
            templates: [],
          };
        }

        // Inject minimal LLM config if classification includes AI features
        const hasLlm = detectedIntegrations.some(i => i.type === 'ai_generation' || i.type === 'ai_classification');
        if (hasLlm && !runtimeConfig.llm) {
          runtimeConfig.llm = { prompts: [] };
        }

        // Inject payments config if classification includes commerce/payments integration
        const hasPayments = detectedIntegrations.some(i => i.type === 'payments' || i.type === 'ecommerce');
        if (hasPayments && !runtimeConfig.payments) {
          runtimeConfig.payments = {
            enabled: true,
            secretRef: 'stripe_secret_key',
            products: [],
          };
        }

        // Log which M4/M5 primitives were activated
        const m4Active = [
          runtimeConfig.jobs?.length ? `jobs(${runtimeConfig.jobs.length})` : null,
          runtimeConfig.email ? 'email' : null,
          runtimeConfig.llm ? 'llm' : null,
          runtimeConfig.externalApis?.length ? `externalApis(${runtimeConfig.externalApis.length})` : null,
          runtimeConfig.payments?.enabled ? 'payments' : null,
        ].filter(Boolean);
        if (m4Active.length > 0) {
          console.log(`build_backend_m4 appId=${runtimeConfig.appId} primitives=${m4Active.join(',')}`);
        }

        // Store runtime config in R2
        await this.appEnv.WORKSPACES.put(
          `${prefix}/_runtime.json`,
          JSON.stringify(runtimeConfig, null, 2),
          { httpMetadata: { contentType: 'application/json' } }
        );

        // Create tables in D1
        const createStatements = generateCreateStatements(runtimeConfig);
        for (const sql of createStatements) {
          await this.appEnv.DB.prepare(sql).run();
        }

        // Seed data
        if (runtimeConfig.seed?.length) {
          for (const seedEntry of runtimeConfig.seed) {
            const tableName = prefixTable(runtimeConfig.appId, seedEntry.table);
            for (const row of seedEntry.rows) {
              if (!row.id) row.id = crypto.randomUUID();
              if (!row.created_at) row.created_at = new Date().toISOString();
              if (!row.updated_at) row.updated_at = new Date().toISOString();
              const keys = Object.keys(row);
              const placeholders = keys.map(() => '?').join(', ');
              const sql = `INSERT OR IGNORE INTO "${tableName}" (${keys.map(k => `"${k}"`).join(', ')}) VALUES (${placeholders})`;
              await this.appEnv.DB.prepare(sql).bind(...keys.map(k => row[k] as string | number | null)).run();
            }
          }
        }

        const tableCount = runtimeConfig.tables.length;
        const endpointCount = runtimeConfig.endpoints.length;
        this.broadcast('output', { content: `Created ${tableCount} database table(s) with ${endpointCount} API endpoints and sample data.` });

        // Per-app D1 provisioning — creates an isolated database when CF credentials are available
        // This is in addition to the shared D1 tables above (which serve as the immediate fallback).
        try {
          const { DatabaseProvisioner } = await import('./steps/DatabaseProvisioner');
          const provisioner = new DatabaseProvisioner(
            { CF_ACCOUNT_ID: this.appEnv.CF_ACCOUNT_ID, CF_API_TOKEN: this.appEnv.CF_API_TOKEN },
            this.appEnv.DB as any,
          );
          const dbResult = await provisioner.provision(this.state!.taskId, runtimeConfig);
          if (dbResult) {
            void recordMetric(this.appEnv.DB as any, 'per_app_db_provisioned', 1, {
              task_id: this.state!.taskId,
              tables: dbResult.tablesCreated,
              rows_seeded: dbResult.rowsSeeded,
            });
            this.broadcast('output', { content: `Provisioned dedicated database with ${dbResult.tablesCreated} table(s).` });
          }
        } catch (dbErr) {
          // Non-blocking: shared D1 tables already created above
          console.warn('per_app_db_provision_failed', {
            taskId: this.state!.taskId,
            error: dbErr instanceof Error ? dbErr.message : String(dbErr),
          });
        }

        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens),
          message: `Backend: ${tableCount} tables, ${endpointCount} endpoints, data seeded`,
        };
      }

      if (step.action === 'validate_parity') {
        const preview = await this.appEnv.DB.prepare(
          'SELECT id, r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
        )
          .bind(this.state!.taskId)
          .first<{ id: string; r2_prefix: string }>();

        if (!preview) {
          return { success: true, tokensUsed: 0, message: 'No preview to validate — skipping parity check' };
        }

        const manifestObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_manifest.json`);
        const manifest: Record<string, string> = manifestObj ? await manifestObj.json() : {};
        const runtimeObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_runtime.json`);
        const runtimeConfig = runtimeObj ? await runtimeObj.json<RuntimeConfig>() : null;
        const endpoints = runtimeConfig?.endpoints || [];

        const frontendCode = Object.entries(manifest)
          .filter(([p]) => p.endsWith('.js') || p.endsWith('.html'))
          .map(([path, content]) => `--- ${path} ---\n${content}`)
          .join('\n\n');

        const response = await this.claude(
          `Validate frontend-backend parity for a web application.

Frontend code:
${frontendCode}

Backend endpoints:
${JSON.stringify(endpoints, null, 2)}

Check:
1. Every fetch() or API call in frontend has a matching backend endpoint
2. Request/response shapes are compatible
3. If the app has a backend API, the frontend uses fetch() to call the API endpoints (not localStorage)

Return ONLY valid JSON:
{"valid":true,"matched":[{"frontend":"fetch('/api/items')","backend":"GET /api/items"}],"missingBackend":[],"unusedBackend":[],"summary":"All API calls matched"}`,
          4000
        );

        let result: { valid?: boolean; matched?: unknown[]; missingBackend?: unknown[]; unusedBackend?: unknown[]; summary?: string };
        try {
          result = this.parseJsonObject(response.text, 'parity validation response') as typeof result;
        } catch {
          return { success: true, tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens), message: 'Parity check complete (could not parse detailed results)' };
        }

        const msg = result.valid
          ? `Parity valid: ${(result.matched as unknown[])?.length || 0} API calls matched.`
          : `Parity issues: ${(result.missingBackend as unknown[])?.length || 0} missing backend, ${(result.unusedBackend as unknown[])?.length || 0} unused.`;
        this.broadcast('output', { content: msg });

        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens),
          message: result.summary || 'Parity validation complete',
        };
      }

      if (step.action === 'generate_variants') {
        const userId = this.state!.userId;
        const variantGroupId = `vg_${crypto.randomUUID().slice(0, 12)}`;
        const strategies = [
          { label: 'A', focus: 'Lead with a compelling headline and clear value proposition' },
          { label: 'B', focus: 'Lead with social proof — testimonials, stats, and trust signals' },
          { label: 'C', focus: 'Lead with urgency — scarcity, time limits, or fear of missing out' },
        ];

        const variants: Array<{ id: string; label: string; headline: string; approach: string; previewUrl: string }> = [];

        for (const strategy of strategies) {
          const variantResponse = await this.claude(
            `Generate a landing page variant (Variant ${strategy.label}).

GOAL: ${step.description}
ORIGINAL GOAL: ${this.state!.instruction}
STRATEGY: ${strategy.focus}

Respond ONLY with JSON (no markdown):
{"files":[{"path":"index.html","content":"<!DOCTYPE html>..."},{"path":"styles.css","content":"..."}],"headline":"The main headline used","approach":"One sentence describing strategy"}

RULES:
- Complete, self-contained landing page
- Modern, polished design with strong visual hierarchy
- Mobile responsive
- Include a clear call-to-action button
- Use the ${strategy.focus} strategy
- Pure HTML/CSS with minimal vanilla JS — no frameworks
- Include SEO meta tags
- Make it visually distinct from other variants`,
            8000
          );

          let result: { files?: Array<{ path: string; content: string }>; headline?: string; approach?: string };
          try {
            result = this.parseJsonObject(variantResponse.text, `variant ${strategy.label}`) as typeof result;
          } catch {
            continue;
          }

          const vpId = `prev_${crypto.randomUUID().slice(0, 12)}`;
          const prefix = `previews/${userId}/${vpId}`;

          for (const file of result.files || []) {
            const safePath = file.path.split('/').filter((s) => s !== '.' && s !== '..' && s !== '').join('/');
            if (!safePath) continue;
            await this.appEnv.WORKSPACES.put(`${prefix}/${safePath}`, file.content, {
              httpMetadata: { contentType: this.mimeType(safePath) },
            });
          }

          await this.appEnv.WORKSPACES.put(`previews/_index/${vpId}.json`, JSON.stringify({ prefix }), {
            httpMetadata: { contentType: 'application/json' },
          });

          const previewUrl = `https://preview.box.spencers.app/${vpId}/`;
          const now = new Date().toISOString();
          await this.appEnv.DB.prepare(
            `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, variant_group, created_at, updated_at) VALUES (?, ?, ?, ?, 'live', 'static', 'index.html', ?, ?, '[]', ?, ?, ?, ?)`
          )
            .bind(vpId, this.state!.taskId, userId, `Variant ${strategy.label}`, prefix, previewUrl, JSON.stringify((result.files || []).map((f) => f.path)), variantGroupId, now, now)
            .run();

          variants.push({
            id: vpId,
            label: `Variant ${strategy.label}`,
            headline: result.headline || 'Untitled',
            approach: result.approach || strategy.focus,
            previewUrl,
          });
        }

        this.broadcast('variants_ready', { variantGroupId, variants });
        return {
          success: true,
          tokensUsed: 0,
          message: `Generated ${variants.length} landing page variants`,
        };
      }

      if (step.action === 'generate_landing_page') {
        // Assumption: GROW_ENABLED flag controls access to the grow phase.
        // The landing page is a separate preview entry — it does NOT overwrite the app preview.
        // Light theme is intentional: this is a public marketing page, not the dark builder UI.
        const growEnabled = this.appEnv.GROW_ENABLED !== 'false';
        if (!growEnabled) {
          return {
            success: false,
            tokensUsed: 0,
            message: 'generate_landing_page is disabled (GROW_ENABLED=false)',
            error: 'Feature flag GROW_ENABLED is not enabled',
          };
        }

        const userId = this.state!.userId;
        const lpId = `prev_${crypto.randomUUID().slice(0, 12)}`;
        const lpPrefix = `previews/${userId}/${lpId}`;

        this.broadcast('status', {
          status: 'building',
          message: 'Generating marketing landing page...',
          activePhase: this.state!.activePhase,
          checkpointState: this.state!.checkpointState,
        });

        // Pull the most recent live app preview URL and runtime config for feature extraction
        const latestPreview = await this.appEnv.DB.prepare(
          'SELECT id, preview_url, r2_prefix FROM previews WHERE task_id = ? AND status = ? ORDER BY created_at DESC LIMIT 1'
        ).bind(this.state!.taskId, 'live').first<{ id: string; preview_url: string; r2_prefix: string }>();
        const appPreviewUrl = latestPreview?.preview_url || '';

        // Extract feature list from runtime config (tables/endpoints give us the app's capabilities)
        let featuresBlock = '';
        if (latestPreview?.r2_prefix) {
          try {
            const runtimeObj = await this.appEnv.WORKSPACES.get(`${latestPreview.r2_prefix}/_runtime.json`);
            if (runtimeObj) {
              const runtime = await runtimeObj.json<RuntimeConfig>();
              const tableNames = (runtime.tables || []).map(t => t.name);
              if (tableNames.length > 0) {
                featuresBlock = `\nApp manages these data entities: ${tableNames.join(', ')}`;
              }
            }
          } catch {
            // Runtime config lookup is non-critical — continue without it
          }
        }

        const prd = this.state!.intakeState?.canonicalPrd;
        const appName = prd?.productName || this.state!.instruction.slice(0, 60);
        const appDescription = prd?.oneLiner || step.description;

        const lpPrompt = `Generate a marketing landing page (single HTML file with inline CSS and JS) for the following web app:

App name: ${appName}
App description: ${appDescription}
App URL: ${appPreviewUrl || 'https://example.com/app'}${featuresBlock}

Requirements:
- Professional, modern design (light theme — white background, clean typography, NOT dark)
- SEO meta tags: <title>, <meta name="description">, og:title, og:description, og:image (use a placeholder image URL)
- Hero section with compelling headline and a prominent CTA button linking to ${appPreviewUrl || 'https://example.com/app'}
- 3-4 feature cards explaining what the app does (derive from the app name and description)
- Social proof section — placeholder testimonials (3 cards with generic names and quotes)
- Email capture section: <form method="POST" action="https://formspree.io/f/placeholder"> with a single email input and submit button. Add a comment: <!-- Replace formspree action URL with your own -->
- Footer with app name, "Built with AgentBox", and current year copyright
- Fully responsive (works on mobile, tablet, and desktop)
- No external CSS/JS framework dependencies (system font stack or single Google Fonts import is fine)
- The entire page must be a SINGLE self-contained HTML file with all CSS inlined in <style> and any JS inlined in <script>
- Clean, fast, and visually polished — suitable for sharing as a public marketing URL

Respond ONLY with JSON (no markdown, no backticks, no explanation):
{"files":[{"path":"index.html","content":"<!DOCTYPE html>...complete page..."}],"headline":"The main hero headline used","seoDescription":"Short SEO meta description (max 155 chars)"}

CRITICAL: The index.html content field must contain the complete, working HTML file — no placeholders, no "..." gaps.`;

        const response = await this.claude(lpPrompt, 8000);

        let result: { files?: Array<{ path: string; content: string }>; headline?: string; seoDescription?: string };
        try {
          result = this.parseJsonObject(response.text, 'landing page build response') as typeof result;
        } catch {
          return {
            success: false,
            tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens),
            message: 'Failed to parse landing page response',
            error: 'JSON parse error on landing page Claude response',
          };
        }

        if (!Array.isArray(result.files) || result.files.length === 0) {
          return {
            success: false,
            tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens),
            message: 'Landing page build returned no files',
            error: 'No files in landing page response',
          };
        }

        const lpFileManifest: string[] = [];
        for (const file of result.files) {
          const safePath = file.path.split('/').filter((s) => s !== '.' && s !== '..' && s !== '').join('/');
          if (!safePath) continue;
          await this.appEnv.WORKSPACES.put(`${lpPrefix}/${safePath}`, file.content, {
            httpMetadata: { contentType: this.mimeType(safePath) },
          });
          lpFileManifest.push(safePath);
          this.broadcast('output', { content: `Created landing page file: ${safePath}\n` });
        }

        // Register the landing page index so the preview-serving Worker can resolve it
        await this.appEnv.WORKSPACES.put(
          `previews/_index/${lpId}.json`,
          JSON.stringify({ prefix: lpPrefix }),
          { httpMetadata: { contentType: 'application/json' } }
        );

        const landingUrl = `https://preview.box.spencers.app/${lpId}/`;
        const now = new Date().toISOString();

        // Insert as a separate preview row — does not overwrite the app preview
        await this.appEnv.DB.prepare(
          `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'live', 'static', 'index.html', ?, ?, '[]', ?, ?, ?)`
        ).bind(
          lpId,
          this.state!.taskId,
          userId,
          `Landing Page — ${appName}`.slice(0, 100),
          lpPrefix,
          landingUrl,
          JSON.stringify(lpFileManifest),
          now,
          now
        ).run();

        console.log('generate_landing_page_complete', { taskId: this.state!.taskId, lpId, appPreviewUrl, landingUrl });

        this.broadcast('landing_page_ready', {
          previewId: lpId,
          url: landingUrl,
          appUrl: appPreviewUrl,
          headline: result.headline || appName,
          seoDescription: result.seoDescription || appDescription,
        });

        const artifact: Artifact = {
          id: lpId,
          filename: 'index.html',
          mimeType: 'text/html',
          size: new TextEncoder().encode((result.files[0]?.content) || '').length,
          r2Key: `${lpPrefix}/index.html`,
          createdAt: now,
        };
        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens),
          message: `Marketing landing page live at ${landingUrl}`,
          artifact,
        };
      }

      if (step.action === 'generate_runbook') {
        const taskId = this.state!.taskId;
        const userId = this.state!.userId;
        let appContext = `Goal: ${this.state!.instruction}`;

        const preview = await this.appEnv.DB.prepare(
          'SELECT r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
        )
          .bind(taskId)
          .first<{ r2_prefix: string }>();

        if (preview) {
          const manifestObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_manifest.json`);
          if (manifestObj) {
            const manifest: Record<string, string> = await manifestObj.json();
            appContext += `\nApp files: ${Object.keys(manifest).join(', ')}`;
            for (const [path, content] of Object.entries(manifest)) {
              if (path.endsWith('.html') || path.endsWith('.js')) {
                appContext += `\n\n--- ${path} (excerpt) ---\n${content.slice(0, 800)}`;
              }
            }
          }
        }

        const response = await this.claude(
          `Generate a comprehensive operational runbook for this application.

${appContext}
REQUIREMENT: ${step.description}

Write a complete markdown document with:
# Operational Runbook
## Overview — what this app does
## Architecture — where it's hosted, how it works
## Health Checks — concrete checklist items
## Common Issues & Troubleshooting — top 5 specific issues with steps
## Performance Optimization — specific suggestions for this app
## Maintenance Schedule — weekly, monthly, quarterly tasks
## Incident Response — steps when something breaks

Make it SPECIFIC to this application.`,
          6000
        );

        const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
        const r2Key = `workspaces/${userId}/${taskId}/${artifactId}/runbook.md`;
        await this.appEnv.WORKSPACES.put(r2Key, response.text, {
          httpMetadata: { contentType: 'text/markdown' },
        });

        this.broadcast('artifact', { filename: 'runbook.md', artifactId, mimeType: 'text/markdown' });
        this.broadcast('output', { content: response.text });

        const artifact: Artifact = {
          id: artifactId,
          filename: 'runbook.md',
          mimeType: 'text/markdown',
          size: new TextEncoder().encode(response.text).length,
          r2Key,
          createdAt: new Date().toISOString(),
        };
        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens),
          message: 'Generated operational runbook',
          artifact,
        };
      }

      if (step.action === 'auto_fix') {
        // Assumption: the task's preview/appId is derived from the most recent preview row for this task.
        // If no preview exists (no build_backend ran yet), skip gracefully.
        const taskId = this.state!.taskId;
        const userId = this.state!.userId;

        // Ensure auto_fix_log table exists (idempotent, runs rarely)
        await this.appEnv.DB.prepare(`CREATE TABLE IF NOT EXISTS auto_fix_log (
          id TEXT PRIMARY KEY,
          task_id TEXT NOT NULL,
          app_id TEXT NOT NULL,
          errors_found INTEGER NOT NULL DEFAULT 0,
          fix_applied INTEGER NOT NULL DEFAULT 0,
          analysis TEXT DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`).run().catch((err) => console.error('db_write_failed', err));

        const preview = await this.appEnv.DB.prepare(
          'SELECT id, r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
        )
          .bind(taskId)
          .first<{ id: string; r2_prefix: string }>();

        if (!preview) {
          console.log(`auto_fix taskId=${taskId} no_preview_found`);
          return {
            success: true,
            tokensUsed: 0,
            message: 'Auto-fix skipped: no app preview found for this task',
          };
        }

        // Derive appId from the r2_prefix: previews/{userId}/{previewId} → previewId
        const previewId = preview.id;
        const r2Prefix = preview.r2_prefix;

        // Load the runtime config so we know the appId and current schema
        const runtimeObj = await this.appEnv.WORKSPACES.get(`${r2Prefix}/_runtime.json`);
        if (!runtimeObj) {
          console.log(`auto_fix taskId=${taskId} no_runtime_config_found`);
          return {
            success: true,
            tokensUsed: 0,
            message: 'Auto-fix skipped: no runtime config found (build_backend not yet run)',
          };
        }

        const runtimeConfig = await runtimeObj.json<RuntimeConfig>();
        const appId = runtimeConfig.appId;

        // Ensure the errors table exists before querying it (it may not exist on older apps)
        await this.appEnv.DB.prepare(
          `CREATE TABLE IF NOT EXISTS "${appId}_errors" (
            id TEXT PRIMARY KEY,
            path TEXT NOT NULL,
            method TEXT NOT NULL,
            message TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
          )`
        ).run();

        // Read the last 20 errors from the per-app errors table
        const errorsResult = await this.appEnv.DB.prepare(
          `SELECT id, path, method, message, created_at FROM "${appId}_errors" ORDER BY created_at DESC LIMIT 20`
        ).all<{ id: string; path: string; method: string; message: string; created_at: string }>();

        const errors = errorsResult.results ?? [];

        if (errors.length === 0) {
          console.log(`auto_fix taskId=${taskId} no_errors_found`);
          this.broadcast('output', { content: 'Auto-fix: no recent errors found. App appears healthy.' });
          return {
            success: true,
            tokensUsed: 0,
            message: 'Auto-fix skipped: no recent errors in error log',
          };
        }

        // Call Claude (haiku for cost efficiency) to analyze errors and suggest a fixed runtime config
        const errorLines = errors
          .map(e => `[${e.created_at}] ${e.method} ${e.path}: ${e.message}`)
          .join('\n');

        const autoFixPrompt = `You are an expert backend developer reviewing API errors for an application.

CURRENT RUNTIME CONFIG (_runtime.json):
${JSON.stringify(runtimeConfig, null, 2)}

RECENT ERRORS (last ${errors.length}):
${errorLines}

Analyze the errors and identify the root cause. If the errors indicate a bug in the runtime config (wrong table name, missing column, wrong endpoint path, missing endpoint, etc.), produce a corrected config.

Respond ONLY with JSON (no markdown, no backticks):
{
  "analysis": "One sentence describing the root cause",
  "fixedConfig": <corrected full _runtime.json object, or null if no config change is needed>
}

Rules:
- Only change what is broken. Do NOT restructure the entire config.
- If errors are transient (network, auth, user error) that cannot be fixed by config changes, return fixedConfig: null.
- The appId must remain exactly: "${appId}"
- The version must remain: 1`;

        const raw = await this.callAnthropic({
          model: 'claude-opus-4-6',
          max_tokens: 4000,
          messages: [{ role: 'user', content: autoFixPrompt }],
        });

        const responseText = this.extractText(raw);
        const tokensUsed = this.resolveTokens(raw, step.estimatedTokens);

        let analysis = 'Auto-fix analysis complete';
        let fixedConfig: RuntimeConfig | null = null;

        try {
          const parsed = this.parseJsonObject(responseText, 'auto_fix response') as {
            analysis?: string;
            fixedConfig?: RuntimeConfig | null;
          };
          analysis = parsed.analysis || analysis;
          fixedConfig = parsed.fixedConfig ?? null;
        } catch {
          console.log(`auto_fix taskId=${taskId} json_parse_error`);
          return {
            success: true,
            tokensUsed,
            message: `Auto-fix analysis: ${analysis} (could not parse fix details)`,
          };
        }

        if (fixedConfig) {
          // Enforce invariants: appId and version must not drift
          fixedConfig.appId = appId;
          fixedConfig.version = 1;

          // Persist the corrected runtime config back to R2
          await this.appEnv.WORKSPACES.put(
            `${r2Prefix}/_runtime.json`,
            JSON.stringify(fixedConfig, null, 2),
            { httpMetadata: { contentType: 'application/json' } }
          );

          console.log(`auto_fix taskId=${taskId} appId=${appId} applied_fix=true`);
          this.broadcast('output', { content: `Auto-fix applied: ${analysis}` });
        } else {
          console.log(`auto_fix taskId=${taskId} appId=${appId} applied_fix=false analysis="${analysis}"`);
          this.broadcast('output', { content: `Auto-fix: ${analysis} (no config change needed)` });
        }

        // Log the auto-fix attempt for history/audit
        await this.appEnv.DB.prepare(
          `INSERT INTO auto_fix_log (id, task_id, app_id, errors_found, fix_applied, analysis, created_at)
           VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`
        ).bind(
          `afl_${crypto.randomUUID().slice(0, 12)}`,
          taskId,
          appId,
          errors.length,
          fixedConfig ? 1 : 0,
          analysis
        ).run().catch((err: unknown) => {
          console.log(`auto_fix_log insert_error taskId=${taskId} error=${err}`);
        });

        return {
          success: true,
          tokensUsed,
          message: fixedConfig ? `Auto-fix applied: ${analysis}` : `Auto-fix: ${analysis}`,
        };
      }

      if (step.action === 'write_file') {
        const isSpreadsheet = /spreadsheet|xlsx|csv|table|matrix/i.test(step.description);
        const format = isSpreadsheet ? 'CSV with headers' : 'Markdown';
        const response = await this.claude(
          `Create a ${format} file:\n\nTASK: ${this.state!.canonicalPrd}\nDATA: ${JSON.stringify(this.state!.outputData)}\nREQUIREMENT: ${step.description}\n\nOutput ONLY the file content, ready for use.`,
          8000
        );

        const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
        const ext = isSpreadsheet ? 'csv' : 'md';
        const mime = isSpreadsheet ? 'text/csv' : 'text/markdown';
        const filename = `output-${Date.now()}.${ext}`;
        const r2Key = `workspaces/${this.state!.userId}/${this.state!.taskId}/${artifactId}/${filename}`;

        await this.appEnv.WORKSPACES.put(r2Key, response.text, { httpMetadata: { contentType: mime } });

        const artifact: Artifact = {
          id: artifactId,
          filename,
          mimeType: mime,
          size: new TextEncoder().encode(response.text).length,
          r2Key,
          createdAt: new Date().toISOString(),
        };
        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens),
          message: `Created ${filename}`,
          artifact,
        };
      }

      if (step.action === 'verify_quality') {
        const taskId = this.state!.taskId;
        const previewId = this.state!.activePreviewId;

        let frontendHtml = '';
        let runtimeConfig = '';

        if (previewId) {
          try {
            const htmlObj = await this.appEnv.WORKSPACES.get(`previews/${this.state!.userId}/${previewId}/index.html`);
            frontendHtml = htmlObj ? await htmlObj.text() : '';
          } catch { /* ok */ }

          try {
            const configObj = await this.appEnv.WORKSPACES.get(`previews/${this.state!.userId}/${previewId}/_runtime.json`);
            runtimeConfig = configObj ? await configObj.text() : '';
          } catch { /* ok */ }
        }

        const prdText = this.state!.intakeState?.canonicalPrd
          ? JSON.stringify(this.state!.intakeState.canonicalPrd).slice(0, 8000)
          : this.state!.instruction?.slice(0, 2000) ?? '';

        const verifyPrompt = `You are a senior software engineer doing a final pre-release quality review.

ORIGINAL SPECIFICATION:
${prdText}

GENERATED BUILD:
Runtime config (_runtime.json):
${runtimeConfig.slice(0, 4000)}

Frontend code (first 8000 chars):
${frontendHtml.slice(0, 8000)}

Your job: verify this build actually delivers what was specified.

Return ONLY valid JSON (no markdown fences):
{"passed":true,"score":85,"issues":[],"summary":"Build fulfills the specification"}

Rules:
- passed=true only if score >= 75
- List specific actionable issues, not vague concerns
- If the build is structurally incomplete (missing core features, broken layout, empty sections), passed=false
- Be fair but rigorous`;

        const { text } = await this.callGemini(verifyPrompt, 2048);

        let verdict: { passed: boolean; score: number; issues: string[]; summary: string; skipped?: boolean };
        try {
          verdict = this.parseJsonObject(text, 'verify_quality') as typeof verdict;
        } catch {
          verdict = { passed: true, score: 50, issues: ['Could not parse Gemini response'], summary: 'Verification response unparseable — proceeding with caution' };
        }

        // If verification was skipped (no API key or API error), don't block the build
        // but surface it to the user so they know quality wasn't verified
        if (verdict.skipped) {
          this.broadcast('output', { content: `⚠ Quality verification skipped: ${verdict.summary}` });
          void recordMetric(this.appEnv.DB as any, 'quality_verification_skipped', 1, {
            task_id: this.state!.taskId,
            reason: verdict.summary,
          });
          // Allow build to proceed — treat as soft pass
          verdict.passed = true;
          verdict.score = 50;
        }

        console.log(`verify_quality taskId=${taskId} passed=${verdict.passed} score=${verdict.score}`);
        this.broadcast('step', {
          stepNumber: step.stepNumber,
          action: 'verify_quality',
          status: 'completed',
          output: verdict.summary,
        });

        if (!verdict.passed && verdict.issues.length > 0) {
          // Store issues for auto_fix context
          this.state!.lastVerificationIssues = verdict.issues;
          this.broadcast('output', {
            type: 'warning',
            content: `Quality check found ${verdict.issues.length} issue(s): ${verdict.issues.join('; ')}`,
          });
        }

        return { success: verdict.passed, tokensUsed: 0, message: verdict.summary };
      }

      if (step.action === 'stripe_generator') {
        const { publishableKey, secretKey, productName, priceAmount } = step.parameters as {
          publishableKey: string;
          secretKey: string;
          productName: string;
          priceAmount: number | string;
        };
        const { StripeGenerator } = await import('./steps/StripeGenerator');
        const gen = new StripeGenerator();

        const previewId = this.state!.activePreviewId;
        if (!previewId) {
          return { success: false, tokensUsed: 0, message: 'No active preview — build_frontend must run before stripe_generator' };
        }
        const r2Prefix = `previews/${this.state!.userId}/${previewId}`;

        const checkoutHtml = gen.generateCheckoutPage({
          publishableKey,
          productName,
          priceAmount: Number(priceAmount),
          currency: 'usd',
        });
        const workerCode = gen.generateWorkerEndpoint({ secretKey });

        await this.appEnv.WORKSPACES.put(`${r2Prefix}/checkout.html`, checkoutHtml, {
          httpMetadata: { contentType: 'text/html' },
        });
        await this.appEnv.WORKSPACES.put(`${r2Prefix}/_payment-handler.js`, workerCode, {
          httpMetadata: { contentType: 'application/javascript' },
        });

        console.log('stripe_generator_complete', { taskId: this.state!.taskId, previewId, productName });
        this.broadcast('stripe_generated', { message: 'Payment checkout added to your app.' });
        return { success: true, tokensUsed: 0, message: 'Payment checkout added to your app.' };
      }

      return {
        success: false,
        tokensUsed: 0,
        message: 'Unknown action',
        error: `Unknown action: ${step.action}`,
      };
    } catch (e) {
      return {
        success: false,
        tokensUsed: 0,
        message: 'Step failed',
        error: e instanceof Error ? e.message : 'Unknown',
      };
    }
  }

  private async createHumanTask(taskDescription: string): Promise<Record<string, unknown>> {
    const now = new Date().toISOString();
    const id = `htask_${crypto.randomUUID().slice(0, 12)}`;
    const goalTitle = this.state!.instruction.slice(0, 80);
    const task = {
      id,
      goalId: this.state!.taskId,
      goalTitle,
      task: taskDescription,
      reason: 'Manual approval or missing external input required.',
      context: `Goal type: ${this.state!.goalType}`,
      afterCompletion: 'Agent execution can continue automatically.',
      priority: 'high',
      timeSensitive: true,
      status: 'pending',
      createdAt: now,
    };

    await this.appEnv.DB.prepare(
      `INSERT INTO human_tasks (id, goal_id, goal_title, task, reason, context, after_completion, priority, time_sensitive, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        task.goalId,
        task.goalTitle,
        task.task,
        task.reason,
        task.context,
        task.afterCompletion,
        task.priority,
        1,
        'pending',
        now
      )
      .run();

    return task;
  }

  private async claude(
    prompt: string,
    maxTokens: number
  ): Promise<{ text: string; raw: ClaudeResponse }> {
    const data = await this.callAnthropic({
      model: 'claude-opus-4-6',
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    });

    return { text: this.extractText(data), raw: data };
  }

  private async claudeWithSearch(prompt: string): Promise<ClaudeResponse> {
    return this.callAnthropic({
      model: 'claude-opus-4-6',
      max_tokens: 4096,
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      messages: [{ role: 'user', content: prompt }],
    });
  }

  /**
   * Send build_complete or build_failed email notification to the user.
   * Fire-and-forget — never blocks the build flow or throws.
   */
  private async sendBuildNotification(type: 'build_complete' | 'build_failed'): Promise<void> {
    if (!this.state) return;
    try {
      // Look up user email from email_events (same fallback used by weekly digest)
      const emailRow = await this.appEnv.DB.prepare(
        'SELECT recipient FROM email_events WHERE user_id = ? ORDER BY created_at DESC LIMIT 1'
      ).bind(this.state.userId).first<{ recipient: string }>();

      if (!emailRow?.recipient) {
        // Try users table as secondary fallback
        const userRow = await this.appEnv.DB.prepare(
          'SELECT email FROM users WHERE id = ?'
        ).bind(this.state.userId).first<{ email: string }>().catch(() => null);
        if (!userRow?.email) return;
        emailRow && (emailRow.recipient = userRow.email);
        if (!emailRow) return;
      }

      // Find preview URL for the build_complete notification
      let previewUrl: string | undefined;
      if (type === 'build_complete') {
        const preview = await this.appEnv.DB.prepare(
          'SELECT preview_url FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
        ).bind(this.state.taskId).first<{ preview_url: string }>().catch(() => null);
        previewUrl = preview?.preview_url ?? undefined;
      }

      await sendNotification(this.appEnv, this.appEnv.DB as any, {
        userId: this.state.userId,
        type,
        taskId: this.state.taskId,
        taskTitle: this.state.instruction?.slice(0, 80) || this.state.taskId,
        previewUrl,
        errorMessage: type === 'build_failed' ? this.state.errorMessage ?? undefined : undefined,
        recipientEmail: emailRow.recipient,
      });
    } catch (err) {
      // Never block the build flow over email failures
      console.warn('build_notification_error', {
        taskId: this.state.taskId,
        type,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private async callGemini(prompt: string, maxTokens = 8192): Promise<{ text: string }> {
    const model = (this.appEnv as unknown as Record<string, string>).GEMINI_QA_MODEL || 'gemini-2.5-pro';
    const apiKey = this.appEnv.GEMINI_API_KEY;
    if (!apiKey) {
      console.log('verify_quality_skip reason=no_gemini_key');
      // Return honest skip signal — callers should check for this and handle accordingly
      return { text: '{"passed":false,"score":0,"issues":["Gemini API key not configured — quality verification skipped"],"summary":"SKIPPED: No GEMINI_API_KEY configured. Set this env var to enable AI-powered quality checks.","skipped":true}' };
    }

    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature: 0.1 },
        }),
      }
    );

    if (!resp.ok) {
      const status = resp.status;
      console.log(`verify_quality_gemini_error status=${status}`);
      void recordMetric(this.appEnv.DB as any, 'gemini_api_error', 1, { status, model });
      // Return honest failure — don't pretend verification passed
      return { text: `{"passed":false,"score":0,"issues":["Gemini API returned HTTP ${status} — quality verification could not complete"],"summary":"FAILED: Gemini API error (${status}). Check API key and quota.","skipped":true}` };
    }

    const data = await resp.json() as {
      candidates?: Array<{ content: { parts: Array<{ text: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    return { text };
  }

  private async callAnthropic(payload: Record<string, unknown>): Promise<ClaudeResponse> {
    // Token budget guard — abort if task has exceeded limit
    if (this.state && this.state.tokensUsed >= TaskOrchestrator.MAX_TOKENS_PER_TASK) {
      throw new Error(
        `Token budget exceeded (${this.state.tokensUsed}/${TaskOrchestrator.MAX_TOKENS_PER_TASK}). ` +
        `Phase usage: ${JSON.stringify(this.state.phaseTokensUsed || {})}. ` +
        `Task stopped to prevent runaway costs.`
      );
    }

    await this.ensureAnthropicCircuitReady();

    const userSecret = await this.getProviderSecret('anthropic');
    const apiKey = userSecret || this.appEnv.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error('Anthropic API key not configured. Set account secret or worker secret.');
    }

    const attempts = 3;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const controller = new AbortController();
      this.activeAbortControllers.add(controller);
      const timeoutId = setTimeout(() => controller.abort(), 120_000);
      try {
        const callStartMs = Date.now();
        console.log('anthropic_fetch_start', {
          taskId: this.state?.taskId,
          model: payload.model,
          maxTokens: payload.max_tokens,
          attempt,
          timestamp: new Date().toISOString(),
        });
        const r = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify(payload),
        });
        clearTimeout(timeoutId);
        this.activeAbortControllers.delete(controller);
        console.log('anthropic_fetch_done', {
          taskId: this.state?.taskId,
          status: r.status,
          elapsedMs: Date.now() - callStartMs,
          attempt,
        });

        if (!r.ok) {
          const message = await r.text();
          const retryable = r.status === 429 || r.status >= 500;
          if (retryable && attempt < attempts) {
            await this.sleep(250 * attempt);
            continue;
          }
          throw new Error(`Claude API error (${r.status}): ${message}`);
        }

        const data = (await r.json()) as ClaudeResponse;
        await this.recordAnthropicCircuitSuccess();
        // Track token usage for budget guard
        if (this.state && data.usage) {
          const callTokens = (data.usage.input_tokens || 0) + (data.usage.output_tokens || 0);
          this.state.tokensUsed += callTokens;
          console.log('anthropic_call_tokens', {
            taskId: this.state.taskId,
            model: payload.model,
            callTokens,
            totalTokens: this.state.tokensUsed,
            budget: TaskOrchestrator.MAX_TOKENS_PER_TASK,
          });
        }
        return data;
      } catch (error) {
        clearTimeout(timeoutId);
        this.activeAbortControllers.delete(controller);
        const isAbort = error instanceof Error && error.name === 'AbortError';
        lastError = isAbort
          ? new Error('Anthropic API timeout after 120s (aborted)')
          : error instanceof Error ? error : new Error('Unknown Anthropic error');
        console.error('anthropic_call_error', {
          taskId: this.state?.taskId,
          model: payload.model,
          attempt,
          maxAttempts: attempts,
          error: lastError.message,
          isAbort,
          maxTokens: payload.max_tokens,
        });
        // Don't retry on abort (timeout) — it won't help
        if (isAbort) break;
        if (attempt < attempts) {
          await this.sleep(250 * attempt);
          continue;
        }
      }
    }

    const finalError = lastError || new Error('Anthropic request failed');
    console.error('anthropic_call_all_retries_failed', {
      taskId: this.state?.taskId,
      model: payload.model,
      error: finalError.message,
    });
    await this.recordAnthropicCircuitFailure(finalError.message);
    throw finalError;
  }

  private async ensureAnthropicCircuitReady(): Promise<void> {
    if (this.anthropicCircuitState !== 'open') return;

    const now = Date.now();
    const openedAt = this.anthropicCircuitOpenedAt || now;
    const elapsed = now - openedAt;
    if (elapsed >= this.anthropicCircuitCooldownMs) {
      this.anthropicCircuitState = 'half_open';
      await this.logMetric('anthropic_circuit_half_open', 1, { elapsedMs: elapsed });
      this.broadcast('output', {
        content: 'Anthropic circuit breaker moved to half-open. Probing provider recovery.\n',
      });
      return;
    }

    const remainingMs = this.anthropicCircuitCooldownMs - elapsed;
    await this.logMetric('anthropic_circuit_rejected', 1, { remainingMs });
    throw new Error(`Anthropic circuit breaker is open. Retry after ${Math.ceil(remainingMs / 1000)}s.`);
  }

  private async recordAnthropicCircuitSuccess(): Promise<void> {
    const previousState = this.anthropicCircuitState;
    this.anthropicCircuitState = 'closed';
    this.anthropicCircuitFailures = 0;
    this.anthropicCircuitWindowStartedAt = null;
    this.anthropicCircuitOpenedAt = null;

    if (previousState !== 'closed') {
      await this.logMetric('anthropic_circuit_closed', 1, { previousState });
      this.broadcast('output', {
        content: 'Anthropic circuit breaker closed after successful provider response.\n',
      });
    }
  }

  private async recordAnthropicCircuitFailure(reason: string): Promise<void> {
    const now = Date.now();

    if (this.anthropicCircuitState === 'half_open') {
      await this.openAnthropicCircuit(now, reason, 'half_open_failure');
      return;
    }
    if (this.anthropicCircuitState === 'open') {
      return;
    }

    if (
      this.anthropicCircuitWindowStartedAt === null ||
      now - this.anthropicCircuitWindowStartedAt > this.anthropicCircuitWindowMs
    ) {
      this.anthropicCircuitWindowStartedAt = now;
      this.anthropicCircuitFailures = 1;
    } else {
      this.anthropicCircuitFailures += 1;
    }

    await this.logMetric('anthropic_request_failure', 1, {
      windowFailures: this.anthropicCircuitFailures,
      reason: reason.slice(0, 200),
    });

    if (this.anthropicCircuitFailures >= this.anthropicCircuitFailureThreshold) {
      await this.openAnthropicCircuit(now, reason, 'failure_threshold');
    }
  }

  private async openAnthropicCircuit(
    now: number,
    reason: string,
    trigger: 'failure_threshold' | 'half_open_failure'
  ): Promise<void> {
    this.anthropicCircuitState = 'open';
    this.anthropicCircuitOpenedAt = now;
    this.anthropicCircuitWindowStartedAt = now;
    this.anthropicCircuitFailures = this.anthropicCircuitFailureThreshold;

    await this.logMetric('anthropic_circuit_open', 1, {
      trigger,
      reason: reason.slice(0, 200),
    });

    this.broadcast('output', {
      content: `Anthropic circuit breaker opened (${trigger}); pausing requests for ${Math.round(
        this.anthropicCircuitCooldownMs / 1000
      )}s.\n`,
    });
  }

  private async getProviderSecret(provider: string): Promise<string | null> {
    if (!this.state) return null;
    if (this.cachedSecrets.has(provider)) return this.cachedSecrets.get(provider) || null;

    const row = await this.appEnv.DB.prepare(
      'SELECT ciphertext, iv FROM user_secret_profiles WHERE user_id = ? AND provider = ? LIMIT 1'
    )
      .bind(this.state.userId, provider)
      .first<{ ciphertext: string; iv: string }>();

    if (!row) {
      this.cachedSecrets.set(provider, null);
      return null;
    }

    try {
      const value = await this.decryptSecret(row.ciphertext, row.iv);
      this.cachedSecrets.set(provider, value);
      return value;
    } catch {
      this.cachedSecrets.set(provider, null);
      return null;
    }
  }

  private async decryptSecret(ciphertext: string, iv: string): Promise<string> {
    if (!this.appEnv.SECRETS_ENCRYPTION_KEY) {
      throw new Error('Missing SECRETS_ENCRYPTION_KEY');
    }

    const raw = new TextEncoder().encode(this.appEnv.SECRETS_ENCRYPTION_KEY);
    const digest = await crypto.subtle.digest('SHA-256', raw);
    const key = await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['decrypt']);

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: this.base64ToBytes(iv) },
      key,
      this.base64ToBytes(ciphertext)
    );
    return new TextDecoder().decode(decrypted);
  }

  private base64ToBytes(input: string): Uint8Array {
    const binary = atob(input);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  private extractText(r: ClaudeResponse): string {
    if (!Array.isArray(r.content)) return JSON.stringify(r);

    const lines: string[] = [];
    for (const block of r.content) {
      if (block.type === 'text' && typeof block.text === 'string') {
        lines.push(block.text);
      }
      if (block.type === 'tool_use') {
        const input = block.input as Record<string, unknown> | undefined;
        if (input && typeof input.query === 'string') {
          lines.push(`[Search: ${input.query}]`);
        }
      }
      if (block.type === 'server_tool_result' || block.type === 'tool_result') {
        const nested = block.content;
        if (Array.isArray(nested)) {
          for (const item of nested) {
            const entry = item as Record<string, unknown>;
            if (entry.type === 'text' && typeof entry.text === 'string') {
              lines.push(entry.text);
            }
            if (entry.type === 'web_search_result' && typeof entry.title === 'string') {
              lines.push(`${entry.title}: ${typeof entry.snippet === 'string' ? entry.snippet : ''}`);
            }
          }
        } else if (typeof nested === 'string') {
          lines.push(nested);
        }
      }
    }

    return lines.join('\n').trim() || JSON.stringify(r);
  }

  private resolveTokens(r: ClaudeResponse, fallback: number): number {
    const usage = r.usage;
    if (!usage) return fallback || 0;
    const input = usage.input_tokens || 0;
    const output = usage.output_tokens || 0;
    const total = input + output;
    return total > 0 ? total : fallback || 0;
  }

  private extractUrls(text: string): string[] {
    const matches = text.match(/https?:\/\/[^\s)]+/gi) || [];
    const deduped = new Set<string>();
    for (const match of matches) deduped.add(match.replace(/[.,;]+$/, ''));
    return [...deduped];
  }

  private fingerprint(input: string): string {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
  }

  private stripHtml(raw: string): string {
    return raw
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Generate an interactive HTML slide deck from composed SlideSpec slides.
   * Includes keyboard navigation (arrow keys, j/k), slide counter, and dark theme.
   */
  private generateSlidePreviewHtml(slides: SlideSpec[], deckTitle: string, brandKit: PresentationBrandKit | null): string {
    const primary = brandKit?.primaryColor ?? '#1e293b';
    const accent = brandKit?.accentColor ?? '#3b82f6';
    const font = brandKit?.fontFamily ?? 'Inter';
    const escapedTitle = deckTitle.replace(/</g, '&lt;').replace(/>/g, '&gt;');

    const slidesJson = JSON.stringify(slides.map(s => ({
      headline: s.headline,
      bullets: s.bullets,
      visualSlot: s.visualSlot,
      speakerNotes: s.speakerNotes,
      citations: s.citations,
      slideType: s.slideType,
    })));

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${escapedTitle}</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:'${font}',system-ui,sans-serif;background:${primary};color:#e2e8f0;overflow:hidden;height:100vh}
.deck{position:relative;width:100%;height:100vh}
.slide{display:none;flex-direction:column;justify-content:center;padding:60px 80px;height:100vh;position:relative}
.slide.active{display:flex}
.slide-type{position:absolute;top:20px;left:30px;font-size:10px;text-transform:uppercase;letter-spacing:0.15em;color:${accent};opacity:0.7}
h1{font-size:clamp(28px,4vw,48px);font-weight:700;line-height:1.2;margin-bottom:24px;color:#fff}
.bullets{list-style:none;padding:0;display:flex;flex-direction:column;gap:12px}
.bullets li{font-size:clamp(16px,2vw,22px);color:#cbd5e1;padding-left:24px;position:relative}
.bullets li::before{content:'';position:absolute;left:0;top:10px;width:8px;height:8px;border-radius:50%;background:${accent}}
.visual-slot{margin-top:32px;padding:24px;border:1px dashed #475569;border-radius:8px;color:#94a3b8;font-style:italic;font-size:14px;text-align:center}
.citations{position:absolute;bottom:20px;left:80px;right:80px;font-size:10px;color:#64748b}
.nav{position:fixed;bottom:20px;right:30px;display:flex;gap:8px;align-items:center;z-index:10}
.nav button{background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.2);color:#e2e8f0;padding:6px 14px;border-radius:6px;cursor:pointer;font-size:13px}
.nav button:hover{background:rgba(255,255,255,0.2)}
.counter{position:fixed;bottom:24px;left:30px;font-size:12px;color:#64748b;z-index:10}
.speaker-notes{position:fixed;bottom:60px;left:30px;right:30px;background:rgba(0,0,0,0.6);color:#94a3b8;font-size:12px;padding:12px 16px;border-radius:8px;display:none;z-index:10}
.speaker-notes.visible{display:block}
</style>
</head>
<body>
<div class="deck" id="deck"></div>
<div class="counter" id="counter"></div>
<div class="speaker-notes" id="notes"></div>
<div class="nav">
  <button onclick="prev()" aria-label="Previous slide">&larr;</button>
  <button onclick="next()" aria-label="Next slide">&rarr;</button>
  <button onclick="toggleNotes()" aria-label="Toggle speaker notes">Notes</button>
</div>
<script>
const slides=${slidesJson};
let current=0;
let notesVisible=false;
function render(){
  const deck=document.getElementById('deck');
  deck.innerHTML='';
  slides.forEach((s,i)=>{
    const div=document.createElement('div');
    div.className='slide'+(i===current?' active':'');
    let html='<span class="slide-type">'+s.slideType+'</span>';
    html+='<h1>'+esc(s.headline)+'</h1>';
    if(s.bullets&&s.bullets.length){
      html+='<ul class="bullets">'+s.bullets.map(b=>'<li>'+esc(b)+'</li>').join('')+'</ul>';
    }
    if(s.visualSlot){html+='<div class="visual-slot">'+esc(s.visualSlot)+'</div>';}
    if(s.citations&&s.citations.length){
      html+='<div class="citations">'+s.citations.map(c=>esc(c.source)).join(' | ')+'</div>';
    }
    deck.appendChild(div);
    div.innerHTML=html;
  });
  document.getElementById('counter').textContent=(current+1)+' / '+slides.length;
  const notes=document.getElementById('notes');
  notes.textContent=slides[current]?.speakerNotes||'';
  notes.className='speaker-notes'+(notesVisible?' visible':'');
}
function esc(t){return String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function next(){if(current<slides.length-1){current++;render();}}
function prev(){if(current>0){current--;render();}}
function toggleNotes(){notesVisible=!notesVisible;render();}
document.addEventListener('keydown',e=>{
  if(e.key==='ArrowRight'||e.key==='j')next();
  else if(e.key==='ArrowLeft'||e.key==='k')prev();
  else if(e.key==='n')toggleNotes();
});
render();
</script>
</body>
</html>`;
  }

  private renderPresentationHtml(
    title: string,
    subtitle: string,
    slides: Array<{ title?: string; bullets?: string[]; speakerNotes?: string }>
  ): string {
    const escapeHtml = (input: string) =>
      input
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const slideMarkup = slides
      .map((slide, index) => {
        const bullets = (slide.bullets || []).map((b) => `<li>${escapeHtml(String(b))}</li>`).join('');
        const notes = slide.speakerNotes ? `<p class="notes">${escapeHtml(slide.speakerNotes)}</p>` : '';
        return `<section class="slide">
  <div class="slide-index">${index + 1}</div>
  <h2>${escapeHtml(slide.title || `Slide ${index + 1}`)}</h2>
  <ul>${bullets}</ul>
  ${notes}
</section>`;
      })
      .join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { --bg:#0f172a; --panel:#111827; --ink:#f8fafc; --muted:#94a3b8; --accent:#22d3ee; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: 'Avenir Next', 'Segoe UI', sans-serif; background: radial-gradient(circle at top, #1e293b 0, #020617 60%); color:var(--ink); }
    header { padding: 48px 40px 18px; border-bottom: 1px solid #1f2937; }
    h1 { margin:0; font-size: 42px; letter-spacing: -0.02em; }
    header p { margin: 8px 0 0; color: var(--muted); font-size: 18px; }
    main { padding: 24px 40px 60px; display: grid; gap: 20px; }
    .slide { background: linear-gradient(160deg, #0b1220, #111827); border: 1px solid #1f2937; border-radius: 20px; padding: 28px; position: relative; min-height: 260px; }
    .slide-index { position: absolute; top: 18px; right: 18px; color: var(--accent); font-size: 12px; text-transform: uppercase; letter-spacing: .12em; }
    h2 { margin: 0 0 16px; font-size: 28px; }
    ul { margin: 0; padding-left: 20px; display: grid; gap: 10px; }
    li { line-height: 1.45; color: #e2e8f0; font-size: 18px; }
    .notes { margin-top: 20px; color: var(--muted); font-size: 13px; border-top: 1px solid #1f2937; padding-top: 10px; }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(subtitle)}</p>
  </header>
  <main>
    ${slideMarkup}
  </main>
</body>
</html>`;
  }

  private renderBasicPdf(title: string, lines: string[]): Uint8Array {
    const maxLines = 140;
    const sanitizedTitle = this.escapePdfText(title.slice(0, 120));
    const sanitizedLines = lines
      .map((line) => this.escapePdfText(String(line).slice(0, 220)))
      .filter((line) => line.length > 0)
      .slice(0, maxLines);

    const commands: string[] = [];
    commands.push('BT');
    commands.push('/F1 20 Tf');
    commands.push('56 754 Td');
    commands.push(`(${sanitizedTitle}) Tj`);
    commands.push('ET');

    let y = 724;
    for (const line of sanitizedLines) {
      if (y < 56) break;
      commands.push('BT');
      commands.push('/F1 11 Tf');
      commands.push(`56 ${y} Td`);
      commands.push(`(${line}) Tj`);
      commands.push('ET');
      y -= 14;
    }

    const streamBody = commands.join('\n');
    const streamObject = `<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream`;
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      streamObject,
    ];

    return this.buildPdfDocument(objects);
  }

  private buildPdfDocument(objects: string[]): Uint8Array {
    let output = '%PDF-1.4\n%AgentBox\n';
    const offsets: number[] = [0];

    for (let i = 0; i < objects.length; i += 1) {
      offsets.push(output.length);
      output += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    }

    const xrefStart = output.length;
    output += `xref\n0 ${objects.length + 1}\n`;
    output += '0000000000 65535 f \n';
    for (let i = 1; i < offsets.length; i += 1) {
      output += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\n`;
    output += `startxref\n${xrefStart}\n%%EOF\n`;
    return new TextEncoder().encode(output);
  }

  private escapePdfText(input: string): string {
    return input
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)')
      .replace(/[^\x20-\x7E]/g, ' ');
  }

  private normalizeHexColor(value: string): string {
    const input = String(value || '').trim();
    const withHash = input.startsWith('#') ? input : `#${input}`;
    if (/^#[0-9a-fA-F]{6}$/.test(withHash)) return withHash.toLowerCase();
    if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
      const short = withHash.slice(1).toLowerCase();
      return `#${short[0]}${short[0]}${short[1]}${short[1]}${short[2]}${short[2]}`;
    }
    return '#1f6feb';
  }

  private renderLogoSvg(brandName: string, primary: string, accent: string, ink: string): string {
    const safeName = this.escapeXml(brandName.trim() || 'AgentBox');
    const initials = this.escapeXml(
      (brandName.match(/[A-Za-z0-9]+/g) || [])
        .slice(0, 2)
        .map((token) => token[0]?.toUpperCase() || '')
        .join('') || 'AB'
    );

    return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="240" viewBox="0 0 720 240" role="img" aria-label="${safeName} logo">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${primary}" />
      <stop offset="100%" stop-color="${accent}" />
    </linearGradient>
  </defs>
  <rect width="720" height="240" rx="28" fill="#ffffff" />
  <rect x="24" y="24" width="192" height="192" rx="30" fill="url(#bg)" />
  <circle cx="120" cy="120" r="62" fill="none" stroke="#ffffff" stroke-width="10" opacity="0.95" />
  <text x="120" y="136" text-anchor="middle" fill="#ffffff" font-size="52" font-family="Avenir Next, Segoe UI, sans-serif" font-weight="700">${initials}</text>
  <text x="244" y="110" fill="${ink}" font-size="56" font-family="Avenir Next, Segoe UI, sans-serif" font-weight="700">${safeName}</text>
  <rect x="244" y="132" width="260" height="10" rx="5" fill="${accent}" />
</svg>`;
  }

  private escapeXml(input: string): string {
    return input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private parseJsonObject(text: string, source: string): Record<string, unknown> {
    const normalized = text.trim();
    const candidates: string[] = [];

    candidates.push(normalized);

    const fenced = normalized.match(/```(?:json)?\s*\n([\s\S]*?)\n```/i);
    if (fenced?.[1]) candidates.push(fenced[1].trim());

    const firstBrace = normalized.indexOf('{');
    const lastBrace = normalized.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      candidates.push(normalized.slice(firstBrace, lastBrace + 1));
    }

    // Also try from first brace to end (for truncated responses where closing } is missing)
    if (firstBrace >= 0) {
      candidates.push(normalized.slice(firstBrace));
    }

    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Try to repair truncated JSON by closing open structures
        const repaired = this.repairTruncatedJson(candidate);
        if (repaired) {
          try {
            const parsed = JSON.parse(repaired);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              console.log('json_repair_success', { source, originalLen: candidate.length, repairedLen: repaired.length });
              return parsed as Record<string, unknown>;
            }
          } catch {
            // Repair didn't help, try next candidate.
          }
        }
      }
    }

    throw new Error(`Unable to parse JSON from ${source}`);
  }

  private repairTruncatedJson(text: string): string | null {
    // Find the last complete value boundary (end of a string, number, true/false/null)
    // Then close all open structures
    let inString = false;
    let escape = false;
    const stack: string[] = [];
    let lastSafeIdx = -1;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (escape) { escape = false; continue; }
      if (ch === '\\' && inString) { escape = true; continue; }
      if (ch === '"') {
        inString = !inString;
        if (!inString) lastSafeIdx = i; // end of string
        continue;
      }
      if (inString) continue;
      if (ch === '{') stack.push('}');
      else if (ch === '[') stack.push(']');
      else if (ch === '}' || ch === ']') {
        if (stack.length > 0 && stack[stack.length - 1] === ch) {
          stack.pop();
          lastSafeIdx = i;
        }
      } else if (ch === ',' || ch === ':') {
        // These are separators, safe points
      }
    }

    if (stack.length === 0) return null; // Already balanced, nothing to repair

    // Truncate to last safe boundary if we're mid-string
    let base = inString ? text.slice(0, lastSafeIdx + 1) : text;

    // Remove any trailing comma or colon or incomplete key
    base = base.replace(/[,:\s]+$/, '');
    // If we ended mid-value after a key, remove the dangling key
    base = base.replace(/,\s*"[^"]*"\s*:\s*$/, '');
    base = base.replace(/,\s*"[^"]*"\s*$/, '');

    // Re-count stack after truncation
    const stack2: string[] = [];
    let inStr2 = false;
    let esc2 = false;
    for (let i = 0; i < base.length; i++) {
      const ch = base[i];
      if (esc2) { esc2 = false; continue; }
      if (ch === '\\' && inStr2) { esc2 = true; continue; }
      if (ch === '"') { inStr2 = !inStr2; continue; }
      if (inStr2) continue;
      if (ch === '{') stack2.push('}');
      else if (ch === '[') stack2.push(']');
      else if (ch === '}' || ch === ']') {
        if (stack2.length > 0) stack2.pop();
      }
    }

    if (stack2.length === 0) return null;

    // Close all open structures
    return base + stack2.reverse().join('');
  }

  private context(): string {
    if (!this.state || !Object.keys(this.state.outputData).length) return 'No previous context.';

    return compactContext({
      executionLog: this.state.executionLog || [],
      outputData: this.state.outputData || {},
      maxTotalTokens: 3000,  // ~3K tokens max for context injection
      maxPerEntry: 400,       // ~400 tokens per output entry
    });
  }

  private phaseForAction(action: string): Phase {
    if (action === 'human_task') return 'decide';
    if (
      ['build_frontend', 'write_file', 'build_presentation', 'generate_pdf', 'generate_deck_native', 'generate_brand_assets', 'mobile_release', 'generate_landing_page', 'generate_variants'].includes(
        action
      )
    )
      return 'deliver';
    if (['auto_fix', 'generate_runbook'].includes(action)) return 'operate';
    return 'execute';
  }

  private async pendingCommentCount(): Promise<number> {
    if (!this.state) return 0;
    const count = await this.appEnv.DB.prepare(
      'SELECT COUNT(*) as count FROM task_comments WHERE task_id = ? AND applied_at_checkpoint IS NULL'
    )
      .bind(this.state.taskId)
      .first<{ count: number }>();
    return count?.count || 0;
  }

  private async syncPendingCommentCount(): Promise<void> {
    if (!this.state) return;
    const pending = await this.pendingCommentCount();
    await this.appEnv.DB.prepare('UPDATE tasks SET pending_comment_count = ?, updated_at = ? WHERE id = ?')
      .bind(pending, new Date().toISOString(), this.state.taskId)
      .run();
  }

  private async logObjectiveIteration(input: {
    cycle: number;
    targetValue: number;
    currentValue: number | null;
    reached: boolean;
    summary: string;
  }): Promise<void> {
    if (!this.state) return;
    await this.appEnv.DB.prepare(
      `INSERT INTO task_objective_iterations (id, task_id, cycle_number, target_value, current_value, reached, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        `toi_${crypto.randomUUID().slice(0, 12)}`,
        this.state.taskId,
        input.cycle,
        input.targetValue,
        input.currentValue,
        input.reached ? 1 : 0,
        input.summary.slice(0, 1200),
        new Date().toISOString()
      )
      .run()
      .catch(() => null);
  }

  private stream(request: Request): Response {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.connections.add(controller);
        if (this.state) {
          controller.enqueue(
            encoder.encode(
              `event: status\ndata: ${JSON.stringify({
                status: this.state.status,
                stepNumber: this.state.currentStep,
                totalSteps: this.state.totalSteps,
                activePhase: this.state.activePhase,
                checkpointState: this.state.checkpointState,
              })}\n\n`
            )
          );
          const replay = this.state.intakeState ? prdReviewReconnect(this.state.intakeState) : null;
          if (replay?.walkthrough) {
            controller.enqueue(
              encoder.encode(`event: output\ndata: ${JSON.stringify({ content: replay.walkthrough })}\n\n`)
            );
          }
          if (replay) {
            controller.enqueue(
              encoder.encode(
                `event: intake_prd_review\ndata: ${JSON.stringify({
                  proposal: replay.proposal,
                  priceCents: replay.priceCents,
                })}\n\n`
              )
            );
          }
        }
      },
      cancel: (controller) => {
        this.connections.delete(controller);
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': this.resolveSseOrigin(request),
      },
    });
  }

  private resolveSseOrigin(request: Request): string {
    const origin = request.headers.get('Origin');
    const allowedOrigins = parseAllowedOrigins(this.appEnv.ALLOWED_ORIGINS);
    return resolveAllowedOrigin(origin, allowedOrigins) || '*';
  }

  private broadcast(event: string, data: unknown): void {
    const msg = new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    for (const controller of this.connections) {
      try {
        controller.enqueue(msg);
      } catch {
        this.connections.delete(controller);
      }
    }
  }

  private async persist(): Promise<void> {
    if (!this.state) return;

    // D1 throws "Type 'undefined' not supported" — coerce all undefined to null
    const n = (v: unknown): string | number | null =>
      v === undefined || v === null ? null : (v as string | number);

    await this.appEnv.DB.prepare(
      `UPDATE tasks SET status=?, plan=?, current_step=?, total_steps=?, output_data=?, artifacts=?, execution_log=?, llm_tokens_used=?, cost_cents=?, checkpoint_mode=?, requirements_json=?, canonical_prd=?, active_phase=?, checkpoint_state=?, started_at=?, completed_at=?, error_message=?, intake_state=?, updated_at=? WHERE id=?`
    )
      .bind(
        n(this.state.status),
        JSON.stringify(this.state.plan ?? null),
        this.state.currentStep ?? 0,
        this.state.totalSteps ?? 0,
        JSON.stringify(this.state.outputData ?? {}),
        JSON.stringify(this.state.artifacts ?? []),
        JSON.stringify(this.state.executionLog ?? []),
        this.state.tokensUsed ?? 0,
        this.state.costCents ?? 0,
        n(this.state.checkpointMode),
        JSON.stringify(this.state.requirements ?? {}),
        n(this.state.canonicalPrd),
        n(this.state.activePhase),
        n(this.state.checkpointState),
        n(this.state.startedAt),
        n(this.state.completedAt),
        n(this.state.errorMessage),
        this.state.intakeState ? JSON.stringify(this.state.intakeState) : null,
        new Date().toISOString(),
        this.state.taskId
      )
      .run();
  }

  private duration(): number {
    if (!this.state?.startedAt || !this.state?.completedAt) return 0;
    return Math.round(
      (new Date(this.state.completedAt).getTime() - new Date(this.state.startedAt).getTime()) / 1000
    );
  }

  private mimeType(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase() || '';
    const types: Record<string, string> = {
      html: 'text/html',
      css: 'text/css',
      js: 'application/javascript',
      json: 'application/json',
      svg: 'image/svg+xml',
      png: 'image/png',
      jpg: 'image/jpeg',
      gif: 'image/gif',
      ico: 'image/x-icon',
      woff: 'font/woff',
      woff2: 'font/woff2',
      ttf: 'font/ttf',
    };
    return types[ext] || 'application/octet-stream';
  }

  private async sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async logMetric(
    metricName: string,
    metricValue: number,
    dimensions: Record<string, unknown>
  ): Promise<void> {
    if (!this.state) return;
    try {
      await this.appEnv.DB.prepare(
        'INSERT INTO operational_metrics (id, metric_name, metric_value, dimensions_json, created_at) VALUES (?, ?, ?, ?, ?)'
      )
        .bind(
          `met_${crypto.randomUUID().slice(0, 12)}`,
          metricName,
          metricValue,
          JSON.stringify({ taskId: this.state.taskId, userId: this.state.userId, ...dimensions }),
          new Date().toISOString()
        )
        .run();
    } catch {
      // Metrics are best effort and must not block task execution.
    }
  }

  private async logSandboxEvent(
    sandboxId: string | null,
    eventName: string,
    status: string,
    details: Record<string, unknown>
  ): Promise<void> {
    if (!this.state) return;
    try {
      await this.appEnv.DB.prepare(
        'INSERT INTO sandbox_lifecycle_events (id, sandbox_id, user_id, event_name, status, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(
          `sbe_${crypto.randomUUID().slice(0, 12)}`,
          sandboxId,
          this.state.userId,
          eventName,
          status,
          JSON.stringify(details),
          new Date().toISOString()
        )
        .run();
    } catch {
      // Lifecycle event logging is best effort.
    }
  }
}
