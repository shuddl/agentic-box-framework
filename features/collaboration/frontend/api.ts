/**
 * Collaboration API module — mirrors the request patterns from frontend/src/lib/api.ts
 * without duplicating the full auth/retry logic.
 *
 * Assumption: auth token provider and USER_ID are read from the same env vars as the
 * main api.ts. Since CollaborationModal is always rendered in an authenticated session
 * we use a simple fetch wrapper that reads NEXT_PUBLIC_API_URL.
 */

import { resolveApiBase } from '@/lib/api-base';

const API_BASE = resolveApiBase(process.env.NEXT_PUBLIC_API_URL);
const USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID || 'owner';

// -------------------------------------------------------------------------
// Types
// -------------------------------------------------------------------------

export interface TaskCollaborator {
  id: string;
  taskId: string;
  userId: string;
  role: 'viewer' | 'editor';
  createdAt: string;
}

export interface TaskCollaboratorInvite {
  id: string;
  taskId: string;
  invitedByUserId: string;
  inviteeUserId: string;
  role: 'viewer' | 'editor';
  status: 'pending' | 'accepted' | 'revoked' | 'expired';
  note?: string | null;
  createdAt: string;
  expiresAt?: string | null;
  respondedAt?: string | null;
}

// -------------------------------------------------------------------------
// Internal fetch helper
// -------------------------------------------------------------------------

export class CollabApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'CollabApiError';
    this.status = status;
  }
}

async function collabRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('x-user-id', USER_ID);

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Request failed' }));
    throw new CollabApiError(res.status, err.error || err.message || `HTTP ${res.status}`);
  }

  return (await res.json()) as T;
}

// -------------------------------------------------------------------------
// Collaborators
// -------------------------------------------------------------------------

export function listTaskCollaborators(
  taskId: string
): Promise<{ collaborators: TaskCollaborator[] }> {
  return collabRequest(`/api/tasks/${taskId}/collaborators`);
}

export function removeTaskCollaborator(
  taskId: string,
  userId: string
): Promise<{ taskId: string; userId: string; removed: boolean }> {
  return collabRequest(`/api/tasks/${taskId}/collaborators/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

// -------------------------------------------------------------------------
// Invites
// -------------------------------------------------------------------------

export function listTaskCollaboratorInvites(
  taskId: string
): Promise<{ invites: TaskCollaboratorInvite[] }> {
  return collabRequest(`/api/tasks/${taskId}/collaborators/invites`);
}

export function createTaskCollaboratorInvite(
  taskId: string,
  payload: { inviteeUserId: string; role: 'viewer' | 'editor'; note?: string; expiresInHours?: number }
): Promise<TaskCollaboratorInvite> {
  return collabRequest(`/api/tasks/${taskId}/collaborators/invites`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function revokeTaskCollaboratorInvite(
  taskId: string,
  inviteId: string
): Promise<{ id: string; revoked: boolean }> {
  return collabRequest(
    `/api/tasks/${taskId}/collaborators/invites/${encodeURIComponent(inviteId)}/revoke`,
    { method: 'POST' }
  );
}
