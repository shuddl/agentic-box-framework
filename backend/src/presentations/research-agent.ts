import type { PresentationResearch } from './types';

const RESEARCH_PROMPT = (slideType: string, headline: string, bullets: string[]) =>
  `You are a research analyst for a presentation. For this slide, find credible citations for every factual claim.

SLIDE TYPE: ${slideType}
HEADLINE: ${headline}
BULLETS:
${bullets.map((b, i) => `${i + 1}. ${b}`).join('\n')}

For each claim that states a number, statistic, market size, or factual assertion, provide a citation.

Respond with JSON only:
{
  "citations": [{"claim": "the specific claim text", "source": "Source Name (Year)", "url": "https://..."}],
  "factChecks": [{"claim": "...", "verified": true/false, "note": "..."}]
}`;

export function buildResearchPrompt(slideType: string, headline: string, bullets: string[]): string {
  return RESEARCH_PROMPT(slideType, headline, bullets);
}

export function parseResearchResponse(text: string, slideIndex: number): PresentationResearch {
  const json = text.match(/\{[\s\S]*\}/)?.[0] ?? '{}';
  const parsed = JSON.parse(json);
  return {
    slideIndex,
    citations: Array.isArray(parsed.citations) ? parsed.citations : [],
    factChecks: Array.isArray(parsed.factChecks) ? parsed.factChecks : [],
  };
}
