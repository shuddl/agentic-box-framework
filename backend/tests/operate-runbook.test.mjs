import assert from 'node:assert/strict';
import test from 'node:test';

function validateRunbook(markdown) {
  const requiredSections = [
    'Environment Overview', 'Deploy Steps', 'Rollback Procedure', 'Service Dependencies'
  ];
  const missing = requiredSections.filter(s => !markdown.includes(s));
  return { valid: missing.length === 0, missing };
}

function validateChecklist(items) {
  assert.ok(Array.isArray(items));
  items.forEach(item => {
    assert.ok(item.phase, 'each item needs a phase');
    assert.ok(item.description, 'each item needs a description');
    assert.ok(['pre_deploy', 'deploy', 'post_deploy'].includes(item.phase));
  });
}

function validateSLOs(slos) {
  slos.forEach(slo => {
    assert.ok(slo.metric, 'SLO needs metric name');
    assert.ok(typeof slo.target === 'number', 'SLO needs numeric target');
    assert.ok(slo.unit, 'SLO needs unit');
  });
}

test('validateRunbook detects missing sections', () => {
  const r = validateRunbook('# Environment Overview\n# Deploy Steps\n');
  assert.equal(r.valid, false);
  assert.ok(r.missing.includes('Rollback Procedure'));
});

test('validateRunbook passes complete runbook', () => {
  const r = validateRunbook(
    '# Environment Overview\n# Deploy Steps\n# Rollback Procedure\n# Service Dependencies\n'
  );
  assert.equal(r.valid, true);
});

test('validateChecklist accepts valid items', () => {
  assert.doesNotThrow(() => validateChecklist([
    { phase: 'pre_deploy', description: 'Check env vars' },
    { phase: 'deploy', description: 'Run build' },
    { phase: 'post_deploy', description: 'Verify health' },
  ]));
});

test('validateSLOs accepts valid SLOs', () => {
  assert.doesNotThrow(() => validateSLOs([
    { metric: 'availability', target: 99.5, unit: '%' },
    { metric: 'p95_latency', target: 500, unit: 'ms' },
    { metric: 'error_rate', target: 0.1, unit: '%' },
  ]));
});
