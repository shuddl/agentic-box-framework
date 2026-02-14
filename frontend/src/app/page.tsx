'use client';

import { useCallback, useRef, useEffect } from 'react';
import { useStore } from '@/store';
import { streamGoal } from '@/lib/api';
import type { GoalStatus } from '@/types';
import { GoalInput } from '@/components/GoalInput';
import { GoalCard } from '@/components/GoalCard';
import { ActivityFeed } from '@/components/ActivityFeed';
import { HumanTaskCard } from '@/components/HumanTaskCard';

export default function CommandCenter() {
  const goals = useStore((s) => s.goals);
  const humanTasks = useStore((s) => s.humanTasks);
  const updateGoal = useStore((s) => s.updateGoal);
  const addActivity = useStore((s) => s.addActivity);
  const setConnected = useStore((s) => s.setConnected);
  const pendingTasks = humanTasks.filter((t) => t.status === 'pending');
  const cleanups = useRef<Map<string, () => void>>(new Map());

  useEffect(() => {
    const map = cleanups.current;
    return () => {
      map.forEach((cleanup) => cleanup());
    };
  }, []);

  const handleGoalCreated = useCallback(
    (goalId: string) => {
      setConnected(true);

      const goal = useStore.getState().goals.find((g) => g.id === goalId);
      const goalTitle = goal?.title || goalId;

      const cleanup = streamGoal(goalId, {
        onStatus: (data) => {
          updateGoal(goalId, {
            status: data.status as GoalStatus,
            currentStep: data.message || data.status,
            updatedAt: new Date().toISOString(),
          });
          addActivity({
            id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            goalId,
            goalTitle,
            type: 'info',
            message: data.message || `Status: ${data.status}`,
            timestamp: new Date().toISOString(),
          });
        },

        onPlan: (data) => {
          const steps = data.plan.steps;
          updateGoal(goalId, {
            status: 'planning',
            currentStep: `Planning: ${steps.length} steps identified`,
            updatedAt: new Date().toISOString(),
          });
          addActivity({
            id: `act_${Date.now()}_plan`,
            goalId,
            goalTitle,
            type: 'step',
            message: `Plan created with ${steps.length} steps`,
            detail: steps.map((s, i) => `${i + 1}. ${s.description}`).join(' | '),
            timestamp: new Date().toISOString(),
          });
        },

        onStep: (data) => {
          const progress = Math.round((data.stepNumber / 8) * 100);
          updateGoal(goalId, {
            status: 'building',
            progress: Math.min(progress, 95),
            currentStep: data.description,
            updatedAt: new Date().toISOString(),
          });
          addActivity({
            id: `act_${Date.now()}_s${data.stepNumber}`,
            goalId,
            goalTitle,
            type: data.status === 'completed' ? 'success' : 'step',
            message: `Step ${data.stepNumber}: ${data.description}`,
            detail: `${data.action} — ${data.status}`,
            timestamp: new Date().toISOString(),
          });
        },

        onArtifact: (data) => {
          addActivity({
            id: `act_${Date.now()}_art`,
            goalId,
            goalTitle,
            type: 'success',
            message: `Artifact: ${data.filename}`,
            detail: `${(data.size / 1024).toFixed(1)}KB`,
            timestamp: new Date().toISOString(),
          });
        },

        onComplete: (data) => {
          updateGoal(goalId, {
            status: 'completed',
            progress: 100,
            currentStep: 'Completed',
            updatedAt: new Date().toISOString(),
          });
          addActivity({
            id: `act_${Date.now()}_done`,
            goalId,
            goalTitle,
            type: 'success',
            message: 'Goal completed',
            detail: `${data.totalTokens} tokens | ${data.duration}s`,
            timestamp: new Date().toISOString(),
          });
          cleanups.current.delete(goalId);
          if (cleanups.current.size === 0) setConnected(false);
        },

        onError: (data) => {
          updateGoal(goalId, {
            status: 'failed',
            currentStep: `Error: ${data.error}`,
            updatedAt: new Date().toISOString(),
          });
          addActivity({
            id: `act_${Date.now()}_err`,
            goalId,
            goalTitle,
            type: 'error',
            message: `Failed: ${data.error}`,
            timestamp: new Date().toISOString(),
          });
          cleanups.current.delete(goalId);
          if (cleanups.current.size === 0) setConnected(false);
        },
      });

      cleanups.current.set(goalId, cleanup);
    },
    [updateGoal, addActivity, setConnected]
  );

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between px-5 py-3 border-b border-border flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-2 h-2 rounded-full bg-accent animate-pulse-dot" />
          <h1 className="text-sm font-mono font-bold tracking-wider text-foreground">
            AGENTBOX
          </h1>
        </div>
        <div className="flex items-center gap-4">
          <span className="text-[10px] font-mono text-muted-foreground">
            {goals.filter((g) =>
              ['planning', 'building', 'deploying', 'growing', 'operating'].includes(g.status)
            ).length}{' '}
            active
          </span>
          {pendingTasks.length > 0 && (
            <span className="text-[10px] font-mono text-warning">
              {pendingTasks.length} task{pendingTasks.length !== 1 ? 's' : ''} need you
            </span>
          )}
        </div>
      </header>

      {/* Three-zone layout */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[320px_1fr_320px] min-h-0 overflow-hidden">
        {/* Zone 1: Goals */}
        <div className="border-r border-border p-4 flex flex-col min-h-0 overflow-hidden">
          <h2 className="text-xs font-mono font-bold tracking-wider text-muted-foreground uppercase mb-3">
            Goals
          </h2>
          <GoalInput onGoalCreated={handleGoalCreated} />
          <div className="flex-1 overflow-y-auto mt-3 space-y-2 min-h-0">
            {goals.length === 0 ? (
              <div className="flex items-center justify-center h-32 text-muted-foreground">
                <p className="text-xs font-mono text-center">
                  No goals yet.
                  <br />
                  Describe what you want built.
                </p>
              </div>
            ) : (
              goals.map((goal) => <GoalCard key={goal.id} goal={goal} />)
            )}
          </div>
        </div>

        {/* Zone 2: Activity */}
        <div className="p-4 flex flex-col min-h-0 overflow-hidden">
          <ActivityFeed />
        </div>

        {/* Zone 3: Human Tasks */}
        <div className="border-l border-border p-4 flex flex-col min-h-0 overflow-hidden">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-mono font-bold tracking-wider text-muted-foreground uppercase">
              Needs You
            </h2>
            {pendingTasks.length > 0 && (
              <span className="w-5 h-5 flex items-center justify-center rounded-full bg-warning text-background text-[10px] font-mono font-bold">
                {pendingTasks.length}
              </span>
            )}
          </div>
          <div className="flex-1 overflow-y-auto space-y-2 min-h-0">
            {pendingTasks.length === 0 ? (
              <div className="flex items-center justify-center h-32 text-muted-foreground">
                <p className="text-xs font-mono text-center">
                  Nothing needs you right now.
                  <br />
                  Agents are handling it.
                </p>
              </div>
            ) : (
              pendingTasks.map((task) => <HumanTaskCard key={task.id} task={task} />)
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
