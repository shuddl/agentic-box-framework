-- Migration 026: Email event tracking

CREATE TABLE IF NOT EXISTS email_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,           -- 'build_complete' | 'build_failed' | 'daily_summary' | 'invite' | 'transactional'
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',  -- 'queued' | 'sent' | 'failed' | 'bounced'
  resend_id TEXT,
  error TEXT,
  task_id TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  sent_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_email_events_user_time
  ON email_events(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_email_events_status
  ON email_events(status, created_at DESC);

CREATE TABLE IF NOT EXISTS user_notification_preferences (
  user_id TEXT PRIMARY KEY,
  build_complete INTEGER NOT NULL DEFAULT 1,
  build_failed INTEGER NOT NULL DEFAULT 1,
  daily_summary INTEGER NOT NULL DEFAULT 0,
  marketing INTEGER NOT NULL DEFAULT 0,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
