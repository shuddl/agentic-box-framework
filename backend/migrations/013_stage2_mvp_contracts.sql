-- Migration 013: Stage 2 MVP contract persistence

CREATE TABLE IF NOT EXISTS stage2_shopify_connections (
  user_id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'disconnected',
  shop_domain TEXT,
  scopes_json TEXT NOT NULL DEFAULT '[]',
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stage2_shopify_connections_status
  ON stage2_shopify_connections(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS stage2_studio_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  variant_id TEXT,
  status TEXT NOT NULL DEFAULT 'ready',
  model_status TEXT NOT NULL DEFAULT 'not_found',
  config_json TEXT NOT NULL DEFAULT '{}',
  config_version INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stage2_studio_sessions_user
  ON stage2_studio_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS stage2_render_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  progress INTEGER NOT NULL DEFAULT 0,
  assets_json TEXT NOT NULL DEFAULT '[]',
  error_code TEXT,
  idempotency_key TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stage2_render_jobs_user
  ON stage2_render_jobs(user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_stage2_render_jobs_idempotency
  ON stage2_render_jobs(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS stage2_publish_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  render_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  shopify_media_id TEXT,
  error_code TEXT,
  idempotency_key TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_stage2_publish_jobs_user
  ON stage2_publish_jobs(user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_stage2_publish_jobs_idempotency
  ON stage2_publish_jobs(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
