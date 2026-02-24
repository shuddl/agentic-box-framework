'use client';

import { useEffect, useRef } from 'react';
import { useStore } from '@/store';
import ChatMessage from './ChatMessage';
import ChatInput from './ChatInput';
import type { GoalType, ChatMessage as ChatMessageType } from '@/types';

interface ChatPaneProps {
  projectId: string;
  onSend: (message: string) => void;
  isStreaming?: boolean;
}

export default function ChatPane({ projectId, onSend, isStreaming }: ChatPaneProps) {
  const messages = useStore((s) => s.messagesByProject[projectId] ?? []);
  const isConnected = useStore((s) => s.isConnected);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  return (
    <div className="flex h-full flex-col bg-[var(--bg-primary)]">
      {/* Connection indicator */}
      <div className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2">
        <div
          className={`h-1.5 w-1.5 rounded-full ${
            isConnected ? 'bg-[var(--success)] animate-pulse-dot' : 'bg-[var(--text-tertiary)]'
          }`}
        />
        <span className="text-[10px] uppercase tracking-widest text-[var(--text-tertiary)]">
          {isConnected ? 'Live' : 'Offline'}
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {messages.length === 0 && (
          <div className="flex h-full items-center justify-center">
            <p className="text-sm text-[var(--text-tertiary)]">Start a conversation to begin building</p>
          </div>
        )}
        {messages.map((msg) => (
          <ChatMessage key={msg.id} message={msg} />
        ))}

        {/* Typing indicator */}
        {isStreaming && (
          <div className="flex items-center gap-1.5 px-4 py-2">
            <div className="typing-dot h-1.5 w-1.5 rounded-full bg-[var(--text-tertiary)]" />
            <div className="typing-dot h-1.5 w-1.5 rounded-full bg-[var(--text-tertiary)]" />
            <div className="typing-dot h-1.5 w-1.5 rounded-full bg-[var(--text-tertiary)]" />
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="border-t border-[var(--border)] p-3">
        <ChatInput onSend={(msg) => onSend(msg)} mode="inline" placeholder="Type a message..." />
      </div>
    </div>
  );
}
