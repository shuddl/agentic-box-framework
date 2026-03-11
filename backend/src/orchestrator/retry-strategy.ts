/**
 * Smart retry strategy — classifies errors and suggests appropriate responses.
 *
 * Assumptions:
 *   - Token budget errors should NEVER be retried with the same input
 *   - Rate limit errors (429) are transient and should be retried after backoff
 *   - API errors (500+) are transient and should be retried
 *   - Repeated identical errors (3+) should abort, not retry
 */

export function isTokenBudgetError(message: string): boolean {
  return /token budget exceeded/i.test(message);
}

export function isRateLimitError(message: string): boolean {
  return /429|rate.?limit/i.test(message);
}

export function isTransientError(message: string): boolean {
  return isRateLimitError(message) || /5\d\d|timeout|abort/i.test(message);
}

export type RetryAction = 'retry' | 'split' | 'compact' | 'abort';

export interface RetryStrategy {
  action: RetryAction;
  retryWithSameInput: boolean;
  reason: string;
}

export function suggestRetryStrategy(
  errorMessage: string,
  repeatCount: number = 1
): RetryStrategy {
  if (repeatCount >= 3) {
    return {
      action: 'abort',
      retryWithSameInput: false,
      reason: `Same error repeated ${repeatCount} times — aborting to avoid waste`,
    };
  }

  if (isTokenBudgetError(errorMessage)) {
    return {
      action: 'split',
      retryWithSameInput: false,
      reason: 'Token budget exceeded — must split work into smaller units or compact context',
    };
  }

  if (isTransientError(errorMessage)) {
    return {
      action: 'retry',
      retryWithSameInput: true,
      reason: 'Transient error — safe to retry after backoff',
    };
  }

  return {
    action: 'retry',
    retryWithSameInput: true,
    reason: 'Unknown error — retry once, then abort',
  };
}
