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
    visibleModules: ['Composer', 'Suggestions'],
    lockedModules: ['Timeline', 'Analytics', 'Coordinator'],
  },
  BLUEPRINT: {
    visibleModules: ['Timeline'],
    lockedModules: ['Deliverables', 'Coordinator'],
  },
  PRE_EXECUTION: {
    visibleModules: ['RuntimePolicy'],
    lockedModules: ['Analytics'],
  },
  EXECUTION: {
    visibleModules: ['LiveBuild'],
    lockedModules: ['Funnel'],
  },
  APPROVAL: {
    visibleModules: ['ArtifactPreview'],
    lockedModules: ['Coordinator'],
  },
  DELIVERY: {
    visibleModules: ['Deliverables'],
    lockedModules: ['Composer'],
  },
};
