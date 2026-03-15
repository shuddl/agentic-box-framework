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
    label: 'Build It',
    description: 'Tell us what your business needs. We build it and put it online — ready for your customers to use.',
    example: 'e.g. "I need a way for clients to book appointments and pay online"',
    output: 'A live website your customers can use — ready in minutes, not weeks.',
  },
  {
    id: 'grow',
    label: 'Grow It',
    description: 'Get more customers with landing pages, email campaigns, and ads — all created for your business automatically.',
    example: 'e.g. "Help me get more people to book through my new scheduling page"',
    output: 'Landing pages, email sequences, and social posts — ready to launch.',
  },
  {
    id: 'operate',
    label: 'Run It',
    description: 'AI assistants handle your follow-ups, reminders, billing, and scheduling — so you can focus on your craft.',
    example: 'e.g. "Remind clients about upcoming appointments and follow up on no-shows"',
    output: 'AI assistants that work for you around the clock — no extra staff needed.',
  },
];

const COMPARISON_ROWS = [
  { label: 'Time to get your tool', them: '2–4 weeks', us: 'Under 5 minutes' },
  { label: 'Cost', them: '$2,000–$10,000', us: '$29 per project' },
  { label: 'Need a change?', them: 'Pay for more hours', us: 'Just tell us in chat' },
  { label: 'Keeping it running', them: 'You figure it out', us: 'We handle everything' },
  { label: 'AI assistants included', them: 'No', us: 'Yes — automatically' },
  { label: 'Get more customers', them: 'Not their job', us: 'Built in' },
];

const JENNIFER_STEPS = [
  { time: '0:00', action: 'Jennifer types: "I manage 22 rental units and tenants text me about broken stuff at 2am. I need a better system."' },
  { time: '0:12', action: 'AgentBox asks two quick questions. She taps her answers.' },
  { time: '1:03', action: 'A plan appears: Tenant Portal + Maintenance Tracker + three AI assistants that handle follow-ups.' },
  { time: '1:15', action: 'She taps "Build It." A progress list appears and starts completing itself.' },
  { time: '4:51', action: 'Her portal is live. Tenants can submit requests with photos. She sees everything on one screen.' },
  { time: '5:10', action: 'She types: "Make the status badges green for in-progress, red for urgent." 90 seconds later — done.' },
  { time: '5:30', action: 'Her AI assistant sends the first automated update to a tenant: "Your maintenance request has been received."' },
  { time: '6:00', action: 'A tenant submits a request from their phone. Jennifer gets a notification. The AI assistant assigns a priority level.' },
];

