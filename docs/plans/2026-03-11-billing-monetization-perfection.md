# Billing & Monetization Perfection Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the fake tiered pricing system with real per-build pricing based on estimated token cost × 150x markup, wire add-on purchases end-to-end, remove the broken subscription model, and rebuild the billing page to accurately reflect how AgentBox actually charges.

**Architecture:** The orchestrator already estimates tokens per build and has the 150x markup constant. We replace `calculateBuildFee(complexity)` with `estimatedTokens × PRICE_PER_TOKEN_CENTS`, remove subscription infrastructure, wire add-on checkout to real Stripe prices, and rebuild the billing page as a build history + hosted apps dashboard with no subscription tier cards.

**Tech Stack:** Cloudflare Workers (backend), D1 (database), Stripe Payment Intents (per-build), Stripe Checkout Sessions (add-ons), Next.js (frontend), Zustand (state)

---

## What's Broken Right Now

| Problem | Where | Impact |
|---------|-------|--------|
| Price is fake — fixed $49/$99/$299 tiers instead of token-based | `integration-pricing.ts:42-48` | Users see wrong price, never based on actual build cost |
| 150x multiplier exists but is never used | `TaskOrchestrator.ts:313` | Dead code — price comes from `calculateBuildFee()` instead |
| Billing page shows subscription tiers with wrong prices | `billing/page.tsx:58-62` | Shows Pro=$99/Team=$299 but actual plans are $49/$149 |
| Billing page says "No subscriptions" then shows subscription upgrade buttons | `billing/page.tsx:342, 83-89` | Contradicts itself |
| No billing portal button anywhere in UI | — | Users can't manage Stripe subscriptions/payments |
| Add-on checkout: backend exists, all price IDs empty, no UI | `index.ts:870`, `wrangler.toml` | Dead feature |
| Per-agent billing: backend exists, no UI | `agent-billing.ts` | Dead feature |
| `getBillingAccess()` checks subscription status | `subscription-service.ts:356` | Wrong model — should check build payment history |
| Subscription webhook handler still active | `index.ts:1804-1816` | Processing events for a model we don't use |
| `createCheckoutSession()` creates Stripe subscriptions | `subscription-service.ts:116` | Wrong — we should only create payment intents |

## What It Will Look Like When Done

1. **User describes a build** → orchestrator classifies it and estimates tokens
2. **Price shown = `estimatedTokens × 0.12¢/token`** — dynamic, transparent, per-build
3. **IntakePrdReview shows the real price** with breakdown: "~X tokens × $0.0012/token = $Y"
4. **User agrees and pays** via Stripe payment intent (already works)
5. **Build runs** — if it fails, automatic refund (already works)
6. **Add-ons available post-build** — custom domain, real database, payments integration
7. **Billing page shows:** build history with costs, hosted apps with monthly hosting, no subscription tiers
8. **$23/mo hosting** per deployed app (already works via `MONTHLY_HOSTING_CENTS`)

## Assumptions

- The 150x markup (`PRICE_PER_TOKEN_CENTS = 0.12¢/token`) is the correct multiplier (confirmed by user)
- Minimum build price is $1.00 (100 cents) to meet Stripe minimums
- Token estimation happens at classification time before the user sees the proposal — this is already the case
- We keep `getBillingAccess()` but simplify it to check build payment history, not subscription status
- Add-on prices need to be created in Stripe before Task 7 can be tested end-to-end
- The `subscription-service.ts` subscription functions (`createCheckoutSession`, `handleSubscriptionWebhook`) are dead code after this plan and will be removed

---

### Task 1: Replace `calculateBuildFee()` with Token-Based Pricing

**Why:** This is the core fix. The function `calculateBuildFee()` returns hardcoded $49/$99/$299 based on a complexity string. It should compute `estimatedTokens × PRICE_PER_TOKEN_CENTS` and round to the nearest dollar (min $1).

**Files:**
- Modify: `backend/src/config/integration-pricing.ts:42-48`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:313` (move constant to integration-pricing.ts)
- Test: `backend/tests/token-pricing.test.mjs`

**Step 1: Write the failing test**

Create `backend/tests/token-pricing.test.mjs`:

```javascript
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

// We'll import after implementation exists
// For now, test the expected behavior

