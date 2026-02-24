'use client';

import type { BuildStep } from '@/types';

interface BuildProgressProps {
  steps: BuildStep[];
}

function StepIcon({ status }: { status: BuildStep['status'] }) {
  if (status === 'completed') {
    return (
      <div className="animate-check-in flex h-4 w-4 items-center justify-center rounded-full bg-[var(--success)]">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    );
  }
  if (status === 'running') {
    return (
      <div className="flex h-4 w-4 items-center justify-center">
        <div className="h-3 w-3 animate-pulse-dot rounded-full bg-[var(--accent)]" />
      </div>
    );
  }
  if (status === 'failed') {
    return (
      <div className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--error)]">
        <svg width="8" height="8" viewBox="0 0 8 8" fill="none">
          <path d="M2 2l4 4M6 2l-4 4" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </div>
    );
  }
  return (
    <div className="flex h-4 w-4 items-center justify-center">
      <div className="h-2.5 w-2.5 rounded-full border border-[var(--text-tertiary)]" />
    </div>
  );
}

export default function BuildProgress({ steps }: BuildProgressProps) {
  return (
    <div className="flex flex-col gap-1.5 py-1">
      <span className="text-xs font-medium text-[var(--text-secondary)] uppercase tracking-wider">Plan</span>
      {steps.map((step) => (
        <div key={step.id} className="flex items-start gap-2 pl-0.5">
          <div className="mt-0.5 shrink-0">
            <StepIcon status={step.status} />
          </div>
          <span
            className={`text-sm leading-snug ${
              step.status === 'completed'
                ? 'text-[var(--text-secondary)]'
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
