/**
 * Collaboration feature — shared types.
 *
 * Single source of truth for collaboration shapes used by both
 * backend (routes.ts) and frontend (api.ts, CollaborationModal.tsx).
 *
 * Do NOT duplicate these definitions elsewhere. If you need to change
 * a type shape, update it here and fix both consumers.
 */

// ---------------------------------------------------------------------------
// Enum-like unions
// ---------------------------------------------------------------------------

export type CollaboratorRole = 'viewer' | 'editor';

export type CollaboratorInviteStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

export type SessionStatus = 'active' | 'disconnected';

// ---------------------------------------------------------------------------
// Core entities
// ---------------------------------------------------------------------------

export interface TaskCollaborator {
  id: string;
  taskId: string;
  userId: string;
  role: CollaboratorRole;
  createdAt: string;
}

export interface TaskCollaboratorInvite {
  id: string;
  taskId: string;
  invitedByUserId: string;
  inviteeUserId: string;
  role: CollaboratorRole;
  status: CollaboratorInviteStatus;
  note?: string | null;
  createdAt: string;
  expiresAt?: string | null;
  respondedAt?: string | null;
}

/**
 * Represents a user's active session in a collaboration context.
 * Stored in D1 for persistence across reconnects. The CollaborationDO
 * manages real-time WebSocket presence; this REST-level session tracks
 * who has explicitly joined/left a task's collaboration space.
 */
export interface CollaborationSession {
  id: string;
  taskId: string;
  userId: string;
  status: SessionStatus;
  section: string | null;
  joinedAt: string;
  lastSeenAt: string;
}

// ---------------------------------------------------------------------------
// Presence — used by the CollaborationDO WebSocket layer
// ---------------------------------------------------------------------------

export interface PresenceUser {
  userId: string;
  section: string | null;
  connectedAt: string;
}

export interface CursorPosition {
  userId: string;
  x: number;
  y: number;
  section: string | null;
}

// ---------------------------------------------------------------------------
// API request / response shapes
// ---------------------------------------------------------------------------

export interface ListCollaboratorsResult {
  collaborators: TaskCollaborator[];
}

export interface ListInvitesResult {
  invites: TaskCollaboratorInvite[];
}

export interface JoinSessionResult {
  session: CollaborationSession;
  joined: true;
}

export interface LeaveSessionResult {
  taskId: string;
  userId: string;
  left: true;
}

export interface ListSessionsResult {
  sessions: CollaborationSession[];
}

export interface CreateInvitePayload {
  inviteeUserId: string;
  role: CollaboratorRole;
  note?: string;
  expiresInHours?: number;
}

export interface RemoveCollaboratorResult {
  taskId: string;
  userId: string;
  removed: true;
}

export interface RevokeInviteResult {
  inviteId: string;
  taskId: string;
  revoked: true;
  revokedAt: string;
}
