/**
 * Operate feature — frontend API wrappers.
 *
 * Mirrors the pattern from features/collaboration/frontend/api.ts:
 * uses resolveApiBase() for the base URL and passes a Clerk token via
 * Authorization: Bearer header when provided.
 *
 * Assumptions:
 * - Auth token is retrieved via Clerk's getToken() callback (passed by caller).
 * - 404 responses mean the runbook has not yet been generated — callers receive null.
 * - Routes are not yet registered in backend/src/index.ts (Wave 3B handles that).
 *   Network errors and 404s are handled gracefully so the UI shows an empty state
 *   rather than an unhandled exception.
 * - USER_ID header is included for development environments that don't use Clerk auth.
 */

import { resolveApiBase } from '@/lib/api-base';

const API_BASE = resolveApiBase(process.env.NEXT_PUBLIC_API_URL);
const USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID || 'owner';

// ─── Types ────────────────────────────────────────────────────────────────────
// Mirror of features/operate/backend/routes.ts OperateRunbook.
// Kept in sync manually; a shared/ contract will unify them in a future wave.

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

// ─── Internal fetch helper ────────────────────────────────────────────────────

export class OperateApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'OperateApiError';
    this.status = status;
  }
}

async function operateRequest<T>(
  path: string,
  getToken: () => Promise<string | null>,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('x-user-id', USER_ID);

  const token = await getToken().catch(() => null);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Request failed' }));
    throw new OperateApiError(
      res.status,
      (err as { error?: string; message?: string }).error ||
        (err as { error?: string; message?: string }).message ||
        `HTTP ${res.status}`
    );
  }

  return (await res.json()) as T;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * GET /api/operate/:taskId/runbook
 *
 * Returns the runbook for the given task, or null if:
 * - The route returns 404 (runbook not yet generated), OR
 * - A network error occurs (routes not yet registered — Wave 3B).
 *
 * The caller should show an empty state when null is returned.
 */
export async function getRunbook(
  taskId: string,
  getToken: () => Promise<string | null>
): Promise<OperateRunbook | null> {
  try {
    const data = await operateRequest<{ runbook: OperateRunbook | null }>(
      `/api/operate/${encodeURIComponent(taskId)}/runbook`,
      getToken
    );
    return data.runbook ?? null;
  } catch (err) {
    // 404 → not yet generated; any network failure → graceful empty state
    if (err instanceof OperateApiError && err.status === 404) return null;
    // Swallow network errors so UI stays functional before Wave 3B wires routes
    console.warn('[operate:getRunbook] fetch failed — showing empty state', err);
    return null;
  }
}

/**
 * POST /api/operate/:taskId/runbook/generate
 *
 * Asks the backend to (re)generate the runbook asynchronously.
 * Returns { queued: true } on success.
 *
 * Throws OperateApiError on non-2xx responses (except network failures,
 * which are surfaced as standard Error objects).
 */
export async function triggerGenerate(
  taskId: string,
  getToken: () => Promise<string | null>
): Promise<{ queued: boolean }> {
  return operateRequest<{ queued: boolean }>(
    `/api/operate/${encodeURIComponent(taskId)}/runbook/generate`,
    getToken,
    { method: 'POST', body: JSON.stringify({}) }
  );
}
