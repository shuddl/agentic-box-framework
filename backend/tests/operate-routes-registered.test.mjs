import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const indexTs = readFileSync(
  new URL('../src/index.ts', import.meta.url),
  'utf8'
);

test('index.ts imports operate route handlers', () => {
  assert.ok(
    indexTs.includes('getRunbook') && indexTs.includes('operate/backend/routes'),
    'index.ts should import getRunbook from operate routes'
  );
});

test('index.ts registers GET /api/operate/:taskId/runbook', () => {
  assert.ok(
    indexTs.includes('/api/operate/') && indexTs.includes('runbook'),
    'index.ts should register the operate runbook GET route'
  );
});

test('index.ts registers POST /api/operate/:taskId/runbook/generate', () => {
  assert.ok(
    indexTs.includes('triggerRunbookGeneration'),
    'index.ts should register the runbook generate POST route'
  );
});

test('operate routes use resolveTaskAccess for ownership verification', () => {
  const operateStart = indexTs.indexOf('GET /api/operate/');
  assert.ok(operateStart > 0, 'Could not find GET /api/operate/ route comment');
  const operateEnd = indexTs.indexOf('Marketplace', operateStart);
  assert.ok(operateEnd > operateStart, 'Could not find Marketplace section after operate routes');
  const operateSection = indexTs.slice(operateStart, operateEnd);
  assert.ok(
    operateSection.includes('resolveTaskAccess'),
    'Operate routes must verify task ownership via resolveTaskAccess'
  );
});
