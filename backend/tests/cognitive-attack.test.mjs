import assert from 'node:assert/strict';
import test from 'node:test';

const INVESTOR_PROFILES = {
  seed: {
    label: 'Seed investor (YC-style)',
    priorBeliefs: 'Teams matter more than traction at this stage. Story and vision are signals.',
    riskBias: 'Accepts high execution risk. Fears founder mismatch and market size issues.',
    dominantFears: ['founder-market fit', 'market too small', 'feature not product'],
  },
  series_a: {
    label: 'Series A investor',
    priorBeliefs: 'Need to see repeatable growth engine. CAC/LTV must be visible.',
    riskBias: 'Low tolerance for execution risk. Fears premature scaling.',
    dominantFears: ['unit economics unclear', 'GTM not proven', 'churn not measured'],
  },
  strategic: {
    label: 'Strategic / Corp Dev',
    priorBeliefs: 'Need to see integration path and strategic fit. Financial upside secondary.',
    riskBias: 'Fears integration complexity and IP overlap.',
    dominantFears: ['integration cost', 'IP conflict', 'channel conflict with existing products'],
  },
};

test('investor profiles include all required types', () => {
  ['seed', 'series_a', 'strategic'].forEach(type => {
    assert.ok(INVESTOR_PROFILES[type], `Missing profile: ${type}`);
    assert.ok(INVESTOR_PROFILES[type].dominantFears.length > 0);
  });
});

function parseReportCard(rawJson) {
  const parsed = JSON.parse(rawJson);
  assert.ok(Array.isArray(parsed.slideRatings), 'slideRatings required');
  assert.ok(typeof parsed.dominantObjection === 'string', 'dominantObjection required');
  assert.ok(typeof parsed.overallCredibility === 'number', 'overallCredibility required');
  return parsed;
}

test('parses valid report card', () => {
  const card = JSON.stringify({
    slideRatings: [{ slide: 'Moat', credibility: 45, issue: 'Vague', recommendation: 'Add switching cost specifics' }],
    dominantObjection: 'Distribution fragility',
    overallCredibility: 52,
    raiseSuccessProbability: 22,
  });
  assert.doesNotThrow(() => parseReportCard(card));
});
