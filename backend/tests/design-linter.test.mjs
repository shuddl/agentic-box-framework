import assert from 'node:assert/strict';
import test from 'node:test';

// Evaluator 1: readability_density
function checkReadabilityDensity(slide) {
  const issues = [];
  if (slide.bullets.length > 4) issues.push(`Too many bullets: ${slide.bullets.length}/4 max`);
  if (slide.headline.length > 80) issues.push(`Headline too long: ${slide.headline.length}/80 chars`);
  slide.bullets.forEach((b, i) => {
    if (b.length > 100) issues.push(`Bullet ${i + 1} too long: ${b.length}/100 chars`);
  });
  return { evaluator: 'readability_density', pass: issues.length === 0, issues, autoFixable: true };
}

// Evaluator 2: narrative_coverage
function checkNarrativeCoverage(allSlideTypes, requiredTypes) {
  const missing = requiredTypes.filter(t => !allSlideTypes.includes(t));
  return {
    evaluator: 'narrative_coverage',
    pass: missing.length === 0,
    issues: missing.map(t => `Missing required section: ${t}`),
    autoFixable: false,
  };
}

// Evaluator 3: citation_coverage
function checkCitationCoverage(slide) {
  const numberPattern = /\$[\d,.]+[BMK]?|\d+%|\d+x/g;
  const claims = [...(slide.headline.match(numberPattern) ?? []), ...slide.bullets.flatMap(b => b.match(numberPattern) ?? [])];
  const uncited = claims.filter(c => !slide.citations.some(cit => cit.claim.includes(c)));
  return {
    evaluator: 'citation_coverage',
    pass: uncited.length === 0,
    issues: uncited.map(c => `Uncited factual claim: ${c}`),
    autoFixable: false,
  };
}

// Evaluator 4: investor_scan_score
function checkInvestorScanScore(slide) {
  const totalChars = slide.headline.length + slide.bullets.reduce((s, b) => s + b.length, 0);
  const readTimeSeconds = totalChars / 4.2;
  const score = Math.max(0, Math.min(100, Math.round(100 - (readTimeSeconds - 16) * 5)));
  return {
    evaluator: 'investor_scan_score',
    score,
    pass: score >= 60,
    issues: score < 60 ? [`Slide too dense for 16s scan time (score: ${score}/100). Reduce text.`] : [],
    autoFixable: false,
  };
}

test('readability_density passes clean slide', () => {
  const r = checkReadabilityDensity({ headline: 'Short', bullets: ['One', 'Two'], citations: [] });
  assert.equal(r.pass, true);
});

test('readability_density fails on 5 bullets', () => {
  const r = checkReadabilityDensity({ headline: 'OK', bullets: ['a', 'b', 'c', 'd', 'e'], citations: [] });
  assert.equal(r.pass, false);
  assert.match(r.issues[0], /Too many bullets/);
});

test('narrative_coverage detects missing section', () => {
  const r = checkNarrativeCoverage(['title', 'problem', 'solution'], ['title', 'problem', 'solution', 'market', 'ask']);
  assert.equal(r.pass, false);
  assert.equal(r.issues.length, 2);
});

test('citation_coverage flags uncited $80B claim', () => {
  const r = checkCitationCoverage({
    headline: 'An $80B market opportunity',
    bullets: ['Growing 45% YoY'],
    citations: [],
  });
  assert.equal(r.pass, false);
  assert.ok(r.issues.some(i => i.includes('$80B')));
});

test('investor_scan_score passes short slide', () => {
  const r = checkInvestorScanScore({ headline: 'Title', bullets: ['One point'] });
  assert.equal(r.pass, true);
  assert.ok(r.score >= 60);
});

test('investor_scan_score fails dense slide', () => {
  const r = checkInvestorScanScore({
    headline: 'A very long headline that describes many things in excessive detail about the company',
    bullets: Array.from({ length: 4 }, () => 'This is a very long bullet point that contains lots of information and data about the company strategy'),
  });
  assert.equal(r.pass, false);
});
