-- Live Preview Environments
CREATE TABLE IF NOT EXISTS previews (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'building',  -- building, live, stopped, failed
  framework TEXT DEFAULT 'static', -- static, react, vue, nextjs
  entry_file TEXT DEFAULT 'index.html',
  r2_prefix TEXT NOT NULL,         -- R2 storage prefix for all preview files
  preview_url TEXT,
  build_log TEXT DEFAULT '[]',     -- JSON array of build log entries
  file_manifest TEXT DEFAULT '[]', -- JSON array of files in the preview
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_previews_task ON previews(task_id);
CREATE INDEX IF NOT EXISTS idx_previews_user ON previews(user_id);
CREATE INDEX IF NOT EXISTS idx_previews_status ON previews(status);
