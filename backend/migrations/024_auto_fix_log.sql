-- Migration 024: Create auto_fix_log table for self-healing audit history
CREATE TABLE IF NOT EXISTS auto_fix_log (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  preview_id TEXT,
  errors_found INTEGER NOT NULL DEFAULT 0,
  fix_applied INTEGER NOT NULL DEFAULT 0,  -- boolean: 0 or 1
  analysis TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_auto_fix_log_task ON auto_fix_log(task_id, created_at DESC);
