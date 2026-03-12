'use client';

import { useRef, useEffect, useState } from 'react';
import ActivityTicker from './ActivityTicker';
import BuildDemo from './BuildDemo';

interface LandingPageProps {
  onGetStarted: () => void;
}

const MODE_CARDS = [
  {
    id: 'build',
    label: 'Create App',
    description: 'Turn your idea into a working web app at a live URL.',
    example: 'e.g. "Build a client portal where tenants submit maintenance requests"',
    output: 'A deployed app at a preview URL — in under 5 minutes.',
  },
  {
    id: 'grow',
    label: 'Growth Plan',
    description: 'Experiment ideas, ad copy, and funnel analysis for your app.',
    example: 'e.g. "Help me get more tenants to sign up for my portal"',
    output: 'ICE-ranked experiments with copy, targeting, and launch instructions.',
  },
  {
    id: 'operate',
    label: 'Ops Runbook',
    description: 'Deploy checklists, runbooks, and incident playbooks.',
    example: 'e.g. "Set up monitoring for my maintenance portal"',
    output: 'A downloadable runbook with SLOs, playbooks, and a persistent checklist.',
  },
];

const COMPARISON_ROWS = [
  { label: 'Time to working app', them: '2–4 weeks', us: 'Under 5 minutes' },
  { label: 'Cost', them: '$2,000–$10,000', us: 'From $24 per build' },
  { label: 'Ongoing changes', them: 'Hire again', us: 'Chat to update it' },
  { label: 'Maintenance', them: 'Your problem', us: 'Included' },
  { label: 'Rollback if it breaks', them: 'None', us: 'One click' },
];

const JENNIFER_STEPS = [
  { time: '0:00', action: 'Jennifer types 42 words describing her maintenance request problem.' },
  { time: '0:12', action: 'AgentBox asks two questions. She answers in 90 seconds via quick-reply chips.' },
  { time: '1:03', action: 'A proposal card appears: Tenant Maintenance Portal — what it includes, what it costs.' },
  { time: '1:15', action: 'She clicks "Start Building." A checklist of 8 steps appears and begins ticking.' },
  { time: '4:51', action: 'Her app is live at a preview URL. Login screen, request form with photo upload, status dashboard.' },
  { time: '5:10', action: 'She types: "Make the status badges green for assigned, red for open." 90 seconds later: done.' },
  { time: '5:40', action: 'She sets up tenantportal.jenniferproperties.com. DNS instructions appear in chat.' },
  { time: '6:00', action: 'She sends the URL to a tenant. The tenant submits a request. Jennifer sees it appear in real time.' },
];

// Intersection observer hook for scroll-triggered counter animation
function useCountUp(target: number, duration = 1200) {
  const [value, setValue] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !started.current) {
          started.current = true;
          const start = Date.now();
          const tick = () => {
            const elapsed = Date.now() - start;
            const progress = Math.min(elapsed / duration, 1);
            setValue(Math.floor(progress * target));
            if (progress < 1) requestAnimationFrame(tick);
            else setValue(target);
          };
          requestAnimationFrame(tick);
        }
      },
      { threshold: 0.5 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [target, duration]);

  return { ref, value };
}

