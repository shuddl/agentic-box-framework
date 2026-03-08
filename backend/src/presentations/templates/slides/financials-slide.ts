import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Financials Slide — Revenue/costs metrics. Mono font for all numbers.
 * Visual approach: Data-dense, monospace-dominated, subtle grid lines.
 */
export function renderFinancialsSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  _deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);

  return `
    <div class="slide-inner financials-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="padding:${CODEX.spacing(8)};height:100%;display:flex;flex-direction:column;justify-content:center">
        <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
        <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,3.5vw,48px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(5)} 0">${esc(slide.headline)}</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:${CODEX.spacing(3)}">
          ${slide.bullets.map(b => {
            const parts = b.match(/^(.+?):\s*(.+)$/);
            if (parts) {
              // Detect if value looks like a number/currency
              const isNumeric = /[\$%\d]/.test(parts[2]);
              return `
                <div style="background:${CODEX.colors.obsidianSmoke};padding:${CODEX.spacing(4)};border-top:2px solid ${CODEX.colors.void}">
                  <span style="font-family:${CODEX.fonts.mono};font-size:11px;color:${CODEX.colors.ghost40};text-transform:uppercase;letter-spacing:2px">${esc(parts[1])}</span>
                  <p style="font-family:${CODEX.fonts.mono};font-size:${isNumeric ? 'clamp(24px,3vw,36px)' : '16px'};color:${isNumeric ? ac : CODEX.colors.ghost};margin:${CODEX.spacing(1)} 0 0 0;font-weight:${isNumeric ? '700' : '400'}">${esc(parts[2])}</p>
                </div>`;
            }
            return `
              <div style="background:${CODEX.colors.obsidianSmoke};padding:${CODEX.spacing(4)};border-top:2px solid ${CODEX.colors.void}">
                <p style="font-family:${CODEX.fonts.mono};font-size:16px;color:${CODEX.colors.ghost};margin:0">${esc(b)}</p>
              </div>`;
          }).join('')}
        </div>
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
