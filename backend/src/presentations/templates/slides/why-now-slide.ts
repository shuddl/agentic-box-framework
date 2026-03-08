import { SlideSpec, BrandKit } from '../../types';
import { CODEX, accent } from '../codex-tokens';
import { DeckMeta } from '../slide-renderer';

/**
 * Why Now Slide — Timeline or stat highlight.
 * Signal Lime for the "now" moment. Horizontal timeline with milestones.
 * Visual approach: Dramatic before/after contrast with a glowing "now" marker.
 */
export function renderWhyNowSlide(
  slide: SlideSpec & { layoutVariant?: string; imageUrl?: string },
  brandKit: BrandKit | null,
  _deckMeta: DeckMeta,
): string {
  const ac = accent(brandKit);
  const isTimeline = slide.bullets.length >= 3;

  return `
    <div class="slide-inner why-now-slide" data-speaker-notes="${escAttr(slide.speakerNotes)}">
      <div style="padding:${CODEX.spacing(8)};height:100%;display:flex;flex-direction:column;justify-content:center">
        <div style="width:${CODEX.spacing(5)};height:4px;background:${ac};margin-bottom:${CODEX.spacing(3)}"></div>
        <h2 style="font-family:${CODEX.fonts.headline};font-weight:900;font-size:clamp(28px,4vw,56px);color:${CODEX.colors.ghost};margin:0 0 ${CODEX.spacing(5)} 0">${esc(slide.headline)}</h2>
        ${isTimeline ? timelineLayout(slide, ac) : statLayout(slide, ac)}
      </div>
      ${citationFooter(slide)}
    </div>`;
}

function timelineLayout(slide: SlideSpec, ac: string): string {
  const last = slide.bullets.length - 1;
  return `
    <div style="position:relative;padding-left:${CODEX.spacing(5)}">
      <div style="position:absolute;left:14px;top:0;bottom:0;width:2px;background:${CODEX.colors.obsidianSmoke}"></div>
      ${slide.bullets.map((b, i) => {
        const isNow = i === last;
        const dotColor = isNow ? ac : CODEX.colors.ghost40;
        const textColor = isNow ? CODEX.colors.ghost : CODEX.colors.ghost40;
        return `
          <div style="position:relative;margin-bottom:${CODEX.spacing(3)}">
            <div style="position:absolute;left:-${CODEX.spacing(5)};top:6px;width:12px;height:12px;background:${dotColor};${isNow ? `box-shadow:0 0 12px ${ac}` : ''}"></div>
            <p style="font-family:${CODEX.fonts.body};font-size:18px;color:${textColor};margin:0;${isNow ? 'font-weight:700' : ''}">${esc(b)}</p>
          </div>`;
      }).join('')}
    </div>`;
}

function statLayout(slide: SlideSpec, ac: string): string {
  return `
    <div style="display:flex;gap:${CODEX.spacing(6)};flex-wrap:wrap">
      ${slide.bullets.map(b => `
        <div style="flex:1;min-width:200px">
          <p style="font-family:${CODEX.fonts.body};font-size:20px;color:${CODEX.colors.ghost};margin:0;border-left:3px solid ${ac};padding-left:${CODEX.spacing(2)}">${esc(b)}</p>
        </div>`).join('')}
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
