import assert from 'node:assert/strict';
import test from 'node:test';

const VALID_SLIDE_TYPES = [
  'title', 'problem', 'solution', 'why_now', 'market',
  'traction', 'team', 'ask', 'competition', 'financials', 'product', 'business_model'
];

function validateSlideSpec(slide) {
  assert.ok(VALID_SLIDE_TYPES.includes(slide.slideType), `Invalid slideType: ${slide.slideType}`);
  assert.ok(typeof slide.headline === 'string' && slide.headline.length <= 80, 'headline max 80 chars');
  assert.ok(Array.isArray(slide.bullets) && slide.bullets.length <= 4, 'max 4 bullets');
  slide.bullets.forEach(b => assert.ok(b.length <= 100, 'bullet max 100 chars'));
  assert.ok(typeof slide.speakerNotes === 'string', 'speakerNotes required');
  assert.ok(Array.isArray(slide.citations), 'citations must be array');
  assert.ok(['pass', 'warn', 'needs_work'].includes(slide.lintStatus), 'invalid lintStatus');
}

test('validates a correct slide spec', () => {
  assert.doesNotThrow(() => validateSlideSpec({
    index: 0, slideType: 'title', headline: 'Acme AI',
    bullets: ['Enterprise procurement copilot'], visualSlot: 'Logo centered',
    speakerNotes: 'Introduce the company', citations: [],
    lintStatus: 'pass', lintIssues: [],
  }));
});

test('rejects headline over 80 chars', () => {
  assert.throws(() => validateSlideSpec({
    index: 0, slideType: 'title', headline: 'A'.repeat(81),
    bullets: [], visualSlot: '', speakerNotes: '', citations: [],
    lintStatus: 'pass', lintIssues: [],
  }));
});

test('rejects more than 4 bullets', () => {
  assert.throws(() => validateSlideSpec({
    index: 0, slideType: 'problem', headline: 'Problem',
    bullets: ['a', 'b', 'c', 'd', 'e'], visualSlot: '', speakerNotes: '',
    citations: [], lintStatus: 'pass', lintIssues: [],
  }));
});

test('rejects invalid slideType', () => {
  assert.throws(() => validateSlideSpec({
    index: 0, slideType: 'foobar', headline: 'X',
    bullets: [], visualSlot: '', speakerNotes: '', citations: [],
    lintStatus: 'pass', lintIssues: [],
  }));
});
