import type { SlideSpec } from './types';

export interface LintResult {
  evaluator: string;
  pass: boolean;
  issues: string[];
  autoFixable: boolean;
  score?: number;
}

export function lintReadabilityDensity(slide: SlideSpec): LintResult {
  const issues: string[] = [];
  if (slide.bullets.length > 4) issues.push(`Too many bullets: ${slide.bullets.length}/4 max`);
  if (slide.headline.length > 80) issues.push(`Headline too long: ${slide.headline.length}/80 chars`);
  slide.bullets.forEach((b, i) => {
    if (b.length > 100) issues.push(`Bullet ${i + 1} too long: ${b.length}/100 chars`);
  });
  return { evaluator: 'readability_density', pass: issues.length === 0, issues, autoFixable: true };
}

export function lintNarrativeCoverage(allSlideTypes: string[]): LintResult {
  const required = ['title', 'problem', 'solution', 'market', 'traction', 'team', 'ask'];
  const missing = required.filter(t => !allSlideTypes.includes(t));
  return {
    evaluator: 'narrative_coverage',
    pass: missing.length === 0,
    issues: missing.map(t => `Missing required section: ${t}`),
    autoFixable: false,
  };
}

export function lintCitationCoverage(slide: SlideSpec): LintResult {
  const numberPattern = /\$[\d,.]+[BMK]?|\d+%|\d+x/g;
  const allText = `${slide.headline} ${slide.bullets.join(' ')}`;
  const claims = allText.match(numberPattern) ?? [];
  const uncited = claims.filter(c => !slide.citations.some(cit => cit.claim.includes(c)));
  return {
    evaluator: 'citation_coverage',
    pass: uncited.length === 0,
    issues: uncited.map(c => `Uncited factual claim: ${c}`),
    autoFixable: false,
  };
}

export function lintInvestorScanScore(slide: SlideSpec): LintResult {
  const totalChars = slide.headline.length + slide.bullets.reduce((s, b) => s + b.length, 0);
  const readTimeSeconds = totalChars / 4.2;
  const score = Math.max(0, Math.min(100, Math.round(100 - (readTimeSeconds - 16) * 5)));
  return {
    evaluator: 'investor_scan_score',
    score,
    pass: score >= 60,
    issues: score < 60 ? [`Slide too dense for 16s scan time (score: ${score}/100)`] : [],
    autoFixable: false,
  };
}

export function autoFixReadability(slide: SlideSpec): SlideSpec {
  const fixed = { ...slide, bullets: [...slide.bullets], lintIssues: [...slide.lintIssues] };
  if (fixed.headline.length > 80) {
    fixed.headline = fixed.headline.slice(0, 77) + '...';
    fixed.lintIssues.push('Headline auto-truncated to 80 chars');
  }
  if (fixed.bullets.length > 4) {
    fixed.lintIssues.push(`Removed ${fixed.bullets.length - 4} excess bullet(s)`);
    fixed.bullets = fixed.bullets.slice(0, 4);
  }
  fixed.bullets = fixed.bullets.map((b, i) => {
    if (b.length > 100) {
      fixed.lintIssues.push(`Bullet ${i + 1} auto-truncated to 100 chars`);
      return b.slice(0, 97) + '...';
    }
    return b;
  });
  return fixed;
}

export function runAllLinters(slides: SlideSpec[]): {
  perSlide: Array<{ slideIndex: number; results: LintResult[] }>;
  narrativeCoverage: LintResult;
  fixesApplied: string[];
  requiresInput: boolean;
} {
  const fixesApplied: string[] = [];
  let requiresInput = false;

  const narrativeCoverage = lintNarrativeCoverage(slides.map(s => s.slideType));
  if (!narrativeCoverage.pass) requiresInput = true;

  const perSlide = slides.map((slide, i) => {
    const readability = lintReadabilityDensity(slide);
    const citation = lintCitationCoverage(slide);
    const scanScore = lintInvestorScanScore(slide);

    if (!readability.pass) {
      const fixed = autoFixReadability(slide);
      slides[i] = fixed;
      fixesApplied.push(...fixed.lintIssues.filter(issue => issue.includes('auto-')));
    }

    if (!citation.pass) requiresInput = true;

    return { slideIndex: i, results: [readability, citation, scanScore] };
  });

  return { perSlide, narrativeCoverage, fixesApplied, requiresInput };
}
