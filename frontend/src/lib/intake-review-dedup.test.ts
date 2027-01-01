import { describe, expect, it } from 'vitest';
import { shouldAppendAssistantMessage, shouldAppendIntakeReview } from './intake-review-dedup';
import type { ChatMessage } from '@/types';

const review: ChatMessage = {
  id: 'msg_1',
  projectId: 'task_1',
  type: 'intake_prd_review',
  content: '',
  approvalStatus: 'pending',
  timestamp: '2027-01-01T00:00:00.000Z',
};

describe('intake review reconnect dedup', () => {
  it('keeps a single pending alignment card when the stream reconnects', () => {
    expect(shouldAppendIntakeReview([])).toBe(true);
    expect(shouldAppendIntakeReview([review])).toBe(false);
  });

  it('does not repeat the same alignment walkthrough', () => {
    const walkthrough = 'Here is the alignment document for North Shore Bakery.';
    const existing: ChatMessage[] = [{
      id: 'msg_2',
      projectId: 'task_1',
      type: 'assistant',
      content: walkthrough,
      timestamp: '2027-01-01T00:00:00.000Z',
    }];
    expect(shouldAppendAssistantMessage([], walkthrough)).toBe(true);
    expect(shouldAppendAssistantMessage(existing, walkthrough)).toBe(false);
    expect(shouldAppendAssistantMessage(existing, 'A different note')).toBe(true);
  });
});
