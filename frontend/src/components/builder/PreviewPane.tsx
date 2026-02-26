'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useStore } from '@/store';

export default function PreviewPane() {
  const previewUrl = useStore((s) => s.previewUrl);
  const previewLoading = useStore((s) => s.previewLoading);
  const setPreviewLoading = useStore((s) => s.setPreviewLoading);
  const [iframeKey, setIframeKey] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleLoad = useCallback(() => {
    setPreviewLoading(false);
    setLoadError(false);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, [setPreviewLoading]);

  const handleError = useCallback(() => {
    setPreviewLoading(false);
    setLoadError(true);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, [setPreviewLoading]);

  // Timeout detection — if iframe hasn't loaded in 30s, show error
  useEffect(() => {
    if (previewLoading && previewUrl) {
      timeoutRef.current = setTimeout(() => {
        setPreviewLoading(false);
        setLoadError(true);
      }, 30000);
    }
    return () => { if (timeoutRef.current) clearTimeout(timeoutRef.current); };
  }, [previewLoading, previewUrl, setPreviewLoading]);

  const handleRefresh = () => {
    setPreviewLoading(true);
    setLoadError(false);
    setIframeKey((k) => k + 1);
  };

  if (!previewUrl) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <div className="h-16 w-16 border-2 border-[var(--border)] flex items-center justify-center">
          <svg width="28" height="28" viewBox="0 0 28 28" fill="none" className="text-[var(--text-tertiary)]">
            <rect x="3" y="5" width="22" height="16" stroke="currentColor" strokeWidth="1.5" />
            <path d="M3 9h22" stroke="currentColor" strokeWidth="1.5" />
            <rect x="6" y="7" width="1.5" height="1" fill="currentColor" />
            <rect x="9" y="7" width="1.5" height="1" fill="currentColor" />
            <rect x="12" y="7" width="1.5" height="1" fill="currentColor" />
          </svg>
        </div>
        <p className="font-mono text-[10px] uppercase tracking-[0.25em] text-[var(--text-tertiary)]">
          Your app will appear here
        </p>
      </div>
    );
  }

  let displayUrl = '';
  if (previewUrl) {
    try {
      const u = new URL(previewUrl);
      displayUrl = u.hostname;
    } catch {
      displayUrl = previewUrl;
    }
  }

  return (
    <div className="flex h-full flex-col">
      {/* URL bar */}
      <div className="flex items-center gap-3 border-b-2 border-[var(--border)] bg-[var(--bg-primary)] px-3 py-1.5">
        <div className="flex items-center gap-1">
          <div className="h-2 w-2 bg-[var(--accent)] opacity-60" />
          <div className="h-2 w-2 bg-[var(--warning)] opacity-60" />
          <div className="h-2 w-2 bg-[var(--success)] opacity-60" />
        </div>

        <div className="flex-1 border border-[var(--border)] px-3 py-0.5">
          <span className="font-mono text-[10px] tracking-[0.1em] text-[var(--text-tertiary)]">{displayUrl}</span>
        </div>

        <button
          onClick={handleRefresh}
          className="flex h-6 w-6 items-center justify-center border border-[var(--border)] text-[var(--text-tertiary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95"
          aria-label="Refresh preview"
        >
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
            <path d="M10 6A4 4 0 1 1 6 2M10 2v4H6" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
          </svg>
        </button>
      </div>

      {/* Iframe */}
      <div className="relative flex-1">
        {previewLoading && (
          <div className="absolute inset-0 z-10 animate-shimmer" />
        )}
        {loadError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3">
            <div className="h-10 w-10 border-2 border-[var(--error)] flex items-center justify-center">
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" className="text-[var(--error)]">
                <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
              </svg>
            </div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
              Preview failed to load
            </p>
            <button
              onClick={handleRefresh}
              className="border-2 border-[var(--border-strong)] px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:bg-[var(--text-primary)] hover:text-[var(--bg-primary)]"
            >
              Retry
            </button>
          </div>
        ) : (
          <iframe
            key={iframeKey}
            src={previewUrl}
            onLoad={handleLoad}
            onError={handleError}
            className="h-full w-full border-0 bg-[var(--bg-primary)]"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            title="App preview"
          />
        )}
      </div>
    </div>
  );
}
