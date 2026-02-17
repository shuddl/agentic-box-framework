-- Migration 011: Outcome artifacts and acceptance state

CREATE TABLE IF NOT EXISTS task_outcomes (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_review',
  accepted_at DATETIME,
  accepted_by TEXT,
  completed_at DATETIME,
  summary TEXT,
  quality_check_status TEXT NOT NULL DEFAULT 'pending',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_task_outcomes_task
  ON task_outcomes(task_id);

CREATE INDEX IF NOT EXISTS idx_task_outcomes_user_status
  ON task_outcomes(user_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS outcome_artifacts (
  id TEXT PRIMARY KEY,
  outcome_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  artifact_type TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  r2_key TEXT,
  preview_url TEXT,
  quality_check_status TEXT NOT NULL DEFAULT 'pending',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_outcome_artifacts_outcome
  ON outcome_artifacts(outcome_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_outcome_artifacts_task
  ON outcome_artifacts(task_id, created_at DESC);
