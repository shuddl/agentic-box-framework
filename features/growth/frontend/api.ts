/**
 * Growth Lab API module — typed fetch wrappers for the growth experiment routes.
 *
 * Assumptions:
 *   - The backend routes are registered at /api/growth/:taskId/* (Wave 3B).
 *   - Until Wave 3B registers those routes, all calls will 404. The GrowthWorkspace
 *     component treats 404 as an empty state, not a hard error.
 *   - Auth token is obtained via Clerk's getToken() callback passed by the caller.
 *     We do NOT pull from the global authTokenProvider in frontend/src/lib/api.ts to
 *     keep this module self-contained and usable from any React context.
 *   - NEXT_PUBLIC_API_URL is the canonical env var for the API base; falls back to
 *     the production URL if unset (matching api-base.ts logic).
 */

import { resolveApiBase } from '@/lib/api-base';

const API_BASE = resolveApiBase(process.env.NEXT_PUBLIC_API_URL);
const USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID ?? 'owner';

// ---------------------------------------------------------------------------
// Shared types (mirrored from features/growth/backend/routes.ts)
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

export class GrowthApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'GrowthApiError';
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Internal fetch helper
// ---------------------------------------------------------------------------

type GetToken = () => Promise<string | null>;

async function growthRequest<T>(
  path: string,
  getToken: GetToken,
  options: RequestInit = {},
): Promise<T> {
  const token = await getToken().catch(() => null);
  const headers = new Headers(options.headers);

  headers.set('x-user-id', USER_ID);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Request failed' })) as Record<string, unknown>;
    throw new GrowthApiError(
      res.status,
      String(body['error'] ?? body['message'] ?? `HTTP ${res.status}`),
    );
  }

  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// listExperiments
// ---------------------------------------------------------------------------

/**
 * GET /api/growth/:taskId/experiments
 *
 * Returns experiments sorted by ice_score DESC (backend-sorted).
 * Returns an empty array if the task has no experiments yet.
 */
export async function listExperiments(
  taskId: string,
  getToken: GetToken,
): Promise<GrowthExperiment[]> {
  const data = await growthRequest<{ experiments: GrowthExperiment[] } | GrowthExperiment[]>(
    `/api/growth/${encodeURIComponent(taskId)}/experiments`,
    getToken,
  );

  // Support both wrapped { experiments: [] } and bare array responses
  return Array.isArray(data) ? data : data.experiments;
}

// ---------------------------------------------------------------------------
// updateExperimentStatus
// ---------------------------------------------------------------------------

/**
 * PATCH /api/growth/:taskId/experiments/:experimentId
 *
 * Updates the experiment status field.
 * Valid values: 'backlog' | 'running' | 'complete'
 */
export async function updateExperimentStatus(
  taskId: string,
  experimentId: string,
  status: string,
  getToken: GetToken,
): Promise<GrowthExperiment> {
  return growthRequest<GrowthExperiment>(
    `/api/growth/${encodeURIComponent(taskId)}/experiments/${encodeURIComponent(experimentId)}`,
    getToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  );
}

// ---------------------------------------------------------------------------
// getAdKit
// ---------------------------------------------------------------------------

/**
 * GET /api/growth/:taskId/experiments/:experimentId/ad-kit
 *
 * Returns the parsed ad kit object, or null if not yet generated.
 */
export async function getAdKit(
  taskId: string,
  experimentId: string,
  getToken: GetToken,
): Promise<unknown> {
  const data = await growthRequest<{ adKit: unknown } | null>(
    `/api/growth/${encodeURIComponent(taskId)}/experiments/${encodeURIComponent(experimentId)}/ad-kit`,
    getToken,
  );

  if (!data) return null;
  // Support both wrapped { adKit: ... } and bare payload responses
  if (typeof data === 'object' && 'adKit' in (data as object)) {
    return (data as { adKit: unknown }).adKit;
  }
  return data;
}
