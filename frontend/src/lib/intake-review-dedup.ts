import type { ChatMessage } from '@/types';

/** Keep one pending alignment card when the stream reconnects. */
export function shouldAppendIntakeReview(messages: ChatMessage[]): boolean {
  return !messages.some((message) => (
    message.type === 'intake_prd_review' && message.approvalStatus !== 'approved'
  ));
}

/** Skip replaying the same assistant line after a reconnect. */
export function shouldAppendAssistantMessage(messages: ChatMessage[], content: string): boolean {
  return !messages.some((message) => message.type === 'assistant' && message.content === content);
}
