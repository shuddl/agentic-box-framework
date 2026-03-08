import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Market Slide — TAM/SAM/SOM visualization.
 * Concentric RECTANGLES (not circles per Codex rules). Mono font for numbers.
 * Visual approach: Nested rectangles shrinking inward, data-heavy and precise.
 */
export function renderMarketSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  _deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);
  // Assume bullets follow pattern: "TAM: $X", "SAM: $Y", "SOM: $Z", extra context...
  const tiers = slide.bullets.slice(0, 3);
  const notes = slide.bullets.slice(3);

  const tierColors = [
    CODEX.colors.ghost40,       // TAM - outermost, subtle
    `${ac}66`,                  // SAM - middle, accent at 40%
    ac,                         // SOM - innermost, full accent
  ];

  return `
    <div class="slide-inner market-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="display:grid;grid-template-columns:1fr 1fr;height:100%;align-items:center;padding:${CODEX.spacing(8)}">
        <div>
          <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
          <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,3.5vw,48px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(4)} 0">${esc(slide.headline)}</h2>
          ${tiers.map((t, i) => `
            <div style="display:flex;align-items:center;margin-bottom:${CODEX.spacing(2)}">
              <div style="width:16px;height:16px;background:${tierColors[i] || ac};margin-right:${CODEX.spacing(2)};flex-shrink:0"></div>
              <span style="font-family:${CODEX.fonts.mono};font-size:18px;color:${CODEX.colors.ghost}">${esc(t)}</span>
            </div>`).join('')}
          ${notes.map(n => `<p style="font-family:${CODEX.fonts.body};font-size:14px;color:${CODEX.colors.ghost40};margin:${CODEX.spacing(1)} 0 0 0">${esc(n)}</p>`).join('')}
        </div>
        <div style="display:flex;align-items:center;justify-content:center">
          <div style="position:relative;width:320px;height:320px">
            ${concentricRects(tiers, tierColors)}
          </div>
        </div>
      </div>
      ${citationFooter(slide)}
    </div>`;
}

function concentricRects(tiers: string[], colors: string[]): string {
  const sizes = [100, 66, 36]; // percentage of container
  const labels = ['TAM', 'SAM', 'SOM'];
  return tiers.map((_, i) => {
    const pct = sizes[i] || 30;
    const offset = (100 - pct) / 2;
    return `<div style="position:absolute;top:${offset}%;left:${offset}%;width:${pct}%;height:${pct}%;border:2px solid ${colors[i]};display:flex;align-items:flex-end;justify-content:flex-end;padding:${CODEX.spacing(1)}">
      <span style="font-family:${CODEX.fonts.mono};font-size:11px;color:${colors[i]};letter-spacing:1px">${labels[i]}</span>
    </div>`;
  }).join('');
}

function esc(s: string): string { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function escAttr(s: string): string { return esc(s).replace(/'/g,'&#39;'); }
function citationFooter(slide: SlideSpec): string {
  if (!slide.citations.length) return '';
  return `<div style="position:absolute;bottom:${CODEX.spacing(2)};left:${CODEX.spacing(4)};right:${CODEX.spacing(4)};font-family:${CODEX.fonts.mono};font-size:10px;color:${CODEX.colors.ghost40};overflow:hidden;white-space:nowrap;text-overflow:ellipsis">
    ${slide.citations.map(c => `${esc(c.claim)} — <a href="${esc(c.url)}" style="color:${CODEX.colors.ghost40}">${esc(c.source)}</a>`).join(' | ')}
  </div>`;
}
