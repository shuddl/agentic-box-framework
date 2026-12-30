/**
 * Operate feature — frontend API wrappers.
 *
 * Assumptions:
 * - Requests identify the caller with the x-user-id header.
 * - 404 responses mean the runbook has not yet been generated — callers receive null.
 * - Network errors and 404s are handled gracefully so the UI shows an empty state
 *   rather than an unhandled exception.
 */

import { resolveApiBase } from '@/lib/api-base';

const API_BASE = resolveApiBase(process.env.NEXT_PUBLIC_API_URL);
const USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID || 'owner';

import type {
  RunbookDeployChecklistItem,
  RunbookIncidentPlaybook,
  RunbookSlo,
  RunbookAlertRoute,
  OperateRunbook,
} from '../shared/types';

export type {
  RunbookDeployChecklistItem,
  RunbookIncidentPlaybook,
  RunbookSlo,
  RunbookAlertRoute,
  OperateRunbook,
};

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
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('x-user-id', USER_ID);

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

/**
 * GET /api/operate/:taskId/runbook
 *
 * Returns the runbook for the given task, or null if:
 * - The route returns 404 (runbook not yet generated), OR
 * - A network error occurs.
 *
 * The caller should show an empty state when null is returned.
 */
export async function getRunbook(
  taskId: string,
): Promise<OperateRunbook | null> {
  try {
    const data = await operateRequest<{ runbook: OperateRunbook | null }>(
      `/api/operate/${encodeURIComponent(taskId)}/runbook`,
    );
    return data.runbook ?? null;
  } catch (err) {
    if (err instanceof OperateApiError && err.status === 404) return null;
    console.warn('[operate:getRunbook] fetch failed — showing empty state', err);
    return null;
  }
}

/**
 * POST /api/operate/:taskId/runbook/generate
 *
 * Asks the backend to (re)generate the runbook asynchronously.
 * Returns { queued: true } on success.
 */
export async function triggerGenerate(
  taskId: string,
): Promise<{ queued: boolean }> {
  return operateRequest<{ queued: boolean }>(
    `/api/operate/${encodeURIComponent(taskId)}/runbook/generate`,
    { method: 'POST', body: JSON.stringify({}) }
  );
}
