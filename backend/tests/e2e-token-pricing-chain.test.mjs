/**
 * End-to-end structural smoke test: tokens → price → payment → SSE broadcast.
 *
 * Verifies the full chain is wired correctly by reading source files and
 * confirming that each step references the next in the pipeline.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const pricing = readFileSync(
  new URL('../src/config/integration-pricing.ts', import.meta.url),
  'utf8'
);
const orchestrator = readFileSync(
  new URL('../src/orchestrator/TaskOrchestrator.ts', import.meta.url),
  'utf8'
);
const indexTs = readFileSync(
  new URL('../src/index.ts', import.meta.url),
  'utf8'
);
const intakeReview = readFileSync(
  new URL('../../frontend/src/components/builder/intake/IntakePrdReview.tsx', import.meta.url),
  'utf8'
);
const billingPage = readFileSync(
  new URL('../../frontend/src/app/billing/page.tsx', import.meta.url),
  'utf8'
);

// ── 1. Pricing module defines token-based formula ─────────────────────────
test('pricing module exports PRICE_PER_TOKEN_CENTS and calculateBuildFee', () => {
  assert.ok(pricing.includes('PRICE_PER_TOKEN_CENTS'), 'missing PRICE_PER_TOKEN_CENTS export');
  assert.ok(pricing.includes('calculateBuildFee'), 'missing calculateBuildFee export');
  assert.ok(pricing.includes('estimatedTokens'), 'calculateBuildFee must use estimatedTokens param');
});

// ── 2. Orchestrator imports and uses token pricing ────────────────────────
test('orchestrator imports PRICE_PER_TOKEN_CENTS from integration-pricing', () => {
  assert.ok(
    orchestrator.includes('PRICE_PER_TOKEN_CENTS'),
    'orchestrator should import PRICE_PER_TOKEN_CENTS'
  );
});

test('orchestrator calls calculateBuildFee with estimatedTokens', () => {
  assert.ok(
    orchestrator.includes('calculateBuildFee({ estimatedTokens'),
    'orchestrator should call calculateBuildFee({ estimatedTokens: ... })'
  );
});

test('orchestrator broadcasts estimatedTokens via SSE', () => {
  assert.ok(
    orchestrator.includes('estimatedTokens'),
    'orchestrator should include estimatedTokens in SSE broadcast'
  );
});

// ── 3. Frontend receives and displays token breakdown ─────────────────────
test('IntakePrdReview shows per-token price ($0.0012)', () => {
  assert.ok(
    intakeReview.includes('0.0012'),
    'IntakePrdReview should display $0.0012/token price'
  );
  assert.ok(
    intakeReview.includes('estimatedTokens'),
    'IntakePrdReview should reference estimatedTokens'
  );
});

// ── 4. Billing page uses per-build model ──────────────────────────────────
test('billing page shows per-build pricing, not subscription tiers', () => {
  assert.ok(
    billingPage.includes('per build'),
    'billing page should mention per-build pricing'
  );
  assert.ok(
    !billingPage.includes('$49/mo'),
    'billing page must not reference $49/mo subscription'
  );
  assert.ok(
    !billingPage.includes('$99/mo'),
    'billing page must not reference $99/mo subscription'
  );
});

// ── 5. Backend plan-gating uses payment_required, not upgrade_required ────
test('index.ts uses payment_required error code for plan gating', () => {
  assert.ok(
    indexTs.includes("error: 'payment_required'"),
    'plan gating should use payment_required error code'
  );
  assert.ok(
    !indexTs.includes("'Creating agents requires Pro plan'"),
    'plan gating should not reference Pro plan pricing'
  );
});

// ── 6. /api/user/plan returns per_build billing model ─────────────────────
test('/api/user/plan returns billingModel per_build', () => {
  assert.ok(
    indexTs.includes("billingModel: 'per_build'"),
    '/api/user/plan should return billingModel per_build'
  );
  assert.ok(
    !indexTs.includes("Upgrade to Pro — $49/mo"),
    '/api/user/plan should not contain $49/mo upsell'
  );
});
