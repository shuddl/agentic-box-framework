-- 039: Onboarding completion tracking
-- Records when a user finishes the onboarding wizard, what intent they chose,
-- which template (if any), and what they named their first project.
-- One row per user (UNIQUE on user_id) so repeated completions upsert.

CREATE TABLE IF NOT EXISTS onboarding_completions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  intent TEXT NOT NULL,
  template_id TEXT,
  project_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_onboarding_user ON onboarding_completions(user_id);
