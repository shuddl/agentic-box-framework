'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useStore } from '@/store';
import { createGoalComment } from '@/lib/api';
import type { ChatMessage } from '@/types';

/**
 * ChatRefinementPanel — a focused chat interface for post-build iterative refinement.
 *
 * This component is designed to be embedded in the task detail / builder view
 * after a build has completed. It allows users to send follow-up change requests
 * that trigger iterative update cycles on the backend.
 *
 * Assumptions:
 * - The backend `POST /api/tasks/:id/comments` with intent='change_request'
 *   routes to the Durable Object's /iterate endpoint, which classifies files
 *   to change, re-generates them, and broadcasts updates via SSE.
 * - SSE events (onPreviewUpdated, onOutput) are already handled by useStreamToChat
 *   in BuilderView and show up as messages in the store.
 * - This panel re-uses the existing Zustand message store rather than maintaining
 *   separate state; messages are filtered to only show refinement-relevant ones.
 *
 * Integration:
 *   import ChatRefinementPanel from '@/features/refinement/frontend/ChatRefinementPanel';
 *   <ChatRefinementPanel taskId={selectedProjectId} />
 *
 * The parent must also mount useStreamToChat(taskId) so SSE events are received.
 */

interface ChatRefinementPanelProps {
  taskId: string;
  /** Optional: limit the height of the panel. Default: fills parent container. */
  maxHeight?: string;
  /** Free tier: how many iterative updates remain this billing period */
  updatesRemaining?: number;
  /** Free tier: total update limit */
  updatesLimit?: number;
}

export default function ChatRefinementPanel({
  taskId,
  maxHeight,
  updatesRemaining,
  updatesLimit,
}: ChatRefinementPanelProps) {
  const messages = useStore((s) => s.messagesByProject[taskId] ?? []);
  const isConnected = useStore((s) => s.isConnected);
  const addMessage = useStore((s) => s.addMessage);
  const updateProject = useStore((s) => s.updateProject);
  const project = useStore((s) => s.projects.find((p) => p.id === taskId));

  const [input, setInput] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Filter to only show refinement-phase messages (after build completion)
  // Find the last 'completion' message index and show everything after it,
  // plus user/assistant/version/error messages from refinement cycles.
  const refinementMessages = useRefinementMessages(messages);

  // Auto-scroll to bottom when new messages arrive
  const messageCount = refinementMessages.length;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messageCount]);

  const handleSend = useCallback(async () => {
    const trimmed = input.trim();
    if (!trimmed || isProcessing) return;

    // Enforce free tier limit
    if (typeof updatesRemaining === 'number' && updatesRemaining <= 0) return;

    setInput('');
    setIsProcessing(true);

    // Add user message to store immediately
    addMessage(taskId, {
      id: `user_${Date.now()}`,
      projectId: taskId,
      type: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    });

    // Re-open SSE by setting status to 'building' if project is completed
    const wasCompleted = project?.status === 'completed';
    if (wasCompleted) {
      updateProject(taskId, { status: 'building' });
    }

    // Acknowledge the request
    addMessage(taskId, {
      id: `ack_${Date.now()}`,
      projectId: taskId,
      type: 'assistant',
      content: 'Analyzing your request and updating the app...',
      timestamp: new Date().toISOString(),
    });

    try {
      // Use 'change_request' intent so the backend routes to the iterate path
      // and billing is tracked correctly.
      await createGoalComment(taskId, trimmed, 'change_request');
    } catch {
      // Revert status if the API call failed
      if (wasCompleted) {
        updateProject(taskId, { status: 'completed' });
      }
      addMessage(taskId, {
        id: `err_${Date.now()}`,
        projectId: taskId,
        type: 'error',
        content: 'Failed to send your change request. Please try again.',
        timestamp: new Date().toISOString(),
      });
    } finally {
      setIsProcessing(false);
    }
  }, [input, isProcessing, taskId, addMessage, updateProject, project?.status, updatesRemaining]);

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
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  };

  const atLimit = typeof updatesRemaining === 'number' && updatesRemaining <= 0;

  return (
    <div
      className="flex flex-col bg-[var(--bg-primary)] border-2 border-[var(--border)]"
      style={maxHeight ? { maxHeight, height: maxHeight } : { height: '100%' }}
    >
      {/* Header */}
      <div className="flex items-center gap-3 border-b-2 border-[var(--border)] px-4 py-2 shrink-0">
        <div
          className={`h-2 w-2 ${
            isConnected ? 'bg-[var(--success)] animate-pulse-dot' : 'bg-[var(--text-tertiary)]'
          }`}
        />
        <span className="font-mono text-[10px] uppercase tracking-[0.25em] text-[var(--text-tertiary)]">
          Refinement
        </span>
        <div className="flex-1 h-px bg-[var(--border)]" />
        {isProcessing && (
          <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--accent)]">
            Updating...
          </span>
        )}
      </div>

      {/* Messages area */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {refinementMessages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3">
            <div className="h-12 w-12 border-2 border-[var(--border)] flex items-center justify-center">
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none" className="text-[var(--text-tertiary)]">
                <path d="M4 4h12v8H8L4 16V4z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
                <path d="M8 8h4M8 10.5h2" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
              </svg>
            </div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] text-center max-w-[200px]">
              Describe changes to refine your app
            </p>
          </div>
        )}

        {refinementMessages.map((msg) => (
          <RefinementBubble key={msg.id} message={msg} />
        ))}

        {/* Typing indicator */}
        {isProcessing && (
          <div className="flex items-center gap-2 py-2">
            <div className="typing-dot h-1.5 w-1.5 bg-[var(--accent)]" />
            <div className="typing-dot h-1.5 w-1.5 bg-[var(--accent)]" />
            <div className="typing-dot h-1.5 w-1.5 bg-[var(--accent)]" />
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Usage counter */}
      {typeof updatesRemaining === 'number' && (
        <div className="flex items-center justify-between px-4 py-1.5 border-t border-[var(--border)] shrink-0">
          {updatesRemaining > 0 ? (
            <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
              {updatesRemaining} of {updatesLimit} free updates remaining
            </span>
          ) : (
            <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--warning,#f59e0b)]">
              Free update limit reached
            </span>
          )}
        </div>
      )}

      {/* Input area */}
      <div className="border-t-2 border-[var(--border)] p-3 shrink-0">
        <div className="flex gap-2">
          <div className="flex-1 relative">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={handleInput}
              onKeyDown={handleKeyDown}
              placeholder={atLimit ? 'Update limit reached' : 'Describe what to change...'}
              disabled={isProcessing || atLimit}
              rows={1}
              className="w-full resize-none bg-[var(--bg-secondary)] border-2 border-[var(--border)] text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none px-3 py-2 transition-colors focus:border-[var(--accent)] disabled:opacity-40 disabled:cursor-not-allowed"
            />
          </div>
          <button
            onClick={handleSend}
            disabled={isProcessing || !input.trim() || atLimit}
            className="group shrink-0 flex items-center gap-2 border-2 border-[var(--border-strong)] bg-transparent px-3 py-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-primary)] transition-all hover:bg-[var(--text-primary)] hover:text-[var(--bg-primary)] disabled:opacity-20 disabled:cursor-not-allowed active:scale-95"
            aria-label="Send refinement request"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="transition-transform group-hover:translate-x-0.5">
              <path d="M2 6h8M7 3l3 3-3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Hook to extract only refinement-relevant messages from the full message list.
 * Shows messages after the last 'completion' event, filtering to types that
 * make sense in a refinement context.
 */
function useRefinementMessages(messages: ChatMessage[]): ChatMessage[] {
  // Find the index of the last 'completion' message
  let lastCompletionIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].type === 'completion') {
      lastCompletionIdx = i;
      break;
    }
  }

  // If no completion message found, show all user/assistant messages
  // (the build hasn't completed yet, so refinement messages are mixed in)
  if (lastCompletionIdx === -1) {
    return messages.filter((m) =>
      m.type === 'user' || m.type === 'assistant' || m.type === 'error'
    );
  }

  // Show messages after the completion event that are relevant to refinement
  const refinementTypes = new Set(['user', 'assistant', 'version', 'error']);
  return messages
    .slice(lastCompletionIdx + 1)
    .filter((m) => refinementTypes.has(m.type));
}

