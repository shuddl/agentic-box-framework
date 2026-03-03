'use client';

interface SlideCanvasProps {
  headline: string;
  bullets: string[];
  visualSlot: string;
  speakerNotes: string;
  citations: Array<{ source: string }>;
  showGrid: boolean;
  showScanOverlay: boolean;
}

export default function SlideCanvas({
  headline, bullets, visualSlot, speakerNotes, citations, showGrid, showScanOverlay,
}: SlideCanvasProps) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="relative aspect-video w-full overflow-hidden border-2 border-[var(--border)] bg-[var(--bg-primary)]">
        {showGrid && (
          <div className="pointer-events-none absolute inset-0 opacity-10"
            style={{ backgroundImage: 'linear-gradient(var(--text-tertiary) 1px, transparent 1px), linear-gradient(90deg, var(--text-tertiary) 1px, transparent 1px)', backgroundSize: '10% 10%' }}
          />
        )}

        <div className="flex h-full flex-col justify-between p-8">
          <h2 className="text-2xl font-bold text-[var(--text-primary)]">{headline}</h2>

          <div className="flex flex-1 items-start gap-8 pt-4">
            <ul className="flex flex-1 flex-col gap-2">
              {bullets.map((b, i) => (
                <li key={i} className="text-sm text-[var(--text-secondary)]">{b}</li>
              ))}
            </ul>
            {visualSlot && (
              <div className="flex h-32 w-48 items-center justify-center border-2 border-dashed border-[var(--border)] font-mono text-[10px] text-[var(--text-tertiary)]">
                {visualSlot}
              </div>
            )}
          </div>

          {citations.length > 0 && (
            <div className="font-mono text-[10px] text-[var(--text-tertiary)]">
              {citations.map(c => c.source).join(' | ')}
            </div>
          )}
        </div>

        {showScanOverlay && (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-green-500/10 via-transparent to-red-500/10" />
        )}
      </div>

      <div className="border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Notes</span>
        <p className="mt-1 font-mono text-xs text-[var(--text-secondary)]">{speakerNotes || 'No speaker notes'}</p>
      </div>
    </div>
  );
}
