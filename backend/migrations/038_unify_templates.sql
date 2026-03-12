-- Migration 038: Unify task_templates and templates tables

-- Step 1: Create the new unified templates table
CREATE TABLE templates_unified (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL, -- 'project' or 'task'
    name TEXT NOT NULL,
    slug TEXT, -- slug for tasks, can be null for projects
    tagline TEXT,
    description TEXT NOT NULL,
    category TEXT NOT NULL,
    goal_prompt TEXT, -- For project templates
    prompt_template TEXT, -- For task templates
    input_schema TEXT, -- For task templates
    icon_emoji TEXT,
    difficulty TEXT,
    estimated_minutes INTEGER,
    estimated_steps INTEGER,
    estimated_seconds INTEGER,
    usage_count INTEGER DEFAULT 0,
    is_featured INTEGER DEFAULT 0,
    is_public INTEGER DEFAULT 1,
    created_by INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(slug, type)
);

-- Step 2: Migrate data from the old 'templates' table (project templates)
INSERT INTO templates_unified (id, type, name, tagline, description, category, goal_prompt, icon_emoji, difficulty, estimated_minutes, usage_count, is_featured, created_at)
SELECT id, 'project', name, tagline, description, category, goal_prompt, icon_emoji, difficulty, estimated_minutes, use_count, is_featured, created_at
FROM templates;

-- Step 3: Migrate data from the old 'task_templates' table (task templates)
INSERT INTO templates_unified (id, type, name, slug, description, category, prompt_template, input_schema, estimated_steps, estimated_seconds, usage_count, is_public, created_by, created_at)
SELECT
    'task-' || slug, -- generate a unique id
    'task',
    name,
    slug,
    description,
    category,
    prompt_template,
    input_schema,
    estimated_steps,
    estimated_seconds,
    usage_count,
    is_public,
    created_by,
    created_at
FROM task_templates;

-- Step 4: Drop the old tables
DROP TABLE templates;
DROP TABLE task_templates;

-- Step 5: Rename the new table to 'templates'
ALTER TABLE templates_unified RENAME TO templates;

-- Step 6: Create indexes
CREATE INDEX IF NOT EXISTS idx_templates_category ON templates(category);
CREATE INDEX IF NOT EXISTS idx_templates_slug_type ON templates(slug, type);
CREATE INDEX IF NOT EXISTS idx_templates_type ON templates(type);

