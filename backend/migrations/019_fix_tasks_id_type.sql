-- Fix tasks table: id and user_id must be TEXT (code generates string IDs like 'task_abc123')
-- The original table had INTEGER PRIMARY KEY AUTOINCREMENT which rejects text values (SQLITE_MISMATCH)
-- Table is empty so we can safely recreate it.

DROP TABLE IF EXISTS tasks;

CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  title TEXT NOT NULL,
  description TEXT,
  goal_type TEXT DEFAULT 'custom',
  status TEXT DEFAULT 'pending',
  priority INTEGER DEFAULT 0,
  input_data TEXT,
  output_data TEXT,
  workspace_path TEXT,
  plan TEXT,
  current_step INTEGER DEFAULT 0,
  total_steps INTEGER DEFAULT 0,
  artifacts TEXT DEFAULT '[]',
  execution_log TEXT DEFAULT '[]',
  llm_tokens_used INTEGER DEFAULT 0,
  cost_cents INTEGER DEFAULT 0,
  compute_seconds INTEGER DEFAULT 0,
  checkpoint_mode TEXT DEFAULT 'phase',
  requirements_json TEXT DEFAULT '{}',
  canonical_prd TEXT,
  active_phase TEXT DEFAULT 'define',
  checkpoint_state TEXT DEFAULT 'idle',
  pending_comment_count INTEGER DEFAULT 0,
  intake_state TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  started_at DATETIME,
  completed_at DATETIME,
  error_message TEXT
);

CREATE INDEX idx_tasks_user_id ON tasks(user_id);
CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_created_at ON tasks(created_at);
