import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';

test('growth page exists at frontend/src/app/growth/page.tsx', () => {
  const exists = existsSync(
    new URL('../../frontend/src/app/growth/page.tsx', import.meta.url)
  );
  assert.ok(exists, 'frontend/src/app/growth/page.tsx should exist');
});

test('growth page imports GrowthWorkspace or listExperiments', () => {
  const source = readFileSync(
    new URL('../../frontend/src/app/growth/page.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    source.includes('GrowthWorkspace') || source.includes('listExperiments'),
    'Growth page should use GrowthWorkspace component or listExperiments API'
  );
});

test('growth page has project selector or task list', () => {
  const source = readFileSync(
    new URL('../../frontend/src/app/growth/page.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    source.includes('getUserBuilds') || source.includes('tasks') || source.includes('selectedProject') || source.includes('useStore'),
    'Growth page should let the user select which project to view experiments for'
  );
});
