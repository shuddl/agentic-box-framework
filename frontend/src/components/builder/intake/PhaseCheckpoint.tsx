'use client';

import { useState } from 'react';
import type { PhaseCheckpointData } from '@/types';

interface PhaseCheckpointProps {
  checkpoint: PhaseCheckpointData;
  onApprove: () => void;
  onRevise: (feedback: string) => void;
  isSubmitting?: boolean;
}

const STATUS_COLORS = {
  pass: 'text-[var(--success)]',
  warn: 'text-[var(--warning)]',
  fail: 'text-[var(--error)]',
};

const STATUS_BG = {
  pass: 'bg-[var(--success-soft)] border-[var(--success)]/20',
  warn: 'bg-[var(--warning-soft)] border-[var(--warning)]/20',
  fail: 'bg-[var(--error-soft)] border-[var(--error)]/20',
};

const STATUS_ICONS = {
  pass: (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect x="1" y="1" width="10" height="10" stroke="currentColor" strokeWidth="1.2" />
      <path d="M3.5 6.5L5 8L8.5 4.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
    </svg>
  ),
  warn: (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect x="1" y="1" width="10" height="10" stroke="currentColor" strokeWidth="1.2" />
      <path d="M6 4v3M6 8.5h.01" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
    </svg>
  ),
  fail: (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <rect x="1" y="1" width="10" height="10" stroke="currentColor" strokeWidth="1.2" />
      <path d="M4 4l4 4M8 4l-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
    </svg>
  ),
};

export default function PhaseCheckpoint({ checkpoint, onApprove, onRevise, isSubmitting }: PhaseCheckpointProps) {
  const [revising, setRevising] = useState(false);
  const [feedback, setFeedback] = useState('');

  const overallColor = STATUS_COLORS[checkpoint.overallStatus];
  const canApprove = checkpoint.overallStatus !== 'fail';

  return (
    <div className="animate-intake-card-enter w-full max-w-[520px] border-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between border-b-2 border-[var(--border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className={`${overallColor}`}>{STATUS_ICONS[checkpoint.overallStatus]}</span>
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
            Phase {checkpoint.phase}: {checkpoint.phaseName}
          </span>
        </div>
        <span className={`font-mono text-[10px] font-semibold uppercase tracking-[0.2em] ${overallColor}`}>
          {checkpoint.overallStatus === 'pass' ? 'Passed' : checkpoint.overallStatus === 'warn' ? 'Review' : 'Failed'}
        </span>
      </div>

      <div className="p-4 space-y-3">
        {/* Criteria list */}
        <div className="space-y-2">
          {checkpoint.criteria.map((c, i) => (
            <div
              key={i}
              className={`flex items-start gap-2.5 border-2 px-3 py-2.5 ${STATUS_BG[c.status]}`}
            >
              <span className={`shrink-0 mt-0.5 ${STATUS_COLORS[c.status]}`}>{STATUS_ICONS[c.status]}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-[var(--text-primary)] leading-snug">{c.criterion}</p>
                {c.detail && (
                  <p className="mt-0.5 font-mono text-[10px] text-[var(--text-secondary)] leading-relaxed">{c.detail}</p>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Preview link */}
        {checkpoint.previewUrl && (
          <a
            href={checkpoint.previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--accent)] hover:underline"
          >
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none">
              <path d="M2 6h8M6 2l4 4-4 4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
            </svg>
            View preview
          </a>
        )}

        {/* Revision input */}
        {revising && (
          <textarea
            rows={3}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="What needs to be fixed or improved?"
            autoFocus
            className="w-full resize-none border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] transition-colors"
          />
        )}

        {/* Actions */}
        <div className="flex gap-2">
          {!revising ? (
            <>
              <button
                onClick={() => onApprove()}
                disabled={!canApprove || isSubmitting}
                className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Processing...' : 'Approve phase'}
              </button>
              <button
                onClick={() => setRevising(true)}
                disabled={isSubmitting}
                className="border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                Request fixes
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => { if (feedback.trim()) onRevise(feedback.trim()); }}
                disabled={!feedback.trim() || isSubmitting}
                className="flex-1 border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isSubmitting ? 'Sending...' : 'Send fixes'}
              </button>
              <button
                onClick={() => { setRevising(false); setFeedback(''); }}
                className="border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
