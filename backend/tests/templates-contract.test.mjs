import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const indexSource = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');

test('handleListTemplates maps unified template rows to a stable public contract', () => {
  assert.match(
    indexSource,
    /SELECT id, type, name, slug, tagline, category, description, goal_prompt, prompt_template, .*usage_count, .*estimated_minutes, .*estimated_steps, .*estimated_seconds, .*is_public, .*is_featured FROM templates/s
  );
  assert.match(indexSource, /const templates = result\.results\.map\(/);
  assert.match(indexSource, /promptTemplate:\s*row\.prompt_template \?\? row\.goal_prompt \?\? ''/);
  assert.match(indexSource, /usageCount:\s*Number\(row\.usage_count \?\? 0\)/);
  assert.match(indexSource, /estimatedMinutes:\s*typeof row\.estimated_minutes === 'number' \? row\.estimated_minutes : null/);
  assert.match(indexSource, /estimatedSteps:\s*typeof row\.estimated_steps === 'number' \? row\.estimated_steps : null/);
  assert.match(indexSource, /estimatedSeconds:\s*typeof row\.estimated_seconds === 'number' \? row\.estimated_seconds : null/);
  assert.match(indexSource, /return json\(request, env, \{ templates \}\);/);
  assert.doesNotMatch(indexSource, /return json\(request, env, \{ templates: result\.results \}\);/);
});
