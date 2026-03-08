import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Team Slide — Grid of team member cards on obsidian smoke backgrounds.
 * Visual approach: Clean card grid, each member in their own dark cell.
 * Assumption: Bullets follow "Name — Role" or "Name: Role" pattern.
 */
export function renderTeamSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  _deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);

  return `
    <div class="slide-inner team-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="padding:${CODEX.spacing(8)};height:100%;display:flex;flex-direction:column;justify-content:center">
        <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
        <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,3.5vw,48px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(5)} 0">${esc(slide.headline)}</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:${CODEX.spacing(3)}">
          ${slide.bullets.map(b => {
            const match = b.match(/^(.+?)(?:\s*[—\-:]\s*)(.+)$/);
            const name = match ? match[1] : b;
            const role = match ? match[2] : '';
            return `
              <div style="background:${CODEX.colors.obsidianSmoke};padding:${CODEX.spacing(4)};border-radius:0">
                <div style="width:${CODEX.spacing(6)};height:${CODEX.spacing(6)};background:${CODEX.colors.void};margin-bottom:${CODEX.spacing(2)};display:flex;align-items:center;justify-content:center">
                  <span style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:20px;color:${ac}">${esc(name.charAt(0).toUpperCase())}</span>
                </div>
                <p style="font-family:${CODEX.fonts.headline};font-weight:700;font-size:16px;color:${CODEX.colors.ghost};margin:0">${esc(name)}</p>
                ${role ? `<p style="font-family:${CODEX.fonts.mono};font-size:12px;color:${CODEX.colors.ghost40};margin:${CODEX.spacing(1)} 0 0 0;text-transform:uppercase;letter-spacing:1px">${esc(role)}</p>` : ''}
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
