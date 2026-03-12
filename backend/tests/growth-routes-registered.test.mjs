import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const indexTs = readFileSync(
  new URL('../src/index.ts', import.meta.url),
  'utf8'
);

test('index.ts imports growth route handlers', () => {
  assert.ok(
    indexTs.includes('listExperiments') && indexTs.includes('growth/backend/routes'),
    'index.ts should import listExperiments from growth routes'
  );
});

test('index.ts registers GET /api/growth/:taskId/experiments', () => {
  assert.ok(
    indexTs.includes('/api/growth/') && indexTs.includes('experiments'),
    'index.ts should register the growth experiments GET route'
  );
});

test('index.ts registers PATCH /api/growth/:taskId/experiments/:experimentId', () => {
  assert.ok(
    indexTs.includes('updateExperimentStatus'),
    'index.ts should register the experiment status PATCH route'
  );
});

test('index.ts registers GET /api/growth/:taskId/experiments/:experimentId/ad-kit', () => {
  assert.ok(
    indexTs.includes('getExperimentAdKit'),
    'index.ts should register the ad-kit GET route'
  );
});

test('growth routes use resolveTaskAccess for ownership verification', () => {
  // Find the growth routes section by looking for the route handler block,
  // not the import comment which also contains "Growth experiments"
  const growthRouteStart = indexTs.indexOf('GET /api/growth/');
  assert.ok(growthRouteStart > 0, 'Could not find GET /api/growth/ route comment');
  const growthEnd = indexTs.indexOf('Operate', growthRouteStart);
  assert.ok(growthEnd > growthRouteStart, 'Could not find Operate section after growth routes');
  const growthSection = indexTs.slice(growthRouteStart, growthEnd);
  assert.ok(
    growthSection.includes('resolveTaskAccess'),
    'Growth routes must verify task ownership via resolveTaskAccess'
  );
});
