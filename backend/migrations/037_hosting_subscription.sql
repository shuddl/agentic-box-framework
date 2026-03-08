-- Add hosting subscription tracking to tasks
ALTER TABLE tasks ADD COLUMN hosting_stripe_sub_id TEXT;
ALTER TABLE tasks ADD COLUMN hosting_active INTEGER DEFAULT 0;
