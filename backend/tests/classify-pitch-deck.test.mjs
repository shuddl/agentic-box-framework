import assert from 'node:assert/strict';
import test from 'node:test';

function detectPitchDeck(instruction) {
  const signals = ['pitch deck', 'investor deck', 'fundraising deck', 'seed deck', 'series a deck', 'investor presentation', 'raise funding', 'raise capital', 'vc deck'];
  const lower = instruction.toLowerCase();
  return signals.some(s => lower.includes(s));
}

test('detects pitch deck from explicit mention', () => {
  assert.equal(detectPitchDeck('Build me a pitch deck for my startup'), true);
  assert.equal(detectPitchDeck('I need an investor deck for Series A'), true);
  assert.equal(detectPitchDeck('Create a fundraising presentation'), false);
});

test('detects pitch deck from fundraising signals', () => {
  assert.equal(detectPitchDeck('Help me raise funding for my SaaS'), true);
  assert.equal(detectPitchDeck('I need to raise capital for my startup'), true);
  assert.equal(detectPitchDeck('Create a vc deck for our seed round'), true);
});

test('does not flag non-deck requests', () => {
  assert.equal(detectPitchDeck('Build a booking app'), false);
  assert.equal(detectPitchDeck('Create a Shopify store'), false);
  assert.equal(detectPitchDeck('Make me a portfolio website'), false);
});
