-- Migration 012: Template-seeded mobile project execution

CREATE TABLE IF NOT EXISTS mobile_projects (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  template_slug TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  config_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mobile_projects_task
  ON mobile_projects(task_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_mobile_projects_user
  ON mobile_projects(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS mobile_project_builds (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  build_log TEXT NOT NULL DEFAULT '[]',
  artifact_json TEXT NOT NULL DEFAULT '{}',
  error_message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  started_at DATETIME,
  completed_at DATETIME,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_mobile_project_builds_project
  ON mobile_project_builds(project_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mobile_project_builds_task
  ON mobile_project_builds(task_id, created_at DESC);
