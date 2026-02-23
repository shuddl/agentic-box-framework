export type FounderPhase =
  | 'INTENT'
  | 'BLUEPRINT'
  | 'PRE_EXECUTION'
  | 'EXECUTION'
  | 'APPROVAL'
  | 'DELIVERY';

export type ModuleKey =
  | 'Composer'
  | 'Suggestions'
  | 'Timeline'
  | 'RuntimePolicy'
  | 'LiveBuild'
  | 'ArtifactPreview'
  | 'Deliverables'
  | 'Analytics'
  | 'Coordinator'
  | 'Funnel';

export interface PhaseUIContract {
  visibleModules: ModuleKey[];
  lockedModules: ModuleKey[];
}

export const PHASE_CONTRACTS: Record<FounderPhase, PhaseUIContract> = {
  INTENT: {
    visibleModules: ['Composer', 'Suggestions', 'Timeline'],
    lockedModules: ['RuntimePolicy', 'LiveBuild', 'ArtifactPreview', 'Deliverables', 'Analytics', 'Coordinator', 'Funnel'],
  },
  BLUEPRINT: {
    visibleModules: ['Composer', 'Suggestions', 'Timeline'],
    lockedModules: ['RuntimePolicy', 'LiveBuild', 'ArtifactPreview', 'Deliverables', 'Analytics', 'Coordinator', 'Funnel'],
  },
  PRE_EXECUTION: {
    visibleModules: ['Composer', 'Suggestions', 'Timeline'],
    lockedModules: ['RuntimePolicy', 'LiveBuild', 'ArtifactPreview', 'Deliverables', 'Analytics', 'Coordinator', 'Funnel'],
  },
  EXECUTION: {
    visibleModules: ['Composer', 'Suggestions', 'Timeline', 'RuntimePolicy', 'LiveBuild', 'Analytics', 'Funnel'],
    lockedModules: ['ArtifactPreview', 'Deliverables'],
  },
  APPROVAL: {
    visibleModules: ['Composer', 'Suggestions', 'Timeline', 'RuntimePolicy', 'LiveBuild', 'ArtifactPreview', 'Analytics', 'Funnel', 'Coordinator'],
    lockedModules: ['Deliverables'],
  },
  DELIVERY: {
    visibleModules: ['Composer', 'Suggestions', 'Timeline', 'RuntimePolicy', 'LiveBuild', 'ArtifactPreview', 'Deliverables', 'Analytics', 'Funnel', 'Coordinator'],
    lockedModules: [],
  },
};
