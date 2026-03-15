/**
 * Integration test: Onboarding journey.
 *
 * Verifies the full onboarding flow:
 * - New user has not completed onboarding
 * - User completes onboarding with valid data
 * - Status reflects completion after
 * - Completion is idempotent (upsert)
 * - Validation rejects invalid intent values
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class { constructor(ctx?: unknown, env?: unknown) { (this as any).ctx = ctx; (this as any).env = env; } },
  WorkerEntrypoint: class {},
  RpcTarget: class {},
}));

import { createMockAppEnv, createAuthenticatedRequest } from './test-helpers';
import type { AppEnv } from '../../src/env';
import {
  getOnboardingStatus,
  completeOnboarding,
} from '../../../features/onboarding/backend/onboarding-service';

import worker from '../../src/index';

const ONBOARD_USER = 'user-onboard-001';

async function callWorker(env: AppEnv, request: Request): Promise<Response> {
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
  return worker.fetch(request, env, ctx);
}

async function parseBody<T = Record<string, unknown>>(res: Response): Promise<T> {
  return res.json() as Promise<T>;
}

describe('Onboarding flow integration', () => {
  let env: AppEnv;
  let dbInternals: ReturnType<typeof createMockAppEnv>['dbInternals'];

  beforeEach(() => {
    const mock = createMockAppEnv();
    env = mock.env;
    dbInternals = mock.dbInternals;
  });

  // ── 1. New user has not completed onboarding ────────────────────────────
  it('getOnboardingStatus returns completed: false for new user', async () => {
    const status = await getOnboardingStatus(env.DB, ONBOARD_USER);

    expect(status.completed).toBe(false);
    expect(status.completedAt).toBeNull();
    expect(status.intent).toBeNull();
  });

  // ── 2. GET /api/onboarding/status returns not completed ─────────────────
  it('GET /api/onboarding/status returns completed: false via API', async () => {
    const req = createAuthenticatedRequest('GET', '/api/onboarding/status', undefined, ONBOARD_USER);
    const res = await callWorker(env, req);
    const body = await parseBody<{ completed: boolean; completedAt: string | null }>(res);

    expect(res.status).toBe(200);
    expect(body.completed).toBe(false);
    expect(body.completedAt).toBeNull();
  });

  // ── 3. Complete onboarding stores the record ────────────────────────────
  it('completeOnboarding stores the record in DB', async () => {
    const result = await completeOnboarding(env.DB, ONBOARD_USER, {
      intent: 'build',
      templateId: 'tmpl-landing',
      projectName: 'My First App',
    });

    expect(result.userId).toBe(ONBOARD_USER);
    expect(result.intent).toBe('build');
    expect(result.templateId).toBe('tmpl-landing');
    expect(result.projectName).toBe('My First App');
    expect(result.completedAt).toBeTruthy();

    // Verify it's in the DB
    const rows = dbInternals.tables.get('onboarding_completions') ?? [];
    const stored = rows.find((r) => r.user_id === ONBOARD_USER);
    expect(stored).toBeDefined();
    expect(stored!.intent).toBe('build');
  });

  // ── 4. After completion, status shows completed ─────────────────────────
  it('getOnboardingStatus returns completed: true after completion', async () => {
    await completeOnboarding(env.DB, ONBOARD_USER, {
      intent: 'grow',
      templateId: null,
      projectName: 'Growth Project',
    });

    const status = await getOnboardingStatus(env.DB, ONBOARD_USER);

    expect(status.completed).toBe(true);
    expect(status.completedAt).toBeTruthy();
    expect(status.intent).toBe('grow');
  });

  // ── 5. Completion is idempotent (upsert) ────────────────────────────────
  it('calling completeOnboarding twice updates rather than errors', async () => {
    // First call
    await completeOnboarding(env.DB, ONBOARD_USER, {
      intent: 'build',
      templateId: 'tmpl-1',
      projectName: 'First Project',
    });

    // Second call with different data
    const result = await completeOnboarding(env.DB, ONBOARD_USER, {
      intent: 'operate',
      templateId: 'tmpl-2',
      projectName: 'Second Project',
    });

    expect(result.intent).toBe('operate');
    expect(result.projectName).toBe('Second Project');

    // Only one row should exist for this user
    const rows = (dbInternals.tables.get('onboarding_completions') ?? [])
      .filter((r) => r.user_id === ONBOARD_USER);
    expect(rows.length).toBe(1);
    expect(rows[0].intent).toBe('operate');
  });

  // ── 6. POST /api/onboarding/complete validates required fields ──────────
  it('POST /api/onboarding/complete rejects missing intent', async () => {
    const req = createAuthenticatedRequest('POST', '/api/onboarding/complete', {
      projectName: 'No Intent',
    }, ONBOARD_USER);

    const res = await callWorker(env, req);
    const body = await parseBody(res);

    expect(res.status).toBe(400);
    expect(body.error).toMatch(/intent.*required/i);
  });

  // ── 7. POST /api/onboarding/complete rejects missing projectName ────────
  it('POST /api/onboarding/complete rejects missing projectName', async () => {
    const req = createAuthenticatedRequest('POST', '/api/onboarding/complete', {
      intent: 'build',
    }, ONBOARD_USER);

    const res = await callWorker(env, req);
    const body = await parseBody(res);

    expect(res.status).toBe(400);
    expect(body.error).toMatch(/required/i);
  });

  // ── 8. completeOnboarding rejects invalid intent values ─────────────────
  it('completeOnboarding throws for invalid intent', async () => {
    await expect(
      completeOnboarding(env.DB, ONBOARD_USER, {
        intent: 'invalid_intent',
        templateId: null,
        projectName: 'Bad Intent',
      })
    ).rejects.toThrow(/Invalid onboarding intent/);
  });
});
