import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const indexSource = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
const orchestratorSource = readFileSync(new URL('../src/orchestrator/TaskOrchestrator.ts', import.meta.url), 'utf8');
const migration005 = readFileSync(new URL('../migrations/005_interactive_loop.sql', import.meta.url), 'utf8');
const migration006 = readFileSync(new URL('../migrations/006_launch_hardening.sql', import.meta.url), 'utf8');

test('deliverables and sandbox APIs are wired', () => {
  assert.ok(indexSource.includes('handleListTaskDeliverables('));
  assert.ok(indexSource.includes('handleSandboxStatus('));
  assert.ok(indexSource.includes('handleSandboxReconcile('));
  assert.ok(indexSource.includes('handleSandboxTeardown('));
});

test('synthetic alert and analytics endpoints are present', () => {
  assert.match(indexSource, /\/api\/ops\/synthetic-failure/);
  assert.match(indexSource, /\/api\/analytics\/events/);
  assert.match(indexSource, /OPS_TRIGGER_TOKEN/);
});

test('interactive loop schema exists', () => {
  assert.match(migration005, /CREATE TABLE IF NOT EXISTS task_comments/);
  assert.match(migration005, /CREATE TABLE IF NOT EXISTS task_checkpoints/);
  assert.match(migration005, /CREATE TABLE IF NOT EXISTS user_secret_profiles/);
});

test('launch hardening schema exists', () => {
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS operational_metrics/);
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS sandbox_lifecycle_events/);
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS alert_validation_events/);
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS analytics_events/);
  assert.match(migration006, /CREATE TABLE IF NOT EXISTS task_collaborators/);
});

test('orchestrator emits required runtime events', () => {
  assert.match(orchestratorSource, /checkpoint_reached/);
  assert.match(orchestratorSource, /comment_queued/);
  assert.match(orchestratorSource, /replan_applied/);
  assert.match(orchestratorSource, /secrets_missing/);
  assert.match(orchestratorSource, /demo_stage_ready/);
});
