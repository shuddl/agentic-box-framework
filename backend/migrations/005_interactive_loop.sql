-- Migration 005: Interactive founder loop (comments, checkpoints, secrets, sandbox metadata)

ALTER TABLE tasks ADD COLUMN checkpoint_mode TEXT DEFAULT 'phase';
ALTER TABLE tasks ADD COLUMN requirements_json TEXT DEFAULT '{}';
ALTER TABLE tasks ADD COLUMN canonical_prd TEXT;
ALTER TABLE tasks ADD COLUMN active_phase TEXT;
ALTER TABLE tasks ADD COLUMN checkpoint_state TEXT DEFAULT 'idle';
ALTER TABLE tasks ADD COLUMN pending_comment_count INTEGER DEFAULT 0;

CREATE TABLE IF NOT EXISTS task_comments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  message TEXT NOT NULL,
  intent TEXT NOT NULL DEFAULT 'note',
  applied_at_checkpoint TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_task_comments_task ON task_comments(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_task_comments_user ON task_comments(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS task_checkpoints (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  phase TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  opened_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  closed_at DATETIME,
  replan_summary TEXT
);

CREATE INDEX IF NOT EXISTS idx_task_checkpoints_task ON task_checkpoints(task_id, opened_at DESC);

CREATE TABLE IF NOT EXISTS user_secret_profiles (
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, provider)
);

CREATE INDEX IF NOT EXISTS idx_user_secret_profiles_user ON user_secret_profiles(user_id);

CREATE TABLE IF NOT EXISTS user_sandboxes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  environment TEXT NOT NULL,
  namespace TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ready',
  metadata_json TEXT DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_sandbox_user_env ON user_sandboxes(user_id, environment);
