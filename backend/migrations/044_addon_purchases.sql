-- 044_addon_purchases.sql
-- Tracks addon purchases per task (custom-domain, real-database, payments).
-- Populated by the checkout.session.completed Stripe webhook handler.

CREATE TABLE IF NOT EXISTS addon_purchases (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  addon_id TEXT NOT NULL,            -- 'custom-domain' | 'real-database' | 'payments'
  stripe_session_id TEXT UNIQUE,     -- Stripe Checkout Session ID (idempotency key)
  status TEXT NOT NULL DEFAULT 'active',  -- 'active' | 'cancelled' | 'refunded'
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_addon_task ON addon_purchases(task_id);
CREATE INDEX IF NOT EXISTS idx_addon_session ON addon_purchases(stripe_session_id);

-- Webhook deduplication table — prevents duplicate processing of Stripe events
CREATE TABLE IF NOT EXISTS stripe_webhook_events (
  event_id TEXT PRIMARY KEY,         -- Stripe event ID (evt_xxx)
  event_type TEXT NOT NULL,
  processed_at TEXT NOT NULL DEFAULT (datetime('now'))
);