describe('calculateBuildFee', () => {
  test('simple build: 20K tokens → $24', async () => {
    const { calculateBuildFee } = await import('../src/config/integration-pricing.ts');
    // 20000 tokens × 0.12 cents/token = 2400 cents = $24
    const result = calculateBuildFee({ estimatedTokens: 20000 });
    assert.equal(result, 2400);
  });

  test('medium build: 60K tokens → $72', async () => {
    const { calculateBuildFee } = await import('../src/config/integration-pricing.ts');
    // 60000 × 0.12 = 7200 cents
    const result = calculateBuildFee({ estimatedTokens: 60000 });
    assert.equal(result, 7200);
  });

  test('complex build: 150K tokens → $180', async () => {
    const { calculateBuildFee } = await import('../src/config/integration-pricing.ts');
    // 150000 × 0.12 = 18000 cents
    const result = calculateBuildFee({ estimatedTokens: 150000 });
    assert.equal(result, 18000);
  });

  test('minimum price is $1 (100 cents)', async () => {
    const { calculateBuildFee } = await import('../src/config/integration-pricing.ts');
    // 100 tokens × 0.12 = 12 cents → clamped to 100
    const result = calculateBuildFee({ estimatedTokens: 100 });
    assert.equal(result, 100);
  });

  test('rounds to nearest dollar', async () => {
    const { calculateBuildFee } = await import('../src/config/integration-pricing.ts');
    // 25000 × 0.12 = 3000 cents = $30.00 (exact)
    const result = calculateBuildFee({ estimatedTokens: 25000 });
    assert.equal(result, 3000);
  });
});

