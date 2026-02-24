'use client';

import { useState, useCallback } from 'react';
import { useStore } from '@/store';

export default function PreviewPane() {
  const previewUrl = useStore((s) => s.previewUrl);
  const previewLoading = useStore((s) => s.previewLoading);
  const setPreviewLoading = useStore((s) => s.setPreviewLoading);
  const [iframeKey, setIframeKey] = useState(0);

  const handleLoad = useCallback(() => {
    setPreviewLoading(false);
  }, [setPreviewLoading]);

  const handleRefresh = () => {
    setPreviewLoading(true);
    setIframeKey((k) => k + 1);
  };

  if (!previewUrl) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <div className="rounded-xl bg-[var(--surface)] p-4">
          <svg width="32" height="32" viewBox="0 0 32 32" fill="none" className="text-[var(--text-tertiary)]">
            <rect x="4" y="6" width="24" height="18" rx="3" stroke="currentColor" strokeWidth="1.5" />
            <path d="M4 11h24" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="8" cy="8.5" r="1" fill="currentColor" />
            <circle cx="11" cy="8.5" r="1" fill="currentColor" />
            <circle cx="14" cy="8.5" r="1" fill="currentColor" />
          </svg>
        </div>
        <p className="text-sm text-[var(--text-tertiary)]">Your app will appear here</p>
      </div>
    );
  }

  // Extract display hostname
  let displayUrl = '';
  try {
    const u = new URL(previewUrl);
    displayUrl = u.hostname;
  } catch {
    displayUrl = previewUrl;
  }

  return (
    <div className="flex h-full flex-col">
      {/* URL bar */}
      <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <div className="h-2 w-2 rounded-full bg-[var(--error)] opacity-60" />
          <div className="h-2 w-2 rounded-full bg-[var(--warning)] opacity-60" />
          <div className="h-2 w-2 rounded-full bg-[var(--success)] opacity-60" />
        </div>
        <div className="flex-1 rounded-md bg-[var(--bg-tertiary)] px-3 py-1">
          <span className="text-xs text-[var(--text-tertiary)] font-mono">{displayUrl}</span>
        </div>
        <button
          onClick={handleRefresh}
          className="rounded p-1 text-[var(--text-tertiary)] transition-colors hover:text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          title="Refresh preview"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
            <path d="M11.5 7A4.5 4.5 0 1 1 7 2.5M11.5 2.5v4.5h-4.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {/* Iframe */}
      <div className="relative flex-1">
        {previewLoading && (
          <div className="absolute inset-0 z-10 animate-shimmer rounded-b-lg" />
        )}
        <iframe
          key={iframeKey}
          src={previewUrl}
          onLoad={handleLoad}
          className="h-full w-full border-0 bg-white"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          title="App preview"
        />
      </div>
    </div>
  );
}
