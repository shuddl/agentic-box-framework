-- 045_factory_gate.sql
-- One row per quality-gate run. A release cannot be counted until a later
-- release record exists. This table only stores the gate result.

CREATE TABLE IF NOT EXISTS factory_gate_runs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  passed INTEGER NOT NULL,
  checks_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_factory_gate_task
  ON factory_gate_runs(task_id, created_at);
