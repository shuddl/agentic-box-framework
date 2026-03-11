import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const indexSource = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
const envSource = readFileSync(new URL('../src/env.ts', import.meta.url), 'utf8');
const apiSource = readFileSync(new URL('../../frontend/src/lib/api.ts', import.meta.url), 'utf8');
const homeViewSource = readFileSync(
  new URL('../../frontend/src/components/home/HomeView.tsx', import.meta.url),
  'utf8'
);

// ── GoalType parity ──────────────────────────────────────────────────
test('backend GoalType type includes all frontend GoalType values', () => {
  // Frontend GoalType from api.ts
  const frontendMatch = apiSource.match(/type GoalType\s*=\s*([^;]+);/);
  assert.ok(frontendMatch, 'Frontend GoalType type should exist in api.ts');
  const frontendTypes = frontendMatch[1].split('|').map((t) => t.trim().replace(/'/g, ''));

  // Backend GoalType from env.ts
  const backendMatch = envSource.match(/type GoalType\s*=\s*([^;]+);/);
  assert.ok(backendMatch, 'Backend GoalType type should exist in env.ts');
  const backendTypes = backendMatch[1].split('|').map((t) => t.trim().replace(/'/g, ''));

  for (const ft of frontendTypes) {
    assert.ok(
      backendTypes.includes(ft),
      `Frontend GoalType '${ft}' must exist in backend GoalType. Backend has: [${backendTypes.join(', ')}]`
    );
  }
});

test('GOAL_TYPES array includes all GoalType values from env.ts', () => {
  const envMatch = envSource.match(/type GoalType\s*=\s*([^;]+);/);
  assert.ok(envMatch);
  const envTypes = envMatch[1].split('|').map((t) => t.trim().replace(/'/g, ''));

  const arrayMatch = indexSource.match(/const GOAL_TYPES:\s*GoalType\[\]\s*=\s*\[([^\]]+)\]/);
  assert.ok(arrayMatch, 'GOAL_TYPES array should exist in index.ts');
  const arrayTypes = arrayMatch[1].split(',').map((t) => t.trim().replace(/'/g, ''));

  for (const et of envTypes) {
    assert.ok(
      arrayTypes.includes(et),
      `GoalType '${et}' from env.ts must be in GOAL_TYPES array. Array has: [${arrayTypes.join(', ')}]`
    );
  }
});

// ── Error handling parity ────────────────────────────────────────────
test('HomeView handles 401 errors specifically', () => {
  assert.ok(
    homeViewSource.includes("case 401:"),
    'HomeView must handle 401 status explicitly'
  );
});

test('HomeView handles 403 build_limit_reached error', () => {
  assert.ok(
    homeViewSource.includes("build_limit_reached"),
    'HomeView must handle build_limit_reached error code'
  );
});

test('HomeView handles 429 rate limit errors', () => {
  assert.ok(
    homeViewSource.includes("case 429:"),
    'HomeView must handle 429 status explicitly'
  );
});

test('HomeView handles 400 validation errors', () => {
  assert.ok(
    homeViewSource.includes("case 400:"),
    'HomeView must handle 400 status explicitly'
  );
});

test('HomeView imports isApiError for structured error detection', () => {
  assert.ok(
    homeViewSource.includes('isApiError'),
    'HomeView must import and use isApiError for proper error detection'
  );
});

// ── Backend create task validation ───────────────────────────────────
test('handleCreateTask validates instruction length', () => {
  assert.ok(indexSource.includes('Instruction must be at least 10 characters'));
  assert.ok(indexSource.includes('Instruction must be 50000 characters or fewer'));
});

test('handleCreateTask has rate limiting', () => {
  assert.ok(indexSource.includes('Rate limit exceeded: max 5 goals/minute'));
  assert.ok(indexSource.includes('Rate limit exceeded: max 200 goals/day'));
});

test('handleCreateTask has plan gating for free users', () => {
  assert.ok(indexSource.includes('build_limit_reached'));
  assert.ok(indexSource.includes('Free plan: 3 builds/month'));
});

test('handleCreateTask logs at every critical step', () => {
  assert.ok(indexSource.includes("'handleCreateTask_entry'"));
  assert.ok(indexSource.includes("'handleCreateTask_body_parsed'"));
  assert.ok(indexSource.includes("'handleCreateTask_db_insert'"));
  assert.ok(indexSource.includes("'handleCreateTask_db_success'"));
  assert.ok(indexSource.includes("'handleCreateTask_db_error'"));
  assert.ok(indexSource.includes("'handleCreateTask_do_start'"));
});
