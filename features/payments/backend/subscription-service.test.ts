import { describe, it, expect } from 'vitest';
import { getBillingAccess } from './subscription-service';

describe('getBillingAccess (per-build model)', () => {
  const baseEnv = {
    ENABLE_INTERNAL_BILLING_BYPASS: 'false',
    INTERNAL_BYPASS_USER_IDS: '',
    ADMIN_USER_IDS: '',
  };

  const mockDb = (hasPaid: boolean) => ({
    prepare: () => ({
      bind: () => ({
        first: async () => (hasPaid ? { id: 'bp_123' } : null),
      }),
    }),
  });

  it('grants access to user with a successful build payment', async () => {
    const access = await getBillingAccess(mockDb(true), 'user-1', baseEnv);
    expect(access.hasPaidAccess).toBe(true);
    expect(access.accessReason).toBe('build_payment');
  });

  it('denies access to user with no payments', async () => {
    const access = await getBillingAccess(mockDb(false), 'user-1', baseEnv);
    expect(access.hasPaidAccess).toBe(false);
    expect(access.effectivePlan).toBe('free');
  });

  it('grants access via internal bypass', async () => {
    const env = {
      ...baseEnv,
      ENABLE_INTERNAL_BILLING_BYPASS: 'true',
      INTERNAL_BYPASS_USER_IDS: 'user-1,user-2',
    };
    const access = await getBillingAccess(mockDb(false), 'user-1', env);
    expect(access.hasPaidAccess).toBe(true);
    expect(access.hasInternalBypass).toBe(true);
  });

  it('grants access via admin override', async () => {
    const env = {
      ...baseEnv,
      ENABLE_INTERNAL_BILLING_BYPASS: 'true',
      ADMIN_USER_IDS: 'admin-1',
    };
    const access = await getBillingAccess(mockDb(false), 'admin-1', env);
    expect(access.hasPaidAccess).toBe(true);
    expect(access.accessReason).toBe('admin_override');
  });
});
