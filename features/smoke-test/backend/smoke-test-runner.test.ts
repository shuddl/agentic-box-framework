import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { runSmokeTests, formatReport } from './smoke-test-runner';
import type { SmokeTestReport } from '../shared/types';

// ---------------------------------------------------------------------------
// Fetch mock helpers
// ---------------------------------------------------------------------------

type FetchFn = typeof globalThis.fetch;

let originalFetch: FetchFn;

function mockFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  globalThis.fetch = vi.fn(handler) as unknown as FetchFn;
}

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

/** Default healthy mock — returns the expected response for every check. */
function healthyHandler(url: string, init?: RequestInit): Response {
  const method = init?.method ?? 'GET';
  const path = new URL(url).pathname;

  if (path === '/api/health' && method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      },
    });
  }
  if (path === '/api/health') return jsonResponse({ status: 'ok' });
  if (path === '/api/templates/waitlist-builder') return jsonResponse({ id: 'waitlist-builder', slug: 'waitlist-builder', title: 'Waitlist Builder' });
  if (path === '/api/templates')
    return jsonResponse({ templates: [{ id: 'a', slug: 'test', title: 'Test Template' }] });
  if (path.startsWith('/api/tasks/')) return jsonResponse({ error: 'Unauthorized' }, 401);
  if (path === '/api/tasks') return jsonResponse({ error: 'Unauthorized' }, 401);
  if (path === '/api/nonexistent') return jsonResponse({ error: 'Not found' }, 404);
  if (path === '/api/user/plan') return jsonResponse({ plan: 'free' });
  if (path === '/api/user/builds') return jsonResponse({ builds: [] });
  if (path === '/api/onboarding/status') return jsonResponse({ completed: false });
  if (path === '/api/admin/stats') return jsonResponse({ error: 'Unauthorized' }, 401);
  if (path === '/api/webhooks/stripe' && method === 'POST') return jsonResponse({ error: 'Missing signature' }, 400);
  if (path === '/preview/nonexistent-id') return jsonResponse({ error: 'Not found' }, 404);

  return jsonResponse({ error: 'Unexpected' }, 500);
}

// ---------------------------------------------------------------------------
// Setup / teardown
// ---------------------------------------------------------------------------

