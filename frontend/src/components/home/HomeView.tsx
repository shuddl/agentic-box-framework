'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useStore } from '@/store';
import { listGoals, createGoal, listTemplates, isApiError, type AppTemplate, type GoalListItem } from '@/lib/api';
import ChatInput from '@/components/builder/ChatInput';
import ProjectCard from './ProjectCard';
import TopBar from '@/components/builder/TopBar';
import type { Goal, GoalType, GoalStatus } from '@/types';

import { SignInButton, useAuth } from '@clerk/clerk-react';

interface HomeViewProps {
  clerkEnabled: boolean;
}

/**
 * ICP-tuned starter prompts for non-technical business owners.
 * Each prompt maps to a specific, relatable pain point that lowers the barrier to entry.
 *
 * Assumptions:
 * - "Book appointments", "Follow up with leads", "Manage my clients" cover the three
 *   most common pain points for SMB owners (see docs/icp.md)
 * - Prompt copy uses plain English to give the intake flow enough signal
 *   to generate highly relevant discovery questions
 */
const STARTER_PROMPTS = [
  {
    label: 'Book appointments online',
    prompt:
      'I need a way for my clients to book appointments with me online. They should be able to see my available times, pick a slot, and get a confirmation. Send them a reminder the day before.',
  },
  {
    label: 'Follow up with leads',
    prompt:
      "I keep losing track of people who are interested in my business. I need something that shows me who I haven't followed up with and reminds me to reach out before they go cold.",
  },
  {
    label: 'Manage my clients',
    prompt:
      'I need one place where I can see all my clients, what we\'re working on together, and what\'s coming up next. Right now everything is scattered across texts, emails, and notes.',
  },
];

/**
 * Comparison data: AgentBox vs hiring a developer.
 *
 * Assumptions:
 * - Developer costs reflect typical US-based rates for small/medium projects
 * - AgentBox pricing: pay-per-build based on complexity, $23/mo hosting
 * - AI assistants and growth tools are automatically included
 */
const COMPARISON_ROWS = [
  { capability: 'Time to get your tool', upwork: '2–4 weeks', agentbox: 'Under 5 minutes' },
  { capability: 'Cost', upwork: '$2,000–$10,000', agentbox: 'Starting at $24' },
  { capability: 'Keeping it running', upwork: 'You figure it out', agentbox: '$23/mo — we handle everything' },
  { capability: 'Need a change?', upwork: 'Pay for more hours', agentbox: 'Just tell us in chat' },
  { capability: 'AI assistants included', upwork: 'No', agentbox: 'Yes — automatically' },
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
  // Clerk hooks require ClerkProvider. Local/dev runs with Clerk off, so only
  // mount the auth-aware tree when the provider is present.
  if (clerkEnabled) {
    return <HomeViewWithClerk />;
  }
  return <HomeViewContent clerkEnabled={false} isSignedIn={true} />;
}

function HomeViewWithClerk() {
  const { isSignedIn: clerkIsSignedIn } = useAuth();
  return <HomeViewContent clerkEnabled={true} isSignedIn={clerkIsSignedIn ?? false} />;
}

