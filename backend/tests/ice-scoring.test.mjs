import assert from 'node:assert/strict';
import test from 'node:test';

function computeIceScore(impact, confidence, ease) {
  return Math.round((impact * confidence * ease) / 100 * 100) / 100;
}

function rankExperiments(experiments) {
  return [...experiments].sort((a, b) => b.iceScore - a.iceScore);
}

function categorize(experiments) {
  const sorted = rankExperiments(experiments);
  return {
    runThisWeek: sorted.slice(0, 3),
    ready: sorted.slice(3, 7),
    backlog: sorted.slice(7),
  };
}

test('ICE score calculation', () => {
  assert.equal(computeIceScore(8, 7, 9), 5.04);
  assert.equal(computeIceScore(10, 10, 10), 10);
  assert.equal(computeIceScore(1, 1, 1), 0.01);
});

test('experiments ranked by ICE descending', () => {
  const exps = [
    { title: 'A', iceScore: 3.2 },
    { title: 'B', iceScore: 7.1 },
    { title: 'C', iceScore: 5.5 },
  ];
  const ranked = rankExperiments(exps);
  assert.equal(ranked[0].title, 'B');
  assert.equal(ranked[1].title, 'C');
  assert.equal(ranked[2].title, 'A');
});

test('categorize splits into run/ready/backlog', () => {
  const exps = Array.from({ length: 10 }, (_, i) => ({
    title: `Exp ${i}`, iceScore: 10 - i,
  }));
  const cat = categorize(exps);
  assert.equal(cat.runThisWeek.length, 3);
  assert.equal(cat.ready.length, 4);
  assert.equal(cat.backlog.length, 3);
});
