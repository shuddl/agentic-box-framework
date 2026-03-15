'use client';

import { useEffect, useState } from 'react';

const DEMO_PROMPTS = [
  'I run a nail salon and need clients to book appointments and get reminders automatically.',
  "I'm a property manager. Tenants text me about broken stuff at 2am. I need a better system.",
  'I train clients one-on-one. I need them to book sessions, see their workout plans, and pay me.',
  'I run a small medical practice. I need patient scheduling, intake forms, and follow-up reminders.',
];

const BUILD_STEPS = [
  'Understanding your business',
  'Figuring out what you need',
  'Building your tools',
  'Setting up your AI assistants',
  'Making it look great',
  'Putting it online',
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
      {/* Chat input */}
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
          <span className="type-mono-sm block mb-2">Working on it</span>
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
              Your project is live — ready for customers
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
