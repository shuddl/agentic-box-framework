-- Create previews table (required by build_frontend step and preview API endpoints)
-- This table was referenced in code but never created via migration.

CREATE TABLE IF NOT EXISTS previews (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT,
  name TEXT,
  status TEXT DEFAULT 'pending',
  framework TEXT DEFAULT 'vanilla',
  entry_file TEXT DEFAULT 'index.html',
  r2_prefix TEXT,
  preview_url TEXT,
  build_log TEXT DEFAULT '[]',
  file_manifest TEXT DEFAULT '[]',
  variant_group TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_previews_task_id ON previews(task_id);
CREATE INDEX IF NOT EXISTS idx_previews_user_id ON previews(user_id);

-- Create build_retry_log table (used by retry mechanism in TaskOrchestrator)
CREATE TABLE IF NOT EXISTS build_retry_log (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  attempt INTEGER,
  error_summary TEXT,
  diagnosis TEXT,
  fix_strategy TEXT,
  outcome TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Create sandbox_lifecycle_events table (used by sandbox logging)
CREATE TABLE IF NOT EXISTS sandbox_lifecycle_events (
  id TEXT PRIMARY KEY,
  sandbox_id TEXT,
  user_id TEXT,
  event_name TEXT,
  status TEXT,
  details_json TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
