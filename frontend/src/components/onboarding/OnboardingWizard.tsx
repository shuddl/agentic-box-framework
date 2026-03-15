'use client';

/**
 * OnboardingWizard — 4-step first-run experience.
 *
 * Steps:
 *   0 - Welcome: choose intent (Build / Grow / Run)
 *   1 - Pick template: 6 featured templates for chosen intent, + "Start from scratch"
 *   2 - Name it: editable project name (pre-filled from template)
 *   3 - Go: summary + "Let's Go" CTA
 *
 * Assumptions:
 * - All copy targets non-technical small business owners (see docs/icp.md).
 * - "Grow" and "Run" intents default to the full template list since templates
 *   don't have explicit intent tagging yet. "Build" shows all featured templates.
 * - On "Let's Go", the wizard navigates to `/?goal=<prompt>&templateId=<id>`.
 *   HomeView reads the `?goal` param and pre-fills the input.
 * - No API calls are made; templates are hardcoded static data.
 * - Progress dots represent the 4 steps and animate via opacity transitions.
 */

import { FC, useState, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { TEMPLATES, type Template } from './templates-data';
import TemplateCard from './TemplateCard';
import { API_BASE } from '@/lib/api-base';
import type { OnboardingStatus } from '../../../../features/onboarding/shared/types';

type Intent = 'build' | 'grow' | 'operate';

interface IntentOption {
  id: Intent;
  emoji: string;
  title: string;
  subtitle: string;
}

const INTENT_OPTIONS: IntentOption[] = [
  {
    id: 'build',
    emoji: '🔨',
    title: 'Build me something',
    subtitle: 'A website, booking page, client portal, or business tool',
  },
  {
    id: 'grow',
    emoji: '📈',
    title: 'Get me more customers',
    subtitle: 'Landing pages, email campaigns, ads, and social posts',
  },
  {
    id: 'operate',
    emoji: '⚙️',
    title: 'Run things for me',
    subtitle: 'AI assistants for follow-ups, reminders, and scheduling',
  },
];

/** Pick 6 featured templates for the wizard pick step */
function getFeaturedTemplates(): Template[] {
  return TEMPLATES.filter((t) => t.isFeatured).slice(0, 6);
}

const TOTAL_STEPS = 4;

const OnboardingWizard: FC = () => {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [step, setStep] = useState(0);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<Template | null>(null);
  const [projectName, setProjectName] = useState('');
  // Fade transition state: 'visible' | 'fading'
  const [fadeState, setFadeState] = useState<'visible' | 'fading'>('visible');
  const [alreadyCompleted, setAlreadyCompleted] = useState(false);
  const [statusLoading, setStatusLoading] = useState(true);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Check whether the user already completed onboarding
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/onboarding/status`, {
          headers: { 'x-user-id': 'owner' },
        });
        if (res.ok) {
          const data: OnboardingStatus = await res.json();
          if (!cancelled && data.completed) {
            setAlreadyCompleted(true);
          }
        }
      } catch {
        // Non-blocking — proceed with wizard even if status check fails
      } finally {
        if (!cancelled) setStatusLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // If a templateId was passed from the gallery, pre-select it and jump to step 2
  useEffect(() => {
    const templateId = searchParams.get('templateId');
    if (templateId) {
      const found = TEMPLATES.find((t) => t.id === templateId);
      if (found) {
        setIntent('build');
        setSelectedTemplate(found);
        setProjectName(found.name);
        setStep(2);
      }
    }
  }, [searchParams]);

  // Focus name input when we land on step 2
  useEffect(() => {
    if (step === 2 && nameInputRef.current) {
      nameInputRef.current.focus();
      nameInputRef.current.select();
    }
  }, [step]);

  const goToStep = (nextStep: number) => {
    setFadeState('fading');
    setTimeout(() => {
      setStep(nextStep);
      setFadeState('visible');
    }, 140);
  };

  const handleIntentSelect = (chosen: Intent) => {
    setIntent(chosen);
    goToStep(1);
  };

  const handleTemplateSelect = (template: Template) => {
    setSelectedTemplate(template);
    setProjectName(template.name);
    goToStep(2);
  };

  const handleScratch = () => {
    setSelectedTemplate(null);
    setProjectName('My project');
    goToStep(2);
  };

  const handleNameNext = () => {
    if (!projectName.trim()) return;
    goToStep(3);
  };

  const handleStartBuilding = async () => {
    // Record onboarding completion (fire-and-forget -- don't block the user)
    try {
      fetch(`${API_BASE}/api/onboarding/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-user-id': 'owner' },
        body: JSON.stringify({
          intent: intent ?? 'build',
          templateId: selectedTemplate?.id ?? null,
          projectName: projectName.trim() || 'My project',
        }),
      }).catch(() => {
        // Silently ignore -- onboarding tracking is best-effort
      });
    } catch {
      // Fire-and-forget -- don't block the user
    }

    // Build the pre-filled prompt. If no template was selected, send only the project name.
    const prompt = selectedTemplate
      ? selectedTemplate.goalPrompt
      : `Build ${projectName.trim()}`;

    const params = new URLSearchParams({ goal: prompt });
    if (selectedTemplate) {
      params.set('templateId', selectedTemplate.id);
    }

    router.push(`/?${params.toString()}`);
  };

  const featuredTemplates = getFeaturedTemplates();

  // Show loading spinner while checking onboarding status
  if (statusLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a]">
        <div className="h-6 w-6 animate-spin border-2 border-[#22c55e] border-t-transparent" />
      </div>
    );
  }

  // Already-completed welcome-back screen with option to continue or re-do
  if (alreadyCompleted && step === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#0a0a0a] px-4 py-12">
        <div className="flex flex-col gap-6 items-center text-center max-w-md">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#22c55e]">
            Welcome back
          </span>
          <h1 className="font-mono text-[clamp(1.5rem,5vw,2.5rem)] font-bold text-[var(--text-primary)] leading-tight">
            Good to see you again
          </h1>
          <p className="font-mono text-[12px] text-[var(--text-secondary)]">
            Your workspace is ready. Jump straight in, or start a new project.
          </p>
          <div className="flex flex-col gap-3 w-full max-w-xs">
            <button
              type="button"
              onClick={() => router.push('/')}
              className="
                w-full border-2 border-[#22c55e] bg-[#22c55e] px-6 py-3
                font-mono text-[12px] uppercase tracking-[0.2em] text-[#0a0a0a] font-bold
                transition-all hover:bg-[#16a34a] hover:border-[#16a34a] active:scale-[0.99]
              "
            >
              Go to My Projects
            </button>
            <button
              type="button"
              onClick={() => setAlreadyCompleted(false)}
              className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
            >
              Start a new project instead
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0a0a0a] px-4 py-12">
      {/* Progress dots */}
      <div className="mb-10 flex items-center gap-2" role="progressbar" aria-valuenow={step + 1} aria-valuemax={TOTAL_STEPS}>
        {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
          <div
            key={i}
            className={`transition-all duration-300 ${
              i === step
                ? 'h-2 w-6 bg-[#22c55e]'
                : i < step
                ? 'h-1.5 w-1.5 bg-[#22c55e]/50'
                : 'h-1.5 w-1.5 bg-[var(--border)]'
            }`}
          />
        ))}
      </div>

      {/* Step content */}
      <div
        className={`w-full max-w-2xl transition-opacity duration-150 ${
          fadeState === 'fading' ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* ===== Step 0: Welcome ===== */}
        {step === 0 && (
          <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-3">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#22c55e]">
                Welcome to AgentBox
              </span>
              <h1 className="font-mono text-[clamp(1.5rem,5vw,2.5rem)] font-bold text-[var(--text-primary)] leading-tight">
                What can we help your business with?
              </h1>
              <p className="font-mono text-[12px] text-[var(--text-secondary)] max-w-md">
                Pick one to get started. You can always come back and do more later.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {INTENT_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleIntentSelect(option.id)}
                  className={`
                    group flex flex-col gap-3 p-5 text-left border bg-[#111] transition-all duration-150
                    focus:outline-none focus-visible:ring-2 focus-visible:ring-[#22c55e]/50
                    active:scale-[0.98]
                    ${intent === option.id
                      ? 'border-[#22c55e] shadow-[0_0_0_1px_#22c55e]'
                      : 'border-[var(--border)] hover:border-[#22c55e]/40 hover:bg-[#141414]'
                    }
                  `}
                >
                  <span className="text-2xl" role="img" aria-label={option.title}>
                    {option.emoji}
                  </span>
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-[13px] font-medium text-[var(--text-primary)]">
                      {option.title}
                    </span>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      {option.subtitle}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ===== Step 1: Pick a template ===== */}
        {step === 1 && (
          <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => goToStep(0)}
                className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors w-fit mb-1"
                aria-label="Back to welcome step"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M7 2L3 5l4 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                </svg>
                Back
              </button>
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#22c55e]">
                Step 2 of 4
              </span>
              <h2 className="font-mono text-[clamp(1.25rem,4vw,2rem)] font-bold text-[var(--text-primary)] leading-tight">
                Pick a starting point
              </h2>
              <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                Choose something close to what your business needs. We&apos;ll customize it for you.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {featuredTemplates.map((template) => (
                <TemplateCard
                  key={template.id}
                  template={template}
                  onClick={handleTemplateSelect}
                  selected={selectedTemplate?.id === template.id}
                />
              ))}
            </div>

            {/* Start from scratch option */}
            <div className="border-t border-[var(--border)] pt-5">
              <button
                type="button"
                onClick={handleScratch}
                className="flex items-center gap-2 font-mono text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                  <path d="M6 2v8M2 6h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                </svg>
                I&apos;ll describe what I need instead
              </button>
            </div>
          </div>
        )}

        {/* ===== Step 2: Name it ===== */}
        {step === 2 && (
          <div className="flex flex-col gap-8">
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => goToStep(1)}
                className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors w-fit mb-1"
                aria-label="Back to template selection"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M7 2L3 5l4 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                </svg>
                Back
              </button>
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#22c55e]">
                Step 3 of 4
              </span>
              <h2 className="font-mono text-[clamp(1.25rem,4vw,2rem)] font-bold text-[var(--text-primary)] leading-tight">
                What should we call it?
              </h2>
              <p className="font-mono text-[11px] text-[var(--text-secondary)]">
                Give your project a name. You can change this anytime.
              </p>
            </div>

            {selectedTemplate && (
              <div className="flex items-center gap-3 p-4 border border-[var(--border)] bg-[#111]">
                <span className="text-2xl" role="img" aria-label={selectedTemplate.name}>
                  {selectedTemplate.iconEmoji}
                </span>
                <div className="flex flex-col gap-0.5">
                  <span className="font-mono text-[12px] font-medium text-[var(--text-primary)]">
                    {selectedTemplate.name}
                  </span>
                  <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                    {selectedTemplate.tagline}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <label
                htmlFor="project-name"
                className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]"
              >
                Project name
              </label>
              <input
                id="project-name"
                ref={nameInputRef}
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleNameNext();
                }}
                placeholder="My project"
                maxLength={80}
                className="
                  w-full border border-[var(--border)] bg-[#111] px-4 py-3
                  font-mono text-[14px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)]
                  focus:outline-none focus:border-[#22c55e]/60 transition-colors
                "
              />
            </div>

            <button
              type="button"
              onClick={handleNameNext}
              disabled={!projectName.trim()}
              className="
                w-full border-2 border-[var(--border-strong)] bg-[var(--text-primary)] px-6 py-3
                font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--bg-primary)]
                transition-all hover:opacity-90 active:scale-[0.99]
                disabled:opacity-40 disabled:cursor-not-allowed
              "
            >
              Continue
            </button>
          </div>
        )}

        {/* ===== Step 3: Go! ===== */}
        {step === 3 && (
          <div className="flex flex-col gap-8 items-center text-center">
            <div className="flex flex-col gap-3 items-center">
              <div className="flex h-16 w-16 items-center justify-center border-2 border-[#22c55e] text-3xl">
                {selectedTemplate ? selectedTemplate.iconEmoji : '🔨'}
              </div>
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#22c55e]">
                Ready
              </span>
              <h2 className="font-mono text-[clamp(1.5rem,5vw,2.5rem)] font-bold text-[var(--text-primary)] leading-tight">
                Let&apos;s build {projectName || 'your project'}
              </h2>
              <p className="font-mono text-[12px] text-[var(--text-secondary)] max-w-sm">
                AgentBox will build everything your business needs and put it online.
                You can make changes anytime — just tell us what you want in chat.
              </p>
            </div>

            {/* Summary card */}
            <div className="w-full max-w-sm border border-[var(--border)] bg-[#111] p-5 text-left flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
                  Summary
                </span>
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Name</span>
                  <span className="font-mono text-[11px] text-[var(--text-primary)] text-right">{projectName || 'My project'}</span>
                </div>
                <div className="flex items-start justify-between gap-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Starting from</span>
                  <span className="font-mono text-[11px] text-[var(--text-primary)] text-right">
                    {selectedTemplate ? selectedTemplate.name : 'Your description'}
                  </span>
                </div>
                {selectedTemplate && (
                  <div className="flex items-start justify-between gap-4">
                    <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Ready in</span>
                    <span className="font-mono text-[11px] text-[#22c55e]">
                      ~{selectedTemplate.estimatedMinutes} min
                    </span>
                  </div>
                )}
                <div className="flex items-start justify-between gap-4">
                  <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">Cost</span>
                  <span className="font-mono text-[11px] text-[#22c55e]">
                    Free (first project)
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3 w-full max-w-sm">
              <button
                type="button"
                onClick={handleStartBuilding}
                className="
                  w-full border-2 border-[#22c55e] bg-[#22c55e] px-6 py-4
                  font-mono text-[13px] uppercase tracking-[0.2em] text-[#0a0a0a] font-bold
                  transition-all hover:bg-[#16a34a] hover:border-[#16a34a] active:scale-[0.99]
                "
              >
                Let&apos;s Go
              </button>
              <button
                type="button"
                onClick={() => goToStep(2)}
                className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
              >
                Go back
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default OnboardingWizard;
