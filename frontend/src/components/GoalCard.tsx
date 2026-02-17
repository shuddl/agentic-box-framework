'use client';

import type { Goal } from '@/types';

const STATUS_LABELS: Record<string, string> = {
  queued: 'Queued',
  planning: 'Planning',
  building: 'Executing',
  deploying: 'Deploying',
  growing: 'Growing',
  operating: 'Operating',
  completed: 'Delivered',
  failed: 'Failed',
  paused: 'Paused',
};

const PRIORITY_CLASS: Record<string, string> = {
  critical: 'text-[var(--danger)]',
  high: 'text-[var(--warning)]',
  medium: 'text-[var(--accent)]',
  low: 'text-[var(--muted-foreground)]',
};

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8787';

export function GoalCard({ goal }: { goal: Goal }) {
  const isActive = ['planning', 'building', 'deploying', 'growing', 'operating'].includes(goal.status);
  const progress = Math.max(0, Math.min(goal.progress, 100));

  return (
    <article className="panel surface-glow p-3 transition-transform hover:-translate-y-[1px]">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <p className="mono-face text-[10px] uppercase tracking-[0.15em] text-[var(--muted-foreground)]">Deliver</p>
          <h3 className="display-face text-base leading-tight text-[var(--foreground)]">{goal.title}</h3>
        </div>
        <div className="text-right">
          <p className="mono-face text-[10px] text-[var(--muted-foreground)]">{STATUS_LABELS[goal.status] || goal.status}</p>
          {isActive && <span className="inline-block w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse-dot" />}
        </div>
      </div>

      <p className="text-xs text-[var(--foreground-soft)] mb-2 line-clamp-2">{goal.currentStep}</p>
      <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-2">
        Checkpoint: {goal.checkpointState || 'idle'}{goal.pendingCommentCount ? ` · queued notes: ${goal.pendingCommentCount}` : ''}
      </p>
      <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-2">
        Foundation: {goal.foundationStatus || 'needs_review'}{goal.outcomeStatus ? ` · outcome: ${goal.outcomeStatus}` : ''}
      </p>

      <div className="grid grid-cols-2 gap-2 mb-2">
        <div className="rounded-md border border-[var(--border)] p-2 bg-[var(--surface)]">
          <p className="mono-face text-[10px] text-[var(--muted-foreground)]">Type</p>
          <p className="text-xs text-[var(--foreground)] uppercase">{goal.type}</p>
        </div>
        <div className="rounded-md border border-[var(--border)] p-2 bg-[var(--surface)]">
          <p className="mono-face text-[10px] text-[var(--muted-foreground)]">Priority</p>
          <p className={`text-xs uppercase ${PRIORITY_CLASS[goal.priority || 'medium']}`}>{goal.priority || 'medium'}</p>
        </div>
      </div>

      <div className="mb-2">
        <div className="h-1.5 rounded-full bg-[var(--surface)] overflow-hidden">
          <div
            className="h-full bg-[linear-gradient(90deg,#f4f1ea_0%,#c4bda8_100%)] transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="flex justify-between mt-1 text-[10px] mono-face text-[var(--muted-foreground)]">
          <span>{goal.deliverableType || 'Deliverable pending'}</span>
          <span>{progress}%</span>
        </div>
      </div>

      <div className="flex gap-2 flex-wrap pt-1">
        {goal.previewUrl ? (
          <a
            href={goal.previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] px-2.5 py-1 rounded-full border border-[var(--accent)] text-[var(--foreground)] hover:bg-[var(--surface-strong)] mono-face"
          >
            Open Preview
          </a>
        ) : (
          <button
            disabled
            className="text-[10px] px-2.5 py-1 rounded-full border border-[var(--border)] text-[var(--muted-foreground)] mono-face"
          >
            Preview Pending
          </button>
        )}
        <a
          href={`${API_BASE}/api/tasks/${goal.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[10px] px-2.5 py-1 rounded-full border border-[var(--border)] text-[var(--foreground-soft)] hover:text-[var(--foreground)] mono-face"
        >
          View Deliverables
        </a>
      </div>
    </article>
  );
}
