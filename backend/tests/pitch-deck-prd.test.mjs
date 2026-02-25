import assert from 'node:assert/strict';
import test from 'node:test';

function parsePitchDeckPrd(rawJson) {
  const parsed = JSON.parse(rawJson);
  assert.ok(parsed.productName, 'productName required');
  assert.ok(Array.isArray(parsed.pages), 'pages must be array');
  assert.ok(Array.isArray(parsed.phaseGates), 'phaseGates must be array');
  assert.ok(Array.isArray(parsed.variants), 'variants must be array');
  assert.equal(parsed.variants.length, 3, 'must have exactly 3 investor variants');
  parsed.variants.forEach(v => {
    assert.ok(v.investorType, 'each variant needs investorType');
    assert.ok(v.narrativeEmphasis, 'each variant needs narrativeEmphasis');
    assert.ok(v.slideOrder, 'each variant needs slideOrder');
  });
  return parsed;
}

const validPrd = JSON.stringify({
  productName: 'Acme AI',
  oneLiner: 'The AI copilot for enterprise procurement',
  designPhilosophy: 'editorial_precision',
  pages: [{ name: 'Pitch Deck', route: '/deck', sections: ['title', 'problem'] }],
  phaseGates: [{ phase: 1, name: 'Narrative & Layout', acceptanceCriteria: ['All 12 slides present'] }],
  estimatedTokens: 80000,
  priceCents: 9600,
  variants: [
    { investorType: 'seed', narrativeEmphasis: 'team-forward', slideOrder: ['title', 'team', 'problem'] },
    { investorType: 'series_a', narrativeEmphasis: 'metrics-forward', slideOrder: ['title', 'traction', 'problem'] },
    { investorType: 'strategic', narrativeEmphasis: 'synergy', slideOrder: ['title', 'problem', 'roadmap'] },
  ],
});

test('parses valid pitch deck PRD with 3 variants', () => {
  assert.doesNotThrow(() => parsePitchDeckPrd(validPrd));
});

test('rejects PRD missing variants', () => {
  const invalid = JSON.stringify({ productName: 'X', pages: [], phaseGates: [] });
  assert.throws(() => parsePitchDeckPrd(invalid));
});
