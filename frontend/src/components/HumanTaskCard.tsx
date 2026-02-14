'use client';

import { useStore } from '@/store';
import type { HumanTask } from '@/types';

const PRIORITY_STYLES: Record<string, { badge: string; border: string }> = {
  critical: { badge: 'bg-danger/20 text-danger', border: 'border-danger/30' },
  high: { badge: 'bg-warning/20 text-warning', border: 'border-warning/30' },
  medium: { badge: 'bg-accent/20 text-accent', border: 'border-border' },
  low: { badge: 'bg-muted text-muted-foreground', border: 'border-border' },
};

export function HumanTaskCard({ task }: { task: HumanTask }) {
  const completeHumanTask = useStore((s) => s.completeHumanTask);
  const addActivity = useStore((s) => s.addActivity);
  const style = PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.medium;

  const handleComplete = () => {
    completeHumanTask(task.id);
    addActivity({
      id: `act_${Date.now()}`,
      goalId: task.goalId,
      goalTitle: task.goalTitle,
      type: 'success',
      message: `Human task completed: ${task.task.slice(0, 60)}`,
      timestamp: new Date().toISOString(),
    });
  };

  if (task.status === 'completed') return null;

  return (
    <div className={`border ${style.border} rounded-lg p-3 bg-muted/20`}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${style.badge}`}>
          {task.priority.toUpperCase()}
        </span>
        {task.timeSensitive && (
          <span className="text-[10px] font-mono text-warning">TIME-SENSITIVE</span>
        )}
      </div>

      <p className="text-sm font-medium text-foreground">{task.task}</p>

      <div className="mt-2 space-y-1.5">
        <div>
          <p className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">Why you</p>
          <p className="text-xs text-muted-foreground">{task.reason}</p>
        </div>
        {task.context && (
          <div>
            <p className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">Context</p>
            <p className="text-xs text-muted-foreground">{task.context}</p>
          </div>
        )}
        <div>
          <p className="text-[10px] font-mono text-muted-foreground uppercase tracking-wider">After you complete this</p>
          <p className="text-xs text-muted-foreground">{task.afterCompletion}</p>
        </div>
      </div>

      <div className="flex items-center justify-between mt-3 pt-2 border-t border-border">
        <span className="text-[10px] text-accent font-mono">{task.goalTitle}</span>
        <button
          onClick={handleComplete}
          className="px-3 py-1 text-[10px] font-mono font-bold rounded bg-accent text-background hover:bg-accent-muted transition-colors"
        >
          DONE
        </button>
      </div>
    </div>
  );
}
