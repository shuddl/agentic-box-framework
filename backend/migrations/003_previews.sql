-- Migration 003: Live preview environments

CREATE TABLE IF NOT EXISTS previews (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'building',
  framework TEXT DEFAULT 'static',
  entry_file TEXT DEFAULT 'index.html',
  r2_prefix TEXT NOT NULL,
  preview_url TEXT,
  build_log TEXT DEFAULT '[]',
  file_manifest TEXT DEFAULT '[]',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_previews_task ON previews(task_id);
CREATE INDEX IF NOT EXISTS idx_previews_user ON previews(user_id);
CREATE INDEX IF NOT EXISTS idx_previews_status ON previews(status);
