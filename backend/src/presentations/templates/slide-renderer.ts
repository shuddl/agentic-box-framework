import { SlideSpec, BrandKit, SlideType } from '../types';
import { CODEX, accent } from './codex-tokens';
import { renderTitleSlide } from './slides/title-slide';
import { renderProblemSlide } from './slides/problem-slide';
import { renderSolutionSlide } from './slides/solution-slide';
import { renderWhyNowSlide } from './slides/why-now-slide';
import { renderMarketSlide } from './slides/market-slide';
import { renderTractionSlide } from './slides/traction-slide';
import { renderTeamSlide } from './slides/team-slide';
import { renderAskSlide } from './slides/ask-slide';
import { renderCompetitionSlide } from './slides/competition-slide';
import { renderFinancialsSlide } from './slides/financials-slide';
import { renderProductSlide } from './slides/product-slide';
import { renderBusinessModelSlide } from './slides/business-model-slide';

export interface DeckMeta {
  companyName: string;
  totalSlides: number;
}

type SlideInput = SlideSpec & { layoutVariant?: string; imageUrl?: string };
type SlideRenderer = (slide: SlideInput, brandKit: BrandKit | null, deckMeta: DeckMeta) => string;

const TEMPLATE_MAP: Record<SlideType, SlideRenderer> = {
  title: renderTitleSlide,
  problem: renderProblemSlide,
  solution: renderSolutionSlide,
  why_now: renderWhyNowSlide,
  market: renderMarketSlide,
  traction: renderTractionSlide,
  team: renderTeamSlide,
  ask: renderAskSlide,
  competition: renderCompetitionSlide,
  financials: renderFinancialsSlide,
  product: renderProductSlide,
  business_model: renderBusinessModelSlide,
};

/**
 * Generic fallback renderer for unknown slide types.
 * Uses standard Codex layout with headline + bullet list.
 */
function renderGenericSlide(
  slide: SlideInput,
  brandKit: BrandKit | null,
  _deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);
  return `
    <div class="slide-inner generic-slide" data-speaker-notes="${esc(slide.speakerNotes).replace(/'/g, '&#39;')}">
      <div style="padding:${CODEX.spacing(8)};height:100%;display:flex;flex-direction:column;justify-content:center">
        <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
        <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,3.5vw,48px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(4)} 0">${esc(slide.headline)}</h2>
        ${slide.bullets.map(b => `<p style="font-family:${CODEX.fonts.body};font-size:18px;color:${CODEX.colors.ghost40};margin:0 0 ${CODEX.spacing(2)} 0">${esc(b)}</p>`).join('')}
      </div>
    </div>`;
}

/**
 * Renders a single slide to HTML. Dispatches to the appropriate template
 * based on slideType, falling back to a generic renderer.
 */
export function renderSlide(
  slide: SlideInput,
  brandKit: BrandKit | null,
  deckMeta: DeckMeta,
): string {
  const renderer = TEMPLATE_MAP[slide.slideType] || renderGenericSlide;
  return renderer(slide, brandKit, deckMeta);
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
