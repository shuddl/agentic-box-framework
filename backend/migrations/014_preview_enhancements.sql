-- Add variant_group for growth engine variant tracking
ALTER TABLE previews ADD COLUMN variant_group TEXT;

-- Add file_contents for quick retrieval (JSON map of path → content)
ALTER TABLE previews ADD COLUMN file_contents TEXT;

-- Index for efficient variant group queries
CREATE INDEX IF NOT EXISTS idx_previews_variant_group ON previews(variant_group);
