import type { SlideSpec } from './types';

/**
 * Obsidian Codex image style instructions injected into every Gemini prompt
 * for presentation slide visuals.
 */
const CODEX_IMAGE_STYLE = [
  'Style: dark cinematic visualization on pure black (#0A0A0A) background.',
  'Use only these accent colors: lime green (#A3E635) for positive/growth, amber (#FF9500) for urgency.',
  'All text in the image (if any) must be white (#F5F5F5) in a clean monospace font.',
  'No rounded corners, no drop shadows, no gradients, no blue tones.',
  'Sharp mechanical edges, minimal geometric shapes, data-forward.',
  'Think: Bloomberg terminal meets Dieter Rams. Immersive minimalism.',
  'No generic stock-photo style. No smiling people. No SaaS tropes.',
  'If this is a chart or infographic, use clean lines and precise labels.',
].join(' ');

/**
 * Generate images for slides that have an `imageIntent`.
 * Modifies slides in-place by setting `imageUrl`.
 *
 * @param slides - SlideSpec array (mutated in place)
 * @param taskId - Task ID for R2 storage path
 * @param geminiApiKey - Gemini API key
 * @param r2Bucket - R2 bucket binding
 * @param broadcast - SSE broadcast function for progress
 */
export async function generateSlideImages(
  slides: SlideSpec[],
  taskId: string,
  geminiApiKey: string,
  r2Bucket: R2Bucket,
  broadcast: (event: string, data: Record<string, unknown>) => void,
): Promise<{ generated: number; failed: number }> {
  const slidesWithIntent = slides.filter(s => s.imageIntent);

  // Enforce minimum 1 image per deck
  if (slidesWithIntent.length === 0) {
    const fallbackSlide = slides.find(s =>
      ['problem', 'product', 'solution', 'market'].includes(s.slideType)
    ) || slides[1]; // Default to slide 2 if no match
    if (fallbackSlide) {
      fallbackSlide.imageIntent = `Professional visualization for: ${fallbackSlide.headline}`;
      slidesWithIntent.push(fallbackSlide);
    }
  }

  let generated = 0;
  let failed = 0;

  for (const slide of slidesWithIntent) {
    try {
      const prompt = `${slide.imageIntent}. Context: this is for a "${slide.slideType}" slide with headline "${slide.headline}". ${CODEX_IMAGE_STYLE}`;

      const geminiUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent';
      const resp = await fetch(geminiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': geminiApiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ['IMAGE'],
            imageConfig: { aspectRatio: '16:9', imageSize: '2K' },
          },
        }),
      });

      if (!resp.ok) {
        console.error('slide_image_generate_failed', {
          taskId, slideIndex: slide.index, status: resp.status,
        });
        failed++;
        continue;
      }

      const data = await resp.json() as {
        candidates?: Array<{
          content?: { parts?: Array<{ inlineData?: { mimeType: string; data: string } }> };
        }>;
      };

      const imageData = data.candidates?.[0]?.content?.parts?.find(p => p.inlineData)?.inlineData;
      if (!imageData) {
        console.error('slide_image_no_data', { taskId, slideIndex: slide.index });
        failed++;
        continue;
      }

      // Store in R2
      const ext = imageData.mimeType === 'image/jpeg' ? 'jpg' : 'png';
      const r2Key = `presentations/${taskId}/img-${slide.index}.${ext}`;
      const imageBytes = Uint8Array.from(atob(imageData.data), c => c.charCodeAt(0));
      await r2Bucket.put(r2Key, imageBytes, {
        httpMetadata: { contentType: imageData.mimeType },
      });

      slide.imageUrl = `/${r2Key}`;
      generated++;

      console.log('slide_image_generated', {
        taskId, slideIndex: slide.index, r2Key, sizeKb: Math.round(imageBytes.length / 1024),
      });

      broadcast('output', {
        content: `Generated image for slide ${slide.index + 1}: ${slide.slideType}\n`,
      });
    } catch (err) {
      console.error('slide_image_error', {
        taskId, slideIndex: slide.index,
        error: err instanceof Error ? err.message : 'unknown',
      });
      failed++;
    }
  }

  return { generated, failed };
}
