import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../../frontend/src/components/builder/workspaces/OperateWorkspace.tsx', import.meta.url),
  'utf8'
);

test('OperateWorkspace imports triggerGenerate from operate feature API', () => {
  assert.ok(
    source.includes('triggerGenerate'),
    'OperateWorkspace should import triggerGenerate from the operate feature API'
  );
});

test('OperateWorkspace has a regenerate runbook button', () => {
  assert.ok(
    source.includes('Regenerate') || source.includes('regenerat'),
    'OperateWorkspace should have a regenerate runbook button'
  );
});
