import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Ask Slide — Large centered ask amount in Signal Lime.
 * Breakdown of fund usage below. High-impact, minimal design.
 * Visual approach: One massive number dominates the screen.
 */
export function renderAskSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);

  return `
    <div class="slide-inner ask-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;text-align:center;padding:${CODEX.spacing(8)}">
        <span style="font-family:${CODEX.fonts.mono};font-size:14px;color:${CODEX.colors.ghost40};text-transform:uppercase;letter-spacing:3px;margin-bottom:${CODEX.spacing(3)}">${esc(deckMeta.companyName)} — The Ask</span>
        <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(48px,8vw,120px);color:${ac};margin:0;line-height:1">${esc(slide.headline)}</h2>
        ${slide.bullets.length > 0 ? `
          <div style="margin-top:${CODEX.spacing(6)};display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:${CODEX.spacing(3)};max-width:800px;width:100%">
            ${slide.bullets.map(b => {
              const parts = b.match(/^(.+?):\s*(.+)$/);
              return `
                <div style="background:${CODEX.colors.obsidianSmoke};padding:${CODEX.spacing(3)};text-align:left">
                  ${parts
                    ? `<span style="font-family:${CODEX.fonts.mono};font-size:12px;color:${CODEX.colors.ghost40};text-transform:uppercase;letter-spacing:1px">${esc(parts[1])}</span>
                       <p style="font-family:${CODEX.fonts.mono};font-size:18px;color:${CODEX.colors.ghost};margin:${CODEX.spacing(1)} 0 0 0;font-weight:700">${esc(parts[2])}</p>`
                    : `<p style="font-family:${CODEX.fonts.body};font-size:16px;color:${CODEX.colors.ghost};margin:0">${esc(b)}</p>`}
                </div>`;
            }).join('')}
          </div>` : ''}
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
