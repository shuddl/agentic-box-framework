import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const indexSource = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
const orchestratorSource = readFileSync(new URL('../src/orchestrator/TaskOrchestrator.ts', import.meta.url), 'utf8');
const migration005 = readFileSync(new URL('../migrations/005_interactive_loop.sql', import.meta.url), 'utf8');
const migration006 = readFileSync(new URL('../migrations/006_launch_hardening.sql', import.meta.url), 'utf8');
const migration007 = readFileSync(new URL('../migrations/007_agent_force.sql', import.meta.url), 'utf8');

test('deliverables and sandbox APIs are wired', () => {
  assert.ok(indexSource.includes('handleListTaskDeliverables('));
  assert.ok(indexSource.includes('handleSandboxStatus('));
  assert.ok(indexSource.includes('handleSandboxReconcile('));
  assert.ok(indexSource.includes('handleSandboxTeardown('));
});

test('task collaboration and interactive loop routes are present', () => {
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/comments$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/replan$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/deliverables$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/agents$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/objective$/)'));
  assert.ok(indexSource.includes('path.match(/^\\/api\\/tasks\\/[\\w-]+\\/collaborators$/)'));
  assert.ok(indexSource.includes('/api/human-tasks'));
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

test('agent force schema exists', () => {
  assert.match(migration007, /CREATE TABLE IF NOT EXISTS task_agents/);
  assert.match(migration007, /CREATE TABLE IF NOT EXISTS task_objective_iterations/);
});

test('orchestrator emits required runtime events', () => {
  assert.match(orchestratorSource, /checkpoint_reached/);
  assert.match(orchestratorSource, /comment_queued/);
  assert.match(orchestratorSource, /replan_applied/);
  assert.match(orchestratorSource, /secrets_missing/);
  assert.match(orchestratorSource, /demo_stage_ready/);
});

test('orchestrator supports expanded action palette', () => {
  assert.match(orchestratorSource, /deep_research/);
  assert.match(orchestratorSource, /web_scrape/);
  assert.match(orchestratorSource, /backend_implementation/);
  assert.match(orchestratorSource, /growth_experiment/);
  assert.match(orchestratorSource, /build_presentation/);
  assert.match(orchestratorSource, /mobile_release/);
});

test('orchestrator includes anthropic circuit breaker protections', () => {
  assert.match(orchestratorSource, /anthropicCircuitState/);
  assert.match(orchestratorSource, /ensureAnthropicCircuitReady/);
  assert.match(orchestratorSource, /recordAnthropicCircuitFailure/);
  assert.match(orchestratorSource, /anthropic_circuit_open/);
  assert.match(orchestratorSource, /half_open/);
});

test('access auth guardrails are enforced in source', () => {
  assert.match(indexSource, /Missing Cloudflare Access JWT assertion/);
  assert.match(indexSource, /Missing Access verification configuration/);
  assert.match(indexSource, /Invalid Cloudflare Access token/);
  assert.match(indexSource, /ACCESS_TEAM_DOMAIN/);
  assert.match(indexSource, /ACCESS_AUDIENCE/);
});

test('CORS and required response headers are configured', () => {
  assert.match(indexSource, /Access-Control-Allow-Origin/);
  assert.match(indexSource, /Access-Control-Allow-Methods/);
  assert.match(indexSource, /Access-Control-Allow-Headers/);
  assert.match(indexSource, /cf-access-jwt-assertion/);
});

test('secret requirement validation exists for provider list', () => {
  assert.match(indexSource, /Unsupported provider in requirements/);
  assert.match(indexSource, /SECRET_PROVIDERS/);
  assert.match(indexSource, /\/api\/secrets\/status/);
  assert.match(indexSource, /\/api\/secrets/);
});
