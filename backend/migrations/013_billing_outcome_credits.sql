-- Migration 013: Outcome credit billing ledger

CREATE TABLE IF NOT EXISTS outcome_credit_accounts (
  user_id TEXT PRIMARY KEY,
  plan_name TEXT NOT NULL DEFAULT 'individual',
  credits_balance INTEGER NOT NULL DEFAULT 0,
  shadow_mode INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS outcome_credit_ledger (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  outcome_id TEXT,
  task_id TEXT,
  event_type TEXT NOT NULL,
  credits_delta INTEGER NOT NULL,
  idempotency_key TEXT,
  status TEXT NOT NULL DEFAULT 'posted',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_outcome_credit_ledger_idempotency
  ON outcome_credit_ledger(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_outcome_credit_ledger_user_time
  ON outcome_credit_ledger(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_outcome_credit_ledger_outcome
  ON outcome_credit_ledger(outcome_id, created_at DESC);
