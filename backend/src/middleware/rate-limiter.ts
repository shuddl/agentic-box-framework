/**
 * In-memory sliding-window rate limiter for Cloudflare Workers.
 *
 * Assumptions:
 * - Per-isolate, not distributed across workers. Cloudflare Workers isolates
 *   are relatively short-lived, so this provides reasonable protection against
 *   bursts without needing KV or Durable Objects.
 * - For stricter global rate limiting, migrate to a Durable Object or KV-backed
 *   solution (configurable via feature flag when needed).
 * - The cleanup interval is aggressive enough to prevent unbounded memory growth
 *   even under sustained load within a single isolate's lifetime.
 */

export interface RateLimitConfig {
  /** Time window in milliseconds (e.g., 60_000 for 1 minute). */
  windowMs: number;
  /** Maximum number of requests allowed per key within the window. */
  maxRequests: number;
}

export interface RateLimitResult {
  /** Whether this request is allowed. */
  allowed: boolean;
  /** How many requests remain in the current window. */
  remaining: number;
  /** If blocked, how many ms until the earliest request expires. */
  retryAfterMs?: number;
}

export class RateLimiter {
  private windows: Map<string, number[]> = new Map();
  private config: RateLimitConfig;
  private lastCleanup: number = 0;
  private static readonly CLEANUP_INTERVAL_MS = 60_000;

  constructor(config: RateLimitConfig) {
    if (config.windowMs <= 0) {
      throw new Error('windowMs must be a positive number');
    }
    if (config.maxRequests <= 0) {
      throw new Error('maxRequests must be a positive number');
    }
    this.config = config;
  }

  /**
   * Check whether a request identified by `key` should be allowed.
   * If allowed, the request is recorded. If blocked, `retryAfterMs` indicates
   * when the client can retry.
   */
  check(key: string): RateLimitResult {
    const now = Date.now();
    this.maybeCleanup(now);

    const windowStart = now - this.config.windowMs;
    let timestamps = this.windows.get(key);

    if (!timestamps) {
      timestamps = [];
      this.windows.set(key, timestamps);
    }

    // Remove timestamps outside the current window
    while (timestamps.length > 0 && timestamps[0] <= windowStart) {
      timestamps.shift();
    }

    if (timestamps.length >= this.config.maxRequests) {
      // Blocked -- compute how long until the oldest request in the window expires
      const oldestInWindow = timestamps[0];
      const retryAfterMs = oldestInWindow + this.config.windowMs - now;
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.max(retryAfterMs, 1),
      };
    }

    // Allowed -- record this request
    timestamps.push(now);
    return {
      allowed: true,
      remaining: this.config.maxRequests - timestamps.length,
    };
  }

  /**
   * Remove expired entries to prevent unbounded memory growth.
   * Runs at most once per CLEANUP_INTERVAL_MS.
   */
  private maybeCleanup(now: number): void {
    if (now - this.lastCleanup < RateLimiter.CLEANUP_INTERVAL_MS) {
      return;
    }
    this.lastCleanup = now;
    this.cleanup(now);
  }

  /**
   * Prune all keys whose timestamps have entirely expired.
   * Exposed as a separate method for testability.
   */
  cleanup(now: number = Date.now()): void {
    const windowStart = now - this.config.windowMs;
    for (const [key, timestamps] of this.windows) {
      // Remove expired timestamps from the front
      while (timestamps.length > 0 && timestamps[0] <= windowStart) {
        timestamps.shift();
      }
      // If no timestamps remain, remove the key entirely
      if (timestamps.length === 0) {
        this.windows.delete(key);
      }
    }
  }

  /** Visible for testing: current number of tracked keys. */
  get size(): number {
    return this.windows.size;
  }
}

/**
 * Pre-configured limiters for different endpoint tiers.
 * These are per-isolate singletons -- each Worker isolate gets its own instance.
 */
export const API_RATE_LIMITS = {
  /** Standard API calls: 60 requests per minute per key. */
  standard: new RateLimiter({ windowMs: 60_000, maxRequests: 60 }),
  /** Build/generation calls: 10 requests per minute per key. */
  generation: new RateLimiter({ windowMs: 60_000, maxRequests: 10 }),
  /** Auth/webhook calls: 30 requests per minute per key. */
  auth: new RateLimiter({ windowMs: 60_000, maxRequests: 30 }),
} as const;
