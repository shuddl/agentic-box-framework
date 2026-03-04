-- Migration 031: Add published_at to tasks table
-- Allows tracking when a project was made publicly accessible via the Publish flow.
-- Forward-compatible: existing rows will have NULL published_at (not yet published).
ALTER TABLE tasks ADD COLUMN published_at TEXT;