/**
 * Individual message bubble for the refinement panel.
 * Simpler than the full ChatMessage component — only handles user, assistant,
 * version, and error message types.
 */
function RefinementBubble({ message }: { message: ChatMessage }) {
  // User message — right-aligned
  if (message.type === 'user') {
    return (
      <div className="animate-message-enter flex justify-end">
        <div className="max-w-[80%] border-2 border-[var(--border-strong)] bg-[var(--bg-secondary)] px-4 py-3">
          <p className="text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
            {message.content}
          </p>
        </div>
      </div>
    );
  }

  // Error message
  if (message.type === 'error') {
    return (
      <div className="animate-message-enter flex justify-start">
        <div className="max-w-[85%] border-l-2 border-[var(--error,#ef4444)] bg-[var(--error-soft,rgba(239,68,68,0.08))] px-4 py-3">
          <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--error,#ef4444)] block mb-1">
            Error
          </span>
          <p className="text-sm text-[var(--text-primary)]">{message.content}</p>
        </div>
      </div>
    );
  }

  // Version / preview update
  if (message.type === 'version') {
    return (
      <div className="animate-message-enter flex flex-col items-center py-2 gap-1">
        <div className="flex items-center gap-3 border border-[var(--border)] px-4 py-2">
          <div className="h-2 w-2 bg-[var(--success)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)]">
            {message.versionLabel || 'Updated'}
          </span>
          {message.changedFiles && message.changedFiles.length > 0 && (
            <span className="font-mono text-[9px] text-[var(--text-tertiary)]">
              {message.changedFiles.length} file{message.changedFiles.length !== 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>
    );
  }

  // Assistant message — left-aligned
  return (
    <div className="animate-message-enter flex justify-start">
      <div className="max-w-[85%] px-4 py-2.5">
        <p className="text-sm text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
          {message.content}
        </p>
      </div>
    </div>
  );
}