beforeEach(() => {
  originalFetch = globalThis.fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('smoke-test-runner', () => {
  describe('runSmokeTests', () => {
    it('reports pass for all checks against a healthy deployment', async () => {
      mockFetch(healthyHandler);

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787',
        authToken: 'test-token',
      });

      expect(report.target).toBe('http://localhost:8787');
      expect(report.failCount).toBe(0);
      expect(report.skipCount).toBe(0);
      expect(report.passCount).toBe(report.results.length);
      expect(report.timestamp).toBeTruthy();
      expect(report.totalDurationMs).toBeGreaterThanOrEqual(0);

      for (const r of report.results) {
        expect(r.status).toBe('pass');
        expect(r.durationMs).toBeGreaterThanOrEqual(0);
      }
    });

    it('reports fail for unhealthy endpoints', async () => {
      mockFetch((url, init) => {
        const path = new URL(url).pathname;
        // Health check returns wrong body
        if (path === '/api/health' && (init?.method ?? 'GET') === 'GET') {
          return jsonResponse({ status: 'degraded' });
        }
        return healthyHandler(url, init);
      });

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787',
        authToken: 'test-token',
      });

      const healthResult = report.results.find((r) => r.name === 'Health check');
      expect(healthResult?.status).toBe('fail');
      expect(healthResult?.error).toContain('Expected body.status');
      expect(report.failCount).toBeGreaterThanOrEqual(1);
    });

    it('skips auth tests when no token is provided', async () => {
      mockFetch(healthyHandler);

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787',
        // no authToken
      });

      const authChecks = report.results.filter((r) => r.status === 'skip');
      expect(authChecks.length).toBe(5);
      expect(authChecks.map((c) => c.name)).toEqual(
        expect.arrayContaining([
          'User plan (auth)',
          'User builds (auth)',
          'Onboarding status (auth)',
          'User plan response structure (auth)',
          'Builds list returns array (auth)',
        ]),
      );
      expect(report.skipCount).toBe(5);
    });

    it('handles timeout errors', async () => {
      mockFetch((url, init) => {
        const path = new URL(url).pathname;
        if (path === '/api/health' && (init?.method ?? 'GET') === 'GET') {
          // Simulate a timeout by aborting
          return new Promise<Response>((_resolve, reject) => {
            const signal = init?.signal;
            if (signal) {
              signal.addEventListener('abort', () => {
                const err = new DOMException('The operation was aborted.', 'AbortError');
                reject(err);
              });
            }
          });
        }
        return healthyHandler(url, init);
      });

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787',
        timeoutMs: 50, // very short timeout
      });

      const healthResult = report.results.find((r) => r.name === 'Health check');
      expect(healthResult?.status).toBe('fail');
      expect(healthResult?.error).toContain('Timeout after');
    });

    it('handles network errors', async () => {
      mockFetch((url, init) => {
        const path = new URL(url).pathname;
        if (path === '/api/health' && (init?.method ?? 'GET') === 'GET') {
          throw new TypeError('Failed to fetch');
        }
        return healthyHandler(url, init);
      });

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787',
      });

      const healthResult = report.results.find((r) => r.name === 'Health check');
      expect(healthResult?.status).toBe('fail');
      expect(healthResult?.error).toBe('Failed to fetch');
      expect(report.failCount).toBeGreaterThanOrEqual(1);
    });

    it('reports accurate counts (passCount, failCount, skipCount)', async () => {
      // Make templates list fail, auth checks skipped (no token)
      mockFetch((url, init) => {
        const path = new URL(url).pathname;
        if (path === '/api/templates' && !path.includes('waitlist')) {
          return jsonResponse({ oops: true }); // missing templates array
        }
        return healthyHandler(url, init);
      });

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787',
        // no token => 5 skips (all requiresAuth checks)
      });

      expect(report.skipCount).toBe(5);
      // templates list + "Templates have required fields" both fail
      expect(report.failCount).toBeGreaterThanOrEqual(1);
      expect(report.passCount + report.failCount + report.skipCount).toBe(report.results.length);
    });

    it('strips trailing slashes from the base URL', async () => {
      mockFetch(healthyHandler);

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787///',
      });

      expect(report.target).toBe('http://localhost:8787');
    });

    it('reports fail when status code does not match expected', async () => {
      mockFetch((url, init) => {
        const path = new URL(url).pathname;
        // /api/tasks should return 401 but returns 200 instead
        if (path === '/api/tasks' && (init?.method ?? 'GET') === 'GET') {
          return jsonResponse({ tasks: [] }, 200);
        }
        return healthyHandler(url, init);
      });

      const report = await runSmokeTests({ baseUrl: 'http://localhost:8787' });

      const authResult = report.results.find((r) => r.name === 'Auth required');
      expect(authResult?.status).toBe('fail');
      expect(authResult?.error).toContain('Expected status 401');
    });
  });

  describe('formatReport', () => {
    it('produces correct output format', () => {
      const report: SmokeTestReport = {
        target: 'https://api.box.j--a.net',
        timestamp: '2026-03-14T21:00:00.000Z',
        results: [
          { name: 'Health check', endpoint: '/api/health', status: 'pass', statusCode: 200, durationMs: 45 },
          { name: 'Auth required', endpoint: '/api/tasks', status: 'fail', statusCode: 200, durationMs: 25, error: 'Expected status 401, got 200' },
          { name: 'User plan (auth)', endpoint: '/api/user/plan', status: 'skip', durationMs: 0, error: 'no token' },
        ],
        passCount: 1,
        failCount: 1,
        skipCount: 1,
        totalDurationMs: 70,
      };

      const output = formatReport(report);

      expect(output).toContain('AgentBox Smoke Test');
      expect(output).toContain('https://api.box.j--a.net');
      expect(output).toContain('2026-03-14T21:00:00.000Z');
      // Check result indicators
      expect(output).toContain('\u2713'); // checkmark for pass
      expect(output).toContain('\u2717'); // cross for fail
      expect(output).toContain('\u25CB'); // circle for skip
      expect(output).toContain('Health check');
      expect(output).toContain('45ms');
      expect(output).toContain('SKIP');
      expect(output).toContain('no token');
      // Summary line
      expect(output).toContain('1 passed');
      expect(output).toContain('1 failed');
      expect(output).toContain('1 skipped');
      expect(output).toContain('70ms total');
    });

    it('handles all-pass report', () => {
      const report: SmokeTestReport = {
        target: 'http://localhost:8787',
        timestamp: '2026-01-01T00:00:00.000Z',
        results: [
          { name: 'A', endpoint: '/a', status: 'pass', statusCode: 200, durationMs: 10 },
          { name: 'B', endpoint: '/b', status: 'pass', statusCode: 200, durationMs: 20 },
        ],
        passCount: 2,
        failCount: 0,
        skipCount: 0,
        totalDurationMs: 30,
      };

      const output = formatReport(report);
      expect(output).toContain('2 passed');
      expect(output).toContain('0 failed');
      expect(output).toContain('0 skipped');
    });
  });

  describe('exit code logic', () => {
    it('all pass = exit code 0 (failCount === 0)', async () => {
      mockFetch(healthyHandler);

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787',
        authToken: 'test-token',
      });

      // The CLI uses: process.exit(report.failCount > 0 ? 1 : 0)
      const exitCode = report.failCount > 0 ? 1 : 0;
      expect(exitCode).toBe(0);
    });

    it('any fail = exit code 1 (failCount > 0)', async () => {
      mockFetch(() => jsonResponse({ error: 'down' }, 500));

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787',
      });

      const exitCode = report.failCount > 0 ? 1 : 0;
      expect(exitCode).toBe(1);
    });

    it('skipped-only still counts as exit code 0', async () => {
      // Everything healthy, but no auth token => 5 skips (all requiresAuth checks)
      mockFetch(healthyHandler);

      const report = await runSmokeTests({
        baseUrl: 'http://localhost:8787',
        // no authToken
      });

      expect(report.skipCount).toBe(5);
      expect(report.failCount).toBe(0);
      const exitCode = report.failCount > 0 ? 1 : 0;
      expect(exitCode).toBe(0);
    });
  });
});
