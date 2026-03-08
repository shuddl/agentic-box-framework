'use client';

import { useState, useEffect, useCallback } from 'react';
import SlidePanel from './SlidePanel';
import SlideCanvas from './SlideCanvas';
import AgentPanel from './AgentPanel';
import { exportPptx, generateVideo } from '@/lib/api';
import { useStore } from '@/store';
import type { SlideSpec } from '@/types/presentation-types';

interface DeckWorkspaceProps {
  slides: SlideSpec[];
  taskId: string;
  onSlideAction: (slideIndex: number, action: string) => void;
}

export default function DeckWorkspace({ slides, taskId, onSlideAction }: DeckWorkspaceProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [showGrid, setShowGrid] = useState(false);
  const [showScanOverlay, setShowScanOverlay] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [generatingVideo, setGeneratingVideo] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const deckLintResults = useStore((s) => s.deckLintResults);
  const previewUrl = useStore((s) => s.previewUrl);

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

  const handleExportPptx = useCallback(async () => {
    if (!taskId || exporting) return;
    setExporting(true);
    try {
      const { downloadUrl } = await exportPptx(taskId);
      window.open(downloadUrl, '_blank');
    } catch (err) {
      console.error('[DeckWorkspace] PPTX export failed:', err);
    } finally {
      setExporting(false);
    }
  }, [taskId, exporting]);

  const handleGenerateVideo = useCallback(async () => {
    if (!taskId || generatingVideo) return;
    setGeneratingVideo(true);
    try {
      const titleSlide = slides.find(s => s.slideType === 'title');
      const prompt = `Cinematic presentation intro for: ${titleSlide?.headline || 'Pitch Deck'}. Style: dark void background, minimal geometric shapes, Signal Lime (#A3E635) accents on pure black. Bloomberg terminal aesthetic meets Dieter Rams. No text overlay.`;
      const result = await generateVideo({ taskId, prompt, aspectRatio: '16:9', duration: 5 });
      if (result.success) {
        setVideoUrl(result.videoUrl);
      }
    } catch (err) {
      console.error('[DeckWorkspace] Video generation failed:', err);
    } finally {
      setGeneratingVideo(false);
    }
  }, [taskId, generatingVideo, slides]);

  if (!active) return <div className="p-4 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">No slides yet</div>;

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex items-center justify-between border-b-2 border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
            {slides.length} slides
          </span>
          {deckLintResults && (
            <span className={`text-[10px] uppercase tracking-[0.15em] ${deckLintResults.requiresInput ? 'text-[var(--warning)]' : 'text-[var(--success)]'}`}>
              {deckLintResults.requiresInput ? 'Lint: needs review' : 'Lint: passed'}
              {deckLintResults.fixesApplied.length > 0 && ` (${deckLintResults.fixesApplied.length} auto-fixed)`}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {previewUrl && (
            <a
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 text-xs font-medium border-2 hover:opacity-90"
              style={{ borderColor: '#A3E635', color: '#A3E635', background: 'transparent', borderRadius: 0 }}
            >
              View Live
            </a>
          )}
          <button
            onClick={handleGenerateVideo}
            disabled={generatingVideo}
            className="px-3 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50"
            style={{ background: '#1F1F1F', color: '#F5F5F5', border: '2px solid #1F1F1F', borderRadius: 0 }}
          >
            {generatingVideo ? 'Generating Video...' : 'Generate Video'}
          </button>
          <button
            onClick={handleExportPptx}
            disabled={exporting}
            className="px-3 py-1.5 text-xs font-medium hover:opacity-90 disabled:opacity-50"
            style={{ background: '#A3E635', color: '#0A0A0A', border: 'none', borderRadius: 0 }}
          >
            {exporting ? 'Exporting...' : 'Download PPTX'}
          </button>
        </div>
      </div>

      {/* Video player */}
      {videoUrl && (
        <div className="border-b-2 border-[var(--border)] bg-[#0A0A0A] p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: '#A3E635' }}>Generated Video</span>
            <button onClick={() => setVideoUrl(null)} className="font-mono text-[10px]" style={{ color: '#F5F5F540' }}>Dismiss</button>
          </div>
          <video
            src={videoUrl}
            controls
            className="w-full max-h-48 object-contain"
            style={{ background: '#0A0A0A', borderRadius: 0 }}
          />
        </div>
      )}

      {/* Main content */}
      <div className="flex flex-1 flex-col md:grid md:grid-cols-[180px_1fr_200px] gap-0 overflow-hidden">
        {/* Slide panel */}
        <div className="border-b-2 md:border-b-0 md:border-r-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-x-auto md:overflow-x-visible">
          <div className="flex md:flex-col">
            <SlidePanel slides={slides} activeIndex={activeIndex} onSelect={setActiveIndex} />
          </div>
        </div>
        <div className="flex flex-1 flex-col overflow-y-auto p-4">
          <SlideCanvas
            slide={active}
            showGrid={showGrid}
            showScanOverlay={showScanOverlay}
          />
        </div>
        {/* Agent panel */}
        <div className="border-t-2 md:border-t-0 md:border-l-2 border-[var(--border)] bg-[var(--bg-secondary)] px-3">
          <AgentPanel
            lintStatus={active.lintStatus}
            lintIssues={active.lintIssues}
            onAction={(action) => onSlideAction(activeIndex, action)}
          />
        </div>
      </div>
    </div>
  );
}
