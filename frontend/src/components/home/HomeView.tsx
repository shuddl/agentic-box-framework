'use client';

import { useEffect, useState } from 'react';
import { useStore } from '@/store';
import { listGoals, createGoal } from '@/lib/api';
import ChatInput from '@/components/builder/ChatInput';
import ProjectCard from './ProjectCard';
import TopBar from '@/components/builder/TopBar';
import type { Goal, GoalType, GoalStatus } from '@/types';

interface HomeViewProps {
  clerkEnabled: boolean;
}

function mapTaskStatusToGoalStatus(status: string): GoalStatus {
  const map: Record<string, GoalStatus> = {
    pending: 'queued',
    queued: 'queued',
    planning: 'planning',
    running: 'building',
    executing: 'building',
    deploying: 'deploying',
    growing: 'growing',
    operating: 'operating',
    completed: 'completed',
    failed: 'failed',
    paused: 'paused',
  };
  return map[status] ?? 'queued';
}

export default function HomeView({ clerkEnabled }: HomeViewProps) {
  const projects = useStore((s) => s.projects);
  const setProjects = useStore((s) => s.setProjects);
  const addProject = useStore((s) => s.addProject);
  const setSelectedProject = useStore((s) => s.setSelectedProject);
  const addMessage = useStore((s) => s.addMessage);
  const [isCreating, setIsCreating] = useState(false);

  // Hydrate projects on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { tasks: list } = await listGoals(50);
        if (cancelled) return;
        const mapped: Goal[] = list.map((item: any) => ({
          id: item.id,
          title: item.title || item.instruction?.slice(0, 60) || 'Untitled',
          description: item.instruction || '',
          type: (item.goal_type as GoalType) || 'build',
          status: mapTaskStatusToGoalStatus(item.status),
          progress: item.total_steps
            ? Math.round(((item.current_step_number ?? 0) / item.total_steps) * 100)
            : 0,
          currentStep: item.current_step || '',
          totalSteps: item.total_steps,
          previewUrl: item.preview_url,
          checkpointState: item.checkpoint_state,
          createdAt: item.created_at || new Date().toISOString(),
          updatedAt: item.updated_at || new Date().toISOString(),
        }));
        setProjects(mapped);
      } catch {
        // Silently fail hydration
      }
    })();
    return () => { cancelled = true; };
  }, [setProjects]);

  const handleCreate = async (message: string, goalType?: GoalType) => {
    if (isCreating) return;
    setIsCreating(true);

    try {
      const res = await createGoal(message, undefined, goalType || 'build');
      const newProject: Goal = {
        id: res.id,
        title: message.slice(0, 80),
        description: message,
        type: goalType || 'build',
        status: 'queued',
        progress: 0,
        currentStep: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      addProject(newProject);

      // Add the user's message to the new project's chat
      addMessage(newProject.id, {
        id: `user_${Date.now()}`,
        projectId: newProject.id,
        type: 'user',
        content: message,
        timestamp: new Date().toISOString(),
      });

      // Navigate to builder
      setSelectedProject(newProject.id);
    } catch {
      // Creation failed
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="flex h-screen flex-col animate-view-enter">
      <TopBar clerkEnabled={clerkEnabled} />

      <main className="flex flex-1 flex-col items-center justify-start overflow-y-auto px-4 pt-[12vh]">
        {/* Hero prompt */}
        <div className="flex w-full max-w-2xl flex-col items-center gap-6">
          <h1 className="text-3xl font-semibold text-[var(--text-primary)] tracking-tight text-center">
            What do you want to build?
          </h1>
          <p className="text-sm text-[var(--text-secondary)] text-center max-w-md">
            Describe your idea. AgentBox will plan, build, and deploy it for you.
          </p>

          <ChatInput
            onSend={handleCreate}
            disabled={isCreating}
            placeholder="Build a restaurant booking app with auth and payments..."
            mode="centered"
            showGoalTypes
          />
        </div>

        {/* Recent projects */}
        {projects.length > 0 && (
          <div className="mt-16 w-full max-w-3xl">
            <h2 className="mb-4 text-xs font-medium uppercase tracking-widest text-[var(--text-tertiary)]">
              Recent projects
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {projects.slice(0, 9).map((p) => (
                <ProjectCard key={p.id} project={p} />
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
