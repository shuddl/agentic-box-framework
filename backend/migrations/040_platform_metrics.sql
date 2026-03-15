-- 040_platform_metrics.sql
-- Structured metrics table for platform observability.
-- Stores named events with optional numeric value and JSON dimensions.
-- Queried by the admin dashboard (GET /api/admin/metrics).

CREATE TABLE IF NOT EXISTS platform_metrics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_name TEXT NOT NULL,
  dimensions_json TEXT DEFAULT '{}',
  value REAL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_metrics_event ON platform_metrics(event_name, created_at);
