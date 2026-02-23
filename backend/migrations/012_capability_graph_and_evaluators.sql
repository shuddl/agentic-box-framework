-- Migration 012: Capability graph execution + evaluator records

CREATE TABLE IF NOT EXISTS capability_graph_runs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'compiled',
  source_plan_hash TEXT,
  objective_json TEXT NOT NULL DEFAULT '{}',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_capability_graph_runs_task
  ON capability_graph_runs(task_id, created_at DESC);

CREATE TABLE IF NOT EXISTS capability_graph_nodes (
  id TEXT PRIMARY KEY,
  graph_run_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  node_order INTEGER NOT NULL,
  node_key TEXT NOT NULL,
  action TEXT NOT NULL,
  description TEXT NOT NULL,
  dependencies_json TEXT NOT NULL DEFAULT '[]',
  evaluator_policy_json TEXT NOT NULL DEFAULT '{}',
  runtime_policy_ref TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  retry_count INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  output_summary TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_capability_graph_node_unique
  ON capability_graph_nodes(graph_run_id, node_key);

CREATE INDEX IF NOT EXISTS idx_capability_graph_nodes_task
  ON capability_graph_nodes(task_id, node_order ASC);

CREATE TABLE IF NOT EXISTS artifact_evaluations (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  graph_node_id TEXT,
  evaluator_name TEXT NOT NULL,
  score REAL NOT NULL DEFAULT 0,
  passed INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_artifact_evaluations_artifact
  ON artifact_evaluations(task_id, artifact_id, created_at DESC);

CREATE TABLE IF NOT EXISTS artifact_provenance (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  artifact_id TEXT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT NOT NULL,
  lineage_json TEXT NOT NULL DEFAULT '{}',
  integrity_hash TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_artifact_provenance_artifact
  ON artifact_provenance(task_id, artifact_id, created_at DESC);
