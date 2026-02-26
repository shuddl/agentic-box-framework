'use client';

import { useState } from 'react';
import { createShareLink } from '@/lib/api';

interface ShareModalProps {
  taskId: string;
  module: 'pitch_deck' | 'prd' | 'growth' | 'operate';
  onClose: () => void;
  onPublished: (shareUrl: string) => void;
}

export default function ShareModal({ taskId, module, onClose, onPublished }: ShareModalProps) {
  const [requireEmail, setRequireEmail] = useState(true);
  const [watermark, setWatermark] = useState(false);
  const [downloadable, setDownloadable] = useState(true);
  const [expiresIn, setExpiresIn] = useState<'never' | '7d' | '30d'>('never');
  const [publishing, setPublishing] = useState(false);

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
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)]">
            Require email to view
            <input type="checkbox" checked={requireEmail} onChange={e => setRequireEmail(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]" />
          </label>
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)]">
            Watermark with viewer email
            <input type="checkbox" checked={watermark} onChange={e => setWatermark(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]" />
          </label>
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)]">
            Allow download
            <input type="checkbox" checked={downloadable} onChange={e => setDownloadable(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]" />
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
