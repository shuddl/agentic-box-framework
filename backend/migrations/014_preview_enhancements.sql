-- Add variant_group for growth engine variant tracking
ALTER TABLE previews ADD COLUMN variant_group TEXT;

-- Index for efficient variant group queries
CREATE INDEX IF NOT EXISTS idx_previews_variant_group ON previews(variant_group);
