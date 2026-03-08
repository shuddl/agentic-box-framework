import { SlideSpec, BrandKit } from '../types';
import { CODEX } from './codex-tokens';
import { renderSlide, DeckMeta } from './slide-renderer';
import { NAVIGATOR_JS } from './navigator';

type SlideInput = SlideSpec & { layoutVariant?: string; imageUrl?: string };

/**
 * Assembles a complete, self-contained HTML deck from SlideSpec[].
 * Output is a single index.html with embedded CSS, JS, and all slide content.
 * No external dependencies except a Google Fonts import (with system-ui fallback).
 */
export function assembleDeck(
  slides: SlideInput[],
  brandKit: BrandKit | null,
  deckMeta: DeckMeta,
): string {
  const logoHtml = brandKit?.logoUrl
    ? `<img src="${esc(brandKit.logoUrl)}" alt="Logo" style="position:fixed;bottom:${CODEX.spacing(3)};left:${CODEX.spacing(3)};height:24px;opacity:0.6;z-index:100;pointer-events:none">`
    : '';

  const customFontLink = brandKit?.customFontUrl
    ? `<link rel="stylesheet" href="${esc(brandKit.customFontUrl)}">`
    : '';

  const slideSections = slides.map((slide, i) => {
    const inner = renderSlide(slide, brandKit, deckMeta);
    return `<section class="slide${i === 0 ? ' active' : ''}" data-index="${i}" data-speaker-notes="${escAttr(slide.speakerNotes)}">${inner}</section>`;
  }).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(deckMeta.companyName)} — Pitch Deck</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;700;900&display=swap" rel="stylesheet">
${customFontLink}
<style>
${DECK_CSS}
</style>
</head>
<body>
${logoHtml}
<div class="slide-track">
${slideSections}
</div>
<div id="progress-dots"></div>
<div id="speaker-notes-panel">
  <div class="notes-header">Speaker Notes <span class="notes-close" onclick="document.getElementById('speaker-notes-panel').classList.remove('visible')">&times;</span></div>
  <div class="notes-content"></div>
</div>
<script>
${NAVIGATOR_JS}
</script>
</body>
</html>`;
}

/**
 * Embedded CSS for the entire deck.
 * Follows Obsidian Codex: void background, zero border-radius, 8px grid, no shadows.
 *
 * Assumption: Monument Grotesk is a premium font that may not be available via Google Fonts.
 * We import Space Grotesk as a close system fallback. If the user has Monument Grotesk
 * installed or provides a customFontUrl, it will take priority via the font-family stack.
 */
const DECK_CSS = `
*,*::before,*::after{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%;overflow:hidden;background:${CODEX.colors.void};color:${CODEX.colors.ghost};font-family:${CODEX.fonts.body}}
a{color:inherit;text-decoration:none}
.slide-track{display:flex;width:100%;height:100vh;transition:transform 300ms cubic-bezier(0.4,0,0.2,1)}
.slide{min-width:100vw;height:100vh;position:relative;overflow:hidden;background:${CODEX.colors.void}}
.slide-inner{width:100%;height:100%;position:relative}

/* Progress dots */
#progress-dots{position:fixed;bottom:${CODEX.spacing(3)};left:50%;transform:translateX(-50%);display:flex;gap:${CODEX.spacing(1)};z-index:200}
.dot{width:8px;height:8px;background:${CODEX.colors.obsidianSmoke};cursor:pointer;transition:background 200ms}
.dot.active{background:${CODEX.colors.signalLime}}

/* Speaker notes panel */
#speaker-notes-panel{position:fixed;bottom:0;left:0;right:0;background:${CODEX.colors.obsidianSmoke};border-top:2px solid ${CODEX.colors.signalLime};padding:${CODEX.spacing(3)} ${CODEX.spacing(4)};transform:translateY(100%);transition:transform 300ms cubic-bezier(0.4,0,0.2,1);z-index:300;max-height:30vh;overflow-y:auto}
#speaker-notes-panel.visible{transform:translateY(0)}
.notes-header{font-family:${CODEX.fonts.mono};font-size:12px;color:${CODEX.colors.signalLime};text-transform:uppercase;letter-spacing:2px;margin-bottom:${CODEX.spacing(2)};display:flex;justify-content:space-between;align-items:center}
.notes-close{cursor:pointer;font-size:20px;color:${CODEX.colors.ghost40}}
.notes-content{font-family:${CODEX.fonts.body};font-size:14px;color:${CODEX.colors.ghost};line-height:1.6}

/* Responsive: stack grids on mobile */
@media(max-width:768px){
  .slide-inner [style*="grid-template-columns"]{grid-template-columns:1fr !important}
}
`;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escAttr(s: string): string {
  return esc(s).replace(/'/g, '&#39;');
}
