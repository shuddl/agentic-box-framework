'use client';

import { useStore } from '@/store';
import type { ActivityEvent, MilestoneType } from '@/types';

const MILESTONE_LABEL: Record<MilestoneType, string> = {
  define: 'Define',
  plan: 'Plan',
  execute: 'Execute',
  preview: 'Preview',
  approval: 'Decide',
  deliver: 'Deliver',
  system: 'System',
};

const TYPE_DOTS: Record<string, string> = {
  info: 'bg-[var(--muted-foreground)]',
  success: 'bg-[var(--ok)]',
  warning: 'bg-[var(--warning)]',
  error: 'bg-[var(--danger)]',
  step: 'bg-[var(--accent)]',
};

function ActivityItem({ event, index }: { event: ActivityEvent; index: number }) {
  const time = new Date(event.timestamp);
  const timeStr = time.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <article
      className="panel p-3 timeline-enter"
      style={{ animationDelay: `${Math.min(index * 35, 320)}ms` }}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <span className={`w-2 h-2 rounded-full ${TYPE_DOTS[event.type]} flex-shrink-0`} />
          <span className="mono-face text-[10px] uppercase text-[var(--muted-foreground)] tracking-[0.12em]">
            {MILESTONE_LABEL[event.milestoneType || 'system']}
          </span>
          {event.goalTitle && (
            <span className="mono-face text-[10px] text-[var(--foreground-soft)] truncate">{event.goalTitle}</span>
          )}
        </div>
        <span className="mono-face text-[10px] text-[var(--muted-foreground)]">{timeStr}</span>
      </div>

      <p className="text-sm text-[var(--foreground)]">{event.message}</p>
      {event.detail && <p className="text-xs mt-1 text-[var(--foreground-soft)] line-clamp-2">{event.detail}</p>}
    </article>
  );
}

export function ActivityFeed() {
  const activity = useStore((s) => s.activity);
  const isConnected = useStore((s) => s.isConnected);
  const warningCount = activity.filter((event) => event.type === 'warning').length;
  const errorCount = activity.filter((event) => event.type === 'error').length;
  const latestSystemEvent = activity.find((event) => event.milestoneType === 'system');

  return (
    <div className="panel-strong p-4 h-full flex flex-col">
      <div className="flex items-center justify-between mb-3">
        <h2 className="display-face text-xl text-[var(--foreground)]">Execute</h2>
        <div className="flex items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${isConnected ? 'bg-[var(--ok)] animate-pulse-dot' : 'bg-[var(--danger)]'}`}
          />
          <span className="mono-face text-[10px] tracking-[0.15em] text-[var(--muted-foreground)]">
            {isConnected ? 'LIVE STREAM' : 'DISCONNECTED'}
          </span>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 mb-3">
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2">
          <p className="mono-face text-[9px] text-[var(--muted-foreground)]">Warnings</p>
          <p className="display-face text-base leading-none">{warningCount}</p>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2">
          <p className="mono-face text-[9px] text-[var(--muted-foreground)]">Errors</p>
          <p className="display-face text-base leading-none">{errorCount}</p>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2">
          <p className="mono-face text-[9px] text-[var(--muted-foreground)]">System</p>
          <p className="text-[10px] text-[var(--foreground-soft)] truncate">
            {latestSystemEvent?.message || 'Healthy'}
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-2 min-h-0 pr-1">
        {activity.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <div className="text-center max-w-xs">
              <p className="display-face text-lg text-[var(--foreground)] mb-1">No active timeline yet</p>
              <p className="text-xs text-[var(--muted-foreground)]">
                Define a goal to start the founder loop. Milestones, previews, and approval prompts will appear here.
              </p>
            </div>
          </div>
        ) : (
          activity.map((event, i) => <ActivityItem key={event.id} event={event} index={i} />)
        )}
      </div>
    </div>
  );
}
