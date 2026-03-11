'use client';

import type { Goal } from '@/types';

interface ProjectRecoveryProps {
  project: Goal | undefined;
  error?: string | null;
}

/**
 * Shown when a project cannot be fully loaded or has incomplete/failed state.
 *
 * Assumptions:
 *   - A project can be in states: completed, failed, partial (in-progress that was interrupted)
 *   - Failed projects should show the error and offer rebuild
 *   - Partial projects should show last checkpoint state
 *   - Missing projects should show a clear message
 */
export default function ProjectRecovery({ project, error }: ProjectRecoveryProps) {
  if (!project) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8">
        <div className="h-12 w-12 border-2 border-[var(--border)] flex items-center justify-center">
          <span className="text-lg text-[var(--text-tertiary)]">?</span>
        </div>
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] text-center">
          Project not found
        </p>
        <p className="font-mono text-[10px] text-[var(--text-muted)] text-center max-w-xs">
          This project may have been deleted or is still loading.
        </p>
      </div>
    );
  }

  const isFailed = project.status === 'failed';
  const isPartial = !['completed', 'failed'].includes(project.status) && !project.previewUrl;

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-8">
      <div className={`h-12 w-12 border-2 flex items-center justify-center ${
        isFailed ? 'border-[var(--error)]' : 'border-[var(--warning)]'
      }`}>
        <span className={`text-lg ${isFailed ? 'text-[var(--error)]' : 'text-[var(--warning)]'}`}>
          {isFailed ? '!' : '~'}
        </span>
      </div>

      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] text-center">
        {isFailed ? 'Build failed' : isPartial ? 'Build incomplete' : 'Preview unavailable'}
      </p>

      {error && (
        <p className="font-mono text-[10px] text-[var(--error)] text-center max-w-sm">
          {error}
        </p>
      )}

      <div className="flex flex-col items-center gap-2 mt-2">
        <span className="font-mono text-[10px] text-[var(--text-muted)]">
          Status: {project.status} | Step: {project.currentStep || '?'}/{project.totalSteps || '?'}
        </span>
      </div>
    </div>
  );
}
