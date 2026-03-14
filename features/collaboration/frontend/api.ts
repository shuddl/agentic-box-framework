/**
 * Collaboration API module — mirrors the request patterns from frontend/src/lib/api.ts
 * without duplicating the full auth/retry logic.
 *
 * Assumption: auth token provider and USER_ID are read from the same env vars as the
 * main api.ts. Since CollaborationModal is always rendered in an authenticated session
 * we use a simple fetch wrapper that reads NEXT_PUBLIC_API_URL.
 */

import { resolveApiBase } from '@/lib/api-base';

// Types imported from shared module — single source of truth
import type {
  TaskCollaborator,
  TaskCollaboratorInvite,
  ListCollaboratorsResult,
  ListInvitesResult,
  CreateInvitePayload,
  RemoveCollaboratorResult,
  RevokeInviteResult,
  JoinSessionResult,
  LeaveSessionResult,
  ListSessionsResult,
} from '../shared/types';

// Re-export types so existing consumers (CollaborationModal.tsx) continue to work
export type { TaskCollaborator, TaskCollaboratorInvite };

const API_BASE = resolveApiBase(process.env.NEXT_PUBLIC_API_URL);
const USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID || 'owner';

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
): Promise<ListCollaboratorsResult> {
  return collabRequest(`/api/tasks/${taskId}/collaborators`);
}

export function removeTaskCollaborator(
  taskId: string,
  userId: string
): Promise<RemoveCollaboratorResult> {
  return collabRequest(`/api/tasks/${taskId}/collaborators/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  });
}

// -------------------------------------------------------------------------
// Invites
// -------------------------------------------------------------------------

export function listTaskCollaboratorInvites(
  taskId: string
): Promise<ListInvitesResult> {
  return collabRequest(`/api/tasks/${taskId}/collaborators/invites`);
}

export function createTaskCollaboratorInvite(
  taskId: string,
  payload: CreateInvitePayload
): Promise<TaskCollaboratorInvite> {
  return collabRequest(`/api/tasks/${taskId}/collaborators/invites`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function revokeTaskCollaboratorInvite(
  taskId: string,
  inviteId: string
): Promise<RevokeInviteResult> {
  return collabRequest(
    `/api/tasks/${taskId}/collaborators/invites/${encodeURIComponent(inviteId)}/revoke`,
    { method: 'POST' }
  );
}

// -------------------------------------------------------------------------
// Collaboration Sessions (REST-backed join/leave/list)
// -------------------------------------------------------------------------

/**
 * List active collaboration sessions for a task. This is the REST
 * counterpart to the CollaborationDO's WebSocket presence — backed
 * by D1 for persistence across page reloads and reconnects.
 */
export function listCollabSessions(
  taskId: string
): Promise<ListSessionsResult> {
  return collabRequest(`/api/collab/${taskId}/collaborators`);
}

/**
 * Join a collaboration session. Idempotent — re-joining updates the
 * existing session to 'active' status.
 */
export function joinCollabSession(
  taskId: string,
  section?: string | null
): Promise<JoinSessionResult> {
  return collabRequest(`/api/collab/${taskId}/join`, {
    method: 'POST',
    body: JSON.stringify({ section: section ?? null }),
  });
}

/**
 * Leave a collaboration session. Marks the session as 'disconnected'
 * in D1 but does not delete the row (allows re-join detection).
 */
export function leaveCollabSession(
  taskId: string
): Promise<LeaveSessionResult> {
  return collabRequest(`/api/collab/${taskId}/leave`, {
    method: 'POST',
  });
}
