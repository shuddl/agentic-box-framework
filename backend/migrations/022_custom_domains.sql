-- Migration: 022_custom_domains
-- Creates the custom_domains table used by the custom domain feature.
-- Each row maps a user-owned domain to a task's latest preview deployment.
-- Verification happens out-of-band (DNS CNAME check via admin or cron).
--
-- Schema matches backend/src/routes/custom-domains.ts

CREATE TABLE IF NOT EXISTS custom_domains (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  domain TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending_verification',
  preview_id TEXT NOT NULL DEFAULT '',
  dns_instructions TEXT,
  verified_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS custom_domains_task_id ON custom_domains (task_id);
CREATE INDEX IF NOT EXISTS custom_domains_domain ON custom_domains (domain);
