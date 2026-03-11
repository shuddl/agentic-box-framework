import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const indexSource = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
const envSource = readFileSync(new URL('../src/env.ts', import.meta.url), 'utf8');
const subscriptionSource = readFileSync(
  new URL('../../features/payments/backend/subscription-service.ts', import.meta.url),
  'utf8'
);
const billingPageSource = readFileSync(
  new URL('../../frontend/src/app/billing/page.tsx', import.meta.url),
  'utf8'
);
const apiSource = readFileSync(
  new URL('../../frontend/src/lib/api.ts', import.meta.url),
  'utf8'
);

// ── 1. Backend /api/billing/access endpoint exists ──────────────────────────
test('backend has GET /api/billing/access endpoint', () => {
  assert.ok(
    indexSource.includes("path === '/api/billing/access'"),
    '/api/billing/access route must exist in index.ts'
  );
  assert.ok(
    indexSource.includes("request.method === 'GET'"),
    '/api/billing/access must handle GET method'
  );
});

// ── 2. Backend endpoint calls getBillingAccess ──────────────────────────────
test('billing access endpoint calls getBillingAccess', () => {
  assert.ok(
    indexSource.includes('getBillingAccess'),
    'index.ts must import and call getBillingAccess'
  );
});

// ── 3. getBillingAccess returns proper BillingAccess shape ───────────────────
test('getBillingAccess returns BillingAccess interface with all fields', () => {
  assert.ok(
    subscriptionSource.includes('hasPaidAccess'),
    'BillingAccess must include hasPaidAccess'
  );
  assert.ok(
    subscriptionSource.includes('hasInternalBypass'),
    'BillingAccess must include hasInternalBypass'
  );
  assert.ok(
    subscriptionSource.includes('billingStatus'),
    'BillingAccess must include billingStatus'
  );
  assert.ok(
    subscriptionSource.includes('accessReason'),
    'BillingAccess must include accessReason'
  );
  assert.ok(
    subscriptionSource.includes('effectivePlan'),
    'BillingAccess must include effectivePlan'
  );
});

// ── 4. Internal bypass checks ENABLE_INTERNAL_BILLING_BYPASS flag ───────────
test('getBillingAccess checks ENABLE_INTERNAL_BILLING_BYPASS flag', () => {
  assert.ok(
    subscriptionSource.includes('ENABLE_INTERNAL_BILLING_BYPASS'),
    'getBillingAccess must check ENABLE_INTERNAL_BILLING_BYPASS env var'
  );
});

// ── 5. Internal bypass checks INTERNAL_BYPASS_USER_IDS ──────────────────────
test('getBillingAccess checks INTERNAL_BYPASS_USER_IDS', () => {
  assert.ok(
    subscriptionSource.includes('INTERNAL_BYPASS_USER_IDS'),
    'getBillingAccess must check INTERNAL_BYPASS_USER_IDS env var'
  );
});

// ── 6. Admin users get bypass via ADMIN_USER_IDS ────────────────────────────
test('getBillingAccess grants bypass to admin users', () => {
  assert.ok(
    subscriptionSource.includes('ADMIN_USER_IDS'),
    'getBillingAccess must check ADMIN_USER_IDS'
  );
  assert.ok(
    subscriptionSource.includes('admin_override'),
    'getBillingAccess must return admin_override reason for admin users'
  );
});

// ── 7. Bypass user gets effectivePlan team ──────────────────────────────────
test('bypassed users get effectivePlan team', () => {
  assert.ok(
    subscriptionSource.includes("effectivePlan: 'team'"),
    'Internal bypass users must get effectivePlan team'
  );
});

// ── 8. Env.ts has bypass env vars ───────────────────────────────────────────
test('AppEnv includes internal bypass env vars', () => {
  assert.ok(
    envSource.includes('ENABLE_INTERNAL_BILLING_BYPASS'),
    'AppEnv must include ENABLE_INTERNAL_BILLING_BYPASS'
  );
  assert.ok(
    envSource.includes('INTERNAL_BYPASS_USER_IDS'),
    'AppEnv must include INTERNAL_BYPASS_USER_IDS'
  );
});

// ── 9. Frontend api.ts exports getBillingAccess ─────────────────────────────
test('frontend api.ts exports getBillingAccess function', () => {
  assert.ok(
    apiSource.includes('export async function getBillingAccess'),
    'api.ts must export getBillingAccess function'
  );
  assert.ok(
    apiSource.includes("'/api/billing/access'"),
    'getBillingAccess must call /api/billing/access endpoint'
  );
});

// ── 10. Billing page shows internal bypass badge ────────────────────────────
test('billing page shows internal bypass badge', () => {
  assert.ok(
    billingPageSource.includes('hasInternalBypass'),
    'Billing page must check hasInternalBypass'
  );
  assert.ok(
    billingPageSource.includes('Development billing bypass active'),
    'Billing page must show bypass badge text'
  );
});

// ── 11. Billing page handles 401 errors ─────────────────────────────────────
test('billing page handles 401 authentication errors', () => {
  assert.ok(
    billingPageSource.includes('err.status === 401'),
    'Billing page must handle 401 errors specifically'
  );
  assert.ok(
    billingPageSource.includes('sign in'),
    'Billing page must show sign-in prompt for 401'
  );
});

// ── 12. Plan gating uses getBillingAccess ───────────────────────────────────
test('plan gating routes use getBillingAccess for bypass support', () => {
  // Agent creation plan gate
  const agentGateMatch = indexSource.match(
    /automation-agents[\s\S]{0,300}getBillingAccess/
  );
  assert.ok(
    agentGateMatch,
    'Agent creation plan gate must use getBillingAccess'
  );

  // Custom domain plan gate
  const domainGateMatch = indexSource.match(
    /custom-domain[\s\S]{0,300}getBillingAccess/
  );
  assert.ok(
    domainGateMatch,
    'Custom domain plan gate must use getBillingAccess'
  );
});

// ── 13. Build limit check uses getBillingAccess ─────────────────────────────
test('build limit check uses getBillingAccess for bypass support', () => {
  // In handleCreateTask, build limit should check billingAccess
  assert.ok(
    indexSource.includes('billingAccess.hasInternalBypass'),
    'Build limit check must consult hasInternalBypass'
  );
});

// ── 14. getBillingAccess logs bypass decisions ──────────────────────────────
test('getBillingAccess logs bypass decisions for observability', () => {
  assert.ok(
    subscriptionSource.includes('billing_access_internal_bypass'),
    'getBillingAccess must log when bypass is granted'
  );
});
