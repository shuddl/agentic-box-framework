-- Migration 004: Add goals and human_tasks tables for AgentBox command center

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'custom',
  status TEXT NOT NULL DEFAULT 'queued',
  progress INTEGER DEFAULT 0,
  current_step TEXT,
  preview_url TEXT,
  task_id TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);
CREATE INDEX IF NOT EXISTS idx_goals_type ON goals(type);

CREATE TABLE IF NOT EXISTS human_tasks (
  id TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL,
  goal_title TEXT NOT NULL,
  task TEXT NOT NULL,
  reason TEXT NOT NULL,
  context TEXT,
  after_completion TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  time_sensitive INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  FOREIGN KEY (goal_id) REFERENCES goals(id)
);

CREATE INDEX IF NOT EXISTS idx_human_tasks_status ON human_tasks(status);
CREATE INDEX IF NOT EXISTS idx_human_tasks_priority ON human_tasks(priority);
CREATE INDEX IF NOT EXISTS idx_human_tasks_goal ON human_tasks(goal_id);
