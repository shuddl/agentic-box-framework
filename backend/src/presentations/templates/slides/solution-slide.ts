import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Solution Slide — Feature showcase.
 * Grid layout for multiple features or narrative with screenshot.
 * Visual approach: Clean grid cards on obsidian smoke, lime accents.
 */
export function renderSolutionSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  _deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);
  const useGrid = slide.bullets.length >= 3 && !slide.imageUrl;

  if (useGrid) {
    return `
      <div class="slide-inner solution-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
        <div style="padding:${CODEX.spacing(8)};height:100%;display:flex;flex-direction:column;justify-content:center">
          <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
          <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,3.5vw,48px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(5)} 0">${esc(slide.headline)}</h2>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:${CODEX.spacing(3)}">
            ${slide.bullets.map((b, i) => `
              <div style="background:${CODEX.colors.obsidianSmoke};padding:${CODEX.spacing(4)};border-radius:0">
                <span style="font-family:${CODEX.fonts.mono};font-size:12px;color:${ac};letter-spacing:2px">0${i + 1}</span>
                <p style="font-family:${CODEX.fonts.body};font-size:16px;color:${CODEX.colors.ghost};margin:${CODEX.spacing(1)} 0 0 0">${esc(b)}</p>
              </div>`).join('')}
          </div>
        </div>
        ${citationFooter(slide)}
      </div>`;
  }

  // Narrative + screenshot layout
  return `
    <div class="slide-inner solution-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="display:grid;grid-template-columns:${slide.imageUrl ? '1fr 1fr' : '1fr'};height:100%;align-items:center">
        <div style="padding:${CODEX.spacing(8)}">
          <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
          <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,3.5vw,48px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(4)} 0">${esc(slide.headline)}</h2>
          ${slide.bullets.map(b => `<p style="font-family:${CODEX.fonts.body};font-size:18px;color:${CODEX.colors.ghost40};margin:0 0 ${CODEX.spacing(2)} 0">${esc(b)}</p>`).join('')}
        </div>
        ${slide.imageUrl ? `<div style="padding:${CODEX.spacing(4)}"><img src="${slide.imageUrl}" style="width:100%;display:block;border-radius:0;border:1px solid ${CODEX.colors.obsidianSmoke}" alt="${escAttr(slide.headline)}"></div>` : ''}
      </div>
      ${citationFooter(slide)}
    </div>`;
}

function esc(s: string): string { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function escAttr(s: string): string { return esc(s).replace(/'/g,'&#39;'); }
function citationFooter(slide: SlideSpec): string {
  if (!slide.citations.length) return '';
  return `<div style="position:absolute;bottom:${CODEX.spacing(2)};left:${CODEX.spacing(4)};right:${CODEX.spacing(4)};font-family:${CODEX.fonts.mono};font-size:10px;color:${CODEX.colors.ghost40};overflow:hidden;white-space:nowrap;text-overflow:ellipsis">
    ${slide.citations.map(c => `${esc(c.claim)} — <a href="${esc(c.url)}" style="color:${CODEX.colors.ghost40}">${esc(c.source)}</a>`).join(' | ')}
  </div>`;
}
