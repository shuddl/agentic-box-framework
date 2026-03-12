import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const homeView = readFileSync(
  new URL('../../frontend/src/components/home/HomeView.tsx', import.meta.url),
  'utf8'
);

test('HomeView links to /growth page', () => {
  assert.ok(
    homeView.includes('/growth'),
    'HomeView should have a link to the /growth page'
  );
});
