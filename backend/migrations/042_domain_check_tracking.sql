-- Migration: 042_domain_check_tracking
-- Adds DNS verification tracking columns to custom_domains table.
-- check_attempts: number of DNS verification attempts made
-- last_check_at: timestamp of the most recent verification check
--
-- These columns support the automatic DNS verification service
-- (features/custom-domains/backend/dns-verifier.ts) which polls
-- Cloudflare's DoH API to verify CNAME records.

ALTER TABLE custom_domains ADD COLUMN check_attempts INTEGER DEFAULT 0;
ALTER TABLE custom_domains ADD COLUMN last_check_at TEXT;
