-- Migration 009: Analytics read models for launch dashboards

CREATE VIEW IF NOT EXISTS analytics_funnel_events AS
SELECT
  user_id,
  event_name,
  created_at
FROM analytics_events
WHERE event_name IN (
  'goal_created',
  'goal_stream_connected',
  'deliverable_preview_opened',
  'human_task_completed',
  'goal_completed'
);

CREATE VIEW IF NOT EXISTS analytics_error_events AS
SELECT
  user_id,
  event_name,
  properties_json,
  created_at
FROM analytics_events
WHERE event_name LIKE 'error_%'
   OR event_name LIKE '%_error'
   OR event_name = 'request_error';
