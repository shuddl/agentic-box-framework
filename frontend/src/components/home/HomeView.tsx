'use client';

import { useEffect, useState } from 'react';
import { useStore } from '@/store';
import { listGoals, createGoal } from '@/lib/api';
import ChatInput from '@/components/builder/ChatInput';
import ProjectCard from './ProjectCard';
import TopBar from '@/components/builder/TopBar';
import type { Goal, GoalType, GoalStatus } from '@/types';
import { SignInButton, useAuth } from '@clerk/nextjs';

interface HomeViewProps {
  clerkEnabled: boolean;
}

/**
 * ICP-focused starter prompts for solo founders and operational professionals.
 * Each card maps to a concrete, high-value use case that resonates with the target audience.
 *
 * Assumptions:
 * - These three prompts cover the highest-demand categories from ICP research
 * - Prompt text is specific enough to kickstart the intake flow with useful context
 * - Card design uses the same border/surface patterns as ProjectCard for consistency
 */
const STARTER_PROMPTS = [
  {
    id: 'client_tracker',
    title: 'Client Project Tracker',
    prompt: 'I need a client project tracker with time logging',
    description: 'Track client work, log billable hours, and generate reports',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="2" y="3" width="16" height="14" rx="1" stroke="currentColor" strokeWidth="1.5" />
        <path d="M2 7h16M7 7v10M13 7v10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      </svg>
    ),
  },
  {
    id: 'dispatch_board',
    title: 'Field Team Dispatch Board',
    prompt: 'Build me a dispatch board for my field team',
    description: 'Assign jobs, track field crews, and manage schedules in real time',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="8" r="3" stroke="currentColor" strokeWidth="1.5" />
        <path d="M4 17c0-3.3 2.7-6 6-6s6 2.7 6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
        <path d="M14 5l2-2M15 3l1 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      </svg>
    ),
  },
  {
    id: 'invoice_generator',
    title: 'Invoice Generator',
    prompt: 'I want an invoice generator with payment tracking',
    description: 'Create invoices, track payments, and send reminders automatically',
    icon: (
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M5 2h10v16l-2.5-2L10 18l-2.5-2L5 18V2z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M8 7h4M8 10h4M8 13h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
      </svg>
    ),
  },
] as const;

/**
 * Comparison data: AgentBox vs hiring a freelancer on Upwork.
 * Values are conservative estimates based on market research.
 *
 * Assumptions:
 * - Upwork costs reflect typical US-based developer rates for small/medium apps
 * - AgentBox pricing reflects current/planned tier structure ($49-$299 entry)
 * - Maintenance costs assume ongoing bug fixes and small feature additions
 */
