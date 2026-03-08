import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Problem Slide — Bold problem statement with urgency.
 * Warm Pulse highlights pain words. Optional two-column or full-bleed image.
 * Visual approach: Tension and urgency through contrast and warm accents.
 */
export function renderProblemSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  _deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);
  const twoCol = slide.layoutVariant === 'two-column' && slide.imageUrl;

  if (twoCol) {
    return `
      <div class="slide-inner problem-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
        <div style="display:grid;grid-template-columns:1fr 1fr;height:100%">
          <div style="display:flex;flex-direction:column;justify-content:center;padding:${CODEX.spacing(8)}">
            ${headlineBlock(slide, ac)}
            ${bulletList(slide)}
          </div>
          <div style="background:url('${slide.imageUrl}') center/cover no-repeat"></div>
        </div>
        ${citationFooter(slide)}
      </div>`;
  }

  const bgImage = slide.imageUrl
    ? `background-image:linear-gradient(to right,${CODEX.colors.void} 50%,rgba(10,10,10,0.3)),url('${slide.imageUrl}');background-size:cover;background-position:center;`
    : '';

  return `
    <div class="slide-inner problem-slide" style="${bgImage}" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="display:flex;flex-direction:column;justify-content:center;padding:${CODEX.spacing(8)};max-width:720px;height:100%">
        ${headlineBlock(slide, ac)}
        ${bulletList(slide)}
      </div>
      ${citationFooter(slide)}
    </div>`;
}

function headlineBlock(slide: SlideSpec, ac: string): string {
  return `
    <div style="width:${CODEX.spacing(5)};height:4px;background:${CODEX.colors.warmPulse};margin-bottom:${CODEX.spacing(3)}"></div>
    <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,4vw,56px);color:${CODEX.colors.ghost};line-height:1.1;margin:0 0 ${CODEX.spacing(4)} 0">
      ${esc(slide.headline)}
    </h2>`;
}

function bulletList(slide: SlideSpec): string {
  if (!slide.bullets.length) return '';
  return `<ul style="list-style:none;padding:0;margin:0">
    ${slide.bullets.map(b => `<li style="font-family:${CODEX.fonts.body};font-size:clamp(14px,1.6vw,20px);color:${CODEX.colors.ghost40};padding:${CODEX.spacing(1)} 0;border-left:2px solid ${CODEX.colors.warmPulse};padding-left:${CODEX.spacing(2)};margin-bottom:${CODEX.spacing(1)}">${esc(b)}</li>`).join('')}
  </ul>`;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function escAttr(s: string): string {
  return esc(s).replace(/'/g, '&#39;');
}
function citationFooter(slide: SlideSpec): string {
  if (!slide.citations.length) return '';
  return `<div style="position:absolute;bottom:${CODEX.spacing(2)};left:${CODEX.spacing(4)};right:${CODEX.spacing(4)};font-family:${CODEX.fonts.mono};font-size:10px;color:${CODEX.colors.ghost40};overflow:hidden;white-space:nowrap;text-overflow:ellipsis">
    ${slide.citations.map(c => `${esc(c.claim)} — <a href="${esc(c.url)}" style="color:${CODEX.colors.ghost40}">${esc(c.source)}</a>`).join(' | ')}
  </div>`;
}
