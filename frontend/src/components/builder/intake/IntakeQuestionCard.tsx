'use client';

import { useState } from 'react';
import type { IntakeQuestion, IntakeAnswer, DesignPhilosophy } from '@/types';
import { PHILOSOPHY_META, PHILOSOPHY_PREVIEWS } from './philosophyPreviews';

interface IntakeQuestionCardProps {
  questions: IntakeQuestion[];
  round: number;
  totalRounds: number;
  progress?: string;
  onSubmit: (answers: IntakeAnswer[]) => void;
  isSubmitting?: boolean;
}

export default function IntakeQuestionCard({
  questions,
  round,
  totalRounds,
  progress,
  onSubmit,
  isSubmitting,
}: IntakeQuestionCardProps) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [hoveredPhilosophy, setHoveredPhilosophy] = useState<DesignPhilosophy | null>(null);

  const setAnswer = (questionId: string, value: string) =>
    setAnswers((prev) => ({ ...prev, [questionId]: value }));

  const handleSubmit = () => {
    const result: IntakeAnswer[] = questions
      .filter((q) => answers[q.id])
      .map((q) => ({
        questionId: q.id,
        selectedOption: answers[q.id],
        freeformNote: q.type === 'freeform' ? answers[q.id] : undefined,
      }));
    onSubmit(result);
  };

  const allRequired = questions.filter((q) => q.required).every((q) => answers[q.id]);

  return (
    <div className="animate-intake-card-enter w-full max-w-[520px] border-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 border-b-2 border-[var(--border)] px-4 py-3">
        <div className="flex gap-1">
          {Array.from({ length: totalRounds }).map((_, i) => (
            <div
              key={i}
              className={`h-1 w-6 transition-colors ${
                i < round ? 'bg-[var(--accent)]' : 'bg-[var(--border-strong)]'
              }`}
            />
          ))}
        </div>
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
          {totalRounds <= 2
            ? round === 1 ? 'Quick question' : 'One more thing'
            : `Round ${round} of ${totalRounds}`}
        </span>
      </div>

      <div className="p-4 space-y-5">
        {progress && (
          <p className="font-mono text-xs text-[var(--text-secondary)] leading-relaxed">{progress}</p>
        )}

        {questions.map((q) => (
          <div key={q.id} className="space-y-2">
            <label className="block text-sm font-medium text-[var(--text-primary)]">
              {q.question}
              {q.required && <span className="ml-1 text-[var(--accent)]">*</span>}
            </label>

            {/* Philosophy picker */}
            {q.type === 'philosophy' && (
              (!q.options || q.options.length === 0) ? (
                <p className="font-mono text-[10px] text-[var(--text-tertiary)] py-2">
                  Design options are being generated...
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2">
                  {q.options.map((opt) => {
                    const philosophy = opt.id as DesignPhilosophy;
                    const meta = PHILOSOPHY_META[philosophy];
                    const selected = answers[q.id] === opt.id;
                    const hovered = hoveredPhilosophy === philosophy;
                    return (
                      <button
                        key={opt.id}
                        onClick={() => setAnswer(q.id, opt.id)}
                        onMouseEnter={() => setHoveredPhilosophy(philosophy)}
                        onMouseLeave={() => setHoveredPhilosophy(null)}
                        className={`relative flex items-start gap-3 border-2 p-3 text-left transition-all ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : hovered
                            ? 'border-[var(--border-hover)] bg-[var(--surface-hover)]'
                            : 'border-[var(--border)] bg-[var(--surface)]'
                        }`}
                      >
                        {/* Mini preview iframe */}
                        <div className="relative h-[52px] w-[80px] shrink-0 overflow-hidden border border-[var(--border)]">
                          <iframe
                            srcDoc={PHILOSOPHY_PREVIEWS[philosophy]}
                            sandbox="allow-scripts"
                            className="absolute inset-0 h-[240px] w-[360px] origin-top-left"
                            style={{ transform: 'scale(0.222)', pointerEvents: 'none' }}
                            title={`${meta?.label} preview`}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-[var(--text-primary)]">
                            {meta?.label ?? opt.label}
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-[var(--text-secondary)] leading-relaxed">
                            {meta?.tagline ?? opt.description}
                          </div>
                        </div>
                        {selected && (
                          <div className="shrink-0 h-4 w-4 bg-[var(--accent)] flex items-center justify-center mt-0.5">
                            <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
                              <path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.8" strokeLinecap="square" />
                            </svg>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )
            )}

            {/* Single choice */}
            {q.type === 'single_choice' && (
              (!q.options || q.options.length === 0) ? (
                <p className="font-mono text-[10px] text-[var(--text-tertiary)] py-2">
                  No options available
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {q.options.map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => setAnswer(q.id, opt.id)}
                      className={`border-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-all ${
                        answers[q.id] === opt.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                          : 'border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )
            )}

            {/* Multi choice */}
            {q.type === 'multi_choice' && (
              (!q.options || q.options.length === 0) ? (
                <p className="font-mono text-[10px] text-[var(--text-tertiary)] py-2">
                  No options available
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {q.options.map((opt) => {
                    const current = (answers[q.id] || '').split(',').filter(Boolean);
                    const selected = current.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        onClick={() => {
                          const next = selected
                            ? current.filter((x) => x !== opt.id)
                            : [...current, opt.id];
                          setAnswer(q.id, next.join(','));
                        }}
                        className={`border-2 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-all ${
                          selected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                            : 'border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )
            )}

            {/* Freeform (also fallback for any unknown type) */}
            {(q.type === 'freeform' || !['single_choice', 'multi_choice', 'philosophy'].includes(q.type)) && (
              <textarea
                rows={4}
                value={answers[q.id] || ''}
                onChange={(e) => setAnswer(q.id, e.target.value)}
                placeholder="Type your answer..."
                className="w-full resize-none border-2 border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] transition-colors"
              />
            )}
          </div>
        ))}

        <button
          onClick={handleSubmit}
          disabled={!allRequired || isSubmitting}
          className="w-full border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isSubmitting ? 'Sending...' : 'Continue'}
        </button>
      </div>
    </div>
  );
}
