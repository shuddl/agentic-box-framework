import assert from 'node:assert/strict';
import test from 'node:test';

function parseCoherenceResult(rawJson) {
  const parsed = JSON.parse(rawJson);
  assert.ok(Array.isArray(parsed.conflicts), 'conflicts must be array');
  parsed.conflicts.forEach(c => {
    assert.ok(c.slides, 'each conflict needs slides');
    assert.ok(c.issue, 'each conflict needs issue description');
    assert.ok(c.resolution, 'each conflict needs resolution');
  });
  return parsed;
}

test('parses valid coherence result with no conflicts', () => {
  const result = JSON.stringify({ conflicts: [], coherenceScore: 95, overallAssessment: 'Strong narrative' });
  assert.doesNotThrow(() => parseCoherenceResult(result));
});

test('parses conflicts with resolution recommendations', () => {
  const result = JSON.stringify({
    conflicts: [{
      slides: ['Market Size', 'Go To Market'],
      issue: 'Huge TAM but niche wedge — scale contradiction',
      resolution: 'Rewrite GTM to show wedge → platform → network moat sequence'
    }],
    coherenceScore: 62,
  });
  const parsed = parseCoherenceResult(result);
  assert.equal(parsed.conflicts.length, 1);
});