const COMPARISON_ROWS = [
  { capability: 'First working build', upwork: '2-4 weeks', agentbox: '< 10 minutes' },
  { capability: 'Cost to start', upwork: '$2,000 - $8,000', agentbox: '$49 - $299' },
  { capability: 'Monthly maintenance', upwork: '$500+/month', agentbox: '$23/month flat' },
  { capability: 'Revisions', upwork: 'Quoted separately', agentbox: 'Just ask' },
  { capability: 'Scales with your business', upwork: 'Rehire + extend', agentbox: 'Automatic' },
  { capability: 'Database + auth + email', upwork: 'Separate contracts', agentbox: 'Included' },
] as const;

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
  const [showAuthGate, setShowAuthGate] = useState(false);
  const suggestions = getSuggestions();

  // Clerk auth state -- used for auth gating starter prompts
  // When Clerk is disabled, treat user as authenticated
  let isSignedIn = true;
  try {
    if (clerkEnabled) {
      // eslint-disable-next-line react-hooks/rules-of-hooks
      const auth = useAuth();
      isSignedIn = auth.isSignedIn ?? false;
    }
  } catch {
    // useAuth throws outside ClerkProvider -- treat as not signed in
    isSignedIn = false;
  }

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
    // Auth gate: if not signed in, show sign-in prompt instead of creating
    if (clerkEnabled && !isSignedIn) {
      setShowAuthGate(true);
      return;
    }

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

  /** Handle starter prompt card click -- populates input or triggers auth gate */
  const handleStarterPromptClick = (prompt: string) => {
    if (clerkEnabled && !isSignedIn) {
      setShowAuthGate(true);
      return;
    }
    setInputValue(prompt);
  };

  return (
    <div className="flex h-screen flex-col animate-view-enter">
      <TopBar clerkEnabled={clerkEnabled} />

      <main className="swiss-grid flex flex-1 flex-col items-center justify-start overflow-y-auto px-4 pt-[10vh] sm:px-6 md:px-8">
        {/* === Hero Section === */}
        <section className="relative z-10 flex w-full max-w-3xl flex-col items-start gap-6 sm:gap-8">
          <span className="type-accent-label animate-slide-in-left hover-glitch">AgentBox</span>

          <h1
            className="type-headline text-[clamp(2rem,7vw,5rem)] text-[var(--text-primary)] animate-clip-up"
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

          {/* Chat input */}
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

          {/* Suggestion chips -- shown when input is empty */}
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

          {/* Auth gate prompt -- shown when non-logged-in user tries a starter prompt */}
          {showAuthGate && clerkEnabled && (
            <div className="w-full border-2 border-[var(--accent)] bg-[var(--accent-soft)] px-4 py-4 flex flex-col gap-3 animate-message-enter sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-1">
                <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-primary)]">
                  Sign in to get started
                </span>
                <span className="font-mono text-[10px] tracking-[0.05em] text-[var(--text-secondary)]">
                  Create a free account to build your first tool
                </span>
              </div>
              <div className="flex items-center gap-2">
                <SignInButton mode="modal">
                  <button className="border-2 border-[var(--border-strong)] bg-[var(--text-primary)] px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--bg-primary)] transition-all hover:opacity-90 active:scale-95">
                    Sign in
                  </button>
                </SignInButton>
                <button
                  onClick={() => setShowAuthGate(false)}
                  className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
                  aria-label="Dismiss sign-in prompt"
                >
                  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                    <path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                  </svg>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* === Starter Prompt Cards === */}
        <section
          className="relative z-10 mt-16 w-full max-w-3xl animate-stagger-up sm:mt-20"
          style={{ animationDelay: '440ms' }}
        >
          <div className="mb-6 flex items-center gap-4">
            <span className="type-mono-label">Start with a template</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {STARTER_PROMPTS.map((sp, i) => (
              <button
                key={sp.id}
                onClick={() => handleStarterPromptClick(sp.prompt)}
                disabled={isCreating}
                className="group relative flex flex-col gap-3 border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-4 text-left transition-all duration-150 hover:border-[var(--border-strong)] hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0 active:translate-y-0 active:scale-[0.98] disabled:opacity-40 animate-stagger-up"
                style={{ animationDelay: `${480 + i * 60}ms` }}
                aria-label={`Use template: ${sp.title}`}
              >
                {/* Icon */}
                <div className="text-[var(--accent)] transition-colors group-hover:text-[var(--accent-hover)]">
                  {sp.icon}
                </div>

                {/* Title */}
                <h3 className="text-sm font-medium text-[var(--text-primary)] leading-snug tracking-tight">
                  {sp.title}
                </h3>

                {/* Description */}
                <p className="font-mono text-[10px] leading-relaxed text-[var(--text-tertiary)]">
                  {sp.description}
                </p>

                {/* Prompt preview */}
                <span className="mt-auto font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-secondary)] opacity-0 transition-opacity group-hover:opacity-100">
                  &ldquo;{sp.prompt}&rdquo;
                </span>

                {/* Hover arrow */}
                <div className="absolute right-3 top-3">
                  <svg
                    width="14" height="14" viewBox="0 0 14 14" fill="none"
                    className="text-[var(--text-tertiary)] transition-all group-hover:text-[var(--accent)] group-hover:translate-x-0.5"
                    aria-hidden="true"
                  >
                    <path d="M3 7h8M8 4l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                  </svg>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* === Comparison Table: AgentBox vs Upwork === */}
        {/* Shown when user has no projects yet, or is not signed in */}
        {(!isLoading && projects.length === 0) || !isSignedIn ? (
          <section
            className="relative z-10 mt-16 w-full max-w-3xl animate-stagger-up sm:mt-20"
            style={{ animationDelay: '560ms' }}
          >
            <div className="mb-6 flex items-center gap-4">
              <span className="type-mono-label">Why not just hire a contractor?</span>
              <div className="flex-1 h-px bg-[var(--border)]" />
            </div>

            <div className="border-2 border-[var(--border)] overflow-hidden">
              {/* Desktop table */}
              <table className="hidden w-full text-left border-collapse sm:table" role="table">
                <thead>
                  <tr className="border-b-2 border-[var(--border)]">
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
                      Capability
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
                      Upwork Freelancer
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--accent)]">
                      AgentBox
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARISON_ROWS.map((row, i) => (
                    <tr
                      key={row.capability}
                      className={i % 2 === 0 ? 'bg-[var(--surface)]' : ''}
                    >
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-primary)]">
                        {row.capability}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
                        {row.upwork}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-[var(--accent)] font-medium">
                        {row.agentbox}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Mobile stacked cards */}
              <div className="flex flex-col divide-y divide-[var(--border)] sm:hidden">
                {COMPARISON_ROWS.map((row) => (
                  <div key={row.capability} className="px-4 py-3">
                    <span className="block font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] mb-1.5">
                      {row.capability}
                    </span>
                    <div className="flex justify-between gap-4">
                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Upwork</span>
                        <span className="font-mono text-[11px] text-[var(--text-secondary)]">{row.upwork}</span>
                      </div>
                      <div className="flex flex-col gap-0.5 text-right">
                        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--accent)]">AgentBox</span>
                        <span className="font-mono text-[11px] text-[var(--accent)] font-medium">{row.agentbox}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        ) : null}

        {/* === Recent Projects Grid === */}
        {/* Only shown for authenticated users */}
        {isSignedIn && (
          <section className="relative z-10 mt-16 w-full max-w-3xl pb-12 sm:mt-20">
            <div className="mb-6 flex items-center gap-4">
              <span className="type-mono-label">Your projects</span>
              <div className="flex-1 h-px bg-[var(--border)] animate-line-draw" style={{ animationDelay: '600ms' }} />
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
                    style={{ animationDelay: `${650 + i * 60}ms` }}
                  >
                    <ProjectCard project={p} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
                No projects yet -- describe your first problem above
              </p>
            )}
          </section>
        )}

        {/* Bottom spacer for non-signed-in users who have no projects section */}
        {!isSignedIn && <div className="pb-12" />}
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
