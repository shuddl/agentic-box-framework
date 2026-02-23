import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const indexSource = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');

test('capability graph routes are wired', () => {
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/capability-graph$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/capability-graph\\/compile$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/capability-graph\\/[^/]+\\/retry$/)'));
});

test('runtime and evaluator routes are wired', () => {
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/artifacts\\/[^/]+\\/evaluations$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/agents\\/[^/]+\\/runtime$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/agents\\/[^/]+\\/runtime\\/policy$/)'));
});

test('runtime and graph handlers exist', () => {
  assert.match(indexSource, /async function handleGetCapabilityGraph/);
  assert.match(indexSource, /async function handleCompileCapabilityGraph/);
  assert.match(indexSource, /async function handleRetryCapabilityNode/);
  assert.match(indexSource, /async function handleGetArtifactEvaluations/);
  assert.match(indexSource, /async function handleGetAgentRuntime/);
  assert.match(indexSource, /async function handleUpsertAgentRuntimePolicy/);
});
