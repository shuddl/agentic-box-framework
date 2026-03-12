import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';

const indexTs = readFileSync(
  new URL('../src/index.ts', import.meta.url),
  'utf8'
);

// ── Growth Lab chain ──────────────────────────────────────────────────────
test('growth: backend routes registered', () => {
  assert.ok(indexTs.includes('listExperiments'), 'listExperiments handler imported');
  assert.ok(indexTs.includes('updateExperimentStatus'), 'updateExperimentStatus handler imported');
  assert.ok(indexTs.includes('getExperimentAdKit'), 'getExperimentAdKit handler imported');
});

test('growth: routes use auth guard (resolveTaskAccess)', () => {
  // Find the growth route block (starts with the /api/growth/ route pattern)
  const growthRouteStart = indexTs.indexOf('/api/growth/');
  const operateRouteStart = indexTs.indexOf('/api/operate/');
  const growthSection = indexTs.slice(growthRouteStart, operateRouteStart > growthRouteStart ? operateRouteStart : undefined);
  assert.ok(
    growthSection.includes('resolveTaskAccess'),
    'Growth routes must verify task ownership via resolveTaskAccess'
  );
});

test('growth: frontend workspace persists status changes', () => {
  const workspace = readFileSync(
    new URL('../../frontend/src/components/builder/workspaces/GrowthWorkspace.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    workspace.includes('updateExperimentStatus'),
    'GrowthWorkspace should call updateExperimentStatus to persist'
  );
});

test('growth: standalone page exists', () => {
  assert.ok(
    existsSync(new URL('../../frontend/src/app/growth/page.tsx', import.meta.url)),
    '/growth page should exist'
  );
});

// ── Operate Engine chain ──────────────────────────────────────────────────
test('operate: backend routes registered', () => {
  assert.ok(indexTs.includes('getRunbook'), 'getRunbook handler imported');
  assert.ok(indexTs.includes('triggerRunbookGeneration'), 'triggerRunbookGeneration handler imported');
});

test('operate: routes use auth guard', () => {
  const operateStart = indexTs.indexOf('Operate runbook');
  const operateSection = indexTs.slice(operateStart);
  assert.ok(
    operateSection.includes('resolveTaskAccess'),
    'Operate routes must verify task ownership'
  );
});

test('operate: frontend workspace has regeneration', () => {
  const workspace = readFileSync(
    new URL('../../frontend/src/components/builder/workspaces/OperateWorkspace.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    workspace.includes('triggerGenerate'),
    'OperateWorkspace should call triggerGenerate for runbook regeneration'
  );
});

// ── DB migrations exist ───────────────────────────────────────────────────
test('growth_experiments table migration exists', () => {
  const migration = readFileSync(
    new URL('../migrations/018_module_tables.sql', import.meta.url),
    'utf8'
  );
  assert.ok(migration.includes('growth_experiments'), 'growth_experiments table should be defined');
});

test('operate_runbooks table migration exists', () => {
  const migration = readFileSync(
    new URL('../migrations/018_module_tables.sql', import.meta.url),
    'utf8'
  );
  assert.ok(migration.includes('operate_runbooks'), 'operate_runbooks table should be defined');
});
