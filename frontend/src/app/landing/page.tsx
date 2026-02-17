import type { Metadata } from 'next';
import Link from 'next/link';
import { GoalInput } from '@/components/GoalInput';

const FLOW_STEPS = [
  {
    title: '1. Tell AgentBox What You Need',
    detail: 'Start in plain language. No AI jargon, no setup maze, no blank dashboard.',
  },
  {
    title: '2. Review Your Foundation Pack',
    detail: 'AgentBox prepares objective, assumptions, constraints, scope, risks, and acceptance criteria for approval.',
  },
  {
    title: '3. Approve, Then Execute',
    detail: 'Execution starts only after approval. The system recommends next-best actions and keeps you in control.',
  },
] as const;

const VALUE_POINTS = [
  {
    title: 'Built for AI-timid professionals',
    detail: 'Clear language, guided decisions, and high-confidence defaults for experienced operators.',
  },
  {
    title: 'Approval before execution',
    detail: 'No development starts until the foundation pack is approved by the user.',
  },
  {
    title: 'Pay on accepted outcomes',
    detail: 'Outcome credits are charged only when the result is accepted and complete.',
  },
] as const;

export const metadata: Metadata = {
  title: 'AgentBox | See My First Outcome',
  description: 'Conversation-first onboarding for AI-timid professionals: AI prepares the plan, you approve, execution begins.',
};
export const runtime = 'edge';

export default function LandingPage() {
  return (
    <main className="relative min-h-screen overflow-x-hidden px-3 py-3 md:px-5 md:py-4">
      <div className="pointer-events-none absolute -top-24 left-[-8%] h-64 w-64 rounded-full bg-[rgba(145,201,172,0.12)] blur-3xl" />
      <div className="pointer-events-none absolute right-[-8%] top-16 h-80 w-80 rounded-full bg-[rgba(217,209,190,0.13)] blur-3xl" />

      <div className="relative mx-auto flex min-h-[calc(100vh-1.5rem)] max-w-[1380px] flex-col gap-4 panel-strong p-3 md:p-5">
        <header className="flex flex-col gap-3 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="mono-face text-[10px] uppercase tracking-[0.2em] text-[var(--muted-foreground)]">AgentBox</p>
            <h1 className="display-face text-3xl leading-none md:text-5xl">See My First Outcome</h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--foreground-soft)]">
              AgentBox prepares the plan, you approve it, then execution starts. Designed for AI-timid professionals ages 40-65
              who want modern leverage without status risk.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/"
              className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--foreground-soft)] transition-colors hover:text-[var(--foreground)]"
            >
              Open Command Center
            </Link>
            <span className="rounded-full border border-[var(--ok)]/45 bg-[rgba(145,201,172,0.12)] px-3 py-1.5 text-[11px] text-[var(--ok)]">
              Foundation-approval gate active
            </span>
          </div>
        </header>

        <section className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-[1.02fr_1.28fr]">
          <div className="flex min-h-0 flex-col gap-4">
            <div className="panel surface-glow p-4 md:p-5">
              <p className="mono-face text-[10px] uppercase tracking-[0.12em] text-[var(--muted-foreground)]">Seamless Product Flow</p>
              <div className="mt-3 space-y-2">
                {FLOW_STEPS.map((step, index) => (
                  <div key={step.title} className="timeline-enter rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-[var(--accent)] text-[10px] text-[var(--foreground-soft)]">
                        {index + 1}
                      </span>
                      <div>
                        <h2 className="text-sm text-[var(--foreground)]">{step.title}</h2>
                        <p className="mt-1 text-xs text-[var(--foreground-soft)]">{step.detail}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 md:grid-cols-3 xl:grid-cols-1">
              {VALUE_POINTS.map((point) => (
                <div key={point.title} className="panel surface-glow p-3">
                  <h3 className="text-sm text-[var(--foreground)]">{point.title}</h3>
                  <p className="mt-1 text-xs text-[var(--foreground-soft)]">{point.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="min-h-0">
            <GoalInput />
          </div>
        </section>
      </div>
    </main>
  );
}
