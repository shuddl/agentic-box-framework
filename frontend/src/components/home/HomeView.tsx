'use client';

import { useEffect, useState } from 'react';
import { useStore } from '@/store';
import { listGoals, createGoal } from '@/lib/api';
import { getSuggestions } from '@/lib/suggestions';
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
  const [createError, setCreateError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [inputValue, setInputValue] = useState('');
  const suggestions = getSuggestions();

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
      } catch (err: unknown) {
        // Non-auth errors: projects stay empty (network hiccup, etc.)
        // Auth errors: surface to user so they know sign-in is needed
        const isAuth = err instanceof Error && 'status' in err && (err as any).status === 401;
        if (!cancelled && isAuth) setCreateError('Session expired. Please sign in again.');
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [setProjects]);

  const handleCreate = async (message: string, goalType?: GoalType) => {
    if (isCreating) return;
    setIsCreating(true);
    setCreateError(null);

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
      addMessage(newProject.id, {
        id: `user_${Date.now()}`,
        projectId: newProject.id,
        type: 'user',
        content: message,
        timestamp: new Date().toISOString(),
      });
      setSelectedProject(newProject.id);
    } catch (err: unknown) {
      const isAuth = err instanceof Error && 'status' in err && (err as any).status === 401;
      setCreateError(
        isAuth
          ? 'Sign in required to create a project.'
          : 'Failed to create project. Check your connection and try again.',
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="flex h-screen flex-col animate-view-enter">
      <TopBar clerkEnabled={clerkEnabled} />

      <main className="swiss-grid flex flex-1 flex-col items-center justify-start overflow-y-auto px-6 pt-[14vh] md:px-8">
        {/* Hero */}
        <div className="relative z-10 flex w-full max-w-3xl flex-col items-start gap-8">
          <span className="type-accent-label animate-slide-in-left hover-glitch">AgentBox</span>

          <h1
            className="type-headline text-[clamp(2.5rem,8vw,5.5rem)] text-[var(--text-primary)] animate-clip-up"
            style={{ animationDelay: '80ms' }}
          >
            What problem does<br />
            your business need<br />
            to solve?
          </h1>

          <div
            className="h-0.5 w-16 bg-[var(--accent)] animate-line-draw"
            style={{ animationDelay: '300ms' }}
          />

          <p
            className="type-mono-sm max-w-sm animate-stagger-up"
            style={{ animationDelay: '200ms' }}
          >
            Tell AgentBox the problem. It builds the tool, deploys it, and keeps it running — without contractors or code.
          </p>

          <div
            className="w-full animate-stagger-up"
            style={{ animationDelay: '280ms' }}
          >
            <ChatInput
              onSend={handleCreate}
              disabled={isCreating}
              placeholder="e.g. Track my client projects and send weekly status emails..."
              mode="centered"
              showGoalTypes
              value={inputValue}
              onValueChange={setInputValue}
              showGhostText
            />
          </div>

          {/* Suggestion chips — shown when input is empty */}
          {!inputValue.trim() && (
            <div
              className="flex flex-wrap gap-2 w-full animate-stagger-up"
              style={{ animationDelay: '360ms' }}
            >
              {suggestions.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    setInputValue(s.prompt);
                  }}
                  disabled={isCreating}
                  className="border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)] active:scale-[0.97] disabled:opacity-40"
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {/* Error toast */}
          {createError && (
            <div className="w-full border-2 border-[var(--error)] bg-[var(--error)]/10 px-4 py-2.5 flex items-center justify-between animate-message-enter">
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--error)]">{createError}</span>
              <button
                onClick={() => setCreateError(null)}
                className="ml-2 text-[var(--error)] hover:text-[var(--text-primary)]"
                aria-label="Dismiss error"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                </svg>
              </button>
            </div>
          )}
        </div>

        {/* Comparison section — shown only when no projects yet */}
        {!isLoading && projects.length === 0 && (
          <div
            className="relative z-10 mt-20 w-full max-w-3xl animate-stagger-up"
            style={{ animationDelay: '500ms' }}
          >
            <div className="mb-6 flex items-center gap-4">
              <span className="type-mono-label">Why not just hire a contractor?</span>
              <div className="flex-1 h-px bg-[var(--border)]" />
            </div>
            <div className="border border-[var(--border)] overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--border)]">
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Capability</th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Upwork</th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--accent)]">AgentBox</th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ['First working build', '2–4 weeks', '< 10 min'],
                    ['Cost to start', '$2,000–$8,000', '$49–$299'],
                    ['Monthly maintenance', '$500+/mo', '$23/mo flat'],
                    ['Revisions', 'Quoted separately', 'Just ask'],
                    ['Scales with your business', 'Rehire + extend', 'Automatic'],
                    ['Database + auth + email', 'Separate contracts', 'Included'],
                  ].map(([cap, upwork, ab], i) => (
                    <tr key={cap} className={i % 2 === 0 ? 'bg-[var(--bg-secondary)]/40' : ''}>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-primary)]">{cap}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">{upwork}</td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--accent)] font-medium">{ab}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Recent projects */}
        <div className="relative z-10 mt-20 w-full max-w-3xl pb-12">
          <div className="mb-6 flex items-center gap-4">
            <span className="type-mono-label">Recent projects</span>
            <div className="flex-1 h-px bg-[var(--border)] animate-line-draw" style={{ animationDelay: '400ms' }} />
          </div>

          {isLoading ? (
            /* Loading skeleton */
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="flex flex-col gap-3 border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-4 animate-shimmer"
                  style={{ animationDelay: `${i * 100}ms` }}
                >
                  <div className="h-4 w-3/4 bg-[var(--border)]" />
                  <div className="flex gap-3">
                    <div className="h-2.5 w-12 bg-[var(--border)]" />
                    <div className="h-2.5 w-8 bg-[var(--border)]" />
                  </div>
                  <div className="h-0.5 w-full bg-[var(--border)]" />
                  <div className="h-2.5 w-20 bg-[var(--border)]" />
                </div>
              ))}
            </div>
          ) : projects.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {projects.slice(0, 9).map((p, i) => (
                <div
                  key={p.id}
                  className="animate-stagger-up"
                  style={{ animationDelay: `${450 + i * 60}ms` }}
                >
                  <ProjectCard project={p} />
                </div>
              ))}
            </div>
          ) : (
            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
              No projects yet
            </p>
          )}
        </div>
      </main>

      {/* Vertical edge text */}
      <div className="fixed right-4 top-1/2 -translate-y-1/2 hidden lg:block">
        <span
          className="type-mono-sm block"
          style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
        >
          Build / Grow / Operate
        </span>
      </div>
    </div>
  );
}
