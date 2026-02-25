CREATE TABLE IF NOT EXISTS share_links (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  deliverable_id TEXT,
  token TEXT UNIQUE NOT NULL,
  module TEXT NOT NULL,
  require_email INTEGER DEFAULT 0,
  verify_email INTEGER DEFAULT 0,
  watermark INTEGER DEFAULT 0,
  downloadable INTEGER DEFAULT 1,
  expires_at TEXT,
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_share_links_token ON share_links(token);
CREATE INDEX IF NOT EXISTS idx_share_links_task ON share_links(task_id);

CREATE TABLE IF NOT EXISTS share_views (
  id TEXT PRIMARY KEY,
  share_id TEXT NOT NULL,
  viewer_hash TEXT NOT NULL,
  viewer_email TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  completion_pct INTEGER,
  is_forwarded INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_share_views_share ON share_views(share_id);

CREATE TABLE IF NOT EXISTS share_section_events (
  id TEXT PRIMARY KEY,
  view_id TEXT NOT NULL,
  section_index INTEGER NOT NULL,
  dwell_ms INTEGER NOT NULL,
  event_type TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_section_events_view ON share_section_events(view_id);

CREATE TABLE IF NOT EXISTS collaboration_sessions (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  connected_at TEXT NOT NULL,
  last_ping_at TEXT NOT NULL,
  current_section TEXT
);

CREATE INDEX IF NOT EXISTS idx_collab_sessions_task ON collaboration_sessions(task_id);

CREATE TABLE IF NOT EXISTS health_checks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  status_code INTEGER,
  latency_ms INTEGER,
  checked_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_health_checks_task ON health_checks(task_id);
