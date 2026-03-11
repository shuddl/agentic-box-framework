import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../../features/payments/backend/subscription-service.ts', import.meta.url),
  'utf8'
);

// ── 1. getBillingAccess checks build_payments, not subscriptions ────────────
test('getBillingAccess queries build_payments table', () => {
  // Extract just the getBillingAccess function body
  const funcStart = source.indexOf('export async function getBillingAccess');
  const funcBody = source.slice(funcStart, funcStart + 2000);
  assert.ok(
    funcBody.includes('build_payments'),
    'getBillingAccess should query build_payments table'
  );
});

test('getBillingAccess does not call getOrCreateSubscription', () => {
  const funcStart = source.indexOf('export async function getBillingAccess');
  const funcBody = source.slice(funcStart, funcStart + 2000);
  assert.ok(
    !funcBody.includes('getOrCreateSubscription'),
    'getBillingAccess should not call getOrCreateSubscription'
  );
});

// ── 2. AccessReason includes per-build values ──────────────────────────────
test('AccessReason includes build_payment', () => {
  assert.ok(
    source.includes('build_payment'),
    'AccessReason should include build_payment'
  );
});

// ── 3. Internal bypass logic is preserved ──────────────────────────────────
test('internal bypass logic still exists', () => {
  assert.ok(
    source.includes('ENABLE_INTERNAL_BILLING_BYPASS'),
    'Internal bypass flag check should remain'
  );
  assert.ok(
    source.includes('INTERNAL_BYPASS_USER_IDS'),
    'Internal bypass user list should remain'
  );
});