export default function LandingPage({ onGetStarted }: LandingPageProps) {
  const apps = useCountUp(1247);
  const hours = useCountUp(23891);
  const founders = useCountUp(847);

  return (
    <div className="flex flex-col min-h-screen bg-[var(--bg-primary)]">
      {/* Activity ticker — top of page, social proof FOMO */}
      <ActivityTicker />

      {/* TopBar / Nav */}
      <header className="border-b-2 border-[var(--border)] px-6 py-3 flex items-center justify-between">
        <span className="type-accent-label">AgentBox</span>
        <button
          onClick={onGetStarted}
          className="border-2 border-[var(--border-strong)] bg-[var(--text-primary)] px-5 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--bg-primary)] transition-all hover:opacity-90 active:scale-95"
        >
          Start Building — Free
        </button>
      </header>

      <main className="flex flex-col">

        {/* ─── HERO ─── */}
        <section className="relative z-10 flex flex-col lg:flex-row items-start gap-12 px-6 pt-16 pb-16 max-w-6xl mx-auto w-full">
          {/* Left: headline + CTA */}
          <div className="flex flex-col gap-6 flex-1">
            <span className="type-accent-label">What problem does your business need to solve?</span>

            <h1 className="type-headline text-[clamp(2.5rem,6vw,5rem)] text-[var(--text-primary)] leading-[0.92]">
              AgentBox builds<br />
              your business tool,<br />
              deploys it, and<br />
              keeps it running —<br />
              all in a conversation.
            </h1>

            <div className="h-0.5 w-16 bg-[var(--accent)]" />

            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-secondary)] max-w-xs leading-relaxed">
              Describe your problem. Get a working app at a live URL. No contractors. No code.
            </p>

            <button
              onClick={onGetStarted}
              className="self-start border-2 border-[var(--accent)] bg-[var(--accent)] px-8 py-3 font-mono text-[11px] uppercase tracking-[0.2em] text-white transition-all hover:bg-[var(--accent-hover)] active:scale-[0.97]"
            >
              Start Building — Free
            </button>

            <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
              No credit card · First app free · Live in under 5 minutes
            </span>
          </div>

          {/* Right: Live build demo */}
          <div className="flex-1 w-full max-w-xl">
            <div className="mb-3 flex items-center gap-2">
              <div className="h-1.5 w-1.5 bg-[var(--accent)] animate-pulse" />
              <span className="type-mono-sm">Live demo — watch AgentBox work</span>
            </div>
            <BuildDemo />
          </div>
        </section>

        {/* ─── COUNTER STRIP ─── */}
        <section className="border-y-2 border-[var(--border)] bg-[var(--bg-secondary)] px-6 py-8">
          <div className="max-w-6xl mx-auto grid grid-cols-3 gap-8 text-center">
            {[
              { ref: apps.ref, value: apps.value, label: 'Apps built' },
              { ref: hours.ref, value: hours.value, label: 'Hours saved' },
              { ref: founders.ref, value: founders.value, label: 'Founders' },
            ].map(({ ref, value, label }) => (
              <div key={label} className="flex flex-col items-center gap-1">
                <span
                  ref={ref}
                  className="type-headline text-[clamp(2rem,5vw,4rem)] text-[var(--text-primary)]"
                >
                  {value.toLocaleString()}
                </span>
                <span className="type-mono-sm">{label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ─── THREE MODE CARDS ─── */}
        <section className="px-6 py-16 max-w-6xl mx-auto w-full">
          <div className="mb-8 flex items-center gap-4">
            <span className="type-mono-label">Three ways AgentBox works</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-0 border-2 border-[var(--border-strong)]">
            {MODE_CARDS.map((card, i) => (
              <div
                key={card.id}
                className={`flex flex-col gap-4 p-6 ${i < 2 ? 'border-b-2 md:border-b-0 md:border-r-2 border-[var(--border-strong)]' : ''}`}
              >
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 bg-[var(--accent)]" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)]">
                    {card.label}
                  </span>
                </div>
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-primary)] leading-relaxed">
                  {card.description}
                </p>
                <div className="border-l-2 border-[var(--border)] pl-3">
                  <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)] leading-relaxed">
                    {card.example}
                  </p>
                </div>
                <div className="mt-auto pt-3 border-t border-[var(--border)]">
                  <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--success)] leading-relaxed">
                    Output: {card.output}
                  </p>
                </div>
                <button
                  onClick={onGetStarted}
                  className="border border-[var(--border)] px-3 py-2 font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all"
                >
                  Try {card.label} →
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* ─── JENNIFER'S STORY ─── */}
        <section className="border-y-2 border-[var(--border)] bg-[var(--bg-secondary)] px-6 py-16">
          <div className="max-w-3xl mx-auto">
            <div className="mb-8 flex items-center gap-4">
              <span className="type-mono-label">What AgentBox actually looks like</span>
              <div className="flex-1 h-px bg-[var(--border)]" />
            </div>

            <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-secondary)] mb-8 leading-relaxed">
              Jennifer manages 22 rental units. She was drowning in email threads about maintenance requests.
              Here&apos;s what happened when she tried AgentBox.
            </p>

            <div className="space-y-0 border-2 border-[var(--border-strong)] divide-y-2 divide-[var(--border)]">
              {JENNIFER_STEPS.map((step) => (
                <div key={step.time} className="flex gap-6 px-5 py-4">
                  <span className="font-mono text-[10px] text-[var(--accent)] shrink-0 mt-0.5 w-10">
                    {step.time}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-primary)] leading-relaxed">
                    {step.action}
                  </span>
                </div>
              ))}
            </div>

            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] mt-6">
              Total time: 6 minutes. Jennifer tells every property manager she knows.
            </p>
          </div>
        </section>

        {/* ─── COMPARISON TABLE ─── */}
        <section className="px-6 py-16 max-w-6xl mx-auto w-full">
          <div className="mb-8 flex items-center gap-4">
            <span className="type-mono-label">Why not just hire a contractor?</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>

          <div className="border-2 border-[var(--border-strong)] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-[var(--border-strong)]">
                  <th className="px-5 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">Capability</th>
                  <th className="px-5 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">Upwork Freelancer</th>
                  <th className="px-5 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--accent)]">AgentBox</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row, i) => (
                  <tr key={row.label} className={i % 2 === 0 ? 'bg-[var(--bg-secondary)]' : ''}>
                    <td className="px-5 py-3 font-mono text-[11px] text-[var(--text-primary)]">{row.label}</td>
                    <td className="px-5 py-3 font-mono text-[11px] text-[var(--text-secondary)]">{row.them}</td>
                    <td className="px-5 py-3 font-mono text-[11px] text-[var(--accent)] font-semibold">{row.us}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ─── FINAL CTA ─── */}
        <section className="border-t-2 border-[var(--border-strong)] bg-[var(--text-primary)] px-6 py-16 text-center">
          <span className="type-accent-label block mb-4" style={{ color: '#C4463A' }}>
            AgentBox
          </span>
          <h2 className="type-headline text-[clamp(2rem,5vw,4rem)] text-[var(--bg-primary)] mb-6 leading-[0.92]">
            What problem does<br />your business need to solve?
          </h2>
          <button
            onClick={onGetStarted}
            className="border-2 border-[var(--bg-primary)] px-10 py-4 font-mono text-[11px] uppercase tracking-[0.25em] text-[var(--text-primary)] bg-[var(--bg-primary)] transition-all hover:bg-transparent hover:text-[var(--bg-primary)] active:scale-[0.97]"
          >
            Start Building — Free
          </button>
          <p className="font-mono text-[9px] uppercase tracking-[0.15em] mt-4" style={{ color: 'rgba(240,236,230,0.4)' }}>
            No credit card · First app free · Live in under 5 minutes
          </p>
        </section>
      </main>
    </div>
  );
}
