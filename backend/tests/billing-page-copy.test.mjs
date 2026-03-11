import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const billingPageSource = readFileSync(
  new URL('../../frontend/src/app/billing/page.tsx', import.meta.url),
  'utf8'
);

// ── 1. No subscription tier pricing cards ───────────────────────────────────
test('billing page does not contain PRICING_TIERS constant', () => {
  assert.ok(
    !billingPageSource.includes('PRICING_TIERS'),
    'PRICING_TIERS constant should be removed'
  );
});

test('billing page does not show "Upgrade to Pro" or "Upgrade to Team"', () => {
  assert.ok(
    !billingPageSource.includes('Upgrade to Pro'),
    'Should not contain "Upgrade to Pro"'
  );
  assert.ok(
    !billingPageSource.includes('Upgrade to Team'),
    'Should not contain "Upgrade to Team"'
  );
});

// ── 2. Per-build pricing explainer exists ───────────────────────────────────
test('billing page contains per-build pricing explanation', () => {
  assert.ok(
    billingPageSource.includes('$0.0012') || billingPageSource.includes('0.0012'),
    'Should explain token pricing ($0.0012/token)'
  );
});

test('billing page contains PricingExplainer component', () => {
  assert.ok(
    billingPageSource.includes('PricingExplainer'),
    'Should have PricingExplainer component'
  );
});

// ── 3. No subscription language ─────────────────────────────────────────────
test('billing page does not say "Active subscription"', () => {
  assert.ok(
    !billingPageSource.includes('Active subscription'),
    'Should not contain "Active subscription"'
  );
});

test('billing page does not import createCheckoutSession', () => {
  assert.ok(
    !billingPageSource.includes('createCheckoutSession'),
    'Should not import createCheckoutSession'
  );
});
