import type { PresentationOutline } from './types';

const OUTLINE_PROMPT = (answerMap: Record<string, string>, investorVariant: string) => `You are a presentation architect. Given the founder's answers, create a presentation outline.

FOUNDER ANSWERS:
${Object.entries(answerMap).filter(([k]) => !['design_philosophy', 'investor_type'].includes(k)).map(([k, v]) => `${k.toUpperCase()}: ${String(v).slice(0, 500)}`).join('\n')}

INVESTOR VARIANT: ${investorVariant}

Create a presentation outline with 10-12 slides. Each slide has a slideType and a one-sentence objective describing what the slide must convey.

Valid slideTypes: title, problem, solution, why_now, market, product, traction, team, business_model, ask, competition, financials

Respond with JSON only:
{
  "slides": [{"slideType": "title", "objective": "..."}, ...],
  "narrativeArc": "one sentence describing the story flow",
  "investorVariant": "${investorVariant}"
}`;

export function buildOutlinePrompt(answerMap: Record<string, string>, investorVariant: string): string {
  return OUTLINE_PROMPT(answerMap, investorVariant);
}

export function parseOutlineResponse(text: string): PresentationOutline {
  const json = text.match(/\{[\s\S]*\}/)?.[0] ?? '{}';
  const parsed = JSON.parse(json);
  if (!Array.isArray(parsed.slides) || parsed.slides.length < 8) {
    throw new Error('Invalid outline: expected at least 8 slides');
  }
  return parsed as PresentationOutline;
}
