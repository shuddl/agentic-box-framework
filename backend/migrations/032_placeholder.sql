-- Migration 032: no-op placeholder
-- Preserves sequential numbering after a gap in the original migration plan.
-- DO NOT DELETE — D1 tracks applied migrations by filename; removing would
-- cause re-application errors on existing databases.
SELECT 1;
