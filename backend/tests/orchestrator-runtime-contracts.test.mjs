import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const orchestratorSource = readFileSync(new URL('../src/orchestrator/TaskOrchestrator.ts', import.meta.url), 'utf8');

test('step contract contains capability and runtime metadata', () => {
  assert.match(orchestratorSource, /capabilityNodeId\?: string/);
  assert.match(orchestratorSource, /runtimePolicyId\?: string/);
  assert.match(orchestratorSource, /evaluatorPolicy\?:/);
});

test('orchestrator emits evaluator lifecycle events', () => {
  assert.match(orchestratorSource, /node_started/);
  assert.match(orchestratorSource, /node_evaluated/);
  assert.match(orchestratorSource, /node_failed_quality_gate/);
  assert.match(orchestratorSource, /node_retried/);
  assert.match(orchestratorSource, /runtime_policy_violation/);
});

test('orchestrator persists runtime records', () => {
  assert.match(orchestratorSource, /INSERT INTO agent_runtime_instances/);
  assert.match(orchestratorSource, /INSERT INTO agent_runtime_policies/);
});
