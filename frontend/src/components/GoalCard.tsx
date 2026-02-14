'use client';

import type { Goal } from '@/types';

const STATUS_COLORS: Record<string, string> = {
  queued: 'text-muted-foreground',
  planning: 'text-accent',
  building: 'text-accent',
  deploying: 'text-warning',
  growing: 'text-accent',
  operating: 'text-accent',
  completed: 'text-accent',
  failed: 'text-danger',
  paused: 'text-warning',
};

const TYPE_LABELS: Record<string, string> = {
  build: 'BUILD',
  grow: 'GROW',
  operate: 'OPS',
  custom: 'TASK',
};

export function GoalCard({ goal }: { goal: Goal }) {
  const isActive = ['planning', 'building', 'deploying', 'growing', 'operating'].includes(goal.status);

  return (
    <div className="border border-border rounded-lg p-3 bg-muted/20 hover:bg-muted/40 transition-colors">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[10px] font-mono font-bold tracking-wider text-accent bg-accent/10 px-1.5 py-0.5 rounded">
              {TYPE_LABELS[goal.type] || 'TASK'}
            </span>
            <span className={`text-[10px] font-mono uppercase ${STATUS_COLORS[goal.status]}`}>
              {isActive && <span className="inline-block w-1.5 h-1.5 rounded-full bg-accent mr-1 animate-pulse-dot" />}
              {goal.status}
            </span>
          </div>
          <p className="text-sm font-medium text-foreground truncate">{goal.title}</p>
          <p className="text-xs text-muted-foreground mt-0.5 truncate">{goal.currentStep}</p>
        </div>
      </div>

      {goal.progress > 0 && (
        <div className="mt-2.5">
          <div className="h-1 bg-muted rounded-full overflow-hidden">
            <div
              className="h-full bg-accent rounded-full transition-all duration-500"
              style={{ width: `${goal.progress}%` }}
            />
          </div>
          <p className="text-[10px] text-muted-foreground mt-1 text-right font-mono">{goal.progress}%</p>
        </div>
      )}

      {goal.previewUrl && (
        <a
          href={goal.previewUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-block mt-2 text-[10px] text-accent hover:underline font-mono"
        >
          Live Preview &rarr;
        </a>
      )}
    </div>
  );
}
