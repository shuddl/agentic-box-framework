-- Migration 008: Agent OS runtime primitives (task graphs, memory, messaging, coordinator, costs, secret audit)

CREATE TABLE IF NOT EXISTS task_graphs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  objective_json TEXT NOT NULL DEFAULT '{}',
  strategy_summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_task_graphs_task_version
  ON task_graphs(task_id, version DESC);

CREATE TABLE IF NOT EXISTS task_graph_nodes (
  id TEXT PRIMARY KEY,
  graph_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  node_id TEXT NOT NULL,
  label TEXT NOT NULL,
  assigned_agent TEXT NOT NULL,
  objective TEXT NOT NULL,
  success_criteria TEXT NOT NULL,
  iteration_budget INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'pending',
  dependencies_json TEXT NOT NULL DEFAULT '[]',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_task_graph_nodes_unique
  ON task_graph_nodes(graph_id, node_id);

CREATE INDEX IF NOT EXISTS idx_task_graph_nodes_task
  ON task_graph_nodes(task_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_memory_entries (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  memory_key TEXT NOT NULL,
  value_json TEXT NOT NULL DEFAULT '{}',
  scope TEXT NOT NULL DEFAULT 'task',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_memory_unique
  ON agent_memory_entries(task_id, agent_id, memory_key);

CREATE INDEX IF NOT EXISTS idx_agent_memory_agent
  ON agent_memory_entries(task_id, agent_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS agent_messages (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  from_agent_id TEXT NOT NULL,
  to_agent_id TEXT NOT NULL,
  message_type TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'queued',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  delivered_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_agent_messages_task_time
  ON agent_messages(task_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_messages_to_agent
  ON agent_messages(task_id, to_agent_id, created_at DESC);

CREATE TABLE IF NOT EXISTS coordinator_events (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info',
  summary TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_coordinator_events_task_time
  ON coordinator_events(task_id, created_at DESC);

CREATE TABLE IF NOT EXISTS task_cost_events (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  step_number INTEGER,
  action TEXT,
  agent_role TEXT,
  token_count INTEGER NOT NULL DEFAULT 0,
  cost_cents INTEGER NOT NULL DEFAULT 0,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_task_cost_events_task_time
  ON task_cost_events(task_id, created_at DESC);

CREATE TABLE IF NOT EXISTS secret_audit_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  action TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_secret_audit_user_time
  ON secret_audit_events(user_id, created_at DESC);
