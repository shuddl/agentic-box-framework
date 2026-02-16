'use client';

import { useState } from 'react';
import { useStore } from '@/store';
import { createGoal } from '@/lib/api';
import type { GoalPriority, GoalType } from '@/types';

const GOAL_TYPES: { value: GoalType; label: string }[] = [
  { value: 'build', label: 'Build' },
  { value: 'grow', label: 'Grow' },
  { value: 'operate', label: 'Operate' },
  { value: 'custom', label: 'Custom' },
];

const PRIORITIES: GoalPriority[] = ['critical', 'high', 'medium', 'low'];

const DELIVERABLES = ['Web app preview', 'Research report', 'Automation flow', 'Content pack', 'Client handoff'];
const PROVIDERS = ['anthropic', 'openai', 'github', 'stripe', 'resend'] as const;
type Provider = (typeof PROVIDERS)[number];

export function GoalInput({ onGoalCreated }: { onGoalCreated?: (goalId: string) => void }) {
  const [input, setInput] = useState('');
  const [type, setType] = useState<GoalType>('build');
  const [priority, setPriority] = useState<GoalPriority>('high');
  const [deliverableType, setDeliverableType] = useState('Web app preview');
  const [deadline, setDeadline] = useState('');
  const [checkpointMode, setCheckpointMode] = useState<'phase' | 'milestone'>('phase');
  const [providerKeysRequired, setProviderKeysRequired] = useState<Provider[]>(['anthropic']);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const addGoal = useStore((s) => s.addGoal);
  const addActivity = useStore((s) => s.addActivity);

  const handleSubmit = async () => {
    const trimmed = input.trim();
    if (!trimmed || isSubmitting) return;

    setIsSubmitting(true);

    try {
      const response = await createGoal(trimmed, trimmed.slice(0, 80), type, checkpointMode, {
        providerKeysRequired,
        deployTarget: 'cloudflare_managed',
      });

      const goal = {
        id: response.id,
        title: trimmed.slice(0, 80),
        description: trimmed,
        type,
        status: 'queued' as const,
        progress: 0,
        currentStep: 'Queued - waiting to start',
        deliverableType,
        priority,
        deadline: deadline || undefined,
        checkpointState: 'idle' as const,
        pendingCommentCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      addGoal(goal);
      addActivity({
        id: `act_${Date.now()}`,
        goalId: response.id,
        goalTitle: goal.title,
        type: 'info',
        milestoneType: 'define',
        message: `Defined: ${goal.title}`,
        detail: `${goal.type.toUpperCase()} | ${goal.deliverableType} | ${goal.priority.toUpperCase()}`,
        timestamp: new Date().toISOString(),
      });

      onGoalCreated?.(response.id);
      setInput('');
    } catch (err) {
      addActivity({
        id: `act_${Date.now()}_err`,
        type: 'error',
        milestoneType: 'system',
        message: `Failed to create goal: ${err instanceof Error ? err.message : 'Unknown error'}`,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="panel-strong surface-glow p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm display-face text-[var(--foreground)]">Define</h3>
        <span className="mono-face text-[10px] text-[var(--muted-foreground)]">Founder Loop</span>
      </div>

      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.metaKey) handleSubmit();
        }}
        placeholder="Describe the outcome you need. Example: Build a conversion-focused launch page and deliver a live preview by Friday."
        className="w-full bg-transparent text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] resize-none outline-none text-sm min-h-[96px]"
        rows={4}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
        <div className="flex flex-wrap gap-1.5">
          {GOAL_TYPES.map((gt) => (
            <button
              key={gt.value}
              onClick={() => setType(gt.value)}
              className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                type === gt.value
                  ? 'border-[var(--accent)] bg-[var(--surface-strong)] text-[var(--foreground)]'
                  : 'border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              {gt.label}
            </button>
          ))}
        </div>

        <select
          value={deliverableType}
          onChange={(e) => setDeliverableType(e.target.value)}
          className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
        >
          {DELIVERABLES.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>

        <select
          value={priority}
          onChange={(e) => setPriority(e.target.value as GoalPriority)}
          className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
        >
          {PRIORITIES.map((item) => (
            <option key={item} value={item}>
              Priority: {item}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
          className="bg-[var(--surface)] border border-[var(--border)] rounded-md px-2 py-1.5 text-xs text-[var(--foreground)]"
        />
      </div>

      <div className="mt-3 panel p-2">
        <p className="mono-face text-[10px] text-[var(--muted-foreground)] mb-1">Execution controls</p>
        <div className="flex flex-wrap gap-1.5 mb-2">
          {(['phase', 'milestone'] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => setCheckpointMode(mode)}
              className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                checkpointMode === mode
                  ? 'border-[var(--accent)] bg-[var(--surface-strong)] text-[var(--foreground)]'
                  : 'border-[var(--border)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
              }`}
            >
              Checkpoint: {mode}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PROVIDERS.map((provider) => {
            const enabled = providerKeysRequired.includes(provider);
            return (
              <button
                key={provider}
                onClick={() =>
                  setProviderKeysRequired((current) =>
                    current.includes(provider) ? current.filter((p) => p !== provider) : [...current, provider]
                  )
                }
                className={`px-2.5 py-1 text-[10px] uppercase rounded-full border transition-colors ${
                  enabled
                    ? 'border-[var(--accent)] text-[var(--foreground)]'
                    : 'border-[var(--border)] text-[var(--muted-foreground)]'
                }`}
              >
                {enabled ? 'Key required:' : 'Optional:'} {provider}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between mt-3 pt-3 border-t border-[var(--border)]">
        <span className="mono-face text-[10px] text-[var(--muted-foreground)]">Cmd+Enter to launch</span>
        <button
          onClick={handleSubmit}
          disabled={!input.trim() || isSubmitting}
          className="px-4 py-1.5 text-xs font-medium rounded-full border border-[var(--accent)] text-[var(--foreground)] hover:bg-[var(--surface-strong)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        >
          {isSubmitting ? 'Launching...' : 'Launch Goal'}
        </button>
      </div>
    </div>
  );
}
