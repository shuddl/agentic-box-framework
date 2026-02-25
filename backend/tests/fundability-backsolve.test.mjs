import assert from 'node:assert/strict';
import test from 'node:test';

function parseFundabilityScore(raw) {
  const parsed = JSON.parse(raw);
  assert.ok(typeof parsed.currentProbability === 'number');
  assert.ok(typeof parsed.postRewriteProbability === 'number');
  assert.ok(typeof parsed.keyMilestone === 'string');
  return parsed;
}

function parseBacksolveResult(raw) {
  const parsed = JSON.parse(raw);
  assert.ok(typeof parsed.confidenceThreshold === 'number');
  assert.ok(Array.isArray(parsed.requiredTractionOptions));
  assert.ok(parsed.requiredTractionOptions.length >= 2, 'at least 2 paths to threshold');
  return parsed;
}

test('parseFundabilityScore accepts valid result', () => {
  const r = JSON.stringify({ currentProbability: 18, postRewriteProbability: 41, keyMilestone: '$18k MRR', milestoneImpact: 23 });
  assert.doesNotThrow(() => parseFundabilityScore(r));
});

test('parseBacksolveResult accepts valid result with multiple paths', () => {
  const r = JSON.stringify({
    confidenceThreshold: 0.71,
    requiredTractionOptions: ['$18k MRR growing 15%+ MoM', '3 signed enterprise LOIs', 'API integration with Shopify or Salesforce'],
    currentTractionGap: 'Traction not yet sufficient for this raise at this stage'
  });
  assert.doesNotThrow(() => parseBacksolveResult(r));
});
