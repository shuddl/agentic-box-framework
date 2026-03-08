import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Traction Slide — Metrics grid with large Signal Lime numbers.
 * Visual approach: Dashboard-style metric cards, data dominates.
 */
export function renderTractionSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  _deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);

  return `
    <div class="slide-inner traction-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="padding:${CODEX.spacing(8)};height:100%;display:flex;flex-direction:column;justify-content:center">
        <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
        <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,3.5vw,48px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(5)} 0">${esc(slide.headline)}</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:${CODEX.spacing(3)}">
          ${slide.bullets.map(b => {
            // Try to parse "Label: Value" pattern for metric cards
            const parts = b.match(/^(.+?):\s*(.+)$/);
            if (parts) {
              return `
                <div style="background:${CODEX.colors.obsidianSmoke};padding:${CODEX.spacing(4)};border-radius:0;border-left:3px solid ${ac}">
                  <span style="font-family:${CODEX.fonts.mono};font-size:12px;color:${CODEX.colors.ghost40};text-transform:uppercase;letter-spacing:2px">${esc(parts[1])}</span>
                  <p style="font-family:${CODEX.fonts.mono};font-size:clamp(24px,3vw,40px);font-weight:700;color:${ac};margin:${CODEX.spacing(1)} 0 0 0">${esc(parts[2])}</p>
                </div>`;
            }
            return `
              <div style="background:${CODEX.colors.obsidianSmoke};padding:${CODEX.spacing(4)};border-radius:0;border-left:3px solid ${ac}">
                <p style="font-family:${CODEX.fonts.body};font-size:18px;color:${CODEX.colors.ghost};margin:0">${esc(b)}</p>
              </div>`;
          }).join('')}
        </div>
        ${slide.visualSlot ? `<div style="margin-top:${CODEX.spacing(4)};font-family:${CODEX.fonts.mono};font-size:12px;color:${CODEX.colors.ghost40}">${esc(slide.visualSlot)}</div>` : ''}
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
