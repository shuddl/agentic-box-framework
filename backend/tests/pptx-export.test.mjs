import assert from 'node:assert/strict';
import test from 'node:test';

function buildPptxSlideData(slideSpec) {
  return {
    title: { text: slideSpec.headline, fontSize: 28, bold: true },
    bullets: slideSpec.bullets.map(b => ({ text: b, fontSize: 18 })),
    notes: slideSpec.speakerNotes,
    footer: slideSpec.citations.map(c => `${c.source}`).join(' | '),
  };
}

test('buildPptxSlideData maps headline to title', () => {
  const data = buildPptxSlideData({
    headline: 'Market Size', bullets: ['$80B TAM'], speakerNotes: 'Talk about market',
    citations: [{ claim: '$80B', source: 'Gartner 2025', url: 'https://...' }],
  });
  assert.equal(data.title.text, 'Market Size');
  assert.equal(data.title.fontSize, 28);
  assert.equal(data.bullets.length, 1);
  assert.match(data.footer, /Gartner/);
  assert.equal(data.notes, 'Talk about market');
});

test('buildPptxSlideData handles empty citations', () => {
  const data = buildPptxSlideData({
    headline: 'Team', bullets: [], speakerNotes: '', citations: [],
  });
  assert.equal(data.footer, '');
});
