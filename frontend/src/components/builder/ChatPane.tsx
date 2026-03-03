'use client';

import { useEffect, useRef, useState } from 'react';
import { useStore } from '@/store';
import { sendIntakeAction } from '@/lib/api';
import ChatMessage from './ChatMessage';
import ChatInput from './ChatInput';

interface ChatPaneProps {
  projectId: string;
  onSend: (message: string) => void;
  isStreaming?: boolean;
}

export default function ChatPane({ projectId, onSend, isStreaming }: ChatPaneProps) {
  const messages = useStore((s) => s.messagesByProject[projectId] ?? []);
  const isConnected = useStore((s) => s.isConnected);
  const consultantState = useStore((s) => s.consultantState);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [generating, setGenerating] = useState(false);

  const showRequirements = !!(
    consultantState &&
    ['DISCOVER', 'CONVERGE'].includes(consultantState.phase) &&
    consultantState.turnCount > 0
  );

  const handleGeneratePrd = async () => {
    setGenerating(true);
    try {
      await sendIntakeAction(projectId, { type: 'generate_prd' });
    } catch {} finally {
      setGenerating(false);
    }
  };

  const messageCount = messages.length;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messageCount]);

  return (
    <div className="flex h-full flex-col bg-[var(--bg-primary)]">
      {/* Connection indicator — structural bar */}
      <div className="flex items-center gap-3 border-b-2 border-[var(--border)] px-4 py-2">
        <div
          className={`h-2 w-2 ${
            isConnected ? 'bg-[var(--success)] animate-pulse-dot' : 'bg-[var(--text-tertiary)]'
          }`}
        />
        <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-[var(--text-tertiary)]">
          {isConnected ? 'Live' : 'Offline'}
        </span>
        <div className="flex-1 h-px bg-[var(--border)]" />
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3">
            <div className="h-12 w-12 border-2 border-[var(--border)] flex items-center justify-center">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-[var(--text-tertiary)]">
                <path d="M3 3h14v10H7L3 17V3z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
              </svg>
            </div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
              Begin conversation
            </p>
          </div>
        )}
        {messages.map((msg) => (
          <ChatMessage key={msg.id} message={msg} />
        ))}

        {/* Typing indicator — structural dots */}
        {isStreaming && (
          <div className="flex items-center gap-2 py-2">
            <div className="typing-dot h-1.5 w-1.5 bg-[var(--accent)]" />
            <div className="typing-dot h-1.5 w-1.5 bg-[var(--accent)]" />
            <div className="typing-dot h-1.5 w-1.5 bg-[var(--accent)]" />
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Requirements sidebar — visible during conversational discovery */}
      {showRequirements && (
        <div className="border-t border-[var(--border)] px-4 py-3 bg-[var(--bg-secondary)]">
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
              What we understand so far
            </span>
            <button
              onClick={handleGeneratePrd}
              disabled={generating}
              className="border border-[var(--border-strong)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--accent)] transition-all hover:bg-[var(--accent)] hover:text-white disabled:opacity-40"
            >
              {generating ? 'Generating...' : 'Generate Plan'}
            </button>
          </div>
          <div className="space-y-1 text-xs text-[var(--text-secondary)] max-h-32 overflow-y-auto">
            {Object.entries(consultantState!.requirements)
              .filter(([, v]) => v && (Array.isArray(v) ? (v as unknown[]).length > 0 : true))
              .map(([key, value]) => (
                <div key={key} className="flex gap-2">
                  <span className="text-[var(--success)] shrink-0">&#10003;</span>
                  <span>
                    <span className="font-medium text-[var(--text-primary)]">
                      {key.replace(/([A-Z])/g, ' $1').toLowerCase().trim()}:
                    </span>{' '}
                    {Array.isArray(value) ? (value as string[]).join(', ') : String(value)}
                  </span>
                </div>
              ))}
            {consultantState!.assumptions
              .filter((a) => !a.confirmed)
              .map((a, i) => (
                <div key={`assumption-${i}`} className="flex gap-2 opacity-70">
                  <span className="text-[var(--warning)] shrink-0">~</span>
                  <span className="italic">{a.assumption} (assumed)</span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Input — pinned bottom */}
      <div className="border-t-2 border-[var(--border)] p-3">
        <ChatInput onSend={(msg) => onSend(msg)} mode="inline" placeholder="Type a message..." />
      </div>
    </div>
  );
}
