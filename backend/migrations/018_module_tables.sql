CREATE TABLE IF NOT EXISTS pitch_decks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  version INTEGER DEFAULT 1,
  investor_variant TEXT DEFAULT 'seed',
  deck_spec_json TEXT,
  brand_kit_json TEXT,
  outline_json TEXT,
  research_json TEXT,
  lint_results_json TEXT,
  coherence_score REAL,
  fundability_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pitch_decks_task ON pitch_decks(task_id);

CREATE TABLE IF NOT EXISTS pitch_deck_exports (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  format TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  r2_key TEXT,
  download_url TEXT,
  warnings_json TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_pitch_deck_exports_deck ON pitch_deck_exports(deck_id);

CREATE TABLE IF NOT EXISTS prd_documents (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  version INTEGER DEFAULT 1,
  content_markdown TEXT,
  sections_json TEXT,
  evaluator_scores_json TEXT,
  competitive_analysis_json TEXT,
  cost_estimate_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_prd_documents_task ON prd_documents(task_id);

CREATE TABLE IF NOT EXISTS growth_experiments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  experiment_index INTEGER NOT NULL,
  title TEXT NOT NULL,
  hypothesis TEXT,
  metric TEXT,
  target_value TEXT,
  baseline_value TEXT,
  impact REAL,
  confidence REAL,
  ease REAL,
  ice_score REAL,
  status TEXT DEFAULT 'backlog',
  ad_kit_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_growth_experiments_task ON growth_experiments(task_id);

CREATE TABLE IF NOT EXISTS operate_runbooks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  runbook_markdown TEXT,
  deployment_checklist_json TEXT,
  incident_playbooks_json TEXT,
  slos_json TEXT,
  alert_routes_json TEXT,
  last_generated_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_operate_runbooks_task ON operate_runbooks(task_id);
