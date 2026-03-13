// frontend/src/types/streaming.ts

import type { BuildStep, GoalStatus, CheckpointState, HumanTaskPriority, DesignPhilosophy, CanonicalPrd, UserFacingProposal } from '@/types';
import type { SlideSpec } from '@/types/presentation-types';

export interface OnStatusData {
  status: string;
  message?: string;
  stepNumber?: number;
  totalSteps?: number;
  activePhase?: string;
  checkpointState?: string;
}

export interface OnPlanData {
  plan: {
    steps: Array<{
      description: string;
      action: string;
      stepNumber?: number;
    }>;
  };
  totalSteps?: number;
}

export interface OnStepData {
  stepNumber: number;
  totalSteps?: number;
  action: string;
  status: string;
  description: string;
  tokensUsed?: number;
  activePhase?: string;
  checkpointState?: string;
}

export interface OnPreviewData {
  previewId: string;
  previewUrl: string;
  status: string;
  files: string[];
  version?: number;
}

export interface OnHumanTaskData {
  id: string;
  goalId?: string;
  goalTitle?: string;
  task: string;
  reason?: string;
  context?: string;
  afterCompletion?: string;
  priority?: HumanTaskPriority;
  timeSensitive?: boolean;
  status?: 'pending' | 'completed';
  createdAt?: string;
}

export interface OnCheckpointData {
  checkpointId: string;
  phase: string;
  status: string;
  pendingCommentCount: number;
  message?: string;
}

export interface OnArtifactData {
  id: string;
  filename: string;
  size: number;
}

export interface OnCompleteData {
  status: string;
  totalTokens: number;
  duration: number;
  stepNumber?: number;
  totalSteps?: number;
}

export interface OnErrorData {
  error: string;
}

export interface OnDemoStageReadyData {
  stage: string;
  status: string;
  sandboxId?: string;
  namespace?: string;
  previewId?: string;
  previewUrl?: string;
}

export interface OnSecretsMissingData {
  requiredProviders: string[];
  missingProviders: string[];
  message?: string;
}

export interface OnOutputData {
  content: string;
}

export interface OnStepProgressData {
  subStep: 'decomposing' | 'batch_building' | 'batch_checkpoint';
  batchIndex?: number;
  totalBatches?: number;
  totalFiles?: number;
  files?: string[];
  filesGenerated?: number;
  message?: string;
}

export interface OnPreviewUpdatedData {
  previewUrl: string;
  changedFiles: string[];
  explanation: string;
  version?: number;
}

export interface OnVersionRollbackData {
  previewUrl: string;
  rolledBackTo: number;
  reason: string;
}

export interface OnVariantsReadyData {
  variantGroupId: string;
  variants: Array<{
    id: string;
    label: string;
    headline: string;
    approach: string;
    previewUrl: string;
  }>;
}

export interface OnIntakePrdReviewData {
  prd?: CanonicalPrd;
  proposal?: UserFacingProposal;
  summary?: string;
  priceCents: number;
  isSmartShortcut?: boolean;
}

export interface OnIntakeConsultantStateData {
  phase: string;
  requirements: Record<string, unknown>;
  assumptions: Array<{
    field: string;
    assumption: string;
    confirmed: boolean;
  }>;
  turnCount: number;
}

export interface OnBuildApprovalRequiredData {
  plan?: {
    steps?: Array<{
      description: string;
      action: string;
    }>;
  };
  totalSteps: number;
  cycle: number;
  maxCycles: number;
  message: string;
}

export interface OnPhaseCheckpointData {
  phase: number;
  phaseName: string;
  criteria: Array<{
    criterion: string;
    status: 'pass' | 'warn' | 'fail';
    detail: string;
  }>;
  overallStatus: 'pass' | 'warn' | 'fail';
  previewUrl?: string;
}

export interface OnThemeSelectedData {
  philosophy: DesignPhilosophy;
}

export interface OnDeckOutlineReadyData {
  outline: Array<{
    slideType: string;
    objective: string;
  }>;
}

export interface OnDeckResearchReadyData {
  research: Array<{
    slideIndex: number;
    citations: Array<{
      claim: string;
      source: string;
      url: string;
    }>;
  }>;
}

export interface OnDeckSlideDraftData {
  slide: SlideSpec;
  slideIndex: number;
}

export interface OnDeckDesignLintData {
  warnings: string[];
  fixesApplied: string[];
  requiresInput: boolean;
}

export interface OnExportProgressData {
  exportId: string;
  format: string;
  percent: number;
  warnings?: string[];
}

export interface OnPdfReadyData {
  downloadUrl: string;
}

export interface OnNarrativeConflictsData {
  conflicts: Array<{
    slides: string[];
    issue: string;
    resolution: string;
  }>;
  coherenceScore: number;
}

export interface OnInvestorReportCardData {
  slideRatings: Array<{
    slide: string;
    credibility: number;
    issue: string;
    recommendation: string;
  }>;
  dominantObjection: string;
  overallCredibility: number;
  raiseSuccessProbability: number;
  postRewriteProbability: number;
}

export interface OnPrdOutlineReadyData {
  sections: string[];
}

export interface OnPrdDraftReadyData {
  // No data
}

export interface OnScopeRisksReadyData {
  risks: Array<{
    id: string;
    description: string;
    severity: string;
  }>;
  scopeWarnings: string[];
}

export interface OnPricingReadyData {
  estimatedCostCents: number;
}

export interface OnFunnelDiagnosisReadyData {
  funnelStages: Array<{
    stage: string;
    value: string;
    dropOffPct: number;
  }>;
  biggestDropOff: string;
  diagnosis: string;
}

export interface OnExperimentPlanReadyData {
  experiments: Array<{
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
  }>;
}

export interface OnGrowthLabCompleteData {
  experiments: Array<{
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
  }>;
  funnelStages: Array<{
    stage: string;
    value: string;
    dropOffPct: number;
  }>;
  biggestDropOff: string;
}

export interface OnInstrumentationTasksReadyData {
  tasks: Array<{
    id: string;
    description: string;
    priority: string;
  }>;
}

export interface OnRunbookReadyData {
  // No data
}

export interface OnOperateCompleteData {
  runbookId: string;
  runbookMd: string;
  checklist: Array<{
    phase: string;
    description: string;
    command?: string;
  }>;
  playbooks: Array<{
    scenario: string;
    detect: string;
    mitigate: string;
  }>;
  slos: Array<{
    metric: string;
    target: number;
    unit: string;
  }>;
  runbookUrl?: string;
}

export interface OnDeployPlanReadyData {
  checklist: Array<{
    phase: string;
    description: string;
    command?: string;
    verifyCommand?: string;
  }>;
}

export interface OnOpsChecksReadyData {
  playbooks: Array<{
    scenario: string;
    detect: string;
    diagnose: string;
    mitigate: string;
    escalate: string;
    postIncident: string;
  }>;
  slos: Array<{
    metric: string;
    target: number;
    unit: string;
    window: string;
  }>;
}

export interface OnPlanReviewData {
  plan: {
    steps: Array<{
      description: string;
      action: string;
    }>;
  };
  message?: string;
}
