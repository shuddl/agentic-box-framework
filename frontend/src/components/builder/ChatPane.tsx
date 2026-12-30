'use client';

import { useEffect, useRef } from 'react';
import { useStore } from '@/store';
import ChatMessage from './ChatMessage';
import ChatInput from './ChatInput';
import { IntakeChips } from './IntakeChips';
import type { ChatMessage as ChatMessageType } from '@/types';

// Zustand compares snapshots by reference. A fresh [] on every read makes
// useSyncExternalStore think the store changed and loops until React aborts.
const EMPTY_MESSAGES: ChatMessageType[] = [];

interface ChatPaneProps {
  projectId: string;
  onSend: (message: string) => void;
  isStreaming?: boolean;
}

export default function ChatPane({ projectId, onSend, isStreaming }: ChatPaneProps) {
  const messages = useStore((s) => s.messagesByProject[projectId] ?? EMPTY_MESSAGES);
  const isConnected = useStore((s) => s.isConnected);
  const bottomRef = useRef<HTMLDivElement>(null);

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

      {/* Dynamic intake chips — shown during planning phase */}
      <IntakeChips projectId={projectId} onChipSelect={(text, autoSend) => {
        if (!autoSend) {
          onSend(text);
        } else {
          onSend(text);
        }
      }} />

      {/* Input — pinned bottom */}
      <div className="border-t-2 border-[var(--border)] p-3">
        <ChatInput onSend={(msg) => onSend(msg)} mode="inline" placeholder="Type a message..." />
      </div>
    </div>
  );
}
