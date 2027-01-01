'use client';

/**
 * Guided buyer entry: category cards first, then at most 3 plain-English questions.
 *
 * Assumptions:
 * - Cards are examples, not the full catalog.
 * - The Something else field is secondary and is not the primary greeting.
 * - Choosing a card or submitting Something else is not a buyer turn.
 */

import { FormEvent, useMemo, useState } from 'react';
import {
  ENTRY_CATEGORIES,
  GUIDED_QUESTIONS,
  recommendedAnswersFromTurn,
  requestTextForCategory,
  type IntakeStartPayload,
} from '../shared/intake-copy';

interface CategoryEntryProps {
  onStart: (payload: IntakeStartPayload) => void;
  disabled?: boolean;
}

export default function CategoryEntry({ onStart, disabled = false }: CategoryEntryProps) {
  const [category, setCategory] = useState<string | null>(null);
  const [requestText, setRequestText] = useState('');
  const [somethingElse, setSomethingElse] = useState('');
  const [turnIndex, setTurnIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [draft, setDraft] = useState('');

  const question = turnIndex > 0 ? GUIDED_QUESTIONS[turnIndex - 1] : null;
  const canContinueSomethingElse = somethingElse.trim().length >= 3;
  const canContinueQuestion = draft.trim().length > 0;

  const heading = useMemo(() => {
    if (!question) return 'What do you need?';
    return question.question;
  }, [question]);

  function startQuestions(nextCategory: string, nextRequestText: string) {
    setCategory(nextCategory);
    setRequestText(nextRequestText);
    setTurnIndex(1);
    setAnswers([]);
    setDraft('');
  }

  function finish(nextAnswers: string[]) {
    if (!category) return;
    onStart({
      category,
      answers: nextAnswers,
      requestText,
    });
  }

  function handleQuestionSubmit(event: FormEvent) {
    event.preventDefault();
    if (disabled || !canContinueQuestion) return;
    const nextAnswers = [...answers, draft.trim()];
    if (turnIndex >= GUIDED_QUESTIONS.length) {
      finish(nextAnswers);
      return;
    }
    setAnswers(nextAnswers);
    setTurnIndex(turnIndex + 1);
    setDraft('');
  }

  function handleRecommendedDefaults() {
    if (disabled || turnIndex < 2) return;
    const current = [...answers];
    if (draft.trim()) current[turnIndex - 1] = draft.trim();
    const filled = recommendedAnswersFromTurn(current);
    if (!filled[0]) return;
    finish(filled);
  }

  if (!question) {
    return (
      <div className="flex w-full flex-col gap-5">
        <div
          role="group"
          aria-label="What do you need?"
          className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2"
        >
          {ENTRY_CATEGORIES.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              onClick={() => startQuestions(item.id, requestTextForCategory(item.id))}
              className="border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-4 text-left transition-all hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
            >
              <span className="block font-mono text-[12px] uppercase tracking-[0.12em] text-[var(--text-primary)]">
                {item.label}
              </span>
              <span className="mt-2 block font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {item.summary}
              </span>
            </button>
          ))}
        </div>

        <form
          className="flex w-full flex-col gap-2 border border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (disabled || !canContinueSomethingElse) return;
            startQuestions('something_else', requestTextForCategory('something_else', somethingElse));
          }}
        >
          <label
            htmlFor="concierge-something-else"
            className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-tertiary)]"
          >
            Something else
          </label>
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            Any other request you would hire out. This is optional.
          </p>
          <input
            id="concierge-something-else"
            type="text"
            value={somethingElse}
            disabled={disabled}
            onChange={(event) => setSomethingElse(event.target.value)}
            placeholder="For example, translate a handbook or write a policy memo"
            className="w-full border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-[12px] text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
          />
          <button
            type="submit"
            disabled={disabled || !canContinueSomethingElse}
            className="self-start border border-[var(--border-strong)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-primary)] disabled:opacity-40"
          >
            Continue with this request
          </button>
        </form>
      </div>
    );
  }

  return (
    <form className="flex w-full flex-col gap-4" onSubmit={handleQuestionSubmit}>
      <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-tertiary)]">
        Question {turnIndex} of {GUIDED_QUESTIONS.length}
      </p>
      <h2 className="font-mono text-[16px] text-[var(--text-primary)]">{heading}</h2>
      <input
        id="concierge-guided-answer"
        type="text"
        aria-label={question.fieldLabel}
        value={draft}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        className="w-full border-2 border-[var(--border)] bg-[var(--bg-primary)] px-3 py-3 font-mono text-[13px] text-[var(--text-primary)] outline-none focus:border-[var(--border-strong)]"
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={disabled || !canContinueQuestion}
          className="border border-[var(--border-strong)] bg-[var(--text-primary)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--bg-primary)] disabled:opacity-40"
        >
          Continue
        </button>
        {turnIndex >= 2 && (
          <button
            type="button"
            disabled={disabled}
            onClick={handleRecommendedDefaults}
            className="border border-[var(--border)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-secondary)] disabled:opacity-40"
          >
            Use Recommended Defaults
          </button>
        )}
      </div>
    </form>
  );
}
