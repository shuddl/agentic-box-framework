-- Migration 009: Runtime v2 dual-write state/events/parity primitives (additive)

CREATE TABLE IF NOT EXISTS runtime_task_state_v2 (
  task_id TEXT PRIMARY KEY,
  sequence INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  checkpoint_state TEXT NOT NULL DEFAULT 'idle',
  current_step INTEGER NOT NULL DEFAULT 0,
  total_steps INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL DEFAULT '{}',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_runtime_task_state_v2_status
  ON runtime_task_state_v2(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS runtime_task_events_v2 (
  task_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  runtime_version TEXT NOT NULL DEFAULT 'v2',
  source TEXT NOT NULL DEFAULT 'runtime_v2',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (task_id, sequence, event_type)
);

CREATE INDEX IF NOT EXISTS idx_runtime_task_events_v2_task_time
  ON runtime_task_events_v2(task_id, created_at DESC);

CREATE TABLE IF NOT EXISTS runtime_parity_checks (
  task_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  parity_state TEXT NOT NULL DEFAULT 'unknown',
  details TEXT NOT NULL DEFAULT '',
  checked_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (task_id, sequence)
);

CREATE INDEX IF NOT EXISTS idx_runtime_parity_checks_state_time
  ON runtime_parity_checks(parity_state, checked_at DESC);