const BUSINESS_EXAMPLES = [
  {
    business: 'Nail Salon',
    owner: 'Maria',
    gets: ['Online booking page', 'Client preference tracker', 'Appointment reminder assistant', 'Rebooking follow-up assistant'],
  },
  {
    business: "Doctor's Office",
    owner: 'Dr. Patel',
    gets: ['Patient portal', 'Scheduling system', 'Appointment reminder assistant', 'Post-visit follow-up assistant', 'Billing reminder assistant'],
  },
  {
    business: 'Personal Trainer',
    owner: 'Jake',
    gets: ['Client portal with workout plans', 'Session booking page', 'Progress check-in assistant', 'Payment and invoicing assistant'],
  },
  {
    business: 'Wedding Planner',
    owner: 'Sarah',
    gets: ['Client timeline portal', 'Vendor coordination hub', 'Deadline reminder assistant', 'Client update assistant'],
  },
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
  const businesses = useCountUp(1247);
  const hours = useCountUp(23891);
  const owners = useCountUp(847);

  return (
    <div className="flex flex-col min-h-screen bg-[var(--bg-primary)]">
      {/* Activity ticker — top of page, social proof */}
      <ActivityTicker />

      {/* TopBar / Nav */}
      <header className="border-b-2 border-[var(--border)] px-6 py-3 flex items-center justify-between">
        <span className="type-accent-label">AgentBox</span>
        <button
          onClick={onGetStarted}
          className="border-2 border-[var(--border-strong)] bg-[var(--text-primary)] px-5 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--bg-primary)] transition-all hover:opacity-90 active:scale-95"
        >
          Get Started — Free
        </button>
      </header>

      <main className="flex flex-col">

        {/* ─── HERO ─── */}
        <section className="relative z-10 flex flex-col lg:flex-row items-start gap-12 px-6 pt-16 pb-16 max-w-6xl mx-auto w-full">
          {/* Left: headline + CTA */}
          <div className="flex flex-col gap-6 flex-1">
            <span className="type-accent-label">Your business. Your tools. Built in minutes.</span>

            <h1 className="type-headline text-[clamp(2.5rem,6vw,5rem)] text-[var(--text-primary)] leading-[0.92]">
              Describe what your<br />
              business needs.<br />
              Get a website, tools,<br />
              and AI assistants —<br />
              all working together.
            </h1>

            <div className="h-0.5 w-16 bg-[var(--accent)]" />

            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-secondary)] max-w-sm leading-relaxed">
              No coding. No hiring developers. No figuring it out yourself.
              Just tell us what you need in plain English.
              Your first project is free.
            </p>

            <button
              onClick={onGetStarted}
              className="self-start border-2 border-[var(--accent)] bg-[var(--accent)] px-8 py-3 font-mono text-[11px] uppercase tracking-[0.2em] text-white transition-all hover:bg-[var(--accent-hover)] active:scale-[0.97]"
            >
              Build My First Project — Free
            </button>

            <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
              No credit card · First project free · Live in under 5 minutes
            </span>
          </div>

          {/* Right: Live build demo */}
          <div className="flex-1 w-full max-w-xl">
            <div className="mb-3 flex items-center gap-2">
              <div className="h-1.5 w-1.5 bg-[var(--accent)] animate-pulse" />
              <span className="type-mono-sm">Watch it happen — a real build in real time</span>
            </div>
            <BuildDemo />
          </div>
        </section>

        {/* ─── COUNTER STRIP ─── */}
        <section className="border-y-2 border-[var(--border)] bg-[var(--bg-secondary)] px-6 py-8">
          <div className="max-w-6xl mx-auto grid grid-cols-3 gap-8 text-center">
            {[
              { ref: businesses.ref, value: businesses.value, label: 'Businesses helped' },
              { ref: hours.ref, value: hours.value, label: 'Hours saved' },
              { ref: owners.ref, value: owners.value, label: 'Business owners' },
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

        {/* ─── WHAT YOU GET ─── */}
        <section className="px-6 py-16 max-w-6xl mx-auto w-full">
          <div className="mb-4 flex items-center gap-4">
            <span className="type-mono-label">Not just a website — an entire system for your business</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>
          <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-secondary)] mb-10 leading-relaxed max-w-2xl">
            AgentBox builds three things that work together: custom tools your customers use,
            AI assistants that handle your busywork, and marketing that brings you new customers.
            All from one conversation.
          </p>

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
                    What you get: {card.output}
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

        {/* ─── BUSINESS EXAMPLES ─── */}
        <section className="border-y-2 border-[var(--border)] bg-[var(--bg-secondary)] px-6 py-16">
          <div className="max-w-6xl mx-auto">
            <div className="mb-4 flex items-center gap-4">
              <span className="type-mono-label">Built for businesses like yours</span>
              <div className="flex-1 h-px bg-[var(--border)]" />
            </div>
            <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-secondary)] mb-10 leading-relaxed max-w-2xl">
              Tell AgentBox about your business. It figures out what you need — the tools,
              the AI assistants, all of it — and builds everything together.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-0 border-2 border-[var(--border-strong)]">
              {BUSINESS_EXAMPLES.map((biz, i) => (
                <div
                  key={biz.business}
                  className={`flex flex-col gap-3 p-5 ${i < 3 ? 'border-b-2 sm:border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border-strong)]' : ''} ${i < 2 ? 'sm:border-r-2' : 'sm:border-r-0'} ${i === 2 ? 'sm:border-r-2 lg:border-r-2' : ''}`}
                >
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 bg-[var(--accent)]" />
                    <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)]">
                      {biz.business}
                    </span>
                  </div>
                  <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
                    {biz.owner} gets:
                  </span>
                  <ul className="space-y-1.5">
                    {biz.gets.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <div className="h-1 w-1 bg-[var(--success)] mt-1.5 shrink-0" />
                        <span className="font-mono text-[10px] text-[var(--text-primary)] leading-relaxed">
                          {item}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ─── JENNIFER'S STORY ─── */}
        <section className="px-6 py-16">
          <div className="max-w-3xl mx-auto">
            <div className="mb-8 flex items-center gap-4">
              <span className="type-mono-label">See it in action — Jennifer&apos;s story</span>
              <div className="flex-1 h-px bg-[var(--border)]" />
            </div>

            <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-secondary)] mb-8 leading-relaxed">
              Jennifer manages 22 rental units. Tenants email and text her about
              broken faucets and clogged drains at all hours. She needed a better system
              but couldn&apos;t afford a developer. Here&apos;s what happened.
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
        <section className="border-t-2 border-[var(--border)] px-6 py-16 max-w-6xl mx-auto w-full">
          <div className="mb-8 flex items-center gap-4">
            <span className="type-mono-label">Why not just hire someone?</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>

          <div className="border-2 border-[var(--border-strong)] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-[var(--border-strong)]">
                  <th className="px-5 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]" />
                  <th className="px-5 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">Hiring a Developer</th>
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

        {/* ─── PRICING ─── */}
        <section className="border-y-2 border-[var(--border)] bg-[var(--bg-secondary)] px-6 py-16">
          <div className="max-w-6xl mx-auto">
            <div className="mb-8 flex items-center gap-4">
              <span className="type-mono-label">Simple pricing — no surprises</span>
              <div className="flex-1 h-px bg-[var(--border)]" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-0 border-2 border-[var(--border-strong)]">
              {[
                {
                  name: 'Your First Project',
                  price: 'Free',
                  sub: 'No credit card needed',
                  items: ['One complete project', 'Live on the internet', 'AI assistants included', 'Chat to make changes'],
                  highlight: true,
                },
                {
                  name: 'Each Project',
                  price: '$29',
                  sub: 'One-time per project',
                  items: ['Unlimited pages', 'AI assistants included', 'Customer-facing tools', 'Growth tools included'],
                  highlight: false,
                },
                {
                  name: 'Keep It Live',
                  price: '$9/mo',
                  sub: 'Per project, cancel anytime',
                  items: ['Your project stays online', 'AI assistants keep running', 'Unlimited changes via chat', 'We handle all the tech'],
                  highlight: false,
                },
                {
                  name: 'Done For You',
                  price: '$99–$199',
                  sub: 'We build it from your voice memo',
                  items: ['Send us a voice note or email', 'We build exactly what you need', 'Delivered within 24 hours', 'Includes everything above'],
                  highlight: false,
                },
              ].map((tier, i) => (
                <div
                  key={tier.name}
                  className={`flex flex-col gap-3 p-5 ${i < 3 ? 'border-b-2 sm:border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--border-strong)]' : ''} ${i < 2 ? 'sm:border-r-2' : i === 2 ? 'sm:border-r-0 lg:border-r-2' : 'sm:border-r-0'} ${tier.highlight ? 'bg-[var(--bg-primary)]' : ''}`}
                >
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)]">
                    {tier.name}
                  </span>
                  <span className="type-headline text-[clamp(1.5rem,3vw,2.5rem)] text-[var(--text-primary)] leading-none">
                    {tier.price}
                  </span>
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
                    {tier.sub}
                  </span>
                  <ul className="space-y-1.5 mt-2">
                    {tier.items.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <div className="h-1 w-1 bg-[var(--success)] mt-1.5 shrink-0" />
                        <span className="font-mono text-[10px] text-[var(--text-primary)] leading-relaxed">
                          {item}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <button
                    onClick={onGetStarted}
                    className={`mt-auto border px-3 py-2 font-mono text-[9px] uppercase tracking-[0.15em] transition-all ${
                      tier.highlight
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-white hover:opacity-90'
                        : 'border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)]'
                    }`}
                  >
                    {tier.highlight ? 'Start Free →' : 'Get Started →'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ─── FINAL CTA ─── */}
        <section className="border-t-2 border-[var(--border-strong)] bg-[var(--text-primary)] px-6 py-16 text-center">
          <span className="type-accent-label block mb-4" style={{ color: '#C4463A' }}>
            AgentBox
          </span>
          <h2 className="type-headline text-[clamp(2rem,5vw,4rem)] text-[var(--bg-primary)] mb-4 leading-[0.92]">
            What does your<br />business need?
          </h2>
          <p className="font-mono text-[10px] uppercase tracking-[0.12em] mb-8 max-w-md mx-auto leading-relaxed" style={{ color: 'rgba(240,236,230,0.6)' }}>
            Websites, booking systems, client portals, AI assistants,
            marketing — all built from one conversation.
          </p>
          <button
            onClick={onGetStarted}
            className="border-2 border-[var(--bg-primary)] px-10 py-4 font-mono text-[11px] uppercase tracking-[0.25em] text-[var(--text-primary)] bg-[var(--bg-primary)] transition-all hover:bg-transparent hover:text-[var(--bg-primary)] active:scale-[0.97]"
          >
            Build My First Project — Free
          </button>
          <p className="font-mono text-[9px] uppercase tracking-[0.15em] mt-4" style={{ color: 'rgba(240,236,230,0.4)' }}>
            No credit card · First project free · Live in under 5 minutes
          </p>
        </section>
      </main>
    </div>
  );
}
