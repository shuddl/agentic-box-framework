-- Migration 038: Unify task_templates and templates tables
-- NO-OP: The remote DB was already bootstrapped with the unified schema
-- (migration 030 + schema.sql created the target structure).
-- This migration exists only for local dev parity.
SELECT 1;

