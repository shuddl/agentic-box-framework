/**
 * Integration test: Billing / subscription flows.
 *
 * Verifies billing access determination, internal bypass logic, and the
 * /api/user/plan endpoint response shape by calling handler functions
 * directly with mocked bindings.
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
  getBillingAccess,
  type BillingAccess,
} from '../../../features/payments/backend/subscription-service';

import worker from '../../src/index';

const FREE_USER = 'user-free-001';
const BYPASS_USER = 'bypass-user-1'; // matches INTERNAL_BYPASS_USER_IDS in createMockAppEnv
const ADMIN_USER = 'admin-user-1';   // matches ADMIN_USER_IDS in createMockAppEnv
const PAID_USER = 'user-paid-001';

async function callWorker(env: AppEnv, request: Request): Promise<Response> {
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
  return worker.fetch(request, env, ctx);
}

async function parseBody<T = Record<string, unknown>>(res: Response): Promise<T> {
  return res.json() as Promise<T>;
}

describe('Billing flow integration', () => {
  let env: AppEnv;
  let dbInternals: ReturnType<typeof createMockAppEnv>['dbInternals'];

  beforeEach(() => {
    const mock = createMockAppEnv();
    env = mock.env;
    dbInternals = mock.dbInternals;
  });

  // ── 1. Free user has no paid access ─────────────────────────────────────
  it('getBillingAccess for free user returns hasPaidAccess: false', async () => {
    const access = await getBillingAccess(env.DB, FREE_USER, env);

    expect(access.hasPaidAccess).toBe(false);
    expect(access.hasInternalBypass).toBe(false);
    expect(access.effectivePlan).toBe('free');
    expect(access.accessReason).toBe('no_payments');
  });

  // ── 2. Bypass user has paid access via internal bypass ──────────────────
  it('getBillingAccess for bypass user returns hasPaidAccess: true', async () => {
    const access = await getBillingAccess(env.DB, BYPASS_USER, env);

    expect(access.hasPaidAccess).toBe(true);
    expect(access.hasInternalBypass).toBe(true);
    expect(access.effectivePlan).toBe('pro');
    expect(access.accessReason).toBe('internal_dev_bypass');
  });

  // ── 3. Admin user gets admin_override bypass ────────────────────────────
  it('getBillingAccess for admin user returns admin_override reason', async () => {
    const access = await getBillingAccess(env.DB, ADMIN_USER, env);

    expect(access.hasPaidAccess).toBe(true);
    expect(access.hasInternalBypass).toBe(true);
    expect(access.accessReason).toBe('admin_override');
    expect(access.effectivePlan).toBe('pro');
  });

  // ── 4. Paid user with build_payments gets access ────────────────────────
  it('getBillingAccess for user with build payment returns build_payment', async () => {
    // Disable bypass so we test the payment path
    const noBypassEnv = { ...env, ENABLE_INTERNAL_BILLING_BYPASS: undefined };

    dbInternals.seed('build_payments', [{
      id: 'pay-001',
      user_id: PAID_USER,
      status: 'succeeded',
      amount_cents: 2300,
    }]);

    const access = await getBillingAccess(env.DB, PAID_USER, noBypassEnv);

    expect(access.hasPaidAccess).toBe(true);
    expect(access.hasInternalBypass).toBe(false);
    expect(access.accessReason).toBe('build_payment');
    expect(access.effectivePlan).toBe('pro');
  });

  // ── 5. Bypass disabled — listed user gets no bypass ─────────────────────
  it('bypass is denied when ENABLE_INTERNAL_BILLING_BYPASS is not true', async () => {
    const noBypassEnv = { ...env, ENABLE_INTERNAL_BILLING_BYPASS: 'false' };
    const access = await getBillingAccess(env.DB, BYPASS_USER, noBypassEnv);

    expect(access.hasPaidAccess).toBe(false);
    expect(access.hasInternalBypass).toBe(false);
  });

  // ── 6. /api/user/plan returns correct shape for free user ───────────────
  it('GET /api/user/plan returns plan details for free user', async () => {
    const req = createAuthenticatedRequest('GET', '/api/user/plan', undefined, FREE_USER);
    const res = await callWorker(env, req);
    const body = await parseBody<{
      billingModel: string;
      hasPaidAccess: boolean;
      buildsThisMonth: number;
      upgradeCta: string | null;
    }>(res);

    expect(res.status).toBe(200);
    expect(body.billingModel).toBe('per_build');
    expect(body.hasPaidAccess).toBe(false);
    expect(typeof body.buildsThisMonth).toBe('number');
    expect(body.upgradeCta).toBeTruthy(); // free users see CTA
  });

  // ── 7. /api/user/plan returns correct shape for bypass user ─────────────
  it('GET /api/user/plan returns paid access for bypass user', async () => {
    const req = createAuthenticatedRequest('GET', '/api/user/plan', undefined, BYPASS_USER);
    const res = await callWorker(env, req);
    const body = await parseBody<{
      billingModel: string;
      hasPaidAccess: boolean;
      hasInternalBypass: boolean;
      upgradeCta: string | null;
    }>(res);

    expect(res.status).toBe(200);
    expect(body.hasPaidAccess).toBe(true);
    expect(body.hasInternalBypass).toBe(true);
    expect(body.upgradeCta).toBeNull(); // bypass users don't see CTA
  });

  // ── 8. BillingAccess interface has all required fields ──────────────────
  it('BillingAccess response includes all required fields', async () => {
    const access: BillingAccess = await getBillingAccess(env.DB, FREE_USER, env);

    // Verify TypeScript shape — all fields must be present
    expect('hasPaidAccess' in access).toBe(true);
    expect('hasInternalBypass' in access).toBe(true);
    expect('billingStatus' in access).toBe(true);
    expect('accessReason' in access).toBe(true);
    expect('effectivePlan' in access).toBe(true);
  });
});
