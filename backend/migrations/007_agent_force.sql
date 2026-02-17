-- Migration 007: Agent force orchestration tables (per-agent sandbox + objective iteration history)

CREATE TABLE IF NOT EXISTS task_agents (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  assigned_goal TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  sandbox_namespace TEXT NOT NULL,
  latest_output TEXT,
  metadata_json TEXT DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_task_agents_task_created
  ON task_agents(task_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_task_agents_user_status
  ON task_agents(user_id, status);

CREATE TABLE IF NOT EXISTS task_objective_iterations (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  cycle_number INTEGER NOT NULL,
  target_value REAL,
  current_value REAL,
  reached INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_task_objective_iterations_task_cycle
  ON task_objective_iterations(task_id, cycle_number DESC);
