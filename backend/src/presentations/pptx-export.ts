import PptxGenJS from 'pptxgenjs';
import type { SlideSpec, BrandKit } from './types';

/**
 * Obsidian Codex design tokens (hex without '#' for pptxgenjs).
 * Brand kit accent overrides Signal Lime when provided.
 */
const CODEX = {
  void:          '0A0A0A', // slide background
  obsidianSmoke: '1F1F1F', // surface / card borders
  ghost:         'F5F5F5', // primary text
  signalLime:    'A3E635', // accent
  warmPulse:     'FF9500', // urgency (reserved)
  secondary:     '999999', // secondary / citation text
} as const;

export async function generatePptx(
  slides: SlideSpec[],
  companyName: string,
  brandKit: BrandKit | null
): Promise<ArrayBuffer> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';

  // Brand kit accent overrides Codex Signal Lime; background always Void
  const accentColor = brandKit?.accentColor?.replace('#', '') || CODEX.signalLime;
  const fontFace = brandKit?.fontFamily ?? 'Calibri';

  // --- Title slide with optional logo ---
  const hasTitle = slides.length > 0;
  if (hasTitle) {
    const titleSpec = slides[0];
    const titleSlide = pptx.addSlide();
    titleSlide.background = { color: CODEX.void };

    // Accent bar at top
    titleSlide.addShape('rect' as unknown as PptxGenJS.ShapeType, {
      x: 0.8, y: 0.3, w: 2, h: 0.06,
      fill: { color: accentColor },
    });

    titleSlide.addText(titleSpec.headline, {
      x: 0.8, y: 0.6, w: '85%', h: 1.2,
      fontSize: 36, bold: true, color: CODEX.ghost, fontFace,
    });

    if (titleSpec.bullets.length > 0) {
      titleSlide.addText(titleSpec.bullets.join(' \u2014 '), {
        x: 0.8, y: 2.0, w: '85%', h: 0.8,
        fontSize: 16, color: CODEX.secondary, fontFace,
      });
    }

    // Company name at bottom
    titleSlide.addText(companyName, {
      x: 0.8, y: 6.5, w: '40%', h: 0.5,
      fontSize: 12, color: CODEX.secondary, fontFace,
    });

    // Logo: attempt fetch if brandKit provides a URL
    if (brandKit?.logoUrl) {
      try {
        const logoUrl = brandKit.logoUrl.startsWith('http')
          ? brandKit.logoUrl
          : `${brandKit.logoUrl}`; // already absolute or R2 public URL
        const res = await fetch(logoUrl);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          const base64 = btoa(
            new Uint8Array(buf).reduce((s, b) => s + String.fromCharCode(b), '')
          );
          const ext = logoUrl.endsWith('.png') ? 'PNG' : 'JPEG';
          titleSlide.addImage({
            data: `image/${ext.toLowerCase()};base64,${base64}`,
            x: 10.5, y: 6.2, w: 1.5, h: 0.8,
          });
        } else {
          console.warn(`[pptx-export] logo fetch failed: ${res.status} ${logoUrl}`);
        }
      } catch (err) {
        console.warn('[pptx-export] logo fetch error, skipping logo:', err);
      }
    }

    if (titleSpec.speakerNotes) {
      titleSlide.addNotes(titleSpec.speakerNotes);
    }
  }

  // --- Content slides (skip index 0 which was the title) ---
  const contentSlides = hasTitle ? slides.slice(1) : slides;

  for (const spec of contentSlides) {
    const slide = pptx.addSlide();
    slide.background = { color: CODEX.void };

    // Accent underline beneath headline
    slide.addShape('rect' as unknown as PptxGenJS.ShapeType, {
      x: 0.8, y: 1.35, w: 1.5, h: 0.04,
      fill: { color: accentColor },
    });

    slide.addText(spec.headline, {
      x: 0.8, y: 0.5, w: '85%', h: 1,
      fontSize: 28, bold: true, color: CODEX.ghost, fontFace,
    });

    if (spec.bullets.length > 0) {
      slide.addText(
        spec.bullets.map(b => ({
          text: b,
          options: { bullet: true, fontSize: 18, color: CODEX.ghost },
        })),
        { x: 0.8, y: 2, w: '85%', h: 3, fontFace }
      );
    }

    if (spec.visualSlot) {
      slide.addShape('rect' as unknown as PptxGenJS.ShapeType, {
        x: 7, y: 2, w: 5, h: 3,
        fill: { type: 'none' as const },
        line: { color: CODEX.obsidianSmoke, dashType: 'dash', width: 1 },
      });
      slide.addText(spec.visualSlot, {
        x: 7, y: 2, w: 5, h: 3,
        fontSize: 11, color: CODEX.secondary, italic: true, fontFace,
        align: 'center', valign: 'middle',
      });
    }

    if (spec.citations.length > 0) {
      const footerText = spec.citations.map(c => c.source).join(' | ');
      slide.addText(footerText, {
        x: 0.8, y: 6.8, w: '90%', h: 0.4,
        fontSize: 8, color: CODEX.secondary, fontFace,
      });
    }

    if (spec.speakerNotes) {
      slide.addNotes(spec.speakerNotes);
    }
  }

  const output = await pptx.write({ outputType: 'arraybuffer' });
  return output as ArrayBuffer;
}
