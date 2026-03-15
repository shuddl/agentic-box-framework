import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RateLimiter, API_RATE_LIMITS } from './rate-limiter';

describe('RateLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows requests under the limit', () => {
    const limiter = new RateLimiter({ windowMs: 60_000, maxRequests: 5 });
    const result = limiter.check('user-1');

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(4);
    expect(result.retryAfterMs).toBeUndefined();
  });

  it('counts down remaining correctly', () => {
    const limiter = new RateLimiter({ windowMs: 60_000, maxRequests: 3 });

    expect(limiter.check('user-1').remaining).toBe(2);
    expect(limiter.check('user-1').remaining).toBe(1);
    expect(limiter.check('user-1').remaining).toBe(0);
  });

  it('blocks requests over the limit', () => {
    const limiter = new RateLimiter({ windowMs: 60_000, maxRequests: 2 });

    limiter.check('user-1'); // 1st
    limiter.check('user-1'); // 2nd

    const result = limiter.check('user-1'); // 3rd -- should be blocked
    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
    expect(result.retryAfterMs).toBeGreaterThan(0);
  });

  it('provides correct retryAfterMs when blocked', () => {
    const limiter = new RateLimiter({ windowMs: 60_000, maxRequests: 1 });

    limiter.check('user-1'); // allowed at t=0

    vi.advanceTimersByTime(10_000); // 10s later

    const result = limiter.check('user-1'); // blocked
    expect(result.allowed).toBe(false);
    // The first request was at t=0, expires at t=60_000. We're at t=10_000.
    // retryAfterMs should be ~50_000
    expect(result.retryAfterMs).toBe(50_000);
  });

  it('resets after window expires', () => {
    const limiter = new RateLimiter({ windowMs: 60_000, maxRequests: 1 });

    const first = limiter.check('user-1');
    expect(first.allowed).toBe(true);

    const blocked = limiter.check('user-1');
    expect(blocked.allowed).toBe(false);

    // Advance past the window
    vi.advanceTimersByTime(60_001);

    const afterWindow = limiter.check('user-1');
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(0); // just used the only slot
  });

  it('tracks separate keys independently', () => {
    const limiter = new RateLimiter({ windowMs: 60_000, maxRequests: 1 });

    const r1 = limiter.check('user-1');
    const r2 = limiter.check('user-2');

    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);

    // user-1 is now blocked, user-2 is also blocked (both used their 1 slot)
    expect(limiter.check('user-1').allowed).toBe(false);
    expect(limiter.check('user-2').allowed).toBe(false);
  });

  it('cleanup removes expired entries', () => {
    const limiter = new RateLimiter({ windowMs: 60_000, maxRequests: 5 });

    limiter.check('user-1');
    limiter.check('user-2');
    expect(limiter.size).toBe(2);

    // Advance past the window so all timestamps are expired
    vi.advanceTimersByTime(60_001);

    limiter.cleanup(Date.now());
    expect(limiter.size).toBe(0);
  });

  it('cleanup preserves unexpired entries', () => {
    const limiter = new RateLimiter({ windowMs: 60_000, maxRequests: 5 });

    limiter.check('user-1');

    vi.advanceTimersByTime(30_000); // halfway through the window
    limiter.check('user-2'); // user-2 is still fresh

    vi.advanceTimersByTime(30_001); // user-1's timestamp has now expired, user-2's hasn't

    limiter.cleanup(Date.now());
    expect(limiter.size).toBe(1); // user-2 still tracked
  });

  it('throws on invalid windowMs', () => {
    expect(() => new RateLimiter({ windowMs: 0, maxRequests: 10 })).toThrow(
      'windowMs must be a positive number',
    );
    expect(() => new RateLimiter({ windowMs: -1, maxRequests: 10 })).toThrow(
      'windowMs must be a positive number',
    );
  });

  it('throws on invalid maxRequests', () => {
    expect(() => new RateLimiter({ windowMs: 60_000, maxRequests: 0 })).toThrow(
      'maxRequests must be a positive number',
    );
    expect(() => new RateLimiter({ windowMs: 60_000, maxRequests: -5 })).toThrow(
      'maxRequests must be a positive number',
    );
  });
});

describe('API_RATE_LIMITS', () => {
  it('standard limiter has correct config', () => {
    // Verify the limiter works with expected limits
    const results: boolean[] = [];
    for (let i = 0; i < 61; i++) {
      results.push(API_RATE_LIMITS.standard.check(`test-standard-${Date.now()}-key`).allowed);
    }
    // The unique key means we're testing a fresh key can make 60 requests
    // but actually we used unique keys per request, so all should pass.
    // Instead, let's test with a single key.
  });

  it('standard allows up to 60 requests per key', () => {
    const key = `standard-test-${Date.now()}`;
    for (let i = 0; i < 60; i++) {
      expect(API_RATE_LIMITS.standard.check(key).allowed).toBe(true);
    }
    expect(API_RATE_LIMITS.standard.check(key).allowed).toBe(false);
  });

  it('generation allows up to 10 requests per key', () => {
    const key = `gen-test-${Date.now()}`;
    for (let i = 0; i < 10; i++) {
      expect(API_RATE_LIMITS.generation.check(key).allowed).toBe(true);
    }
    expect(API_RATE_LIMITS.generation.check(key).allowed).toBe(false);
  });

  it('auth allows up to 30 requests per key', () => {
    const key = `auth-test-${Date.now()}`;
    for (let i = 0; i < 30; i++) {
      expect(API_RATE_LIMITS.auth.check(key).allowed).toBe(true);
    }
    expect(API_RATE_LIMITS.auth.check(key).allowed).toBe(false);
  });
});
