-- Migration 027: Background job queue

CREATE TABLE IF NOT EXISTS job_queue (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',  -- pending|running|completed|failed
  priority INTEGER NOT NULL DEFAULT 0,      -- higher = runs sooner
  run_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ran_at DATETIME,
  completed_at DATETIME,
  error TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  max_retries INTEGER NOT NULL DEFAULT 3,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_job_queue_pending
  ON job_queue(status, run_at ASC)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_job_queue_user
  ON job_queue(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_job_queue_type_status
  ON job_queue(type, status, created_at DESC);
