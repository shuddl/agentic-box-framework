'use client';

import { useEffect, useState } from 'react';

const DEMO_PROMPTS = [
  'Build me a client portal where tenants submit maintenance requests with photos.',
  "Create a CRM that shows me who I haven't followed up with in 7 days.",
  'I need a dashboard where my team of 8 can see tasks and update their status.',
  'Build a booking system where clients can schedule appointments and pay online.',
];

const BUILD_STEPS = [
  'Planning your app architecture',
  'Generating database schema',
  'Writing frontend components',
  'Building backend API',
  'Configuring deployment',
  'Deploying to live URL',
];

export default function BuildDemo() {
  const [promptIdx, setPromptIdx] = useState(0);
  const [typedChars, setTypedChars] = useState(0);
  const [phase, setPhase] = useState<'typing' | 'building' | 'done' | 'reset'>('typing');
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [showPreview, setShowPreview] = useState(false);

  const currentPrompt = DEMO_PROMPTS[promptIdx];

  // Phase 1: type the prompt
  useEffect(() => {
    if (phase !== 'typing') return;
    if (typedChars < currentPrompt.length) {
      const t = setTimeout(() => setTypedChars((n) => n + 1), 28);
      return () => clearTimeout(t);
    } else {
      const t = setTimeout(() => setPhase('building'), 600);
      return () => clearTimeout(t);
    }
  }, [phase, typedChars, currentPrompt]);

  // Phase 2: tick off build steps
  useEffect(() => {
    if (phase !== 'building') return;
    const next = completedSteps.length;
    if (next < BUILD_STEPS.length) {
      const t = setTimeout(() => setCompletedSteps((s) => [...s, next]), 420);
      return () => clearTimeout(t);
    } else {
      const t = setTimeout(() => {
        setShowPreview(true);
        setPhase('done');
      }, 500);
      return () => clearTimeout(t);
    }
  }, [phase, completedSteps]);

  // Phase 3: reset after 3s and cycle to next prompt
  useEffect(() => {
    if (phase !== 'done') return;
    const t = setTimeout(() => {
      setPhase('reset');
      setTypedChars(0);
      setCompletedSteps([]);
      setShowPreview(false);
      setPromptIdx((i) => (i + 1) % DEMO_PROMPTS.length);
      const t2 = setTimeout(() => setPhase('typing'), 400);
      return () => clearTimeout(t2);
    }, 3200);
    return () => clearTimeout(t);
  }, [phase]);

  return (
    <div className="w-full border-2 border-[var(--border-strong)] bg-[var(--bg-primary)] overflow-hidden">
      {/* Fake chat input */}
      <div className="border-b-2 border-[var(--border)] px-4 py-3 flex items-start gap-3">
        <div className="mt-0.5 h-1.5 w-1.5 shrink-0 bg-[var(--accent)]" />
        <p className="font-mono text-[12px] text-[var(--text-primary)] leading-relaxed min-h-[3rem]">
          {currentPrompt.slice(0, typedChars)}
          {phase === 'typing' && (
            <span className="inline-block w-[2px] h-[14px] bg-[var(--text-primary)] ml-[1px] animate-pulse" />
          )}
        </p>
      </div>

      {/* Build steps */}
      {(phase === 'building' || phase === 'done') && (
        <div className="border-b-2 border-[var(--border)] px-4 py-3 space-y-1.5">
          <span className="type-mono-sm block mb-2">Building</span>
          {BUILD_STEPS.map((step, i) => (
            <div key={step} className="flex items-center gap-2.5">
              <div
                className={`h-1.5 w-1.5 shrink-0 transition-colors duration-200 ${
                  completedSteps.includes(i) ? 'bg-[var(--success)]' : 'bg-[var(--border)]'
                }`}
              />
              <span
                className={`font-mono text-[10px] uppercase tracking-[0.12em] transition-colors duration-200 ${
                  completedSteps.includes(i) ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
                }`}
              >
                {step}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Preview appeared */}
      {showPreview && (
        <div className="px-4 py-3 flex items-center justify-between animate-message-enter">
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-1.5 bg-[var(--success)]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--success)]">
              Live at preview.box.j--a.net/j7k2p
            </span>
          </div>
          <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
            3 min 47 sec
          </span>
        </div>
      )}
    </div>
  );
}
