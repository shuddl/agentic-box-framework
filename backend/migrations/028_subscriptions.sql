-- M3 Payments — subscription plans table
-- Supports Free / Pro / Team tiers with Stripe billing integration.
--
-- Assumptions:
--   - One row per user; upserted on plan change or Stripe webhook.
--   - plan is always 'free', 'pro', or 'team'. 'free' rows may have null stripe fields.
--   - cancel_at_period_end is 0 (false) or 1 (true) — SQLite has no BOOLEAN type.
--   - current_period_end is an ISO-8601 string or NULL for free plans.

CREATE TABLE IF NOT EXISTS subscriptions (
  id                    TEXT PRIMARY KEY,
  user_id               TEXT NOT NULL UNIQUE,
  stripe_customer_id    TEXT,
  stripe_subscription_id TEXT,
  plan                  TEXT NOT NULL DEFAULT 'free',
  status                TEXT NOT NULL DEFAULT 'active',
  current_period_end    TEXT,
  cancel_at_period_end  INTEGER NOT NULL DEFAULT 0,
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at            TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user
  ON subscriptions(user_id);

CREATE INDEX IF NOT EXISTS idx_subscriptions_stripe_customer
  ON subscriptions(stripe_customer_id);
