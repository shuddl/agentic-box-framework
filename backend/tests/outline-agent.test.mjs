import assert from 'node:assert/strict';
import test from 'node:test';

function parseOutline(rawJson) {
  const parsed = JSON.parse(rawJson);
  assert.ok(Array.isArray(parsed.slides), 'slides must be array');
  assert.ok(parsed.slides.length >= 8 && parsed.slides.length <= 14, 'expect 8-14 slides');
  parsed.slides.forEach(s => {
    assert.ok(s.slideType, 'each slide needs slideType');
    assert.ok(s.objective, 'each slide needs objective');
  });
  assert.ok(typeof parsed.narrativeArc === 'string', 'narrativeArc required');
  return parsed;
}

test('parses valid outline with 10 slides', () => {
  const outline = JSON.stringify({
    slides: Array.from({ length: 10 }, (_, i) => ({
      slideType: ['title', 'problem', 'solution', 'why_now', 'market', 'product', 'traction', 'team', 'business_model', 'ask'][i],
      objective: `Objective for slide ${i + 1}`,
    })),
    narrativeArc: 'Problem → Solution → Why Now → Proof → Ask',
    investorVariant: 'seed',
  });
  assert.doesNotThrow(() => parseOutline(outline));
});

test('rejects outline with too few slides', () => {
  const outline = JSON.stringify({ slides: [{ slideType: 'title', objective: 'test' }], narrativeArc: 'short' });
  assert.throws(() => parseOutline(outline));
});
