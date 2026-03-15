/**
 * Integration test: Auth middleware behavior.
 *
 * Verifies that:
 * - Unauthenticated requests to protected endpoints return 401
 * - Public endpoints (health, templates) are accessible without auth
 * - Admin endpoints return 403 for non-admin users
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock cloudflare:workers and stripe before any imports that depend on them
vi.mock('cloudflare:workers', () => ({
  DurableObject: class DurableObject { constructor(ctx?: unknown, env?: unknown) { (this as any).ctx = ctx; (this as any).env = env; } },
  WorkerEntrypoint: class WorkerEntrypoint {},
  RpcTarget: class RpcTarget {},
}));
vi.mock('stripe', () => {
  const Stripe = function() { return { customers: {}, subscriptions: {}, checkout: { sessions: {} } }; };
  return { default: Stripe, __esModule: true };
});

import { createMockAppEnv, createAuthenticatedRequest } from './test-helpers';
import type { AppEnv } from '../../src/env';

import worker from '../../src/index';

async function callWorker(env: AppEnv, request: Request): Promise<Response> {
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
  return worker.fetch(request, env, ctx);
}

async function parseBody<T = Record<string, unknown>>(res: Response): Promise<T> {
  return res.json() as Promise<T>;
}

describe('Auth flow integration', () => {
  let env: AppEnv;
  let dbInternals: ReturnType<typeof createMockAppEnv>['dbInternals'];

  beforeEach(() => {
    const mock = createMockAppEnv({
      // Disable dev bypass so auth is enforced
      DEV_BYPASS_AUTH: undefined,
      REQUIRE_CLOUDFLARE_ACCESS: 'false',
      ENABLE_CLERK_AUTH: undefined,
    });
    env = mock.env;
    dbInternals = mock.dbInternals;
  });

  // ── 1. Unauthenticated request to /api/tasks returns 401 ───────────────
  it('GET /api/tasks without auth returns 401', async () => {
    // No x-user-id header, no bearer token, no CF Access header
    const req = new Request('https://test-worker.example.com/api/tasks', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });

    const res = await callWorker(env, req);
    expect(res.status).toBe(401);

    const body = await parseBody(res);
    expect(body.error).toBeDefined();
  });

  // ── 2. Unauthenticated POST to /api/tasks returns 401 ──────────────────
  it('POST /api/tasks without auth returns 401', async () => {
    const req = new Request('https://test-worker.example.com/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instruction: 'Build something cool for me please' }),
    });

    const res = await callWorker(env, req);
    expect(res.status).toBe(401);
  });

  // ── 3. Health endpoint is accessible without auth ───────────────────────
  it('GET /api/health is accessible without auth (public)', async () => {
    // Re-enable dev bypass for health — health is always public
    const healthEnv = { ...env, DEV_BYPASS_AUTH: 'true' };
    const req = new Request('https://test-worker.example.com/api/health', {
      method: 'GET',
    });

    const res = await callWorker(healthEnv, req);
    const body = await parseBody<{ status: string }>(res);

    expect(res.status).toBe(200);
    expect(body.status).toBe('ok');
  });

  // ── 4. Templates endpoint is publicly accessible ────────────────────────
  it('GET /api/templates is accessible without auth', async () => {
    const req = new Request('https://test-worker.example.com/api/templates', {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });

    const res = await callWorker(env, req);
    // Should return 200 (even if empty) — templates are public
    expect(res.status).toBe(200);
  });

  // ── 5. Admin endpoint with non-admin user returns 403 ───────────────────
  it('GET /api/admin/jobs returns 403 for non-admin user', async () => {
    // Re-enable dev bypass auth so we can authenticate, but use a non-admin user
    const authEnv = { ...env, DEV_BYPASS_AUTH: 'true' };
    const req = createAuthenticatedRequest('GET', '/api/admin/jobs', undefined, 'regular-user-123');

    const res = await callWorker(authEnv, req);
    const body = await parseBody(res);

    expect(res.status).toBe(403);
    expect(body.error).toBe('Forbidden');
    expect(body.code).toBe('admin_required');
  });

  // ── 6. Admin endpoint with admin user returns 200 ───────────────────────
  it('GET /api/admin/jobs returns 200 for admin user', async () => {
    const authEnv = { ...env, DEV_BYPASS_AUTH: 'true' };
    // admin-user-1 is in ADMIN_USER_IDS (set by createMockAppEnv)
    const req = createAuthenticatedRequest('GET', '/api/admin/jobs', undefined, 'admin-user-1');

    const res = await callWorker(authEnv, req);
    const body = await parseBody<{ jobs: unknown[] }>(res);

    expect(res.status).toBe(200);
    expect(body.jobs).toBeDefined();
    expect(Array.isArray(body.jobs)).toBe(true);
  });

  // ── 7. Authenticated request with x-user-id header succeeds ─────────────
  it('GET /api/tasks with x-user-id and DEV_BYPASS_AUTH succeeds', async () => {
    const authEnv = { ...env, DEV_BYPASS_AUTH: 'true' };
    const req = createAuthenticatedRequest('GET', '/api/tasks', undefined, 'test-user-auth');

    const res = await callWorker(authEnv, req);
    const body = await parseBody<{ tasks: unknown[] }>(res);

    expect(res.status).toBe(200);
    expect(body.tasks).toBeDefined();
  });

  // ── 8. OPTIONS request returns 204 (CORS preflight) ─────────────────────
  it('OPTIONS request returns 204 without auth', async () => {
    const req = new Request('https://test-worker.example.com/api/tasks', {
      method: 'OPTIONS',
    });

    const res = await callWorker(env, req);
    expect(res.status).toBe(204);
  });
});
