import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../../frontend/src/components/builder/workspaces/GrowthWorkspace.tsx', import.meta.url),
  'utf8'
);

test('GrowthWorkspace imports updateExperimentStatus', () => {
  assert.ok(
    source.includes('updateExperimentStatus'),
    'GrowthWorkspace should import updateExperimentStatus from the growth API'
  );
});

test('GrowthWorkspace calls updateExperimentStatus when marking status', () => {
  assert.ok(
    source.includes('updateExperimentStatus('),
    'GrowthWorkspace should call updateExperimentStatus() to persist changes'
  );
});
