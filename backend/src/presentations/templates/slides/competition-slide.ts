import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Competition Slide — Competitive matrix using CSS grid.
 * Signal Lime checkmarks for "us", ghost40 dashes for competitors.
 * Visual approach: Clean data table, mechanical precision.
 * Assumption: Bullets follow "Feature | Us | Competitor A | Competitor B" pattern,
 *   with first bullet as header row. Falls back to simple list if pattern not matched.
 */
export function renderCompetitionSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  _deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);
  const isMatrix = slide.bullets.length > 1 && slide.bullets[0].includes('|');

  if (isMatrix) {
    const rows = slide.bullets.map(b => b.split('|').map(c => c.trim()));
    const header = rows[0];
    const body = rows.slice(1);
    const cols = header.length;

    return `
      <div class="slide-inner competition-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
        <div style="padding:${CODEX.spacing(8)};height:100%;display:flex;flex-direction:column;justify-content:center">
          <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
          <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,3.5vw,48px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(5)} 0">${esc(slide.headline)}</h2>
          <div style="display:grid;grid-template-columns:2fr ${'1fr '.repeat(cols - 1).trim()};gap:1px;background:${CODEX.colors.obsidianSmoke}">
            ${header.map((h, i) => `<div style="background:${CODEX.colors.void};padding:${CODEX.spacing(2)};font-family:${CODEX.fonts.mono};font-size:12px;color:${i === 1 ? ac : CODEX.colors.ghost40};text-transform:uppercase;letter-spacing:1px">${esc(h)}</div>`).join('')}
            ${body.map(row => row.map((cell, i) => {
              const isCheck = cell.toLowerCase() === 'yes' || cell === '1' || cell === 'true';
              const isX = cell.toLowerCase() === 'no' || cell === '0' || cell === 'false';
              let content = esc(cell);
              if (i > 0 && isCheck) content = `<span style="color:${ac};font-size:20px">&#10003;</span>`;
              else if (i > 0 && isX) content = `<span style="color:${CODEX.colors.ghost40}">&#8212;</span>`;
              return `<div style="background:${CODEX.colors.void};padding:${CODEX.spacing(2)};font-family:${i === 0 ? CODEX.fonts.body : CODEX.fonts.mono};font-size:14px;color:${CODEX.colors.ghost};display:flex;align-items:center">${content}</div>`;
            }).join('')).join('')}
          </div>
        </div>
        ${citationFooter(slide)}
      </div>`;
  }

  // Fallback: simple list
  return `
    <div class="slide-inner competition-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="padding:${CODEX.spacing(8)};height:100%;display:flex;flex-direction:column;justify-content:center">
        <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
        <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,3.5vw,48px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(4)} 0">${esc(slide.headline)}</h2>
        ${slide.bullets.map(b => `<p style="font-family:${CODEX.fonts.body};font-size:18px;color:${CODEX.colors.ghost40};margin:0 0 ${CODEX.spacing(2)} 0;padding-left:${CODEX.spacing(2)};border-left:2px solid ${ac}">${esc(b)}</p>`).join('')}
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
