-- M9.3 Per-Agent Billing — agent-level subscription items
-- One row per active agent billing relationship.
-- plan_type: 'agent_lite' | 'agent_standard' | 'agent_power'
-- status: 'active' | 'canceled' | 'pending'
-- Assumption: stripe_item_id is a Stripe SubscriptionItem id (si_xxx).
--   On cancel, the item is removed from the subscription and this row status → 'canceled'.

CREATE TABLE IF NOT EXISTS agent_subscriptions (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL,
  task_id             TEXT NOT NULL,
  job_id              TEXT NOT NULL,
  stripe_item_id      TEXT,
  plan_type           TEXT NOT NULL DEFAULT 'agent_standard',
  status              TEXT NOT NULL DEFAULT 'active',
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, task_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_agent_subs_user
  ON agent_subscriptions(user_id);

CREATE INDEX IF NOT EXISTS idx_agent_subs_task
  ON agent_subscriptions(task_id);
