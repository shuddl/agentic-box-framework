'use client';

import type { Goal } from '@/types';
import { useStore } from '@/store';

interface ProjectCardProps {
  project: Goal;
}

const TYPE_LABELS: Record<string, string> = {
  build: 'Web App',
  pitch_deck: 'Pitch Deck',
  grow: 'Growth Plan',
  operate: 'Ops Runbook',
  plan_only: 'Plan',
};

const STATUS_LABELS: Record<string, string> = {
  queued: 'Queued',
  planning: 'Planning',
  building: 'Building',
  deploying: 'Deploying',
  growing: 'Growing',
  operating: 'Operating',
  completed: 'Completed',
  failed: 'Failed',
  paused: 'Paused',
};

export default function ProjectCard({ project }: ProjectCardProps) {
  const setSelectedProject = useStore((s) => s.setSelectedProject);
  const setPreviewUrl = useStore((s) => s.setPreviewUrl);

  const handleClick = () => {
    setSelectedProject(project.id);
    if (project.previewUrl) {
      setPreviewUrl(project.previewUrl);
    }
  };

  const isActive = ['planning', 'building', 'deploying', 'growing', 'operating'].includes(project.status);
  const timeAgo = formatTimeAgo(project.updatedAt);

  return (
    <button
      onClick={handleClick}
      className="group relative flex h-full flex-col gap-3 border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-4 text-left transition-all duration-150 hover:border-[var(--border-strong)] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0 active:translate-y-0 active:scale-[0.98]"
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-medium text-[var(--text-primary)] leading-snug tracking-tight">
          {(project.description && project.description.length > (project.title || '').length)
            ? project.description
            : (project.title || project.description || 'Untitled')}
        </h3>
        {isActive && (
          <div className="h-2.5 w-2.5 shrink-0 bg-[var(--accent)] animate-pulse-dot mt-0.5" />
        )}
      </div>

      {/* Type badge + time — monospaced */}
      <div className="flex items-center gap-3">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)]">
          {TYPE_LABELS[project.type] || project.type}
        </span>
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
          {timeAgo}
        </span>
      </div>

      {/* Progress bar — hard edges */}
      {project.progress > 0 && (
        <div className="h-0.5 w-full bg-[var(--border)]">
          <div
            className="h-full bg-[var(--text-primary)] transition-all duration-500"
            style={{ width: `${Math.min(100, project.progress)}%` }}
          />
        </div>
      )}

      {/* Status — monospaced */}
      <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
        {STATUS_LABELS[project.status] || project.status}
        {project.currentStep && ` / ${project.currentStep}`}
      </span>

      {/* Hover arrow indicator */}
      <div className="flex justify-end">
        <svg
          width="14" height="14" viewBox="0 0 14 14" fill="none"
          className="text-[var(--text-tertiary)] transition-all group-hover:text-[var(--accent)] group-hover:translate-x-0.5"
        >
          <path d="M3 7h8M8 4l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
        </svg>
      </div>
    </button>
  );
}

function formatTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}
