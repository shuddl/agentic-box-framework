-- Tracks iterative update count per user per billing period.
-- A billing period is defined as the calendar month (YYYY-MM).
CREATE TABLE IF NOT EXISTS update_usage (
  user_id TEXT NOT NULL,
  billing_period TEXT NOT NULL, -- e.g. '2026-03'
  update_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, billing_period)
);
