-- backend/migrations/015_intake_engine.sql
ALTER TABLE tasks ADD COLUMN intake_state TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN canonical_prd TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN current_build_phase INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN estimated_price_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN agreed_price_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN actual_cost_cents INTEGER DEFAULT 0;
