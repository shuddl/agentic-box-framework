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
        ${isCentered ? 'w-full max-w-2xl mx-auto' : 'w-full'}
      `}
    >
      <div
        className={`
          flex items-end gap-2 rounded-xl border border-[var(--border-hover)] bg-[var(--bg-tertiary)]
          transition-colors focus-within:border-[var(--accent)]
          ${isCentered ? 'p-3 shadow-lg shadow-black/20' : 'p-2'}
        `}
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled}
          rows={1}
          className={`
            flex-1 resize-none bg-transparent text-[var(--text-primary)] placeholder-[var(--text-tertiary)]
            outline-none
            ${isCentered ? 'text-base py-1' : 'text-sm py-0.5'}
          `}
        />

        {showGoalTypes && (
          <div className="flex items-center gap-0.5 rounded-lg bg-[var(--bg-hover)] p-0.5">
            {GOAL_TYPES.map((t) => (
              <button
                key={t.key}
                onClick={() => setGoalType(t.key)}
                className={`
                  px-2.5 py-1 rounded-md text-xs font-medium transition-all
                  ${goalType === t.key
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }
                `}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}

        <button
          onClick={handleSend}
          disabled={disabled || !input.trim()}
          className={`
            flex items-center justify-center rounded-lg bg-[var(--accent)] text-white
            transition-all hover:bg-[var(--accent-hover)] disabled:opacity-30 disabled:cursor-not-allowed
            ${isCentered ? 'w-9 h-9' : 'w-8 h-8'}
          `}
          aria-label="Send"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
            <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
