-- Migration 002: Add goals and human_tasks tables for AgentBox command center
-- Run with: wrangler d1 execute agentbox-core --file=./migrations/002_goals_and_human_tasks.sql

-- Goals table (wraps tasks with higher-level goal metadata)
CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'custom', -- build | grow | operate | custom
  status TEXT NOT NULL DEFAULT 'queued', -- queued | planning | building | deploying | growing | operating | completed | failed | paused
  progress INTEGER DEFAULT 0, -- 0-100
  current_step TEXT,
  preview_url TEXT,
  task_id TEXT, -- links to the underlying task
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_goals_status ON goals(status);
CREATE INDEX IF NOT EXISTS idx_goals_type ON goals(type);

-- Human tasks queue (things AgentBox needs from the human)
CREATE TABLE IF NOT EXISTS human_tasks (
  id TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL,
  goal_title TEXT NOT NULL,
  task TEXT NOT NULL,
  reason TEXT NOT NULL,
  context TEXT,
  after_completion TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'medium', -- critical | high | medium | low
  time_sensitive INTEGER DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | completed
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  FOREIGN KEY (goal_id) REFERENCES goals(id)
);

CREATE INDEX IF NOT EXISTS idx_human_tasks_status ON human_tasks(status);
CREATE INDEX IF NOT EXISTS idx_human_tasks_priority ON human_tasks(priority);
CREATE INDEX IF NOT EXISTS idx_human_tasks_goal ON human_tasks(goal_id);

-- Drop waitlist table (no longer needed — this is an internal tool)
DROP TABLE IF EXISTS waitlist;
