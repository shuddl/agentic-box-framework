'use client';

import { useState, useEffect, useCallback } from 'react';
import SlidePanel from './SlidePanel';
import SlideCanvas from './SlideCanvas';
import AgentPanel from './AgentPanel';

interface SlideSpec {
  index: number; slideType: string; headline: string; bullets: string[];
  visualSlot: string; speakerNotes: string;
  citations: Array<{ claim: string; source: string; url: string }>;
  lintStatus: 'pass' | 'warn' | 'needs_work'; lintIssues: string[];
}

interface DeckWorkspaceProps {
  slides: SlideSpec[];
  onSlideAction: (slideIndex: number, action: string) => void;
}

export default function DeckWorkspace({ slides, onSlideAction }: DeckWorkspaceProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [showGrid, setShowGrid] = useState(false);
  const [showScanOverlay, setShowScanOverlay] = useState(false);

  const active = slides[activeIndex] ?? slides[0];

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'j' || e.key === 'ArrowDown') {
      setActiveIndex(i => Math.min(i + 1, slides.length - 1));
    } else if (e.key === 'k' || e.key === 'ArrowUp') {
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'g') {
      setShowGrid(g => !g);
    } else if (e.key === 'i') {
      setShowScanOverlay(s => !s);
    }
  }, [slides.length]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  if (!active) return <div className="p-4 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">No slides yet</div>;

  return (
    <div className="flex h-full flex-col md:grid md:grid-cols-[180px_1fr_200px] gap-0">
      {/* Slide panel — collapses to horizontal scroll on mobile */}
      <div className="border-b-2 md:border-b-0 md:border-r-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-x-auto md:overflow-x-visible">
        <div className="flex md:flex-col">
          <SlidePanel slides={slides} activeIndex={activeIndex} onSelect={setActiveIndex} />
        </div>
      </div>
      <div className="flex flex-1 flex-col overflow-y-auto p-4">
        <SlideCanvas
          headline={active.headline}
          bullets={active.bullets}
          visualSlot={active.visualSlot}
          speakerNotes={active.speakerNotes}
          citations={active.citations}
          showGrid={showGrid}
          showScanOverlay={showScanOverlay}
        />
      </div>
      {/* Agent panel — stacked below on mobile */}
      <div className="border-t-2 md:border-t-0 md:border-l-2 border-[var(--border)] bg-[var(--bg-secondary)] px-3">
        <AgentPanel
          lintStatus={active.lintStatus}
          lintIssues={active.lintIssues}
          onAction={(action) => onSlideAction(activeIndex, action)}
        />
      </div>
    </div>
  );
}
