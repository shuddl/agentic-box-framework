/**
 * Growth Lab shared types — single source of truth.
 *
 * Both the backend (features/growth/backend/routes.ts) and frontend
 * (features/growth/frontend/api.ts) import from this file. Do NOT
 * duplicate these interfaces elsewhere; import from here instead.
 */

// ---------------------------------------------------------------------------
// GrowthExperiment — the D1 row shape exposed by the API
// ---------------------------------------------------------------------------

export interface GrowthExperiment {
  id: string;
  task_id: string;
  experiment_index: number;
  title: string;
  hypothesis: string | null;
  metric: string | null;
  target_value: string | null;
  baseline_value: string | null;
  impact: number | null;
  confidence: number | null;
  ease: number | null;
  ice_score: number | null;
  /** 'backlog' | 'running' | 'complete' */
  status: string;
  ad_kit_json: string | null;
  created_at: string;
}
