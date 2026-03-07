'use client';

import { useState } from 'react';
import { createShareLink, exportProject, exportProjectZip } from '@/lib/api';

interface ShareModalProps {
  taskId: string;
  module: 'pitch_deck' | 'prd' | 'growth' | 'operate' | 'build';
  onClose: () => void;
  onPublished: (shareUrl: string) => void;
}

export default function ShareModal({ taskId, module, onClose, onPublished }: ShareModalProps) {
  const [requireEmail, setRequireEmail] = useState(true);
  const [watermark, setWatermark] = useState(false);
  const [downloadable, setDownloadable] = useState(true);
  const [expiresIn, setExpiresIn] = useState<'never' | '7d' | '30d'>('never');
  const [publishing, setPublishing] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const expiresAt = expiresIn === 'never' ? undefined
        : new Date(Date.now() + (expiresIn === '7d' ? 7 : 30) * 86400000).toISOString();
      const result = await createShareLink(taskId, module, {
        requireEmail, watermark, downloadable, expiresAt,
      });
      onPublished(result.shareUrl);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="w-full max-w-md border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-6">
        <h2 className="mb-4 text-lg font-semibold text-[var(--text-primary)]">Publish Share Link</h2>

        <div className="flex flex-col gap-3">
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)] cursor-pointer" onClick={() => setRequireEmail(!requireEmail)}>
            Require email to view
            <span className={`flex h-4 w-4 shrink-0 items-center justify-center border-2 transition-colors ${requireEmail ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-[var(--border-strong)] bg-transparent'}`}>
              {requireEmail && <svg width="8" height="8" viewBox="0 0 10 10" fill="none"><path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="square" /></svg>}
            </span>
          </label>
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)] cursor-pointer" onClick={() => setWatermark(!watermark)}>
            Watermark with viewer email
            <span className={`flex h-4 w-4 shrink-0 items-center justify-center border-2 transition-colors ${watermark ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-[var(--border-strong)] bg-transparent'}`}>
              {watermark && <svg width="8" height="8" viewBox="0 0 10 10" fill="none"><path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="square" /></svg>}
            </span>
          </label>
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)] cursor-pointer" onClick={() => setDownloadable(!downloadable)}>
            Allow download
            <span className={`flex h-4 w-4 shrink-0 items-center justify-center border-2 transition-colors ${downloadable ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-[var(--border-strong)] bg-transparent'}`}>
              {downloadable && <svg width="8" height="8" viewBox="0 0 10 10" fill="none"><path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="square" /></svg>}
            </span>
          </label>
          <label className="flex flex-col gap-1 text-sm text-[var(--text-secondary)]">
            Expires
            <select value={expiresIn} onChange={e => setExpiresIn(e.target.value as 'never' | '7d' | '30d')}
              className="border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-1.5 text-sm text-[var(--text-primary)]">
              <option value="never">Never</option>
              <option value="7d">7 days</option>
              <option value="30d">30 days</option>
            </select>
          </label>
        </div>

        {/* Agency Delivery — Export */}
        <div className="border-t border-[var(--border)] pt-4 mt-4">
          <div className="text-xs font-medium text-[var(--text-primary)] mb-1">Agency Delivery</div>
          <div className="text-xs text-[var(--text-secondary)] mb-3">
            Export your app files and config for client handoff or self-hosting.
          </div>
          <button
            onClick={async () => {
              setExporting(true);
              try {
                if (module === 'build' && taskId) {
                  // Zip export for build projects — downloads source files for client handoff
                  const { downloadUrl } = await exportProjectZip(taskId);
                  const a = document.createElement('a');
                  a.href = downloadUrl;
                  a.download = `source-${taskId.slice(0, 8)}.zip`;
                  a.click();
                } else {
                  const data = await exportProject(taskId);
                  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `export-${taskId.slice(0, 8)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }
              } catch {
                // Non-critical — silently ignore; user can retry
              } finally {
                setExporting(false);
              }
            }}
            disabled={exporting}
            className="text-xs px-3 py-1.5 border-2 border-[var(--border)] hover:border-[var(--accent)] disabled:opacity-40 transition-colors text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {exporting ? 'Preparing...' : module === 'build' ? 'Download Source Files' : 'Download export.json'}
          </button>
        </div>

        <div className="mt-6 flex gap-3">
          <button onClick={onClose}
            className="flex-1 border-2 border-[var(--border)] px-4 py-2 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]">
            Cancel
          </button>
          <button onClick={handlePublish} disabled={publishing}
            className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] px-4 py-2 font-mono text-xs uppercase tracking-[0.15em] text-white hover:bg-[var(--accent-hover)] disabled:opacity-50">
            {publishing ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </div>
    </div>
  );
}
