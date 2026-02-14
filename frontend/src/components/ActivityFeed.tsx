'use client';

import { useStore } from '@/store';
import type { ActivityEvent } from '@/types';

const TYPE_STYLES: Record<string, string> = {
  info: 'border-l-muted-foreground',
  success: 'border-l-accent',
  warning: 'border-l-warning',
  error: 'border-l-danger',
  step: 'border-l-accent',
};

const TYPE_DOTS: Record<string, string> = {
  info: 'bg-muted-foreground',
  success: 'bg-accent',
  warning: 'bg-warning',
  error: 'bg-danger',
  step: 'bg-accent',
};

function ActivityItem({ event }: { event: ActivityEvent }) {
  const time = new Date(event.timestamp);
  const timeStr = time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <div className={`border-l-2 ${TYPE_STYLES[event.type]} pl-3 py-1.5`}>
      <div className="flex items-center gap-2">
        <span className={`w-1.5 h-1.5 rounded-full ${TYPE_DOTS[event.type]} flex-shrink-0`} />
        <span className="text-[10px] text-muted-foreground font-mono">{timeStr}</span>
        {event.goalTitle && (
          <span className="text-[10px] text-accent font-mono truncate">{event.goalTitle}</span>
        )}
      </div>
      <p className="text-xs text-foreground mt-0.5 ml-3.5">{event.message}</p>
      {event.detail && (
        <p className="text-[10px] text-muted-foreground mt-0.5 ml-3.5 font-mono">{event.detail}</p>
      )}
    </div>
  );
}

export function ActivityFeed() {
  const activity = useStore((s) => s.activity);
  const isConnected = useStore((s) => s.isConnected);

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-xs font-mono font-bold tracking-wider text-muted-foreground uppercase">Activity</h2>
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${isConnected ? 'bg-accent animate-pulse-dot' : 'bg-danger'}`} />
          <span className="text-[10px] text-muted-foreground font-mono">
            {isConnected ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto space-y-1 min-h-0">
        {activity.length === 0 ? (
          <div className="flex items-center justify-center h-32 text-muted-foreground">
            <p className="text-xs font-mono">Waiting for activity...</p>
          </div>
        ) : (
          activity.map((event) => <ActivityItem key={event.id} event={event} />)
        )}
      </div>
    </div>
  );
}
