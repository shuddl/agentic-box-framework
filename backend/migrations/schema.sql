-- Deprecated migration entrypoint.
-- Use the ordered migration files:
--   001_tasks.sql
--   002_templates.sql
--   003_previews.sql
--   004_goals_and_human_tasks.sql

-- Task Templates (if not exists)
CREATE TABLE IF NOT EXISTS task_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL,
  description TEXT,
  prompt_template TEXT NOT NULL,
  input_schema TEXT NOT NULL,
  output_schema TEXT,
  estimated_steps INTEGER DEFAULT 5,
  estimated_seconds INTEGER DEFAULT 60,
  is_public INTEGER DEFAULT 1,
  created_by INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  usage_count INTEGER DEFAULT 0
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_templates_category ON task_templates(category);
CREATE INDEX IF NOT EXISTS idx_templates_slug ON task_templates(slug);

-- Seed templates
INSERT OR IGNORE INTO task_templates (name, slug, category, description, prompt_template, input_schema, estimated_steps, estimated_seconds) VALUES
('Competitor Research', 'competitor-research', 'research', 
 'Research competitors and build a comparison matrix with pricing, features, and analysis',
 'Research the following competitors: {{competitors}}. For each, find: {{data_points}}. Output as {{format}}.',
 '{"type":"object","required":["competitors","data_points"],"properties":{"competitors":{"type":"string","description":"Comma-separated competitor names"},"data_points":{"type":"string","description":"What to research"},"format":{"type":"string","enum":["spreadsheet","report"]}}}',
 6, 90),

('Content Brief', 'content-brief', 'content',
 'Research a topic and create a comprehensive content brief with outline, sources, and key points',
 'Create a content brief for: {{topic}}. Target audience: {{audience}}. Include outline, key points, sources, SEO keywords.',
 '{"type":"object","required":["topic"],"properties":{"topic":{"type":"string"},"audience":{"type":"string"},"format":{"type":"string","enum":["doc","markdown"]}}}',
 5, 75),

('Data Analysis', 'data-analysis', 'analysis',
 'Analyze data and produce insights report with visualizations',
 'Analyze the provided data. Answer: {{questions}}. Output: {{deliverable}}.',
 '{"type":"object","required":["questions"],"properties":{"questions":{"type":"string"},"deliverable":{"type":"string"}}}',
 4, 60),

('Market Research', 'market-research', 'research',
 'Comprehensive market research including size, trends, and key players',
 'Research the {{market}} market. Include: market size, growth trends, key players, opportunities. Output as {{format}}.',
 '{"type":"object","required":["market"],"properties":{"market":{"type":"string"},"format":{"type":"string","enum":["spreadsheet","report"]}}}',
 7, 120),

('Custom Task', 'custom', 'custom',
 'Freeform task - describe exactly what you need',
 '{{instruction}}',
 '{"type":"object","required":["instruction"],"properties":{"instruction":{"type":"string","description":"Full task description"}}}',
 8, 150);

-- Collaboration invite lifecycle
CREATE TABLE IF NOT EXISTS task_collaboration_invites (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  inviter_user_id TEXT NOT NULL,
  invitee_user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'viewer',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  accepted_at DATETIME,
  revoked_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_task_collab_invites_task
  ON task_collaboration_invites(task_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_task_collab_invites_invitee
  ON task_collaboration_invites(invitee_user_id, status, created_at DESC);

-- Retention/compliance controls
CREATE TABLE IF NOT EXISTS task_memory_retention_policies (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  retention_days INTEGER NOT NULL DEFAULT 90,
  apply_immediately INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS task_message_replays (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  replay_count INTEGER NOT NULL DEFAULT 0,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_task_message_replays_task_time
  ON task_message_replays(task_id, created_at DESC);
