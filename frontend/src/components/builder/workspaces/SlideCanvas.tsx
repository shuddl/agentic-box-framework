'use client';

import type { SlideSpec } from '@/types/presentation-types';

interface SlideCanvasProps {
  slide: SlideSpec;
  showGrid: boolean;
  showScanOverlay: boolean;
}

/**
 * Obsidian Codex slide canvas — renders a single slide preview
 * with Void background, Signal Lime accents, zero border-radius.
 */
export default function SlideCanvas({
  slide, showGrid, showScanOverlay,
}: SlideCanvasProps) {
  const { headline, bullets, visualSlot, speakerNotes, citations, imageUrl, layoutVariant, slideType } = slide;

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div
        className="relative aspect-video w-full overflow-hidden border-2 border-[#1F1F1F]"
        style={{ background: '#0A0A0A', borderRadius: 0 }}
      >
        {showGrid && (
          <div className="pointer-events-none absolute inset-0 opacity-10"
            style={{ backgroundImage: 'linear-gradient(#F5F5F540 1px, transparent 1px), linear-gradient(90deg, #F5F5F540 1px, transparent 1px)', backgroundSize: '10% 10%' }}
          />
        )}

        {/* Background image with gradient overlay */}
        {imageUrl && (
          <div className="absolute inset-0">
            <img
              src={imageUrl}
              alt=""
              className="h-full w-full object-cover"
              style={{ borderRadius: 0 }}
            />
            <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, #0A0A0A 30%, transparent 70%)' }} />
          </div>
        )}

        <div className="relative flex h-full flex-col justify-between p-8">
          {/* Layout variant badge */}
          <div className="flex items-center gap-2 mb-2">
            <span
              className="font-mono text-[9px] uppercase tracking-[0.2em] px-2 py-0.5"
              style={{ color: '#A3E635', background: '#1F1F1F', borderRadius: 0 }}
            >
              {slideType}
            </span>
            {layoutVariant && (
              <span
                className="font-mono text-[9px] uppercase tracking-[0.2em] px-2 py-0.5"
                style={{ color: '#F5F5F560', background: '#1F1F1F', borderRadius: 0 }}
              >
                {layoutVariant}
              </span>
            )}
          </div>

          {/* Accent bar */}
          <div style={{ width: 40, height: 4, background: '#A3E635', marginBottom: 12 }} />

          <h2
            className="text-2xl font-bold"
            style={{ color: '#F5F5F5', fontFamily: "'Space Grotesk', system-ui, sans-serif" }}
          >
            {headline}
          </h2>

          <div className="flex flex-1 items-start gap-8 pt-4">
            <ul className="flex flex-1 flex-col gap-2">
              {bullets.map((b, i) => (
                <li
                  key={i}
                  className="text-sm flex items-start gap-2"
                  style={{ color: '#F5F5F5A0', borderLeft: '2px solid #A3E635', paddingLeft: 8 }}
                >
                  {b}
                </li>
              ))}
            </ul>
            {!imageUrl && visualSlot && (
              <div
                className="flex h-32 w-48 items-center justify-center border-2 border-dashed font-mono text-[10px]"
                style={{ borderColor: '#1F1F1F', color: '#F5F5F540', borderRadius: 0 }}
              >
                {visualSlot}
              </div>
            )}
          </div>

          {citations.length > 0 && (
            <div className="font-mono text-[10px]" style={{ color: '#F5F5F540' }}>
              {citations.map(c => c.source).join(' | ')}
            </div>
          )}
        </div>

        {showScanOverlay && (
          <div className="pointer-events-none absolute inset-0" style={{ background: 'linear-gradient(to bottom, #A3E63510, transparent 50%, #FF950010)' }} />
        )}
      </div>

      <div
        className="px-3 py-2 border-2"
        style={{ borderColor: '#1F1F1F', background: '#1F1F1F', borderRadius: 0 }}
      >
        <span className="font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: '#A3E635' }}>Notes</span>
        <p className="mt-1 font-mono text-xs" style={{ color: '#F5F5F5A0' }}>{speakerNotes || 'No speaker notes'}</p>
      </div>
    </div>
  );
}
