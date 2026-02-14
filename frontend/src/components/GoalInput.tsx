'use client';

import { useState } from 'react';
import { useStore } from '@/store';
import { createGoal } from '@/lib/api';
import type { GoalType } from '@/types';

const GOAL_TYPES: { value: GoalType; label: string; hint: string }[] = [
  { value: 'build', label: 'Build', hint: 'Create software from scratch' },
  { value: 'grow', label: 'Grow', hint: 'Newsletter, social, marketing' },
  { value: 'operate', label: 'Operate', hint: 'Monitor, maintain, support' },
  { value: 'custom', label: 'Custom', hint: 'Any other task' },
];

export function GoalInput({ onGoalCreated }: { onGoalCreated?: (goalId: string) => void }) {
  const [input, setInput] = useState('');
  const [type, setType] = useState<GoalType>('build');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const addGoal = useStore((s) => s.addGoal);
  const addActivity = useStore((s) => s.addActivity);

  const handleSubmit = async () => {
    const trimmed = input.trim();
    if (!trimmed || isSubmitting) return;

    setIsSubmitting(true);

    try {
      const response = await createGoal(trimmed, trimmed.slice(0, 80));

      const goal = {
        id: response.id,
        title: trimmed.slice(0, 80),
        description: trimmed,
        type,
        status: 'queued' as const,
        progress: 0,
        currentStep: 'Queued — waiting to start',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      addGoal(goal);
      addActivity({
        id: `act_${Date.now()}`,
        goalId: response.id,
        goalTitle: goal.title,
        type: 'info',
        message: `New goal created: ${goal.title}`,
        timestamp: new Date().toISOString(),
      });

      onGoalCreated?.(response.id);
      setInput('');
    } catch (err) {
      addActivity({
        id: `act_${Date.now()}_err`,
        type: 'error',
        message: `Failed to create goal: ${err instanceof Error ? err.message : 'Unknown error'}`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="border border-border rounded-lg p-4 bg-muted/30">
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.metaKey) handleSubmit();
        }}
        placeholder="Describe what you want built, grown, or operated..."
        className="w-full bg-transparent text-foreground placeholder:text-muted-foreground resize-none outline-none text-sm min-h-[80px]"
        rows={3}
      />
      <div className="flex items-center justify-between mt-3 pt-3 border-t border-border">
        <div className="flex gap-1.5">
          {GOAL_TYPES.map((gt) => (
            <button
              key={gt.value}
              onClick={() => setType(gt.value)}
              title={gt.hint}
              className={`px-2.5 py-1 text-xs rounded-md transition-colors ${
                type === gt.value
                  ? 'bg-accent text-background font-medium'
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              }`}
            >
              {gt.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-muted-foreground font-mono">Cmd+Enter</span>
          <button
            onClick={handleSubmit}
            disabled={!input.trim() || isSubmitting}
            className="px-4 py-1.5 text-xs font-medium rounded-md bg-accent text-background hover:bg-accent-muted disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            {isSubmitting ? 'Sending...' : 'Go'}
          </button>
        </div>
      </div>
    </div>
  );
}
