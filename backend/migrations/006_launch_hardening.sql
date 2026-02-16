-- Migration 006: Launch hardening telemetry + sandbox lifecycle + alert evidence

CREATE TABLE IF NOT EXISTS operational_metrics (
  id TEXT PRIMARY KEY,
  metric_name TEXT NOT NULL,
  metric_value REAL NOT NULL DEFAULT 1,
  dimensions_json TEXT DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_operational_metrics_name_time
  ON operational_metrics(metric_name, created_at DESC);

CREATE TABLE IF NOT EXISTS sandbox_lifecycle_events (
  id TEXT PRIMARY KEY,
  sandbox_id TEXT,
  user_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  status TEXT NOT NULL,
  details_json TEXT DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_sandbox_events_user_time
  ON sandbox_lifecycle_events(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sandbox_events_sandbox_time
  ON sandbox_lifecycle_events(sandbox_id, created_at DESC);

CREATE TABLE IF NOT EXISTS alert_validation_events (
  id TEXT PRIMARY KEY,
  environment TEXT NOT NULL,
  status TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'cloudflare',
  payload_json TEXT DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_alert_validation_time
  ON alert_validation_events(created_at DESC);

CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_name TEXT NOT NULL,
  properties_json TEXT DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_analytics_event_time
  ON analytics_events(event_name, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_analytics_user_time
  ON analytics_events(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS task_collaborators (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_task_collab_unique
  ON task_collaborators(task_id, user_id);