describe('PRICE_PER_TOKEN_CENTS', () => {
  test('equals 0.12 (0.0008 × 150)', async () => {
    const { PRICE_PER_TOKEN_CENTS } = await import('../src/config/integration-pricing.ts');
    assert.equal(PRICE_PER_TOKEN_CENTS, 0.0008 * 150);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && node --experimental-vm-modules node_modules/.bin/jest tests/token-pricing.test.mjs --no-cache 2>/dev/null || node --test tests/token-pricing.test.mjs`
Expected: FAIL — `calculateBuildFee` still takes a string, not `{ estimatedTokens }`.

**Step 3: Update `integration-pricing.ts`**

Move `PRICE_PER_TOKEN_CENTS` from `TaskOrchestrator.ts:313` to `integration-pricing.ts`. Change `calculateBuildFee` signature:

```typescript
// backend/src/config/integration-pricing.ts

/** Actual API cost per token (cents) × 150× markup */
export const PRICE_PER_TOKEN_CENTS = 0.0008 * 150; // = 0.12 cents/token

/** Minimum build fee in cents ($1.00) — Stripe requires ≥ $0.50 */
const MIN_BUILD_FEE_CENTS = 100;

/**
 * Calculate build fee from estimated token usage.
 * Price = estimatedTokens × PRICE_PER_TOKEN_CENTS, rounded to nearest dollar, min $1.
 */
export function calculateBuildFee(params: { estimatedTokens: number }): number {
  const rawCents = params.estimatedTokens * PRICE_PER_TOKEN_CENTS;
  // Round to nearest dollar (100 cents)
  const rounded = Math.round(rawCents / 100) * 100;
  return Math.max(MIN_BUILD_FEE_CENTS, rounded);
}
```

**Step 4: Update all callers in `TaskOrchestrator.ts`**

There are 4 call sites that pass `calculateBuildFee(complexity)` or `calculateBuildFee('medium')`:

- Line 1891: `const priceCents = calculateBuildFee(complexity);` → `calculateBuildFee({ estimatedTokens })`
- Line 2571: `const priceCents = calculateBuildFee(classification.complexity);` → `calculateBuildFee({ estimatedTokens: tokens })`
- Line 2880: `const priceCents = calculateBuildFee('medium');` → `calculateBuildFee({ estimatedTokens })`

Also remove the dead constant at line 313:
```typescript
// DELETE THIS LINE:
const PRICE_PER_TOKEN_CENTS = 0.0008 * 150;
```

And add the import:
```typescript
import { PRICE_PER_TOKEN_CENTS, calculateBuildFee, ... } from '../config/integration-pricing';
```

**Step 5: Run tests to verify they pass**

Run: `node --test backend/tests/token-pricing.test.mjs`
Expected: PASS — all 5 tests green.

**Step 6: Commit**

```bash
git add backend/src/config/integration-pricing.ts backend/src/orchestrator/TaskOrchestrator.ts backend/tests/token-pricing.test.mjs
git commit -m "feat: replace fixed build tiers with token-based pricing (150x markup)"
```

---

### Task 2: Show Token-Based Price Breakdown in IntakePrdReview

**Why:** Users currently see a bare dollar amount. They should see HOW the price was calculated: "~60,000 tokens × $0.0012/token = $72". This builds trust and makes the pricing transparent.

**Files:**
- Modify: `frontend/src/components/builder/intake/IntakePrdReview.tsx:57-63` (proposal header)
- Modify: `frontend/src/components/builder/intake/IntakePrdReview.tsx:273-277` (price footer)
- Modify: `frontend/src/components/builder/ChatMessage.tsx:27` (pass estimatedTokens)
- Modify: `frontend/src/types.ts` (add estimatedTokens to relevant types)

**Step 1: Add `estimatedTokens` to the intake message types**

In `frontend/src/types.ts`, find the `ChatMessage` type and the `UserFacingProposal` type. Add `estimatedTokens?: number` to `UserFacingProposal` (or whichever type carries the proposal data to the frontend).

Check the SSE broadcast at `TaskOrchestrator.ts:3425-3428`:
```typescript
this.broadcast('intake_prd_review', {
  proposal,
  priceCents: prd.priceCents,
});
```

Add `estimatedTokens: prd.estimatedTokens` to this broadcast payload.

**Step 2: Update IntakePrdReview to show breakdown**

In the proposal header (line 57-63), replace the bare price with:

```tsx
<div className="text-right">
  <span className="font-mono text-xs font-semibold text-[var(--accent)]">
    {formatPrice(priceCents)}
  </span>
  {estimatedTokens && (
    <span className="block font-mono text-[9px] text-[var(--text-tertiary)] mt-0.5">
      ~{estimatedTokens.toLocaleString()} tokens × $0.0012/token
    </span>
  )}
  <span className="block font-mono text-[9px] text-[var(--text-tertiary)] mt-0.5">
    + $23/mo hosting after deploy
  </span>
</div>
```

In the price footer (line 273-277), add the same breakdown below the big price:

```tsx
<div className="flex items-baseline gap-2">
  <span className="font-mono text-xl font-bold text-[var(--text-primary)]">{formatPrice(priceCents)}</span>
  <span className="font-mono text-[10px] text-[var(--text-tertiary)] uppercase tracking-[0.1em]">to build</span>
</div>
{estimatedTokens && (
  <p className="font-mono text-[10px] text-[var(--text-tertiary)]">
    Based on ~{estimatedTokens.toLocaleString()} estimated tokens
  </p>
)}
```

**Step 3: Add `estimatedTokens` prop to IntakePrdReview**

Update both `LegacyProps` and `ProposalProps` interfaces to include `estimatedTokens?: number`.

**Step 4: Pass `estimatedTokens` from ChatMessage**

In `ChatMessage.tsx`, extract `estimatedTokens` from the message and pass it to IntakePrdReview:

```tsx
const estimatedTokens = message.intakeProposal?.estimatedTokens ?? message.intakePrd?.estimatedTokens;
```

**Step 5: Commit**

```bash
git add frontend/src/components/builder/intake/IntakePrdReview.tsx frontend/src/components/builder/ChatMessage.tsx frontend/src/types.ts
git commit -m "feat: show token-based price breakdown in build proposal"
```

---

### Task 3: Rebuild the Billing Page — Remove Subscription Tiers

**Why:** The billing page currently shows three subscription tier cards (Standard $49 / Pro $99 / Team $299) with "Upgrade" buttons. This is wrong — AgentBox charges per build. The page should show: (1) how per-build pricing works, (2) build history with costs, (3) hosted apps with monthly hosting costs.

**Files:**
- Modify: `frontend/src/app/billing/page.tsx` (full rewrite of PricingCards section)
- Test: `frontend/src/app/billing/page.test.tsx` (basic render test)

**Step 1: Write the failing test**

Create `frontend/src/app/billing/page.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import BillingPage from './page';

// Mock the API calls
jest.mock('@/lib/api', () => ({
  getUserBuilds: jest.fn().mockResolvedValue({ builds: [], hostedApps: [] }),
  getBillingAccess: jest.fn().mockResolvedValue({ hasPaidAccess: false, hasInternalBypass: false }),
  cancelHosting: jest.fn(),
  createCheckoutSession: jest.fn(),
  isApiError: jest.fn().mockReturnValue(false),
}));

describe('BillingPage', () => {
  test('renders per-build pricing explanation', async () => {
    render(<BillingPage />);
    expect(screen.getByText(/pay per build/i)).toBeInTheDocument();
  });

  test('does NOT render subscription tier cards', async () => {
    render(<BillingPage />);
    expect(screen.queryByText('Upgrade to Pro')).not.toBeInTheDocument();
    expect(screen.queryByText('Upgrade to Team')).not.toBeInTheDocument();
  });

  test('shows token pricing explanation', async () => {
    render(<BillingPage />);
    expect(screen.getByText(/\$0\.0012\/token/)).toBeInTheDocument();
  });
});
```

**Step 2: Run test to verify it fails**

Expected: FAIL — "Upgrade to Pro" is still rendered.

**Step 3: Rewrite PricingCards → PricingExplainer**

Remove the entire `PRICING_TIERS` constant and `PricingCards` component. Replace with:

```tsx
function PricingExplainer() {
  return (
    <div className="mb-10 rounded-lg border border-zinc-800 bg-zinc-900 p-6">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-400 mb-4">
        How Pricing Works
      </h2>
      <div className="space-y-4">
        <div className="flex items-start gap-4">
          <span className="font-mono text-lg text-[#22c55e] shrink-0 w-6">1</span>
          <div>
            <p className="text-sm text-zinc-200 font-medium">You describe what you want to build</p>
            <p className="text-xs text-zinc-500 mt-0.5">We estimate the work and show you the price before anything starts.</p>
          </div>
        </div>
        <div className="flex items-start gap-4">
          <span className="font-mono text-lg text-[#22c55e] shrink-0 w-6">2</span>
          <div>
            <p className="text-sm text-zinc-200 font-medium">You agree to the price and pay</p>
            <p className="text-xs text-zinc-500 mt-0.5">Priced at $0.0012 per estimated token. A typical app costs $24–$180.</p>
          </div>
        </div>
        <div className="flex items-start gap-4">
          <span className="font-mono text-lg text-[#22c55e] shrink-0 w-6">3</span>
          <div>
            <p className="text-sm text-zinc-200 font-medium">We build it, you deploy it</p>
            <p className="text-xs text-zinc-500 mt-0.5">$23/mo hosting per deployed app. Cancel anytime. Failed builds are refunded.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
```

**Step 4: Replace `<PricingCards>` with `<PricingExplainer />` in the JSX**

Remove the `onUpgrade` and `upgrading` state. Remove the `handleUpgrade` function. Remove the `createCheckoutSession` import.

**Step 5: Run tests**

Expected: PASS

**Step 6: Commit**

```bash
git add frontend/src/app/billing/page.tsx frontend/src/app/billing/page.test.tsx
git commit -m "feat: replace subscription tier cards with per-build pricing explainer"
```

---

### Task 4: Add Billing Portal Button to Billing Page

**Why:** The backend endpoint `POST /api/billing/portal` exists and works, but there's no button in the UI to access it. Users need a way to manage their payment methods and view invoices in Stripe's billing portal.

**Files:**
- Modify: `frontend/src/app/billing/page.tsx` (add portal button + handler)
- Modify: `frontend/src/lib/api.ts` (add `openBillingPortal()` function if not exists)

**Step 1: Check if `openBillingPortal` exists in api.ts**

Search for `billing/portal` in `frontend/src/lib/api.ts`. If it doesn't exist, add:

```typescript
export async function openBillingPortal(): Promise<{ url: string }> {
  return request<{ url: string }>('/api/billing/portal', { method: 'POST' });
}
```

**Step 2: Add portal button to billing page**

After the PricingExplainer, before the builds section, add:

```tsx
{/* Manage payments button */}
<div className="mb-6 flex justify-end">
  <button
    onClick={handleOpenPortal}
    disabled={portalLoading}
    className="font-mono text-[11px] uppercase tracking-[0.1em] px-4 py-2 rounded border border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:border-zinc-500 transition-colors disabled:opacity-50"
  >
    {portalLoading ? 'Opening...' : 'Manage Payment Methods'}
  </button>
</div>
```

**Step 3: Add handler**

```tsx
const [portalLoading, setPortalLoading] = useState(false);

const handleOpenPortal = async () => {
  setPortalLoading(true);
  try {
    const { url } = await openBillingPortal();
    console.log('[billing] portal_redirect', { url });
    window.location.href = url;
  } catch (err) {
    const message = isApiError(err) ? err.message : 'Failed to open billing portal.';
    console.error('[billing] portal_error', err);
    setError(message);
    setPortalLoading(false);
  }
};
```

**Step 4: Commit**

```bash
git add frontend/src/app/billing/page.tsx frontend/src/lib/api.ts
git commit -m "feat: add billing portal button to billing page"
```

---

### Task 5: Simplify `getBillingAccess()` — Remove Subscription Logic

**Why:** `getBillingAccess()` currently checks for active Stripe subscriptions and maps them to plan tiers. With per-build pricing, there are no subscriptions. Access should be based on whether the user has paid for any build (or has internal bypass).

**Files:**
- Modify: `features/payments/backend/subscription-service.ts:356-413`
- Test: `features/payments/backend/subscription-service.test.mjs`

**Step 1: Write the failing test**

```javascript
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

describe('getBillingAccess (per-build model)', () => {
  test('user with no builds returns free access', async () => {
    // Mock DB that returns no rows
    const mockDb = {
      prepare: () => ({
        bind: () => ({
          first: async () => null,
          all: async () => ({ results: [] }),
        }),
      }),
    };
    const { getBillingAccess } = await import('./subscription-service.ts');
    const access = await getBillingAccess(mockDb, 'user-123', { ENABLE_INTERNAL_BILLING_BYPASS: 'false' });
    assert.equal(access.hasPaidAccess, false);
    assert.equal(access.effectivePlan, 'free');
  });

  test('internal bypass user gets paid access', async () => {
    const mockDb = { prepare: () => ({ bind: () => ({ first: async () => null }) }) };
    const env = {
      ENABLE_INTERNAL_BILLING_BYPASS: 'true',
      INTERNAL_BYPASS_USER_IDS: 'user-123,user-456',
    };
    const { getBillingAccess } = await import('./subscription-service.ts');
    const access = await getBillingAccess(mockDb, 'user-123', env);
    assert.equal(access.hasPaidAccess, true);
    assert.equal(access.hasInternalBypass, true);
  });
});
```

**Step 2: Simplify `getBillingAccess()`**

Keep internal bypass logic. Remove subscription lookup. Replace with a simple check:
- Has the user completed at least one build payment? → `hasPaidAccess: true`
- Internal bypass? → `hasPaidAccess: true, hasInternalBypass: true`
- Otherwise → `hasPaidAccess: false, effectivePlan: 'free'`

```typescript
export async function getBillingAccess(
  db: any,
  userId: string,
  env: Record<string, string | undefined>
): Promise<BillingAccess> {
  // Internal bypass check (unchanged)
  if (env.ENABLE_INTERNAL_BILLING_BYPASS === 'true') {
    const bypassIds = (env.INTERNAL_BYPASS_USER_IDS || '').split(',').map(s => s.trim());
    if (bypassIds.includes(userId)) {
      return {
        hasPaidAccess: true,
        hasInternalBypass: true,
        billingStatus: 'active',
        accessReason: 'internal_bypass',
        effectivePlan: 'pro',
      };
    }
  }

  // Check if user has any successful build payment
  const payment = await db.prepare(
    'SELECT id FROM build_payments WHERE user_id = ? AND status = ? LIMIT 1'
  ).bind(userId, 'succeeded').first();

  if (payment) {
    return {
      hasPaidAccess: true,
      hasInternalBypass: false,
      billingStatus: 'active',
      accessReason: 'build_payment',
      effectivePlan: 'pay_per_build',
    };
  }

  return {
    hasPaidAccess: false,
    hasInternalBypass: false,
    billingStatus: 'none',
    accessReason: 'no_payments',
    effectivePlan: 'free',
  };
}
```

**Step 3: Run tests**

Expected: PASS

**Step 4: Commit**

```bash
git add features/payments/backend/subscription-service.ts features/payments/backend/subscription-service.test.mjs
git commit -m "refactor: simplify getBillingAccess to per-build payment model"
```

---

### Task 6: Remove Subscription Infrastructure

**Why:** With per-build pricing, the subscription checkout flow and subscription webhook handler are dead code. They create confusion and could accidentally charge users for subscriptions they don't need.

**Files:**
- Modify: `backend/src/index.ts` (remove subscription routes and imports)
- Modify: `features/payments/backend/subscription-service.ts` (remove `createCheckoutSession`, `handleSubscriptionWebhook`)
- Modify: `frontend/src/lib/api.ts` (remove `createCheckoutSession`)
- Modify: `backend/wrangler.toml` (remove `STRIPE_PRICE_PRO`, `STRIPE_PRICE_TEAM`)

**Step 1: Remove backend subscription routes**

In `backend/src/index.ts`:
- Remove the `POST /api/billing/checkout` route (line ~840-850) that calls `createCheckoutSession`
- Remove the subscription webhook handling (lines 1804-1816) that calls `handleSubscriptionWebhook`
- Remove imports: `createCheckoutSession`, `handleSubscriptionWebhook` from line 38-42
- Keep: `createBillingPortalSession`, `getBillingAccess` (still needed)

**Step 2: Remove frontend subscription API**

In `frontend/src/lib/api.ts`:
- Remove `createCheckoutSession()` function (line ~1231)

In `frontend/src/app/billing/page.tsx`:
- Remove `createCheckoutSession` import (already done in Task 3)

**Step 3: Clean up subscription-service.ts**

In `features/payments/backend/subscription-service.ts`:
- Remove `createCheckoutSession()` function
- Remove `handleSubscriptionWebhook()` function
- Remove `PLANS` constant (no longer needed for tiers)
- Keep `createBillingPortalSession()` (users still need to manage payment methods)
- Keep `getBillingAccess()` (simplified in Task 5)

**Step 4: Remove dead env vars from wrangler.toml**

Remove `STRIPE_PRICE_PRO` and `STRIPE_PRICE_TEAM` from `backend/wrangler.toml` — these were for subscription plans that no longer exist.

**Step 5: Commit**

```bash
git add backend/src/index.ts features/payments/backend/subscription-service.ts frontend/src/lib/api.ts frontend/src/app/billing/page.tsx backend/wrangler.toml
git commit -m "refactor: remove subscription infrastructure — per-build only"
```

---

### Task 7: Wire Add-On Checkout End-to-End

**Why:** The add-on system is half-built: backend endpoint exists at `POST /api/billing/addon-checkout`, frontend API client `createAddonCheckout()` exists, but there's no UI and all Stripe price IDs are empty. This task wires everything together.

**Files:**
- Modify: `backend/wrangler.toml` (placeholder price IDs — real ones need Stripe setup)
- Create: `frontend/src/components/builder/AddOnCard.tsx`
- Modify: `frontend/src/components/builder/PostBuildCallout.tsx` (or wherever post-build upsell goes)
- Modify: `backend/src/stripe-service.ts:46-52` (fix: add-ons should be `payment` mode, not `subscription`)

**Step 1: Fix add-on checkout mode**

In `backend/src/stripe-service.ts:46-52`, change `mode: 'subscription'` to `mode: 'payment'`:

```typescript
async createAddonCheckoutSession(opts: AddonCheckoutOptions) {
  return stripe.checkout.sessions.create({
    mode: 'payment',  // Was 'subscription' — add-ons are one-time purchases
    line_items: [{ price: opts.priceId, quantity: 1 }],
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
    metadata: opts.metadata,
  });
},
```

**Step 2: Create AddOnCard component**

Create `frontend/src/components/builder/AddOnCard.tsx`:

```tsx
'use client';

import { useState } from 'react';
import { createAddonCheckout } from '@/lib/api';

interface AddOn {
  id: string;
  label: string;
  description: string;
  priceCents: number;
}

const AVAILABLE_ADDONS: AddOn[] = [
  { id: 'custom-domain', label: 'Custom Domain', description: 'Use your own domain instead of *.agentbox.app', priceCents: 1900 },
  { id: 'real-database', label: 'Persistent Database', description: 'Cloud database that survives redeployments', priceCents: 2900 },
  { id: 'payments', label: 'Stripe Payments', description: 'Accept payments in your app (Stripe fees apply)', priceCents: 4900 },
];

export default function AddOnCards({ taskId }: { taskId: string }) {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handlePurchase = async (addonId: string) => {
    setLoading(addonId);
    setError(null);
    try {
      const { checkoutUrl } = await createAddonCheckout(taskId, addonId);
      window.location.href = checkoutUrl;
    } catch (err) {
      setError('Failed to start checkout. Try again.');
      console.error('[addon] checkout_error', { addonId, taskId, error: err });
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-2">
      <h3 className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
        Add-Ons
      </h3>
      {error && (
        <p className="text-xs text-red-400">{error}</p>
      )}
      <div className="grid grid-cols-1 gap-2">
        {AVAILABLE_ADDONS.map((addon) => (
          <div
            key={addon.id}
            className="flex items-center justify-between border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          >
            <div>
              <span className="text-sm text-[var(--text-primary)]">{addon.label}</span>
              <span className="block text-[10px] text-[var(--text-tertiary)]">{addon.description}</span>
            </div>
            <button
              onClick={() => handlePurchase(addon.id)}
              disabled={loading === addon.id}
              className="shrink-0 font-mono text-[10px] uppercase tracking-[0.1em] px-3 py-1.5 border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors disabled:opacity-50"
            >
              {loading === addon.id ? '...' : `$${(addon.priceCents / 100).toFixed(0)}`}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
```

**Step 3: Surface AddOnCards in post-build flow**

In `PostBuildCallout.tsx` (or wherever the post-build success state is shown), import and render `<AddOnCards taskId={taskId} />` below the deploy button.

**Step 4: Commit**

```bash
git add backend/src/stripe-service.ts frontend/src/components/builder/AddOnCard.tsx frontend/src/components/builder/PostBuildCallout.tsx
git commit -m "feat: wire add-on checkout end-to-end with post-build upsell UI"
```

---

### Task 8: Fix Plan-Gating to Work Without Subscriptions

**Why:** Several routes in `index.ts` (agent creation, custom domains) use `getBillingAccess()` and check `effectivePlan === 'free'` to gate features behind "Pro plan". With per-build pricing, there are no plans. These gates should check whether the user has paid for the specific build/task they're trying to add capabilities to.

**Files:**
- Modify: `backend/src/index.ts:196-220` (plan gates for agents, custom domains)

**Step 1: Review current gates**

Lines 196-207 (agent creation):
```typescript
const access = await getBillingAccess(env.DB as any, requestContext.userId, env);
if (!access.hasPaidAccess && access.effectivePlan === 'free') {
  return json(request, env, { error: 'upgrade_required', ... }, 403);
}
```

Lines 210-220 (custom domain):
Same pattern.

**Step 2: Simplify to per-build check**

These features should be available to anyone who has paid for a build. The simplified `getBillingAccess()` from Task 5 already returns `hasPaidAccess: true` for users with any successful payment. So the gate logic stays the same, but the error message changes:

```typescript
if (!access.hasPaidAccess) {
  return json(request, env, {
    error: 'payment_required',
    message: 'Complete a paid build to unlock this feature.',
  }, 403);
}
```

Remove references to `effectivePlan`, `minPlan`, and plan names from error responses. The frontend already handles 403s gracefully.

**Step 3: Update frontend error copy**

Search for `upgrade_required` in frontend code and update the user-facing message to match: "Complete a paid build to unlock this feature" instead of "Requires Pro plan ($49/mo)".

**Step 4: Commit**

```bash
git add backend/src/index.ts
git commit -m "refactor: simplify plan gates to per-build payment check"
```

---

### Task 9: Update `/api/user/plan` Response for Per-Build Model

**Why:** The `GET /api/user/plan` endpoint (line ~155-172 in `index.ts`) returns plan info including an upsell message referencing "$49/mo for unlimited builds". This is wrong for per-build pricing.

**Files:**
- Modify: `backend/src/index.ts:155-172`

**Step 1: Update response**

Change the upsell message and response shape:

```typescript
return json(request, env, {
  plan: access.effectivePlan,
  hasPaidAccess: access.hasPaidAccess,
  hasInternalBypass: access.hasInternalBypass,
  billingModel: 'per_build',
  upsell: !access.hasPaidAccess
    ? 'Start your first build — pricing is per project based on complexity.'
    : null,
});
```

**Step 2: Commit**

```bash
git add backend/src/index.ts
git commit -m "fix: update /api/user/plan response for per-build billing model"
```

---

### Task 10: Add Build Cost Column to `/api/user/builds` Response

**Why:** The billing page builds table shows cost per build, but the backend query at line 177-189 does a LEFT JOIN on `build_payments` which may return NULL for `amount_cents`. The response should always include `costCents` (default 0) and `estimatedTokens` so the billing page can show both.

**Files:**
- Modify: `backend/src/index.ts:177-192` (add `estimated_tokens` to query if stored)
- Modify: `frontend/src/lib/api.ts` (update `UserBuild` type if needed)

**Step 1: Update the query**

Add `estimated_tokens` if available in the tasks table (check if it's stored — it may only be in the orchestrator state). If not stored, skip this and just ensure `amount_cents` defaults to 0:

```typescript
const rows = await env.DB.prepare(
  `SELECT t.id as taskId, t.title as projectName, t.status, t.created_at as date,
          COALESCE(bp.amount_cents, 0) as costCents,
          COALESCE(bp.status, 'unpaid') as paymentStatus
   FROM tasks t
   LEFT JOIN build_payments bp ON bp.task_id = t.id
   WHERE t.user_id = ?
   ORDER BY t.created_at DESC
   LIMIT 50`
).bind(requestContext.userId).all();
```

**Step 2: Commit**

```bash
git add backend/src/index.ts
git commit -m "fix: ensure build cost defaults to 0 in billing API response"
```

---

### Task 11: End-to-End Smoke Test — Price Flows from Tokens to Stripe

**Why:** The most critical thing is that the price the user sees matches what Stripe charges. This test validates the full path: token estimate → price calculation → payment intent amount.

**Files:**
- Create: `backend/tests/billing-e2e.test.mjs`

**Step 1: Write the test**

```javascript
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

describe('billing e2e: token estimate → price → payment', () => {
  test('60K token build produces $72 price and correct payment intent amount', async () => {
    const { calculateBuildFee, PRICE_PER_TOKEN_CENTS } = await import('../src/config/integration-pricing.ts');

    const estimatedTokens = 60000;
    const priceCents = calculateBuildFee({ estimatedTokens });

    // Verify the math
    assert.equal(PRICE_PER_TOKEN_CENTS, 0.12);
    assert.equal(priceCents, 7200); // $72.00

    // This is the amount that would be passed to createPaymentIntent
    assert.ok(priceCents >= 100, 'Price meets Stripe minimum ($1)');
    assert.equal(priceCents % 100, 0, 'Price is rounded to whole dollars');
  });

  test('very small build (1K tokens) hits minimum $1', async () => {
    const { calculateBuildFee } = await import('../src/config/integration-pricing.ts');
    const priceCents = calculateBuildFee({ estimatedTokens: 1000 });
    assert.equal(priceCents, 100); // $1.00 minimum
  });

  test('large build (600K tokens) produces $720', async () => {
    const { calculateBuildFee } = await import('../src/config/integration-pricing.ts');
    const priceCents = calculateBuildFee({ estimatedTokens: 600000 });
    assert.equal(priceCents, 72000); // $720.00
  });
});
```

**Step 2: Run tests**

Run: `node --test backend/tests/billing-e2e.test.mjs`
Expected: PASS

**Step 3: Commit**

```bash
git add backend/tests/billing-e2e.test.mjs
git commit -m "test: add e2e billing flow test — tokens to price to payment"
```

---

### Task 12: Update Billing Page Copy and Remove Dead References

**Why:** Final cleanup pass. Remove any remaining references to subscription plans, wrong prices, or "upgrade" language throughout the codebase.

**Files:**
- Modify: `frontend/src/app/billing/page.tsx` (final copy review)
- Modify: `backend/src/index.ts` (remove `$49/mo` string at line 170, line 204, line 219)

**Step 1: Grep for stale copy**

Search the entire codebase for:
- `\$49/mo` — old Pro price reference
- `\$99` — wrong Pro price
- `\$299` — wrong Team price
- `\$149` — old Team price
- `Upgrade to Pro`
- `upgrade_required`
- `subscription`
- `PLANS` (in billing context)

Fix every hit. Key known locations:
- `index.ts:170`: `'Upgrade to Pro — $49/mo for unlimited builds...'` → Remove or change to per-build messaging
- `index.ts:204`: `'Creating agents requires Pro plan ($49/mo)'` → `'Complete a paid build to unlock agents'`
- `index.ts:219`: `'Custom domains require Pro plan ($49/mo)'` → `'Complete a paid build to unlock custom domains'`

**Step 2: Update billing page subheader**

Already says "Pay per build. No subscriptions." — keep this. Remove the "Active subscription" badge (lines 359-368) since there are no subscriptions.

**Step 3: Commit**

```bash
git add -u
git commit -m "chore: remove all stale subscription and pricing references"
```

---

## Execution Order & Dependencies

```
Task 1 (core pricing) ──→ Task 2 (show breakdown) ──→ Task 3 (billing page)
                      └──→ Task 5 (getBillingAccess)──→ Task 6 (remove subs) ──→ Task 8 (plan gates) ──→ Task 9 (plan API)
                                                                              └──→ Task 10 (builds API)
Task 7 (add-ons) can run independently
Task 4 (portal button) can run independently after Task 3
Task 11 (e2e test) depends on Task 1
Task 12 (cleanup) runs last
```

**Parallelizable groups:**
- Group A: Tasks 1, 7 (independent)
- Group B: Tasks 2, 5 (after Task 1)
- Group C: Tasks 3, 4, 6 (after Task 5)
- Group D: Tasks 8, 9, 10, 11 (after Group C)
- Group E: Task 12 (last)

---

## Post-Implementation: Stripe Setup Required

Before Tasks 7 (add-ons) can work in production, someone needs to create these products/prices in the Stripe dashboard:

| Add-On | Suggested Price | Stripe Product |
|--------|----------------|----------------|
| Custom Domain | $19 one-time | `prod_custom_domain` |
| Persistent Database | $29 one-time | `prod_real_database` |
| Stripe Payments Integration | $49 one-time | `prod_payments` |

Then set the price IDs in wrangler secrets:
```bash
echo 'price_xxx' | wrangler secret put STRIPE_PRICE_CUSTOM_DOMAIN
echo 'price_yyy' | wrangler secret put STRIPE_PRICE_REAL_DATABASE
echo 'price_zzz' | wrangler secret put STRIPE_PRICE_PAYMENTS
```
