import assert from 'node:assert/strict';
import test from 'node:test';

// Test the retry decision logic
function shouldRetry(attempt, maxAttempts, errorType) {
  if (attempt >= maxAttempts) return false;
  if (errorType === 'auth' || errorType === 'quota') return false;
  return true;
}

function buildRetryContext(originalError, diagnosis, fixStrategy, retryNumber) {
  return `[RETRY ${retryNumber}] Previous build attempt failed.
Error: ${originalError}
Diagnosis: ${diagnosis}
Fix strategy for this attempt: ${fixStrategy}
Do not repeat the approach that caused the previous failure.`;
}

test('allows retry on attempt 1 and 2', () => {
  assert.equal(shouldRetry(1, 3, 'timeout'), true);
  assert.equal(shouldRetry(2, 3, 'parse_error'), true);
});

test('blocks retry on attempt 3 (max reached)', () => {
  assert.equal(shouldRetry(3, 3, 'timeout'), false);
});

test('blocks retry on auth and quota errors regardless of attempt', () => {
  assert.equal(shouldRetry(1, 3, 'auth'), false);
  assert.equal(shouldRetry(1, 3, 'quota'), false);
});

test('buildRetryContext produces non-empty string with key fields', () => {
  const ctx = buildRetryContext('Syntax error line 42', 'Bad JSX return', 'Use fragments', 1);
  assert.match(ctx, /RETRY 1/);
  assert.match(ctx, /Syntax error/);
  assert.match(ctx, /fragments/);
});
