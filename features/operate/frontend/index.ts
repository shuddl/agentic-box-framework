// Operate feature — frontend public API
// Re-export types and functions consumed by OperateWorkspace.tsx and
// any future components that need operate runbook data.

export type {
  OperateRunbook,
  RunbookDeployChecklistItem,
  RunbookIncidentPlaybook,
  RunbookSlo,
  RunbookAlertRoute,
  OperateApiError,
} from './api';

export { getRunbook, triggerGenerate } from './api';
