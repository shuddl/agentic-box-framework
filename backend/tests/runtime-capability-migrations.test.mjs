import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const migration011 = readFileSync(new URL('../migrations/011_agent_runtime_isolation.sql', import.meta.url), 'utf8');
const migration012 = readFileSync(new URL('../migrations/012_capability_graph_and_evaluators.sql', import.meta.url), 'utf8');

test('runtime isolation schema exists', () => {
  assert.match(migration011, /CREATE TABLE IF NOT EXISTS agent_runtime_instances/);
  assert.match(migration011, /CREATE TABLE IF NOT EXISTS agent_runtime_policies/);
  assert.match(migration011, /CREATE TABLE IF NOT EXISTS runtime_policy_audit_events/);
});

test('capability graph evaluator schema exists', () => {
  assert.match(migration012, /CREATE TABLE IF NOT EXISTS capability_graph_runs/);
  assert.match(migration012, /CREATE TABLE IF NOT EXISTS capability_graph_nodes/);
  assert.match(migration012, /CREATE TABLE IF NOT EXISTS artifact_evaluations/);
  assert.match(migration012, /CREATE TABLE IF NOT EXISTS artifact_provenance/);
});
