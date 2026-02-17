-- Migration 010: Foundation packs and recommendation primitives

CREATE TABLE IF NOT EXISTS foundation_packs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'drafting',
  objective_statement TEXT NOT NULL,
  assumptions_json TEXT NOT NULL DEFAULT '[]',
  constraints_json TEXT NOT NULL DEFAULT '[]',
  scope_boundaries_json TEXT NOT NULL DEFAULT '[]',
  acceptance_criteria_json TEXT NOT NULL DEFAULT '[]',
  risk_register_json TEXT NOT NULL DEFAULT '[]',
  execution_strategy_summary TEXT NOT NULL,
  revision_count INTEGER NOT NULL DEFAULT 0,
  approved_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_foundation_packs_task_status
  ON foundation_packs(task_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_foundation_packs_user
  ON foundation_packs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS foundation_pack_events (
  id TEXT PRIMARY KEY,
  foundation_pack_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT NOT NULL,
  note TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_foundation_pack_events_task_time
  ON foundation_pack_events(task_id, created_at DESC);

CREATE TABLE IF NOT EXISTS coach_recommendations (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  rationale TEXT NOT NULL,
  expected_impact TEXT NOT NULL,
  action_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active',
  applied_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_coach_recommendations_task_status
  ON coach_recommendations(task_id, status, created_at DESC);
