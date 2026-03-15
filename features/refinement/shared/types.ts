/**
 * Shared types for the iterative chat refinement feature.
 *
 * These types are used by both the ChatRefinementPanel frontend component
 * and the backend POST /api/tasks/:id/comments endpoint.
 *
 * Assumptions:
 * - `change_request` intent triggers an iterative update cycle on the backend
 *   (file classification + re-generation + preview update via SSE).
 * - `note` intent queues a comment for the next checkpoint but does NOT
 *   trigger an immediate iterate cycle (unless the task is completed with a preview).
 * - Message history is reconstructed from Zustand store messages, not fetched
 *   from a dedicated chat history endpoint.
 */

export interface RefinementMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  /** For assistant messages from iterative updates, lists files that changed */
  changedFiles?: string[];
  /** Version label when an iterative update produces a new preview */
  versionLabel?: string;
}

export interface SendRefinementRequest {
  content: string;
  intent: 'change_request' | 'note';
}

export interface SendRefinementResponse {
  id: string;
  taskId: string;
  message: string;
  intent: 'change_request' | 'note';
  createdAt: string;
}

/**
 * State of an ongoing refinement session.
 * Derived from Zustand store, not stored separately.
 */
export interface RefinementSessionState {
  taskId: string;
  isProcessing: boolean;
  messages: RefinementMessage[];
  /** Whether the SSE connection is active and receiving events */
  isConnected: boolean;
}
