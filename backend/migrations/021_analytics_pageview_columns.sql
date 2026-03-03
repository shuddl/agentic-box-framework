-- Migration 021: Extend analytics_events for preview-worker page view logging
-- The table was created in 006 with (id, user_id, event_name, properties_json, created_at).
-- preview-worker logs page views with preview_id, path, referrer, ip_hash.
-- These columns are additive so the existing funnel/retention analytics continue to work.

ALTER TABLE analytics_events ADD COLUMN preview_id TEXT;
ALTER TABLE analytics_events ADD COLUMN path TEXT;
ALTER TABLE analytics_events ADD COLUMN referrer TEXT;
ALTER TABLE analytics_events ADD COLUMN ip_hash TEXT;

CREATE INDEX IF NOT EXISTS idx_analytics_preview_time
  ON analytics_events(preview_id, created_at DESC);
