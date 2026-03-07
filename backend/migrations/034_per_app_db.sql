-- Tracks per-app D1 databases provisioned for Pro tier users.
ALTER TABLE tasks ADD COLUMN per_app_db_id TEXT; -- Cloudflare D1 database ID
ALTER TABLE tasks ADD COLUMN per_app_db_name TEXT; -- e.g. 'agentbox-{taskId}'
ALTER TABLE tasks ADD COLUMN per_app_db_provisioned_at TEXT; -- ISO timestamp
