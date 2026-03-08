import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Title Slide — Hero centered. Massive headline in Monument Grotesk 900.
 * Signal Lime accent bar. Optional full-bleed background image.
 * Visual approach: Cinematic dark void with a single bold statement.
 */
export function renderTitleSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);
  const bgImage = slide.imageUrl
    ? `background-image:linear-gradient(to bottom,rgba(10,10,10,0.6),rgba(10,10,10,0.85)),url('${slide.imageUrl}');background-size:cover;background-position:center;`
    : '';

  return `
    <div class="slide-inner title-slide" style="${bgImage}" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;text-align:center;padding:${CODEX.spacing(8)}">
        <div style="width:${CODEX.spacing(8)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(4)}"></div>
        <h1 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(40px,6vw,80px);color:${CODEX.colors.ghost};line-height:1.05;margin:0 0 ${CODEX.spacing(3)} 0;max-width:900px">
          ${esc(slide.headline)}
        </h1>
        ${slide.bullets.length > 0
          ? `<p style="font-family:${CODEX.fonts.body};font-weight:400;font-size:clamp(16px,2vw,24px);color:${CODEX.colors.ghost40};margin:0;max-width:640px">${esc(slide.bullets[0])}</p>`
          : ''}
        <p style="font-family:${CODEX.fonts.mono};font-size:14px;color:${ac};margin-top:${CODEX.spacing(6)};letter-spacing:2px;text-transform:uppercase">
          ${esc(deckMeta.companyName)}
        </p>
      </div>
      ${citationFooter(slide)}
    </div>`;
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
