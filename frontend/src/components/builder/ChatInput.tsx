'use client';

import { useState, useRef, useCallback } from 'react';
import type { GoalType } from '@/types';

interface ChatInputProps {
  onSend: (message: string, goalType?: GoalType) => void;
  disabled?: boolean;
  placeholder?: string;
  mode?: 'centered' | 'inline';
  showGoalTypes?: boolean;
}

const GOAL_TYPES: { key: GoalType; label: string }[] = [
  { key: 'build', label: 'Build' },
  { key: 'grow', label: 'Grow' },
  { key: 'operate', label: 'Operate' },
];

export default function ChatInput({
  onSend,
  disabled = false,
  placeholder = 'Describe your idea...',
  mode = 'inline',
  showGoalTypes = false,
}: ChatInputProps) {
  const [input, setInput] = useState('');
  const [goalType, setGoalType] = useState<GoalType>('build');
  const [planMode, setPlanMode] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed, showGoalTypes ? goalType : undefined);
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  }, [input, disabled, onSend, goalType, showGoalTypes]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  };

  const isCentered = mode === 'centered';

  return (
    <div
      className={`
        flex flex-col gap-2
        ${isCentered ? 'w-full max-w-3xl mx-auto' : 'w-full'}
      `}
    >
      <div
        className={`
          relative flex flex-col border-2 border-[var(--border-strong)] bg-[var(--bg-secondary)]
          transition-colors focus-within:border-[var(--accent)]
          ${isCentered ? 'p-0' : 'p-0'}
        `}
      >
        {/* Textarea */}
        <textarea
          ref={textareaRef}
          value={input}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          rows={isCentered ? 3 : 1}
          className={`
            w-full resize-none bg-transparent text-[var(--text-primary)] placeholder-[var(--text-tertiary)]
            outline-none px-4
            ${isCentered ? 'text-base py-4' : 'text-sm py-3'}
          `}
        />

        {/* Bottom toolbar */}
        <div className="flex items-center justify-between border-t border-[var(--border)] px-2 py-1.5">
          <div className="flex items-center gap-1">
            {/* [+] Action button */}
            <div className="relative">
              <button
                onClick={() => setShowActions(!showActions)}
                className="flex h-7 w-7 items-center justify-center border border-[var(--border)] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95"
                aria-label="Actions menu"
              >
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                  <path d="M7 3v8M3 7h8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                </svg>
              </button>

              {/* Actions dropdown */}
              {showActions && (
                <div className="absolute bottom-full left-0 mb-1 w-44 border-2 border-[var(--border-strong)] bg-[var(--bg-primary)] py-1 z-50 animate-message-enter">
                  <button
                    onClick={() => setShowActions(false)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M6 1v6M3 4l3-3 3 3M1 8v2h10V8" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                    </svg>
                    Attach file
                  </button>
                  <button
                    onClick={() => setShowActions(false)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M1 6h10M8 3l3 3-3 3" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                    </svg>
                    Import URL
                  </button>
                  <button
                    onClick={() => setShowActions(false)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <rect x="1" y="1" width="10" height="10" stroke="currentColor" strokeWidth="1" fill="none" />
                      <path d="M4 4h4M4 6h4M4 8h2" stroke="currentColor" strokeWidth="1" />
                    </svg>
                    Templates
                  </button>
                </div>
              )}
            </div>

            {/* Plan toggle */}
            <button
              onClick={() => setPlanMode(!planMode)}
              className={`
                flex h-7 items-center gap-1 px-2 border font-mono text-[10px] uppercase tracking-[0.15em] transition-all active:scale-95
                ${planMode
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-secondary)]'
                }
              `}
            >
              Plan
            </button>

            {/* Goal type selector */}
            {showGoalTypes && (
              <div className="flex items-center gap-0 ml-1">
                {GOAL_TYPES.map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setGoalType(t.key)}
                    className={`
                      px-2 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r first:border-l transition-all
                      ${goalType === t.key
                        ? 'border-[var(--border-strong)] bg-[var(--text-primary)] text-[var(--bg-primary)]'
                        : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }
                    `}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Send button */}
          <button
            onClick={handleSend}
            disabled={disabled || !input.trim()}
            className="group flex items-center gap-2 border-2 border-[var(--border-strong)] bg-transparent px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-primary)] transition-all hover:bg-[var(--text-primary)] hover:text-[var(--bg-primary)] disabled:opacity-20 disabled:cursor-not-allowed active:scale-95"
            aria-label="Send"
          >
            Send
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="transition-transform group-hover:translate-x-0.5">
              <path d="M2 6h8M7 3l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
