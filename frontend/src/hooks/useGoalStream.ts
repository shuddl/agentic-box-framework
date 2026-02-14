'use client';

import { useEffect, useRef } from 'react';
import { useStore } from '@/store';
import { streamGoal } from '@/lib/api';
import type { GoalStatus } from '@/types';

export function useGoalStream(goalId: string | null) {
  const updateGoal = useStore((s) => s.updateGoal);
  const addActivity = useStore((s) => s.addActivity);
  const addHumanTask = useStore((s) => s.addHumanTask);
  const setConnected = useStore((s) => s.setConnected);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!goalId) return;

    setConnected(true);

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
          type: 'info',
          message: data.message || `Status: ${data.status}`,
          timestamp: new Date().toISOString(),
        });
      },

      onPlan: (data) => {
        const steps = data.plan.steps;
        updateGoal(goalId, {
          status: 'planning',
          currentStep: `Plan: ${steps.length} steps`,
          updatedAt: new Date().toISOString(),
        });
        addActivity({
          id: `act_${Date.now()}_plan`,
          goalId,
          type: 'step',
          message: `Plan created with ${steps.length} steps`,
          detail: steps.map((s, i) => `${i + 1}. ${s.description}`).join(' | '),
          timestamp: new Date().toISOString(),
        });
      },

      onStep: (data) => {
        const progress = data.stepNumber > 0 ? Math.round((data.stepNumber / 8) * 100) : 0;
        updateGoal(goalId, {
          status: 'building',
          progress: Math.min(progress, 95),
          currentStep: data.description,
          updatedAt: new Date().toISOString(),
        });
        addActivity({
          id: `act_${Date.now()}_step${data.stepNumber}`,
          goalId,
          type: data.status === 'completed' ? 'success' : 'step',
          message: `Step ${data.stepNumber}: ${data.description}`,
          detail: `Action: ${data.action} | Status: ${data.status}`,
          timestamp: new Date().toISOString(),
        });
      },

      onArtifact: (data) => {
        addActivity({
          id: `act_${Date.now()}_artifact`,
          goalId,
          type: 'success',
          message: `Artifact created: ${data.filename}`,
          detail: `Size: ${(data.size / 1024).toFixed(1)}KB`,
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
          id: `act_${Date.now()}_complete`,
          goalId,
          type: 'success',
          message: `Goal completed`,
          detail: `Tokens: ${data.totalTokens} | Duration: ${data.duration}s`,
          timestamp: new Date().toISOString(),
        });
        setConnected(false);
      },

      onError: (data) => {
        updateGoal(goalId, {
          status: 'failed',
          currentStep: `Error: ${data.error}`,
          updatedAt: new Date().toISOString(),
        });
        addActivity({
          id: `act_${Date.now()}_error`,
          goalId,
          type: 'error',
          message: `Goal failed: ${data.error}`,
          timestamp: new Date().toISOString(),
        });
        setConnected(false);
      },
    });

    cleanupRef.current = cleanup;
    return () => cleanup();
  }, [goalId, updateGoal, addActivity, addHumanTask, setConnected]);

  return cleanupRef;
}
