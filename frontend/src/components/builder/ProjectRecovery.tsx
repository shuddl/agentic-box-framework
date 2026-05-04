'use client';

import type { Goal } from '@/types';

interface ProjectRecoveryProps {
  project: Goal | undefined;
  error?: string | null;
}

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
        <a
          href="/"
          className="mt-2 font-mono text-[10px] text-[var(--accent)] hover:underline"
        >
          Back to projects
        </a>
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
        <p className="font-mono text-[10px] text-[var(--error)] text-center max-w-sm break-words">
          {error}
        </p>
      )}

      <div className="flex flex-col items-center gap-1 mt-2">
        <span className="font-mono text-[10px] text-[var(--text-muted)]">
          Status: {project.status} | Step: {project.currentStep || '?'}/{project.totalSteps || '?'}
        </span>
        <span className="font-mono text-[10px] text-[var(--text-muted)]">
          Last updated: {new Date(project.updatedAt).toLocaleString()}
        </span>
      </div>

      <div className="flex flex-col items-center gap-2 mt-4 max-w-xs text-center">
        {isFailed && (
          <p className="font-mono text-[10px] text-[var(--text-secondary)]">
            Create a new project with the same goal to retry, or refine your instructions to avoid this error.
          </p>
        )}
        {isPartial && (
          <p className="font-mono text-[10px] text-[var(--text-secondary)]">
            This build was interrupted. It may resume automatically, or you can start fresh with a new project.
          </p>
        )}
        <a
          href="/"
          className="mt-2 font-mono text-[10px] text-[var(--accent)] hover:underline"
        >
          Back to projects
        </a>
      </div>
    </div>
  );
}
