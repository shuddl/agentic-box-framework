'use client';

import { useState, useRef, useCallback } from 'react';
import { getGhostText, getTemplates } from '@/lib/suggestions';
import type { GoalType } from '@/types';

interface ChatInputProps {
  onSend: (message: string, goalType?: GoalType) => void;
  disabled?: boolean;
  placeholder?: string;
  mode?: 'centered' | 'inline';
  showGoalTypes?: boolean;
  /** Controlled value (optional — uses internal state if not provided) */
  value?: string;
  /** Called when value changes (for controlled mode) */
  onValueChange?: (value: string) => void;
  /** Show ghost-text completion suggestions */
  showGhostText?: boolean;
  /** Free tier: how many iterative updates remain this billing period */
  updatesRemaining?: number;
  /** Free tier: total update limit for the billing period */
  updatesLimit?: number;
}

const GOAL_TYPES: { key: GoalType; label: string; description: string }[] = [
  { key: 'build', label: 'Build App', description: 'Turn your idea into a working web app' },
  { key: 'pitch_deck', label: 'Pitch Deck', description: 'Generate an investor-ready presentation' },
  { key: 'grow', label: 'Growth Plan', description: 'Get experiment ideas, ad copy, and funnel analysis' },
  { key: 'operate', label: 'Ops Runbook', description: 'Generate deploy checklists, runbooks, and playbooks' },
];

export default function ChatInput({
  onSend,
  disabled = false,
  placeholder = 'Describe your idea...',
  mode = 'inline',
  showGoalTypes = false,
  value: controlledValue,
  onValueChange,
  showGhostText = false,
  updatesRemaining,
  updatesLimit,
}: ChatInputProps) {
  const [internalInput, setInternalInput] = useState('');
  const isControlled = controlledValue !== undefined;
  const input = isControlled ? controlledValue : internalInput;
  const setInput = isControlled
    ? (v: string) => onValueChange?.(v)
    : setInternalInput;

  const [goalType, setGoalType] = useState<GoalType>('build');
  const [planMode, setPlanMode] = useState(false);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const ghostText = showGhostText ? getGhostText(input) : '';

  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed, planMode ? 'plan_only' : (showGoalTypes ? goalType : undefined));
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  }, [input, disabled, onSend, goalType, showGoalTypes, setInput]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Tab accepts ghost text
    if (e.key === 'Tab' && ghostText) {
      e.preventDefault();
      setInput(input + ghostText);
      return;
    }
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

  const handleTemplateSelect = (prompt: string) => {
    setInput(prompt);
    setShowTemplatePicker(false);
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
        {/* Usage counter strip — shown for free tier users near their limit */}
        {typeof updatesRemaining === 'number' && (
          <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--border)] bg-[var(--bg-secondary)]">
            {updatesRemaining > 0 ? (
              <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
                {updatesRemaining} of {updatesLimit} free updates remaining this month
              </span>
            ) : (
              <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--warning,#f59e0b)]">
                Free update limit reached — upgrade for unlimited
              </span>
            )}
          </div>
        )}

        {/* Textarea with ghost text overlay */}
        <div className="relative">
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
              outline-none px-4 relative z-10
              ${isCentered ? 'text-base py-4' : 'text-sm py-3'}
            `}
          />
          {/* Ghost text suggestion — shown after the user's input */}
          {ghostText && (
            <div
              className={`absolute inset-0 pointer-events-none px-4 whitespace-pre-wrap ${
                isCentered ? 'text-base py-4' : 'text-sm py-3'
              }`}
              aria-hidden="true"
            >
              <span className="invisible">{input}</span>
              <span className="text-[var(--text-tertiary)] opacity-50">{ghostText}</span>
              <span className="ml-2 font-mono text-[9px] text-[var(--text-tertiary)] opacity-40 uppercase tracking-wider">Tab</span>
            </div>
          )}
        </div>

        {/* Bottom toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-y-2 border-t border-[var(--border)] px-2 py-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            {/* Template picker */}
            <div className="relative">
              <button
                aria-label="Actions menu"
                onClick={() => setShowTemplatePicker(!showTemplatePicker)}
                className="flex h-7 w-7 items-center justify-center border border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-secondary)] transition-all active:scale-95 font-mono text-sm"
              >
                +
              </button>
              {showTemplatePicker && (
                <div
                  data-testid="template-picker"
                  className="absolute bottom-9 left-0 z-20 w-72 border-2 border-[var(--border-strong)] bg-[var(--bg-secondary)] shadow-xl"
                >
                  <div className="border-b border-[var(--border)] px-3 py-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Templates</span>
                  </div>
                  <div className="flex flex-col">
                    {getTemplates().map((t) => (
                      <button
                        key={t.label}
                        onClick={() => handleTemplateSelect(t.prompt)}
                        className="flex flex-col gap-0.5 px-3 py-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors border-b border-[var(--border)] last:border-b-0"
                      >
                        <span className="font-mono text-xs text-[var(--text-primary)]">{t.label}</span>
                        <span className="text-[10px] text-[var(--text-tertiary)] line-clamp-2">{t.description}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Plan toggle */}
            <button
              onClick={() => setPlanMode(!planMode)}
              title="Review the build plan before anything starts"
              className={`
                flex h-7 items-center gap-1 px-2 border font-mono text-[10px] uppercase tracking-[0.15em] transition-all active:scale-95
                ${planMode
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-secondary)]'
                }
              `}
            >
              Plan First
            </button>

            {/* Goal type selector */}
            {showGoalTypes && (
              <div className="flex flex-col gap-0 ml-1">
                <div className="flex flex-wrap items-center gap-0">
                  {GOAL_TYPES.map((t) => (
                    <button
                      key={t.key}
                      onClick={() => setGoalType(t.key)}
                      title={t.description}
                      className={`
                        relative px-2 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r first:border-l transition-all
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
                <p className="font-mono text-[9px] text-[var(--text-tertiary)] tracking-[0.08em] pl-1 mt-0.5">
                  {GOAL_TYPES.find(t => t.key === goalType)?.description}
                </p>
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
