/**
 * Growth Lab route handler functions.
 *
 * These are standalone async handler functions that operate directly against D1.
 * They are NOT yet registered in backend/src/index.ts — registration happens in
 * Wave 3B. The API paths expected by the frontend are:
 *
 *   GET  /api/growth/:taskId/experiments
 *   PATCH /api/growth/:taskId/experiments/:experimentId
 *   GET  /api/growth/:taskId/experiments/:experimentId/ad-kit
 *
 * Assumptions:
 *   - D1Database is typed via @cloudflare/workers-types and is the sole persistence layer.
 *   - `status` is constrained to 'backlog' | 'running' | 'complete' on write; callers
 *     that pass an invalid value receive a 400 error (not enforced here — enforced in
 *     the HTTP handler layer that calls these functions in Wave 3B).
 *   - ad_kit_json is stored as a JSON string in D1; we parse it before returning so
 *     consumers receive a plain object or null.
 *   - Row-level ownership is checked by the caller passing a taskId that is already
 *     scoped to the authenticated user's task (enforced by the Wave 3B HTTP handler).
 */

// NOTE: D1Database is declared inline to avoid a cross-package import from
// @cloudflare/workers-types, which is a devDependency of backend/ only.
// This keeps the feature folder self-contained and testable without the Workers runtime.
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta: Record<string, unknown> }>;
}

// ---------------------------------------------------------------------------
// Public types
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
  status: string;
  ad_kit_json: string | null;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

interface ExperimentRow {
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
  status: string;
  ad_kit_json: string | null;
  created_at: string;
}

function rowToExperiment(row: ExperimentRow): GrowthExperiment {
  return {
    id: row.id,
    task_id: row.task_id,
    experiment_index: row.experiment_index,
    title: row.title,
    hypothesis: row.hypothesis,
    metric: row.metric,
    target_value: row.target_value,
    baseline_value: row.baseline_value,
    impact: row.impact,
    confidence: row.confidence,
    ease: row.ease,
    ice_score: row.ice_score,
    status: row.status,
    ad_kit_json: row.ad_kit_json,
    created_at: row.created_at,
  };
}

// ---------------------------------------------------------------------------
// listExperiments
// ---------------------------------------------------------------------------

/**
 * List all growth experiments for a task, ordered by ICE score descending.
 *
 * Returns an empty array when the task has no experiments yet (not an error).
 */
export async function listExperiments(
  db: D1Database,
  taskId: string,
): Promise<GrowthExperiment[]> {
  const { results } = (await db
    .prepare(
      `SELECT * FROM growth_experiments
       WHERE task_id = ?
       ORDER BY ice_score DESC, experiment_index ASC`,
    )
    .bind(taskId)
    .all()) as { results: ExperimentRow[] };

  const experiments = (results ?? []).map(rowToExperiment);
  console.log(
    `[growth-routes] listExperiments taskId=${taskId} count=${experiments.length}`,
  );
  return experiments;
}

// ---------------------------------------------------------------------------
// updateExperimentStatus
// ---------------------------------------------------------------------------

/**
 * Update an experiment's status field.
 *
 * Valid values: 'backlog' | 'running' | 'complete'
 *
 * Throws if the experiment does not exist or does not belong to the task.
 */
export async function updateExperimentStatus(
  db: D1Database,
  taskId: string,
  experimentId: string,
  status: string,
): Promise<GrowthExperiment> {
  await db
    .prepare(
      `UPDATE growth_experiments
       SET status = ?
       WHERE id = ? AND task_id = ?`,
    )
    .bind(status, experimentId, taskId)
    .run();

  const row = (await db
    .prepare(
      `SELECT * FROM growth_experiments WHERE id = ? AND task_id = ?`,
    )
    .bind(experimentId, taskId)
    .first()) as ExperimentRow | null;

  if (!row) {
    throw new Error(
      `[growth-routes] experiment not found id=${experimentId} taskId=${taskId}`,
    );
  }

  console.log(
    `[growth-routes] updateExperimentStatus id=${experimentId} taskId=${taskId} status=${status}`,
  );
  return rowToExperiment(row);
}

// ---------------------------------------------------------------------------
// getExperimentAdKit
// ---------------------------------------------------------------------------

/**
 * Fetch an experiment and parse its ad_kit_json field.
 *
 * The adKit property is null when the ad kit has not been generated yet.
 * This is expected and should be surfaced in the UI as a "Generate Ad Kit" CTA.
 */
export async function getExperimentAdKit(
  db: D1Database,
  taskId: string,
  experimentId: string,
): Promise<{ experiment: GrowthExperiment; adKit: unknown | null }> {
  const row = (await db
    .prepare(
      `SELECT * FROM growth_experiments WHERE id = ? AND task_id = ?`,
    )
    .bind(experimentId, taskId)
    .first()) as ExperimentRow | null;

  if (!row) {
    throw new Error(
      `[growth-routes] experiment not found id=${experimentId} taskId=${taskId}`,
    );
  }

  const experiment = rowToExperiment(row);
  let adKit: unknown | null = null;

  if (row.ad_kit_json) {
    try {
      adKit = JSON.parse(row.ad_kit_json);
    } catch {
      console.warn(
        `[growth-routes] failed to parse ad_kit_json for experiment id=${experimentId}`,
      );
    }
  }

  console.log(
    `[growth-routes] getExperimentAdKit id=${experimentId} taskId=${taskId} hasAdKit=${adKit !== null}`,
  );
  return { experiment, adKit };
}
