/**
 * Pure formatting helpers for PRD summaries and presentation system prompts.
 * Extracted from TaskOrchestrator to reduce file size.
 */

import type { DesignPhilosophy } from './classification';

export interface PrdPage {
  name: string;
  route: string;
  purpose: string;
  sections: Array<{
    name: string;
    description: string;
  }>;
  priority: 'must_have' | 'nice_to_have';
}

export interface PhaseGate {
  phase: number;
  name: string;
  description: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  checkpoint: boolean;
  skipIf?: string;
}

export interface CanonicalPrd {
  version: '1.0';
  productName: string;
  oneLiner: string;
  pages: PrdPage[];
  designPhilosophy: DesignPhilosophy;
  designTokens: Record<string, string>;
  fontImports: string;
  hasDataLayer: boolean;
  hasAuth: boolean;
  phaseGates: PhaseGate[];
  estimatedTokens: number;
  priceCents: number;
  outOfScope: string[];
  successDefinition: string;
}

export interface PresentationVariant {
  investorType: string;
  label: string;
  narrativeEmphasis: string;
  slideOrder: string[];
  callToAction: string;
}

/**
 * Formats a PRD into a short markdown summary for display.
 */
export function formatPrdSummary(prd: CanonicalPrd): string {
  const pages = prd.pages.map((p) => `${p.name} (${p.route})`).join(', ');
  const price = (prd.priceCents / 100).toFixed(2);
  return `**${prd.productName}** — ${prd.oneLiner}\n\nPages: ${pages}\nDesign: ${prd.designPhilosophy.replace(/_/g, ' ')}\nEstimated cost: $${price}`;
}

/**
 * Builds the system prompt for generating a presentation deck via Claude.
 */
export function buildPresentationSystemPrompt(
  prd: CanonicalPrd & { variants?: PresentationVariant[] },
  selectedVariant: string,
): string {
  const variant = prd.variants?.find(v => v.investorType === selectedVariant) ?? prd.variants?.[0];
  const tokens = prd.designTokens ?? {};

  return `You are an elite presentation engineer. Generate a complete presentation as three files.

COMPANY: ${prd.productName}
ONE-LINER: ${prd.oneLiner}
DESIGN PHILOSOPHY: ${prd.designPhilosophy}
INVESTOR TYPE: ${variant?.label ?? 'Seed'}
NARRATIVE EMPHASIS: ${variant?.narrativeEmphasis ?? ''}
SLIDE ORDER: ${variant?.slideOrder?.join(' → ') ?? ''}

CSS DESIGN TOKENS:
${Object.entries(tokens).map(([k, v]) => `${k}: ${v}`).join('\n')}

RULES:
1. index.html: Full 10-slide deck. Each slide is a <section class="slide"> filling 100vw/100vh. Arrow keys + spacebar navigate. Slide counter bottom-right.
2. styles.css: Apply the design tokens. Slides use the exact colors, fonts, and spacing defined. No fallback to Tailwind.
3. app.js: Keyboard navigation, touch swipe, presenter mode (P key shows speaker notes), slide counter.

CRITICAL OUTPUT FORMAT:
Output exactly this structure — no markdown, no explanation:
===FILE:index.html===
[complete html]
===FILE:styles.css===
[complete css]
===FILE:app.js===
[complete js]

ANTI-FILLER RULES:
- Every number must be real (from founder answers) or clearly marked as "[TK]"
- No "revolutionary", "game-changing", "disruptive"
- One claim per sentence
- Active voice only

CALL TO ACTION (Ask slide): "${variant?.callToAction ?? ''}"`;
}