function HomeViewContent({ clerkEnabled, isSignedIn }: { clerkEnabled: boolean; isSignedIn: boolean }) {
  const projects = useStore((s) => s.projects);
  const setProjects = useStore((s) => s.setProjects);
  const setHydrated = useStore((s) => s.setHydrated);
  const addProject = useStore((s) => s.addProject);
  const setSelectedProject = useStore((s) => s.setSelectedProject);
  const addMessage = useStore((s) => s.addMessage);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [inputValue, setInputValue] = useState('');
  const [showAuthGate, setShowAuthGate] = useState(false);
  // API-sourced templates — falls back to STARTER_PROMPTS if empty or errored
  const [templates, setTemplates] = useState<AppTemplate[]>([]);

  const trimmedInput = (inputValue || '').trim();
  const starterPromptOptions =
    templates
      .flatMap((template) => {
        const prompt = template.promptTemplate.trim();
        return prompt ? [{ label: template.name, prompt }] : [];
      });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { tasks: list } = await listGoals(50);
        if (cancelled) return;
        const mapped: Goal[] = list.map((item: GoalListItem) => ({
          id: item.id,
          title: item.title || item.description?.slice(0, 60) || 'Untitled',
          description: item.description || '',
          type: (item.goalType as GoalType) || 'build',
          status: mapTaskStatusToGoalStatus(item.status ?? ''),
          progress: item.totalSteps
            ? Math.round(((typeof item.currentStep === 'number' ? item.currentStep : 0) / item.totalSteps) * 100)
            : 0,
          currentStep: String(item.currentStep ?? ''),
          totalSteps: item.totalSteps ?? undefined,
          checkpointState: item.checkpointState as import('@/types').CheckpointState | undefined,
          previewUrl: item.previewUrl || undefined,
          createdAt: item.createdAt || new Date().toISOString(),
          updatedAt: item.updatedAt || new Date().toISOString(),
        }));
        setProjects(mapped);
        // Mark store as hydrated so BuilderView and SSE hooks know it's safe to render.
        setHydrated(true);
      } catch (err: unknown) {
        // Non-auth errors: projects stay empty (network hiccup, etc.)
        // Auth errors: surface to user so they know sign-in is needed
        const isAuth = err instanceof Error && 'status' in err && (err as { status?: number }).status === 401;
        if (!cancelled && isAuth) setCreateError('Session expired. Please sign in again.');
        // Even on error, mark hydrated so the UI doesn't stay stuck in a loading state.
        if (!cancelled) setHydrated(true);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [setProjects, setHydrated]);

  // Fetch templates from the API on mount.
  // Errors are silently swallowed — the UI falls back to STARTER_PROMPTS.
  useEffect(() => {
    listTemplates().then(setTemplates).catch(() => {});
  }, []);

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
      if (isApiError(err)) {
        switch (err.status) {
          case 401:
            setCreateError('Sign in required to start a project.');
            break;
          case 403:
            if (err.code === 'build_limit_reached' || err.code === 'upgrade_required' || err.code === 'payment_required') {
              setCreateError(
                err.message ||
                  'You\'ve reached your build limit. Upgrade your plan or pay per build to continue.',
              );
            } else {
              setCreateError(err.message || 'You do not have permission to start a project.');
            }
            break;
          case 429:
            setCreateError(err.message || 'Too many requests. Please wait a moment and try again.');
            break;
          case 400:
            setCreateError(err.message || 'Something doesn\'t look right. Please check what you typed and try again.');
            break;
          default:
            console.error('createGoal_api_error', { status: err.status, message: err.message, code: err.code });
            setCreateError(err.message || 'Something went wrong. Please try again.');
        }
      } else {
        console.error('createGoal_network_error', err);
        setCreateError('Couldn\'t connect. Check your internet connection and try again.');
      }
    } finally {
      setIsCreating(false);
    }
  };

  /** Handle starter prompt card click -- populates input or triggers auth gate */
  const handleStarterPromptClick = (prompt: string | undefined) => {
    if (clerkEnabled && !isSignedIn) {
      setShowAuthGate(true);
      return;
    }
    const trimmedPrompt = (prompt || '').trim();
    if (!trimmedPrompt) return;
    setInputValue(trimmedPrompt);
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
            What does your<br />
            business need?
          </h1>

          <div
            className="h-0.5 w-16 bg-[var(--accent)] animate-line-draw"
            style={{ animationDelay: '300ms' }}
          />

          <p
            className="type-mono-sm max-w-sm animate-stagger-up"
            style={{ animationDelay: '200ms' }}
          >
            Describe what you need in plain English. AgentBox builds it, puts it online, and sets up AI assistants to keep things running.
          </p>

          {/* First-visit explainer — dismissed on first interaction or manually */}
          {!localStorage.getItem('agentbox_onboarded') && !trimmedInput && (
            <div
              className="w-full max-w-md border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3 animate-stagger-up"
              style={{ animationDelay: '240ms' }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <p className="font-mono text-[11px] font-medium text-[var(--text-primary)]">How it works</p>
                  <ol className="space-y-1 font-mono text-[10px] text-[var(--text-secondary)]">
                    <li>1. Tell us what your business needs</li>
                    <li>2. Answer a few quick questions</li>
                    <li>3. Review what we&apos;ll build and approve</li>
                    <li>4. Your tools are live in minutes — with AI assistants included</li>
                  </ol>
                </div>
                <button
                  onClick={() => { localStorage.setItem('agentbox_onboarded', '1'); }}
                  className="shrink-0 font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors"
                  aria-label="Dismiss"
                >
                  Got it
                </button>
              </div>
            </div>
          )}

          {/* Chat input */}
          <div
            className="w-full animate-stagger-up"
            style={{ animationDelay: '280ms' }}
          >
            <ChatInput
              onSend={handleCreate}
              disabled={isCreating}
              placeholder="e.g. I need my clients to book appointments and pay online..."
              mode="centered"
              showGoalTypes
              value={inputValue}
              onValueChange={setInputValue}
              showGhostText
            />
          </div>

          {/* Pricing signal */}
          <p
            className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-tertiary)] animate-stagger-up"
            style={{ animationDelay: '320ms' }}
          >
            Priced by complexity — most projects $24 to $180. You see the price and approve before we build.
          </p>

          {/* ICP-tuned starter prompt chips — shown when input is empty.
              Source: API templates when available, STARTER_PROMPTS as fallback.
              Performance: both data sources are available synchronously or near-instantly,
              so no loading state is shown — chips just appear when templates load. */}
          {!trimmedInput && (
            <div
              className="flex flex-wrap items-center gap-2 w-full animate-stagger-up"
              style={{ animationDelay: '360ms' }}
            >
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-tertiary)] mr-1">
                Try:
              </span>
              {(starterPromptOptions.length > 0 ? starterPromptOptions : STARTER_PROMPTS).map((s) => (
                <button
                  key={s.label}
                  onClick={() => handleStarterPromptClick(s.prompt)}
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
                  Create an account to start building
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

        {/* === Comparison Table: AgentBox vs Hiring a Developer ===
            Shown when user has no projects yet (new / logged-out users).
            Purpose: convert fence-sitters by addressing the "why not hire someone?" objection. */}
        {(!isLoading && projects.length === 0) || !isSignedIn ? (
          <section
            className="relative z-10 mt-16 w-full max-w-3xl animate-stagger-up sm:mt-20"
            style={{ animationDelay: '560ms' }}
          >
            <div className="mb-6 flex items-center gap-4">
              <span className="type-mono-label">Why not just hire someone?</span>
              <div className="flex-1 h-px bg-[var(--border)]" />
            </div>

            <div className="border-2 border-[var(--border)] overflow-hidden">
              {/* Desktop table */}
              <table className="hidden w-full text-left border-collapse sm:table" role="table">
                <thead>
                  <tr className="border-b-2 border-[var(--border)]">
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
                    </th>
                    <th className="px-4 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
                      Hiring a Developer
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
                        <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Developer</span>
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
              <Link
                href="/growth"
                className="shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
              >
                Get More Customers
              </Link>
              <Link
                href="/billing"
                className="shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
              >
                Billing
              </Link>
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
                No projects yet — tell us what your business needs above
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
          Build / Grow / Run
        </span>
      </div>
    </div>
  );
}
