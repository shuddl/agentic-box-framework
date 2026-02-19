-- Migration 011: Agent runtime isolation foundation

CREATE TABLE IF NOT EXISTS agent_runtime_instances (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  sandbox_namespace TEXT NOT NULL,
  filesystem_root TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ready',
  resource_budget_json TEXT NOT NULL DEFAULT '{}',
  egress_policy_json TEXT NOT NULL DEFAULT '{}',
  secret_scope_json TEXT NOT NULL DEFAULT '{}',
  last_heartbeat_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_runtime_unique
  ON agent_runtime_instances(task_id, agent_id);

CREATE INDEX IF NOT EXISTS idx_agent_runtime_task_status
  ON agent_runtime_instances(task_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS agent_runtime_policies (
  id TEXT PRIMARY KEY,
  runtime_instance_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  policy_version INTEGER NOT NULL DEFAULT 1,
  policy_json TEXT NOT NULL DEFAULT '{}',
  enforced_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_runtime_policy_version
  ON agent_runtime_policies(runtime_instance_id, policy_version);

CREATE INDEX IF NOT EXISTS idx_agent_runtime_policy_instance
  ON agent_runtime_policies(runtime_instance_id, created_at DESC);

CREATE TABLE IF NOT EXISTS runtime_policy_audit_events (
  id TEXT PRIMARY KEY,
  runtime_instance_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_runtime_policy_audit_instance
  ON runtime_policy_audit_events(runtime_instance_id, created_at DESC);
