/**
 * Operate feature — shared type definitions.
 *
 * This file is the single source of truth for all domain types used by both
 * the backend route handlers (features/operate/backend/routes.ts) and the
 * frontend API client (features/operate/frontend/api.ts).
 *
 * Do NOT duplicate these interfaces in backend or frontend code. Import them
 * from this module instead:
 *
 *   import type { OperateRunbook } from '../shared/types';
 */

// ─── Runbook sub-structures ─────────────────────────────────────────────────

export interface RunbookDeployChecklistItem {
  phase: string;
  description: string;
  command?: string;
  verifyCommand?: string;
}

export interface RunbookIncidentPlaybook {
  scenario: string;
  detect: string;
  diagnose: string;
  mitigate: string;
  escalate: string;
  postIncident: string;
}

export interface RunbookSlo {
  metric: string;
  target: number;
  unit: string;
  window: string;
}

export interface RunbookAlertRoute {
  channel: string;
  configured: boolean;
  target: string;
}

// ─── Top-level runbook entity ───────────────────────────────────────────────

export interface OperateRunbook {
  id: string;
  task_id: string;
  runbook_markdown: string | null;
  deployment_checklist: RunbookDeployChecklistItem[] | null;
  incident_playbooks: RunbookIncidentPlaybook[] | null;
  slos: RunbookSlo[] | null;
  alert_routes: RunbookAlertRoute[] | null;
  last_generated_at: string | null;
  created_at: string;
}
