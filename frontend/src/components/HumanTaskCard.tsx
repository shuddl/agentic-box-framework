'use client';

import { useStore } from '@/store';
import { completeHumanTask as completeHumanTaskApi, trackAnalytics } from '@/lib/api';
import type { HumanTask } from '@/types';

const PRIORITY_STYLES: Record<string, { badge: string; border: string }> = {
  critical: { badge: 'text-[var(--danger)]', border: 'border-[rgba(240,128,128,0.45)]' },
  high: { badge: 'text-[var(--warning)]', border: 'border-[rgba(244,194,120,0.42)]' },
  medium: { badge: 'text-[var(--accent)]', border: 'border-[var(--border)]' },
  low: { badge: 'text-[var(--muted-foreground)]', border: 'border-[var(--border)]' },
};

export function HumanTaskCard({ task }: { task: HumanTask }) {
  const completeHumanTask = useStore((s) => s.completeHumanTask);
  const addActivity = useStore((s) => s.addActivity);
  const style = PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.medium;

  const handleComplete = async () => {
    try {
      await completeHumanTaskApi(task.id);
      await trackAnalytics([{ name: 'human_task_completed', properties: { goalId: task.goalId, taskId: task.id } }]).catch(() => {});
      completeHumanTask(task.id);
      addActivity({
        id: `act_${Date.now()}`,
        goalId: task.goalId,
        goalTitle: task.goalTitle,
        type: 'success',
        milestoneType: 'approval',
        message: `Approval completed: ${task.task.slice(0, 60)}`,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      addActivity({
        id: `act_${Date.now()}_human_err`,
        goalId: task.goalId,
        goalTitle: task.goalTitle,
        type: 'error',
        milestoneType: 'system',
        message: `Failed to complete approval: ${error instanceof Error ? error.message : 'Unknown error'}`,
        timestamp: new Date().toISOString(),
      });
    }
  };

  if (task.status === 'completed') return null;

  return (
    <article className={`panel p-3 ${style.border}`}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <div>
          <p className="mono-face text-[10px] uppercase tracking-[0.16em] text-[var(--muted-foreground)]">Decide</p>
          <h3 className="display-face text-base text-[var(--foreground)]">Approval needed</h3>
        </div>
        <span className={`mono-face text-[10px] uppercase ${style.badge}`}>{task.priority}</span>
      </div>

      <p className="text-sm text-[var(--foreground)]">{task.task}</p>

      <div className="mt-2 space-y-2">
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2">
          <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Blocker</p>
          <p className="text-xs text-[var(--foreground-soft)]">{task.reason}</p>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-2">
          <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Unlocks next</p>
          <p className="text-xs text-[var(--foreground-soft)]">{task.afterCompletion}</p>
        </div>
      </div>

      <div className="flex items-center justify-between mt-3">
        <span className="mono-face text-[10px] text-[var(--muted-foreground)]">{task.goalTitle}</span>
        <button
          onClick={handleComplete}
          className="px-3 py-1 rounded-full border border-[var(--accent)] text-[11px] mono-face text-[var(--foreground)] hover:bg-[var(--surface-strong)]"
        >
          Complete Approval
        </button>
      </div>
    </article>
  );
}
