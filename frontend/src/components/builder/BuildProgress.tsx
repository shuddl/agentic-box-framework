'use client';

import type { BuildStep } from '@/types';

interface BuildProgressProps {
  steps: BuildStep[];
}

function StepIcon({ status }: { status: BuildStep['status'] }) {
  if (status === 'completed') {
    return (
      <div className="animate-check-in flex h-3.5 w-3.5 items-center justify-center bg-[var(--success)]">
        <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
          <path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="square" />
        </svg>
      </div>
    );
  }
  if (status === 'running') {
    return (
      <div className="flex h-3.5 w-3.5 items-center justify-center">
        <div className="h-2.5 w-2.5 animate-pulse-dot bg-[var(--accent)]" />
      </div>
    );
  }
  if (status === 'failed') {
    return (
      <div className="flex h-3.5 w-3.5 items-center justify-center bg-[var(--error)]">
        <svg width="7" height="7" viewBox="0 0 8 8" fill="none">
          <path d="M2 2l4 4M6 2l-4 4" stroke="white" strokeWidth="1.5" strokeLinecap="square" />
        </svg>
      </div>
    );
  }
  return (
    <div className="flex h-3.5 w-3.5 items-center justify-center">
      <div className="h-2 w-2 border border-[var(--text-tertiary)]" />
    </div>
  );
}

export default function BuildProgress({ steps }: BuildProgressProps) {
  const completed = steps.filter((s) => s.status === 'completed').length;

  return (
    <div className="flex flex-col gap-2 py-1">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-[var(--text-secondary)]">Plan</span>
        <span className="font-mono text-[10px] tracking-[0.1em] text-[var(--text-tertiary)]">
          {completed}/{steps.length}
        </span>
      </div>

      {/* Progress bar */}
      <div className="h-px w-full bg-[var(--border)]">
        <div
          className="h-full bg-[var(--text-primary)] transition-all duration-300"
          style={{ width: steps.length > 0 ? `${(completed / steps.length) * 100}%` : '0%' }}
        />
      </div>

      {/* Steps */}
      {steps.map((step, i) => (
        <div
          key={step.id}
          className="flex items-start gap-2.5 animate-message-enter"
          style={{ animationDelay: `${i * 40}ms` }}
        >
          <div className="mt-0.5 shrink-0">
            <StepIcon status={step.status} />
          </div>
          <span
            className={`font-mono text-[11px] leading-snug ${
              step.status === 'completed'
                ? 'text-[var(--text-tertiary)] line-through'
                : step.status === 'running'
                ? 'text-[var(--text-primary)]'
                : step.status === 'failed'
                ? 'text-[var(--error)]'
                : 'text-[var(--text-tertiary)]'
            }`}
          >
            {step.description}
          </span>
        </div>
      ))}
    </div>
  );
}
