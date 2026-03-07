import type { SlideSpec, PresentationOutline, PresentationResearch, BrandKit } from './types';

export function buildSlideComposerPrompt(
  outline: PresentationOutline,
  research: PresentationResearch[],
  answerMap: Record<string, string>,
  brandKit: BrandKit | null,
  investorVariant: string
): string {
  return `You are an elite slide composer for investor presentations.

PRESENTATION OUTLINE:
${outline.slides.map((s, i) => `Slide ${i + 1}: ${s.slideType} — ${s.objective}`).join('\n')}

NARRATIVE ARC: ${outline.narrativeArc}
INVESTOR VARIANT: ${investorVariant}

RESEARCH CITATIONS:
${research.map(r => `Slide ${r.slideIndex + 1}: ${r.citations.map(c => `"${c.claim}" — ${c.source}`).join('; ')}`).join('\n')}

FOUNDER ANSWERS:
${Object.entries(answerMap).filter(([k]) => !['design_philosophy', 'investor_type'].includes(k)).map(([k, v]) => `${k}: ${String(v).slice(0, 300)}`).join('\n')}

${brandKit ? `BRAND: Primary ${brandKit.primaryColor}, Accent ${brandKit.accentColor}, Font ${brandKit.fontFamily}` : ''}

RULES:
- headline: max 80 chars, one clear claim
- bullets: max 4, max 100 chars each, specific not generic
- Never use "revolutionary", "game-changing", "disruptive"
- Every number must be real (from founder answers) or marked [TK]
- One claim per sentence, active voice only
- speakerNotes: 2-3 sentence talk track for this slide

Respond with JSON array only — one SlideSpec per slide:
[
  {
    "index": 0,
    "slideType": "title",
    "headline": "...",
    "bullets": ["..."],
    "visualSlot": "description of visual/chart",
    "speakerNotes": "...",
    "citations": [{"claim": "...", "source": "...", "url": "..."}],
    "lintStatus": "pass",
    "lintIssues": []
  },
  ...
]`;
}

export function parseSlideComposerResponse(text: string): SlideSpec[] {
  const json = text.match(/\[[\s\S]*\]/)?.[0] ?? '[]';
  const slides = JSON.parse(json) as SlideSpec[];
  return slides.map((s, i) => ({
    ...s,
    index: i,
    bullets: s.bullets ?? [],
    citations: s.citations ?? [],
    lintStatus: s.lintStatus ?? 'pass',
    lintIssues: s.lintIssues ?? [],
  }));
}
