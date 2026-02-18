-- Migration 014: Collaboration invite lifecycle

CREATE TABLE IF NOT EXISTS task_collaboration_invites (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  inviter_user_id TEXT NOT NULL,
  invitee_user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  accepted_at DATETIME,
  revoked_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_task_collab_invites_task
  ON task_collaboration_invites(task_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_task_collab_invites_invitee
  ON task_collaboration_invites(invitee_user_id, status, created_at DESC);
