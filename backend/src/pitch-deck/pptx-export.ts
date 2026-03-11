import PptxGenJS from 'pptxgenjs';
import type { SlideSpec, BrandKit } from './types';

export async function generatePptx(
  slides: SlideSpec[],
  companyName: string,
  brandKit: BrandKit | null
): Promise<ArrayBuffer> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';

  const primaryColor = brandKit?.primaryColor?.replace('#', '') ?? '1e293b';
  const accentColor = brandKit?.accentColor?.replace('#', '') ?? '3b82f6';
  const fontFace = brandKit?.fontFamily ?? 'Calibri';

  for (const spec of slides) {
    const slide = pptx.addSlide();
    slide.background = { color: primaryColor };

    slide.addText(spec.headline, {
      x: 0.8, y: 0.5, w: '85%', h: 1,
      fontSize: 28, bold: true, color: 'FFFFFF', fontFace,
    });

    if (spec.bullets.length > 0) {
      slide.addText(
        spec.bullets.map(b => ({ text: b, options: { bullet: true, fontSize: 18, color: 'E2E8F0' } })),
        { x: 0.8, y: 2, w: '85%', h: 3, fontFace }
      );
    }

    if (spec.visualSlot) {
      slide.addShape('rect' as unknown as PptxGenJS.ShapeType, {
        x: 7, y: 2, w: 5, h: 3,
        fill: { type: 'none' as const },
        line: { color: '475569', dashType: 'dash', width: 1 },
      });
      slide.addText(spec.visualSlot, {
        x: 7, y: 2, w: 5, h: 3,
        fontSize: 11, color: '94A3B8', italic: true, fontFace,
        align: 'center', valign: 'middle',
      });
    }

    if (spec.citations.length > 0) {
      const footerText = spec.citations.map(c => c.source).join(' | ');
      slide.addText(footerText, {
        x: 0.8, y: 6.8, w: '90%', h: 0.4,
        fontSize: 8, color: '64748B', fontFace,
      });
    }

    if (spec.speakerNotes) {
      slide.addNotes(spec.speakerNotes);
    }
  }

  const output = await pptx.write({ outputType: 'arraybuffer' });
  return output as ArrayBuffer;
}
