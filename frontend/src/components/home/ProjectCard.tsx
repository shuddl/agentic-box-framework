'use client';

import type { Goal } from '@/types';
import { useStore } from '@/store';

interface ProjectCardProps {
  project: Goal;
}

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

const TYPE_COLORS: Record<string, string> = {
  build: 'bg-[var(--accent-soft)] text-[var(--accent)]',
  grow: 'bg-[var(--success-soft)] text-[var(--success)]',
  operate: 'bg-[var(--warning-soft)] text-[var(--warning)]',
  custom: 'bg-[var(--surface)] text-[var(--text-secondary)]',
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
      className="group flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4 text-left transition-all hover:border-[var(--border-hover)] hover:bg-[var(--bg-tertiary)] hover:shadow-lg hover:shadow-black/10 hover:scale-[1.01]"
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-medium text-[var(--text-primary)] line-clamp-2 leading-snug">
          {project.title || project.description?.slice(0, 60) || 'Untitled'}
        </h3>
        {isActive && (
          <div className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)] animate-pulse-dot mt-1" />
        )}
      </div>

      {/* Type badge + time */}
      <div className="flex items-center gap-2">
        <span className={`rounded-md px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider ${TYPE_COLORS[project.type] || TYPE_COLORS.custom}`}>
          {project.type}
        </span>
        <span className="text-[10px] text-[var(--text-tertiary)]">{timeAgo}</span>
      </div>

      {/* Progress bar */}
      {project.progress > 0 && (
        <div className="h-1 w-full rounded-full bg-[var(--surface)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
            style={{ width: `${Math.min(100, project.progress)}%` }}
          />
        </div>
      )}

      {/* Status */}
      <span className="text-[10px] text-[var(--text-tertiary)]">
        {STATUS_LABELS[project.status] || project.status}
        {project.currentStep && ` — ${project.currentStep}`}
      </span>
    </button>
  );
}

function formatTimeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
