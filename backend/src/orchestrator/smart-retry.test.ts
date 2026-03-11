import { describe, it, expect } from 'vitest';
import { isTokenBudgetError, suggestRetryStrategy } from './retry-strategy';

describe('smart retry', () => {
  it('identifies token budget errors', () => {
    expect(isTokenBudgetError('Token budget exceeded (595501/200000). Task stopped.')).toBe(true);
    expect(isTokenBudgetError('Network timeout')).toBe(false);
  });

  it('suggests split strategy for token budget errors', () => {
    const strategy = suggestRetryStrategy('Token budget exceeded (595501/200000)');
    expect(strategy.action).toBe('split');
    expect(strategy.retryWithSameInput).toBe(false);
  });

  it('suggests retry for transient errors', () => {
    const strategy = suggestRetryStrategy('Claude API error (429): rate limited');
    expect(strategy.action).toBe('retry');
    expect(strategy.retryWithSameInput).toBe(true);
  });

  it('suggests abort for repeated identical errors', () => {
    const strategy = suggestRetryStrategy('Some error', 3);
    expect(strategy.action).toBe('abort');
  });
});
