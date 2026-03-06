-- M6 Marketplace — agent capability listings and installs
--
-- Assumptions:
--   - creator_user_id = 'system' for built-in AgentBox agents seeded below.
--   - is_featured and is_published use INTEGER 0/1 (SQLite has no BOOLEAN).
--   - tags_json stores a JSON array of strings, e.g. '["prd","planning"]'.
--   - price_type is 'free' | 'per_use' | 'subscription'; price_cents=0 when free.
--   - install_count is a denormalized counter updated on each install; authoritative
--     count can always be recomputed from marketplace_installs if needed.
--   - UNIQUE(listing_id, user_id) in installs prevents double-installs; the POST
--     install endpoint uses INSERT OR IGNORE to handle idempotent calls.

CREATE TABLE IF NOT EXISTS marketplace_listings (
  id               TEXT PRIMARY KEY,
  creator_user_id  TEXT NOT NULL,
  name             TEXT NOT NULL,
  slug             TEXT NOT NULL UNIQUE,
  tagline          TEXT NOT NULL,
  description      TEXT NOT NULL,
  category         TEXT NOT NULL,         -- 'build' | 'grow' | 'operate' | 'utility'
  icon_emoji       TEXT DEFAULT '🤖',
  price_type       TEXT NOT NULL DEFAULT 'free',  -- 'free' | 'per_use' | 'subscription'
  price_cents      INTEGER DEFAULT 0,             -- 0 = free
  install_count    INTEGER NOT NULL DEFAULT 0,
  is_featured      INTEGER NOT NULL DEFAULT 0,
  is_published     INTEGER NOT NULL DEFAULT 1,
  tags_json        TEXT DEFAULT '[]',
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_marketplace_creator
  ON marketplace_listings(creator_user_id);

CREATE INDEX IF NOT EXISTS idx_marketplace_category
  ON marketplace_listings(category);

CREATE INDEX IF NOT EXISTS idx_marketplace_featured
  ON marketplace_listings(is_featured, is_published);

CREATE TABLE IF NOT EXISTS marketplace_installs (
  id           TEXT PRIMARY KEY,
  listing_id   TEXT NOT NULL REFERENCES marketplace_listings(id),
  user_id      TEXT NOT NULL,
  installed_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(listing_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_marketplace_installs_user
  ON marketplace_installs(user_id);

CREATE INDEX IF NOT EXISTS idx_marketplace_installs_listing
  ON marketplace_installs(listing_id);

-- Seed 12 built-in featured agent listings
INSERT OR IGNORE INTO marketplace_listings
  (id, creator_user_id, name, slug, tagline, description, category, icon_emoji, price_type, price_cents, install_count, is_featured)
VALUES
  (
    'agent-build-prd', 'system', 'PRD Generator', 'prd-generator',
    'Turn your idea into a full product requirements doc',
    'Generates comprehensive PRDs with user stories, acceptance criteria, and technical specifications.',
    'build', '📋', 'free', 0, 2847, 1
  ),
  (
    'agent-build-frontend', 'system', 'Frontend Builder', 'frontend-builder',
    'Build complete multi-page web apps from a description',
    'Generates React apps with routing, state management, and responsive design using modern patterns.',
    'build', '🎨', 'free', 0, 5123, 1
  ),
  (
    'agent-build-backend', 'system', 'Backend Scaffolder', 'backend-scaffolder',
    'Generate REST APIs with auth, DB schema, and tests',
    'Creates production-ready Cloudflare Workers backends with D1, Stripe, and Clerk integration.',
    'build', '⚙️', 'free', 0, 3891, 1
  ),
  (
    'agent-grow-funnel', 'system', 'Funnel Analyzer', 'funnel-analyzer',
    'Find the biggest drop-off in your conversion funnel',
    'Analyzes your acquisition → activation → retention metrics and identifies the highest-leverage fix.',
    'grow', '📊', 'free', 0, 1654, 1
  ),
  (
    'agent-grow-experiments', 'system', 'Experiment Generator', 'experiment-generator',
    'Generate 10 ICE-scored growth experiments in minutes',
    'Produces a ranked backlog of growth experiments based on your product, ICP, and current metrics.',
    'grow', '🧪', 'free', 0, 2210, 1
  ),
  (
    'agent-grow-adkit', 'system', 'Ad Kit Generator', 'ad-kit-generator',
    'Create ad copy for 4 platforms from one experiment',
    'Writes hook + body + CTA variations tailored for Meta, Google, LinkedIn, and Twitter/X.',
    'grow', '📢', 'free', 0, 987, 1
  ),
  (
    'agent-operate-runbook', 'system', 'Runbook Generator', 'runbook-generator',
    'Generate a complete operational runbook for your app',
    'Creates deploy steps, rollback procedures, service dependency maps, and on-call playbooks.',
    'operate', '📖', 'free', 0, 1432, 1
  ),
  (
    'agent-operate-slo', 'system', 'SLO Definer', 'slo-definer',
    'Set availability, latency, and error rate targets',
    'Defines SLOs appropriate for your stack and team size, with alert routing recommendations.',
    'operate', '🎯', 'free', 0, 876, 1
  ),
  (
    'agent-operate-incident', 'system', 'Incident Playbooks', 'incident-playbooks',
    '5 incident response playbooks for common failures',
    'Detect → diagnose → mitigate → escalate flows for DB down, API timeout, auth failure, and more.',
    'operate', '🚨', 'free', 0, 643, 1
  ),
  (
    'agent-utility-parity', 'system', 'Parity Validator', 'parity-validator',
    'Verify your frontend and backend stay in sync',
    'Audits API contracts between frontend calls and backend endpoints, flags mismatches.',
    'utility', '✅', 'free', 0, 1101, 1
  ),
  (
    'agent-utility-autofix', 'system', 'Auto-Fix Agent', 'auto-fix',
    'Automatically fix build errors without manual intervention',
    'Detects runtime errors in deployed previews, generates patches, re-deploys.',
    'utility', '🔧', 'free', 0, 4567, 1
  ),
  (
    'agent-utility-costs', 'system', 'Cost Analyzer', 'cost-analyzer',
    'Break down AI generation costs per task',
    'Shows token usage, cost per build phase, and optimization suggestions for reducing Claude API spend.',
    'utility', '💰', 'free', 0, 789, 1
  );
