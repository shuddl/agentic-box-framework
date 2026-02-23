-- Migration 010: Task collaboration invite lifecycle

CREATE TABLE IF NOT EXISTS task_collaborator_invites (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  invited_by_user_id TEXT NOT NULL,
  invitee_user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  status TEXT NOT NULL DEFAULT 'pending',
  note TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME,
  responded_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_task_collab_invites_task
  ON task_collaborator_invites(task_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_task_collab_invites_invitee
  ON task_collaborator_invites(invitee_user_id, status, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_task_collab_invites_pending_unique
  ON task_collaborator_invites(task_id, invitee_user_id)
  WHERE status = 'pending';
