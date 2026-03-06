-- Migration 025: Multi-file preview support
-- Adds manifest_url and file_count to previews.
-- Note: framework and entry_file already exist from migration 003/020 — do NOT re-add them.

ALTER TABLE previews ADD COLUMN manifest_url TEXT;
ALTER TABLE previews ADD COLUMN file_count INTEGER NOT NULL DEFAULT 1;
