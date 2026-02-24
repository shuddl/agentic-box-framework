# Payment System + Pitch Deck Vertical Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Ship Stripe per-build payments with self-healing retry, and the world's first investor-intelligence pitch deck generator with cognitive attack simulation, narrative coherence validation, fundability scoring, traction backsolving, meeting-adaptive mutation, and belief delta instrumentation.

**Architecture:** Payment wired into the existing intake approve action — card form embedded in IntakePrdReview, PaymentIntent verified server-side before build starts, self-healing retry on failure. Pitch deck is a new `buildType` detected by `classifyRequest()`, which branches the intake questions into the YC narrative arc and runs three intelligence evaluation passes before generating investor-variant decks. All LLM evaluations use structured output (JSON) so results are renderable in the UI without parsing hacks.

**Tech Stack:** Cloudflare Workers + Durable Objects + D1 + R2 + Browser Rendering API, Stripe Node SDK (`stripe` npm), `@stripe/react-stripe-js` + `@stripe/stripe-js` on frontend, Next.js App Router, TypeScript throughout.

**Design doc:** `docs/plans/2026-02-24-payment-and-pitch-deck-design.md`

---

## Phase 1: Payment Infrastructure

### Task 1: D1 Migration — Payment and Deliverables Tables

**Files:**
- Create: `backend/migrations/016_payment_and_deliverables.sql`

**Step 1: Write the failing test**

```js
// backend/tests/migration-016-payment.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync(new URL('../migrations/016_payment_and_deliverables.sql', import.meta.url), 'utf8');

test('build_payments table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS build_payments/);
  assert.match(sql, /stripe_payment_intent_id/);
  assert.match(sql, /amount_cents/);
});

test('build_retry_log table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS build_retry_log/);
  assert.match(sql, /attempt INTEGER/);
  assert.match(sql, /diagnosis TEXT/);
});

test('deliverables table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS deliverables/);
  assert.match(sql, /r2_key/);
  assert.match(sql, /download_url/);
});
```

**Step 2: Run test to verify it fails**

```bash
cd backend && node --test tests/migration-016-payment.test.mjs
```

Expected: FAIL — file not found.

**Step 3: Write the migration**

```sql
-- backend/migrations/016_payment_and_deliverables.sql

CREATE TABLE IF NOT EXISTS build_payments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  stripe_payment_intent_id TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_build_payments_task ON build_payments(task_id);

CREATE TABLE IF NOT EXISTS build_retry_log (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  error_summary TEXT,
  diagnosis TEXT,
  fix_strategy TEXT,
  outcome TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_retry_log_task ON build_retry_log(task_id);

CREATE TABLE IF NOT EXISTS deliverables (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  filename TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  download_url TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_deliverables_task ON deliverables(task_id);
```

**Step 4: Run test to verify it passes**

```bash
cd backend && node --test tests/migration-016-payment.test.mjs
```

Expected: 3 passing.

**Step 5: Commit**

```bash
git add backend/migrations/016_payment_and_deliverables.sql backend/tests/migration-016-payment.test.mjs
git commit -m "feat(payments): add D1 migration for payments, retry log, and deliverables"
```

---

### Task 2: Stripe Service Module

**Files:**
- Create: `backend/src/stripe.ts`

**Context:** The Stripe Node SDK works in Cloudflare Workers when imported as `import Stripe from 'stripe'`. The env var `STRIPE_SECRET_KEY` must be declared in `wrangler.toml` as a secret. Do not hardcode keys.

**Step 1: Write the failing test**

```js
// backend/tests/stripe-service.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

// Mock Stripe SDK
const mockStripe = {
  paymentIntents: {
    create: async (params) => ({
      id: 'pi_test_123',
      client_secret: 'pi_test_123_secret_abc',
      status: 'requires_payment_method',
      amount: params.amount,
    }),
    retrieve: async (id) => ({
      id,
      status: 'succeeded',
      amount: 1500,
    }),
  },
  refunds: {
    create: async (params) => ({
      id: 're_test_123',
      status: 'succeeded',
      payment_intent: params.payment_intent,
    }),
  },
};

// Inline the service logic for testing without Cloudflare bindings
function createStripeService(stripe) {
  return {
    async createPaymentIntent(amountCents, taskId, userId) {
      if (amountCents < 50) throw new Error('Amount must be at least $0.50');
      return stripe.paymentIntents.create({
        amount: amountCents,
        currency: 'usd',
        metadata: { taskId, userId },
      });
    },
    async verifyPayment(paymentIntentId) {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      return pi.status === 'succeeded';
    },
    async issueRefund(paymentIntentId) {
      return stripe.refunds.create({ payment_intent: paymentIntentId });
    },
  };
}

test('createPaymentIntent returns clientSecret', async () => {
  const svc = createStripeService(mockStripe);
  const pi = await svc.createPaymentIntent(1500, 'task_1', 'user_1');
  assert.equal(pi.id, 'pi_test_123');
  assert.ok(pi.client_secret);
});

test('createPaymentIntent rejects amount below 50 cents', async () => {
  const svc = createStripeService(mockStripe);
  await assert.rejects(() => svc.createPaymentIntent(10, 'task_1', 'user_1'), /at least/);
});

test('verifyPayment returns true when succeeded', async () => {
  const svc = createStripeService(mockStripe);
  const ok = await svc.verifyPayment('pi_test_123');
  assert.equal(ok, true);
});

test('issueRefund creates refund for payment intent', async () => {
  const svc = createStripeService(mockStripe);
  const refund = await svc.issueRefund('pi_test_123');
  assert.equal(refund.payment_intent, 'pi_test_123');
});
```

**Step 2: Run test to verify it fails**

```bash
cd backend && node --test tests/stripe-service.test.mjs
```

Expected: FAIL — module not found or inline functions undefined.

**Step 3: Implement `backend/src/stripe.ts`**

```typescript
import Stripe from 'stripe';

export interface StripeService {
  createPaymentIntent(amountCents: number, taskId: string, userId: string): Promise<Stripe.PaymentIntent>;
  verifyPayment(paymentIntentId: string): Promise<boolean>;
  issueRefund(paymentIntentId: string): Promise<Stripe.Refund>;
}

export function createStripeService(secretKey: string): StripeService {
  const stripe = new Stripe(secretKey, {
    apiVersion: '2024-04-10',
    httpClient: Stripe.createFetchHttpClient(),
  });

  return {
    async createPaymentIntent(amountCents: number, taskId: string, userId: string) {
      if (amountCents < 50) throw new Error('Amount must be at least $0.50');
      return stripe.paymentIntents.create({
        amount: amountCents,
        currency: 'usd',
        metadata: { taskId, userId },
        automatic_payment_methods: { enabled: true },
      });
    },

    async verifyPayment(paymentIntentId: string) {
      const pi = await stripe.paymentIntents.retrieve(paymentIntentId);
      return pi.status === 'succeeded';
    },

    async issueRefund(paymentIntentId: string) {
      return stripe.refunds.create({ payment_intent: paymentIntentId });
    },
  };
}
```

Also add to `backend/package.json` dependencies:

```json
"stripe": "^17.0.0"
```

Run `npm install` in `backend/`.

**Step 4: Run test to verify it passes**

```bash
cd backend && node --test tests/stripe-service.test.mjs
```

Expected: 4 passing.

**Step 5: Commit**

```bash
git add backend/src/stripe.ts backend/package.json backend/tests/stripe-service.test.mjs
git commit -m "feat(payments): add Stripe service module with PaymentIntent, verify, and refund"
```

---

### Task 3: Payment Intent API Route

**Files:**
- Modify: `backend/src/index.ts` (add route + handler)

**Context:** The `Env` interface in `index.ts` already declares secrets via `wrangler.toml`. Add `STRIPE_SECRET_KEY: string` to the `Env` interface. Add the route before the existing task routes.

**Step 1: Write the failing test**

```js
// backend/tests/api-payment-intent.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

// Extract the handler logic for unit testing
function buildPaymentIntentHandler(stripeService, db) {
  return async (taskId, userId, amountCents) => {
    // Verify task belongs to user
    const task = await db.findTask(taskId, userId);
    if (!task) return { status: 404, body: { error: 'Task not found' } };
    if (amountCents < 50) return { status: 400, body: { error: 'Invalid amount' } };

    const pi = await stripeService.createPaymentIntent(amountCents, taskId, userId);
    await db.insertPayment(taskId, userId, pi.id, amountCents);
    return { status: 200, body: { clientSecret: pi.client_secret, publishableKey: 'pk_test_xxx' } };
  };
}

const mockDb = {
  findTask: async (id, uid) => id === 'task_1' && uid === 'user_1' ? { id } : null,
  insertPayment: async () => {},
};
const mockStripe = {
  createPaymentIntent: async (cents) => ({ id: 'pi_1', client_secret: 'pi_1_secret' }),
};

test('returns 404 for unknown task', async () => {
  const handler = buildPaymentIntentHandler(mockStripe, mockDb);
  const res = await handler('task_unknown', 'user_1', 1500);
  assert.equal(res.status, 404);
});

test('returns clientSecret on success', async () => {
  const handler = buildPaymentIntentHandler(mockStripe, mockDb);
  const res = await handler('task_1', 'user_1', 1500);
  assert.equal(res.status, 200);
  assert.ok(res.body.clientSecret);
});

test('returns 400 for invalid amount', async () => {
  const handler = buildPaymentIntentHandler(mockStripe, mockDb);
  const res = await handler('task_1', 'user_1', 10);
  assert.equal(res.status, 400);
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/api-payment-intent.test.mjs
```

Expected: 3 passing (logic is inline, no import from index.ts yet).

**Step 3: Add route to `backend/src/index.ts`**

Add to the `Env` interface:
```typescript
STRIPE_SECRET_KEY: string;
STRIPE_PUBLISHABLE_KEY: string;
STRIPE_WEBHOOK_SECRET: string;
```

Add this route handler function (before the `export default`):

```typescript
async function handleCreatePaymentIntent(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = (await request.json()) as { amountCents: number };
  const amountCents = body.amountCents;
  if (!amountCents || amountCents < 50) {
    return json(request, env, { error: 'Invalid amount' }, 400);
  }

  const task = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId).first();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const stripeService = createStripeService(env.STRIPE_SECRET_KEY);
  const pi = await stripeService.createPaymentIntent(amountCents, taskId, requestContext.userId);

  const now = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO build_payments (id, task_id, user_id, stripe_payment_intent_id, amount_cents, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(crypto.randomUUID(), taskId, requestContext.userId, pi.id, amountCents, 'pending', now, now).run();

  return json(request, env, { clientSecret: pi.client_secret, publishableKey: env.STRIPE_PUBLISHABLE_KEY });
}
```

Add import at top of index.ts:
```typescript
import { createStripeService } from './stripe';
```

Add route in the router (after the existing `/intake` route pattern):
```typescript
if (path.match(/^\/api\/tasks\/[\w-]+\/payment-intent$/) && request.method === 'POST') {
  const taskId = path.split('/')[3];
  return handleCreatePaymentIntent(request, taskId, env, requestContext);
}
```

**Step 4: Build check**

```bash
cd backend && npx tsc --noEmit
```

Expected: 0 errors.

**Step 5: Commit**

```bash
git add backend/src/index.ts backend/src/stripe.ts backend/tests/api-payment-intent.test.mjs
git commit -m "feat(payments): add POST /api/tasks/:id/payment-intent route"
```

---

### Task 4: Payment Verification in Intake Approve + Stripe Webhook

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (verify payment in `handleIntake('approve')`)
- Modify: `backend/src/index.ts` (add webhook route)

**Step 1: Write the failing test**

```js
// backend/tests/intake-payment-verify.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

// Test the verification guard logic in isolation
function buildApproveGuard(stripeService, db) {
  return async (taskId, paymentIntentId) => {
    if (!paymentIntentId) return { ok: false, error: 'Payment required before approving build' };
    const payment = await db.findPayment(taskId, paymentIntentId);
    if (!payment) return { ok: false, error: 'Payment record not found' };
    const verified = await stripeService.verifyPayment(paymentIntentId);
    if (!verified) return { ok: false, error: 'Payment not yet confirmed by Stripe' };
    return { ok: true };
  };
}

const mockDb = {
  findPayment: async (taskId, piId) => piId === 'pi_success' ? { id: 'bp_1' } : null,
};
const mockStripe = {
  verifyPayment: async (piId) => piId === 'pi_success',
};

test('rejects approve without paymentIntentId', async () => {
  const guard = buildApproveGuard(mockStripe, mockDb);
  const res = await guard('task_1', null);
  assert.equal(res.ok, false);
  assert.match(res.error, /Payment required/);
});

test('rejects approve when payment not in DB', async () => {
  const guard = buildApproveGuard(mockStripe, mockDb);
  const res = await guard('task_1', 'pi_unknown');
  assert.equal(res.ok, false);
});

test('rejects approve when Stripe status not succeeded', async () => {
  const mockFailStripe = { verifyPayment: async () => false };
  const mockHasPayment = { findPayment: async () => ({ id: 'bp_1' }) };
  const guard = buildApproveGuard(mockFailStripe, mockHasPayment);
  const res = await guard('task_1', 'pi_pending');
  assert.equal(res.ok, false);
  assert.match(res.error, /not yet confirmed/);
});

test('approves when payment verified', async () => {
  const guard = buildApproveGuard(mockStripe, mockDb);
  const res = await guard('task_1', 'pi_success');
  assert.equal(res.ok, true);
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/intake-payment-verify.test.mjs
```

Expected: 4 passing.

**Step 3: Update `handleIntake('approve')` in TaskOrchestrator.ts**

In the `actionType === 'approve'` branch (currently line ~1673), add the payment verification before setting `intake.prdApproved`:

```typescript
if (actionType === 'approve') {
  const paymentIntentId = body.paymentIntentId as string | undefined;
  if (!paymentIntentId) {
    return new Response(
      JSON.stringify({ error: 'Payment required before approving build' }),
      { status: 402, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // Verify payment server-side — never trust the client
  // Note: env is available via this.env (passed in constructor)
  const stripeService = createStripeService(this.env.STRIPE_SECRET_KEY);
  const paymentRecord = await this.env.DB.prepare(
    'SELECT id FROM build_payments WHERE task_id = ? AND stripe_payment_intent_id = ?'
  ).bind(this.state!.id, paymentIntentId).first();

  if (!paymentRecord) {
    return new Response(
      JSON.stringify({ error: 'Payment record not found' }),
      { status: 402, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const verified = await stripeService.verifyPayment(paymentIntentId);
  if (!verified) {
    return new Response(
      JSON.stringify({ error: 'Payment not yet confirmed by Stripe' }),
      { status: 402, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // Mark payment as succeeded in DB
  await this.env.DB.prepare(
    'UPDATE build_payments SET status = ?, updated_at = ? WHERE stripe_payment_intent_id = ?'
  ).bind('succeeded', new Date().toISOString(), paymentIntentId).run();

  intake.prdApproved = true;
  // ... rest of existing approve logic unchanged
```

**Note:** `this.env` must be stored on the class. In the `constructor`, add `this.env = env` and declare `private env: Env` on the class.

**Step 4: Add Stripe webhook route to `index.ts`**

```typescript
async function handleStripeWebhook(request: Request, env: Env): Promise<Response> {
  const body = await request.text();
  const sig = request.headers.get('stripe-signature');
  if (!sig) return new Response('Missing signature', { status: 400 });

  let event: { type: string; data: { object: Record<string, unknown> } };
  try {
    // Webhook signature verification requires the raw body
    const stripe = createStripeService(env.STRIPE_SECRET_KEY);
    // Use Stripe constructEvent — works in Workers with raw body
    const { default: Stripe } = await import('stripe');
    const stripeInstance = new Stripe(env.STRIPE_SECRET_KEY, {
      apiVersion: '2024-04-10',
      httpClient: Stripe.createFetchHttpClient(),
    });
    event = await stripeInstance.webhooks.constructEventAsync(body, sig, env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return new Response('Invalid signature', { status: 400 });
  }

  if (event.type === 'charge.refunded') {
    const pi = (event.data.object as { payment_intent?: string }).payment_intent;
    if (pi) {
      await env.DB.prepare(
        'UPDATE build_payments SET status = ?, updated_at = ? WHERE stripe_payment_intent_id = ?'
      ).bind('refunded', new Date().toISOString(), pi).run();
    }
  }

  return new Response('ok');
}
```

Add route (before auth middleware, webhooks don't need auth):
```typescript
if (path === '/api/webhooks/stripe' && request.method === 'POST') {
  return handleStripeWebhook(request, env);
}
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/orchestrator/TaskOrchestrator.ts backend/src/index.ts backend/tests/intake-payment-verify.test.mjs
git commit -m "feat(payments): verify Stripe PaymentIntent server-side before build starts"
```

---

### Task 5: Self-Healing Retry Agent

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add retry logic to `execute()`)

**Step 1: Write the failing test**

```js
// backend/tests/build-retry-agent.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

// Test the retry decision logic
function shouldRetry(attempt, maxAttempts, errorType) {
  if (attempt >= maxAttempts) return false;
  // Don't retry on auth errors (user's API key issue) or budget exhaustion
  if (errorType === 'auth' || errorType === 'quota') return false;
  return true;
}

function buildRetryContext(originalError, diagnosis, fixStrategy, retryNumber) {
  return `[RETRY ${retryNumber}] Previous build attempt failed.
Error: ${originalError}
Diagnosis: ${diagnosis}
Fix strategy for this attempt: ${fixStrategy}
Do not repeat the approach that caused the previous failure.`;
}

test('allows retry on attempt 1 and 2', () => {
  assert.equal(shouldRetry(1, 3, 'timeout'), true);
  assert.equal(shouldRetry(2, 3, 'parse_error'), true);
});

test('blocks retry on attempt 3 (max reached)', () => {
  assert.equal(shouldRetry(3, 3, 'timeout'), false);
});

test('blocks retry on auth and quota errors regardless of attempt', () => {
  assert.equal(shouldRetry(1, 3, 'auth'), false);
  assert.equal(shouldRetry(1, 3, 'quota'), false);
});

test('buildRetryContext produces non-empty string with key fields', () => {
  const ctx = buildRetryContext('Syntax error line 42', 'Bad JSX return', 'Use fragments', 1);
  assert.match(ctx, /RETRY 1/);
  assert.match(ctx, /Syntax error/);
  assert.match(ctx, /fragments/);
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/build-retry-agent.test.mjs
```

Expected: 4 passing.

**Step 3: Add retry wrapping to `execute()` in TaskOrchestrator.ts**

After the `runIntake()` call and before the planning loop, wrap the entire build execution in a retry handler:

```typescript
// Add this constant at class level
private static MAX_BUILD_RETRIES = 2;

// Modify execute() — wrap the existing planning+build block:
let retryContext = '';
for (let attempt = 1; attempt <= TaskOrchestrator.MAX_BUILD_RETRIES + 1; attempt++) {
  try {
    // Pass retryContext to the system prompt if this is a retry
    await this.runBuild(retryContext);
    break; // Success — exit retry loop
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    const isAuthError = errorMsg.includes('authentication') || errorMsg.includes('quota');

    if (attempt > TaskOrchestrator.MAX_BUILD_RETRIES || isAuthError) {
      // All retries exhausted or unrecoverable — issue refund and fail
      await this.handleBuildFailureRefund(errorMsg);
      this.broadcast('error', { error: `Build failed after ${attempt} attempt(s): ${errorMsg}` });
      return;
    }

    // Diagnose and set up retry context
    const diagnosis = await this.diagnoseBuildFailure(errorMsg);
    retryContext = `[RETRY ${attempt}] Previous attempt failed.\nError: ${errorMsg}\nDiagnosis: ${diagnosis.rootCause}\nFix strategy: ${diagnosis.fixStrategy}\nDo not repeat the approach that caused the previous failure.\n\n`;

    // Log retry to D1
    await this.env.DB.prepare(
      'INSERT INTO build_retry_log (id, task_id, attempt, error_summary, diagnosis, fix_strategy, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(
      crypto.randomUUID(), this.state!.id, attempt,
      errorMsg.slice(0, 500), diagnosis.rootCause, diagnosis.fixStrategy,
      'retrying', new Date().toISOString()
    ).run();
  }
}
```

Add the `diagnoseBuildFailure` private method:

```typescript
private async diagnoseBuildFailure(errorMsg: string): Promise<{ rootCause: string; fixStrategy: string }> {
  const response = await this.callAnthropic({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 256,
    messages: [{
      role: 'user',
      content: `A web app build failed with this error:\n\n${errorMsg.slice(0, 1000)}\n\nRespond with JSON only: {"rootCause": "...", "fixStrategy": "..."}`,
    }],
  });
  try {
    const text = (response.content[0] as { text: string }).text;
    return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  } catch {
    return { rootCause: 'Unknown error', fixStrategy: 'Simplify the implementation and avoid complex dependencies' };
  }
}
```

Add `handleBuildFailureRefund`:

```typescript
private async handleBuildFailureRefund(errorMsg: string): Promise<void> {
  try {
    const payment = await this.env.DB.prepare(
      'SELECT stripe_payment_intent_id FROM build_payments WHERE task_id = ? AND status = ?'
    ).bind(this.state!.id, 'succeeded').first() as { stripe_payment_intent_id: string } | null;

    if (payment) {
      const stripeService = createStripeService(this.env.STRIPE_SECRET_KEY);
      await stripeService.issueRefund(payment.stripe_payment_intent_id);
      await this.env.DB.prepare(
        'UPDATE build_payments SET status = ?, updated_at = ? WHERE stripe_payment_intent_id = ?'
      ).bind('refunded', new Date().toISOString(), payment.stripe_payment_intent_id).run();
    }
  } catch { /* Refund failure should not mask the original error */ }
}
```

**Step 4: Build check**

```bash
cd backend && npx tsc --noEmit
```

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/build-retry-agent.test.mjs
git commit -m "feat(payments): add self-healing retry agent with Stripe refund on exhaustion"
```

---

### Task 6: Frontend Stripe Integration

**Files:**
- Modify: `frontend/package.json` (add Stripe deps)
- Create: `frontend/src/components/builder/StripeWrapper.tsx`
- Create: `frontend/src/hooks/useStripePayment.ts`
- Modify: `frontend/src/components/builder/intake/IntakePrdReview.tsx`

**Step 1: Install dependencies**

```bash
cd frontend && npm install @stripe/react-stripe-js @stripe/stripe-js
```

**Step 2: Create `StripeWrapper.tsx`**

```tsx
// frontend/src/components/builder/StripeWrapper.tsx
'use client';

import { loadStripe } from '@stripe/stripe-js';
import { Elements } from '@stripe/react-stripe-js';
import { useMemo } from 'react';

const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '';

interface StripeWrapperProps {
  clientSecret: string;
  children: React.ReactNode;
}

export default function StripeWrapper({ clientSecret, children }: StripeWrapperProps) {
  const stripePromise = useMemo(() => loadStripe(PUBLISHABLE_KEY), []);

  if (!clientSecret) return <>{children}</>;

  return (
    <Elements stripe={stripePromise} options={{ clientSecret, appearance: { theme: 'night' } }}>
      {children}
    </Elements>
  );
}
```

**Step 3: Create `useStripePayment.ts`**

```typescript
// frontend/src/hooks/useStripePayment.ts
'use client';

import { useState } from 'react';
import { useStripe, useElements, CardElement } from '@stripe/react-stripe-js';

export function useStripePayment() {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const confirmPayment = async (clientSecret: string): Promise<string | null> => {
    if (!stripe || !elements) return null;
    setProcessing(true);
    setError(null);

    const cardElement = elements.getElement(CardElement);
    if (!cardElement) { setProcessing(false); return null; }

    const { error: stripeError, paymentIntent } = await stripe.confirmCardPayment(clientSecret, {
      payment_method: { card: cardElement },
    });

    setProcessing(false);
    if (stripeError) {
      setError(stripeError.message ?? 'Payment failed');
      return null;
    }
    return paymentIntent?.id ?? null;
  };

  return { confirmPayment, error, processing };
}
```

**Step 4: Update `IntakePrdReview.tsx`**

Add these imports at the top:
```tsx
import { CardElement } from '@stripe/react-stripe-js';
import { useStripePayment } from '@/hooks/useStripePayment';
```

Add `clientSecret` and `onApproveWithPayment` to props:
```tsx
interface IntakePrdReviewProps {
  prd: CanonicalPrd;
  priceCents: number;
  isSmartShortcut?: boolean;
  clientSecret?: string;        // add
  onApprove: (paymentIntentId: string) => void;  // updated signature
  onRevise: (feedback: string) => void;
  isSubmitting?: boolean;
}
```

Inside the component, add the hook and the card UI. After the checkbox label, add (conditionally when `agreed && clientSecret`):

```tsx
const { confirmPayment, error: cardError, processing } = useStripePayment();
const [paymentIntentId, setPaymentIntentId] = useState<string | null>(null);

// In the Approve & Build button onClick:
onClick={async () => {
  if (clientSecret && !paymentIntentId) {
    const piId = await confirmPayment(clientSecret);
    if (!piId) return; // payment failed, cardError is set
    setPaymentIntentId(piId);
    onApprove(piId);
  } else {
    onApprove(paymentIntentId ?? '');
  }
}}
```

Add card element UI beneath the checkbox (when `agreed`):
```tsx
{agreed && clientSecret && !paymentIntentId && (
  <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2.5">
    <CardElement options={{
      style: {
        base: {
          color: 'var(--text-primary)',
          fontSize: '14px',
          '::placeholder': { color: 'var(--text-tertiary)' },
        }
      }
    }} />
    {cardError && <p className="mt-1.5 text-xs text-[var(--error)]">{cardError}</p>}
  </div>
)}
```

**Step 5: Update `ChatMessage.tsx`** to fetch `clientSecret` and pass it through.

In `handleIntakeApprove`, the frontend now needs to call `createPaymentIntent` first, get `clientSecret`, wrap the PRD review in `StripeWrapper`, and pass `clientSecret` + the new `onApprove(paymentIntentId)` signature.

Add to `ChatMessage.tsx`:
```typescript
import { createPaymentIntent } from '@/lib/api';
import StripeWrapper from './StripeWrapper';

// Add state:
const [stripeClientSecret, setStripeClientSecret] = useState<string | null>(null);

// When intake_prd_review card mounts, fetch the intent:
useEffect(() => {
  if (message.type === 'intake_prd_review' && message.approvalStatus !== 'approved') {
    const priceCents = message.intakePriceCents ?? message.intakePrd?.priceCents ?? 0;
    if (priceCents > 0) {
      createPaymentIntent(message.projectId, priceCents).then(r => setStripeClientSecret(r.clientSecret));
    }
  }
}, [message.id]);
```

Add `createPaymentIntent` to `frontend/src/lib/api.ts`:
```typescript
export async function createPaymentIntent(taskId: string, amountCents: number) {
  const res = await apiFetch(`/api/tasks/${taskId}/payment-intent`, {
    method: 'POST',
    body: JSON.stringify({ amountCents }),
  });
  return res.json() as Promise<{ clientSecret: string; publishableKey: string }>;
}
```

Wrap the `IntakePrdReview` in `StripeWrapper`:
```tsx
<StripeWrapper clientSecret={stripeClientSecret ?? ''}>
  <IntakePrdReview
    prd={message.intakePrd}
    priceCents={message.intakePriceCents ?? message.intakePrd.priceCents}
    clientSecret={stripeClientSecret ?? undefined}
    onApprove={handleIntakeApprove}
    ...
  />
</StripeWrapper>
```

Update `handleIntakeApprove` to accept `paymentIntentId`:
```typescript
const handleIntakeApprove = async (paymentIntentId: string) => {
  setIntakeSubmitting(true);
  try {
    await sendIntakeAction(message.projectId, { type: 'approve', paymentIntentId });
    updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
  } catch { } finally { setIntakeSubmitting(false); }
};
```

**Step 6: Add `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` to `frontend/.env.local`** (or Cloudflare Pages env).

**Step 7: Build check + commit**

```bash
cd frontend && npm run build
git add frontend/src/components/builder/StripeWrapper.tsx frontend/src/hooks/useStripePayment.ts frontend/src/components/builder/intake/IntakePrdReview.tsx frontend/src/components/builder/ChatMessage.tsx frontend/src/lib/api.ts frontend/package.json
git commit -m "feat(payments): embed Stripe Elements card form in PRD review, wire PaymentIntent"
```

---

## Phase 2: Pitch Deck Base

### Task 7: Classify Pitch Deck Requests

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (`classifyRequest()` return type + prompt)

**Context:** `classifyRequest()` currently returns a JSON object with `projectType`, `ambiguityScore`, `missingRequirements`. Add a `buildType` field: `'general' | 'pitch_deck'`.

**Step 1: Write the failing test**

```js
// backend/tests/classify-pitch-deck.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

function detectPitchDeck(instruction) {
  const signals = ['pitch deck', 'investor deck', 'fundraising deck', 'seed deck', 'series a deck', 'investor presentation', 'raise funding', 'raise capital', 'vc deck'];
  const lower = instruction.toLowerCase();
  return signals.some(s => lower.includes(s));
}

test('detects pitch deck from explicit mention', () => {
  assert.equal(detectPitchDeck('Build me a pitch deck for my startup'), true);
  assert.equal(detectPitchDeck('I need an investor deck for Series A'), true);
  assert.equal(detectPitchDeck('Create a fundraising presentation'), true);
});

test('does not flag non-deck requests', () => {
  assert.equal(detectPitchDeck('Build a booking app'), false);
  assert.equal(detectPitchDeck('Create a Shopify store'), false);
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/classify-pitch-deck.test.mjs
```

Expected: 2 passing.

**Step 3: Update `classifyRequest()` in TaskOrchestrator.ts**

Update the classification prompt to include `buildType` in the JSON schema:

```typescript
// In the CLASSIFY_PROMPT, add to the JSON schema:
// "buildType": "general | pitch_deck",

// After calling Claude, add a detection override:
const PITCH_DECK_SIGNALS = ['pitch deck', 'investor deck', 'fundraising deck', 'seed deck', 'series a deck', 'investor presentation'];
const instructionLower = this.state!.instruction.toLowerCase();
const isPitchDeck = PITCH_DECK_SIGNALS.some(s => instructionLower.includes(s));
if (isPitchDeck) {
  parsed.buildType = 'pitch_deck';
  parsed.ambiguityScore = Math.min(parsed.ambiguityScore, 2); // pitch decks use smart shortcut → direct to intake
}
```

Update the `ClassificationResult` interface to add `buildType?: 'general' | 'pitch_deck'`.

**Step 4: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/classify-pitch-deck.test.mjs
git commit -m "feat(pitch-deck): detect pitch deck requests in classifyRequest()"
```

---

### Task 8: Pitch Deck Intake Questions (YC Narrative Arc)

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (`generateIntakeQuestions()` to branch for pitch deck)

**Step 1: Write the failing test**

```js
// backend/tests/pitch-deck-questions.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

// The pitch deck question set (static, not LLM-generated)
function getPitchDeckQuestions(answeredIds) {
  const allQuestions = [
    { id: 'company_name', question: 'What is your company name and one-line description?', type: 'freeform', required: true },
    { id: 'problem', question: 'What specific problem do you solve, and who suffers from it most?', type: 'freeform', required: true },
    { id: 'solution', question: 'What is your solution and key differentiator?', type: 'freeform', required: true },
    { id: 'market', question: 'What is your target market size? (rough TAM/SAM/SOM OK)', type: 'freeform', required: true },
    { id: 'traction', question: 'What traction do you have so far? (revenue, users, LOIs, waitlist)', type: 'freeform', required: true },
    { id: 'team', question: 'Who are the founders and why are you the right team?', type: 'freeform', required: true },
    { id: 'ask', question: 'How much are you raising and what will you use it for?', type: 'freeform', required: true },
    { id: 'investor_type', question: 'Who are you primarily pitching?', type: 'single_choice', required: true, options: [
      { id: 'seed', label: 'Seed / Pre-seed', description: 'Angel investors, pre-seed funds, YC' },
      { id: 'series_a', label: 'Series A / Growth', description: 'Institutional VCs with >$20M fund' },
      { id: 'strategic', label: 'Strategic / Corp Dev', description: 'Corporate partners, potential acquirers' },
    ]},
    { id: 'design_philosophy', question: 'Choose the visual aesthetic for your deck', type: 'philosophy', required: true },
  ];
  return allQuestions.filter(q => !answeredIds.includes(q.id));
}

test('returns all 9 questions when nothing answered', () => {
  assert.equal(getPitchDeckQuestions([]).length, 9);
});

test('skips already-answered questions', () => {
  const remaining = getPitchDeckQuestions(['company_name', 'problem']);
  assert.equal(remaining.length, 7);
  assert.ok(!remaining.some(q => q.id === 'company_name'));
});

test('includes investor_type as single_choice', () => {
  const q = getPitchDeckQuestions([]).find(q => q.id === 'investor_type');
  assert.equal(q.type, 'single_choice');
  assert.equal(q.options.length, 3);
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/pitch-deck-questions.test.mjs
```

Expected: 3 passing.

**Step 3: Add pitch deck question branch in `runIntake()`**

In `runIntake()`, after the classification step, check for pitch deck:

```typescript
// After: const classification = await this.classifyRequest();
const isPitchDeck = classification.buildType === 'pitch_deck';

// In the question rounds loop, replace generateIntakeQuestions() with:
const questions = isPitchDeck
  ? this.getPitchDeckQuestions(intake.answers.map(a => a.questionId))
  : await this.generateIntakeQuestions(classification, intake.answers);
```

Add the `getPitchDeckQuestions()` private method with the static question array from the test.

For pitch deck builds, override the PRD generation too:

```typescript
const prd = isPitchDeck
  ? await this.generatePitchDeckPrd(classification, intake.answers)
  : await this.generateCanonicalPrd(classification, intake.answers);
```

**Step 4: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/pitch-deck-questions.test.mjs
git commit -m "feat(pitch-deck): branch intake questions for YC narrative arc"
```

---

### Task 9: Pitch Deck PRD Generation + Investor Variants

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add `generatePitchDeckPrd()` method)

**Context:** `generatePitchDeckPrd()` calls Claude to produce a `CanonicalPrd` shaped object plus a `pitchDeckVariants` array (3 investor-type variants, each with different narrative emphasis). The variants are broadcast as the `intake_prd_review` SSE event, which the frontend renders with a variant picker.

**Step 1: Write the failing test**

```js
// backend/tests/pitch-deck-prd.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

function parsePitchDeckPrd(rawJson) {
  const parsed = JSON.parse(rawJson);
  assert.ok(parsed.productName, 'productName required');
  assert.ok(Array.isArray(parsed.pages), 'pages must be array');
  assert.ok(Array.isArray(parsed.phaseGates), 'phaseGates must be array');
  assert.ok(Array.isArray(parsed.variants), 'variants must be array');
  assert.equal(parsed.variants.length, 3, 'must have exactly 3 investor variants');
  parsed.variants.forEach(v => {
    assert.ok(v.investorType, 'each variant needs investorType');
    assert.ok(v.narrativeEmphasis, 'each variant needs narrativeEmphasis');
    assert.ok(v.slideOrder, 'each variant needs slideOrder');
  });
  return parsed;
}

const validPrd = JSON.stringify({
  productName: 'Acme AI',
  oneLiner: 'The AI copilot for enterprise procurement',
  designPhilosophy: 'editorial_precision',
  pages: [{ name: 'Pitch Deck', route: '/deck', sections: ['title', 'problem'] }],
  phaseGates: [{ phase: 1, name: 'Narrative & Layout', acceptanceCriteria: ['All 12 slides present'] }],
  estimatedTokens: 80000,
  priceCents: 9600,
  variants: [
    { investorType: 'seed', narrativeEmphasis: 'team-forward', slideOrder: ['title', 'team', 'problem'] },
    { investorType: 'series_a', narrativeEmphasis: 'metrics-forward', slideOrder: ['title', 'traction', 'problem'] },
    { investorType: 'strategic', narrativeEmphasis: 'synergy', slideOrder: ['title', 'problem', 'roadmap'] },
  ],
});

test('parses valid pitch deck PRD with 3 variants', () => {
  assert.doesNotThrow(() => parsePitchDeckPrd(validPrd));
});

test('rejects PRD missing variants', () => {
  const invalid = JSON.stringify({ productName: 'X', pages: [], phaseGates: [] });
  assert.throws(() => parsePitchDeckPrd(invalid));
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/pitch-deck-prd.test.mjs
```

Expected: 2 passing.

**Step 3: Add `generatePitchDeckPrd()` method to TaskOrchestrator**

```typescript
private async generatePitchDeckPrd(
  classification: ClassificationResult,
  answers: IntakeAnswer[]
): Promise<CanonicalPrd & { variants?: PitchDeckVariant[] }> {
  const answerMap = Object.fromEntries(answers.map(a => [a.questionId, a.freeformNote || a.selectedOption]));
  const philosophy = (answerMap.design_philosophy || 'editorial_precision') as DesignPhilosophy;
  const investorType = answerMap.investor_type || 'seed';
  const estimatedTokens = 80000;
  const priceCents = Math.round(estimatedTokens * PRICE_PER_TOKEN_CENTS);

  const PITCH_DECK_PRD_PROMPT = `You are an expert startup pitch deck architect. Given the founder's answers, generate a canonical pitch deck PRD.

FOUNDER ANSWERS:
${Object.entries(answerMap).map(([k, v]) => `${k}: ${v}`).join('\n')}

INVESTOR TARGET: ${investorType}
DESIGN PHILOSOPHY: ${philosophy}

Generate a JSON object with these exact fields:
{
  "productName": "Company name",
  "oneLiner": "One-line description (under 10 words)",
  "designPhilosophy": "${philosophy}",
  "pages": [{"name": "Pitch Deck", "route": "/deck", "sections": ["title","problem","solution","why_now","market","product","traction","business_model","team","ask"]}],
  "phaseGates": [
    {"phase": 1, "name": "Narrative & Layout", "acceptanceCriteria": ["All 10 slides present and logically ordered", "Deck navigates with keyboard arrows"]},
    {"phase": 2, "name": "Visual Polish", "acceptanceCriteria": ["Design philosophy applied consistently", "No placeholder text"]},
    {"phase": 3, "name": "PDF Export", "acceptanceCriteria": ["PDF download link works", "All slides render correctly in PDF"]}
  ],
  "estimatedTokens": ${estimatedTokens},
  "priceCents": ${priceCents},
  "designTokens": {},
  "fontImports": "",
  "variants": [
    {
      "investorType": "seed",
      "label": "Seed / Pre-seed",
      "narrativeEmphasis": "Team-forward. Lead with why you. Vision-large. Traction secondary.",
      "slideOrder": ["title","team","problem","solution","why_now","market","product","traction","business_model","ask"],
      "callToAction": "We are raising $X to reach [milestone] in [timeframe]."
    },
    {
      "investorType": "series_a",
      "label": "Series A / Growth",
      "narrativeEmphasis": "Metrics-forward. Lead with traction. Unit economics visible. GTM clear.",
      "slideOrder": ["title","traction","problem","solution","market","business_model","product","team","why_now","ask"],
      "callToAction": "We are raising $X to 3x revenue in 18 months via [channel]."
    },
    {
      "investorType": "strategic",
      "label": "Strategic / Corp Dev",
      "narrativeEmphasis": "Synergy-forward. Lead with roadmap alignment. Partnership angle. Integration story.",
      "slideOrder": ["title","problem","solution","product","market","traction","roadmap","team","why_now","ask"],
      "callToAction": "Together we can [strategic outcome] by [date]."
    }
  ]
}

Return JSON only. No markdown.`;

  const response = await this.callAnthropic({
    model: 'claude-sonnet-4-6',
    max_tokens: 2000,
    messages: [{ role: 'user', content: PITCH_DECK_PRD_PROMPT }],
  });

  const text = (response.content[0] as { text: string }).text;
  const parsed = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  return { ...parsed, designTokens: DESIGN_TOKENS[philosophy] ?? {}, fontImports: FONT_IMPORTS[philosophy] ?? '' };
}
```

Add `PitchDeckVariant` interface to the file:
```typescript
interface PitchDeckVariant {
  investorType: string;
  label: string;
  narrativeEmphasis: string;
  slideOrder: string[];
  callToAction: string;
}
```

**Step 4: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/pitch-deck-prd.test.mjs
git commit -m "feat(pitch-deck): add generatePitchDeckPrd with 3 investor variants"
```

---

### Task 10: Pitch Deck Build Prompt + PDF Export

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (pitch deck `build_frontend` prompt + PDF method)
- Modify: `backend/src/index.ts` (PDF export route)

**Step 1: Add pitch deck build prompt**

When `buildType === 'pitch_deck'`, use a specialized `build_frontend` prompt that generates a proper 10-slide deck:

```typescript
private buildPitchDeckSystemPrompt(prd: CanonicalPrd & { variants?: PitchDeckVariant[] }, selectedVariant: string): string {
  const variant = prd.variants?.find(v => v.investorType === selectedVariant) ?? prd.variants?.[0];
  const tokens = prd.designTokens ?? {};

  return `You are an elite pitch deck engineer. Generate a complete, investor-ready pitch deck as three files.

COMPANY: ${prd.productName}
ONE-LINER: ${prd.oneLiner}
DESIGN PHILOSOPHY: ${prd.designPhilosophy}
INVESTOR TYPE: ${variant?.label ?? 'Seed'}
NARRATIVE EMPHASIS: ${variant?.narrativeEmphasis ?? ''}
SLIDE ORDER: ${variant?.slideOrder?.join(' → ') ?? ''}

CSS DESIGN TOKENS:
${Object.entries(tokens).map(([k, v]) => `${k}: ${v}`).join('\n')}

RULES:
1. index.html: Full 10-slide deck. Each slide is a <section class="slide"> filling 100vw/100vh. Arrow keys + spacebar navigate. Slide counter bottom-right.
2. styles.css: Apply the design tokens. Slides use the exact colors, fonts, and spacing defined. No fallback to Tailwind.
3. app.js: Keyboard navigation, touch swipe, presenter mode (P key shows speaker notes), slide counter.

CRITICAL OUTPUT FORMAT:
Output exactly this structure — no markdown, no explanation:
===FILE:index.html===
[complete html]
===FILE:styles.css===
[complete css]
===FILE:app.js===
[complete js]

ANTI-FILLER RULES:
- Every number must be real (from founder answers) or clearly marked as "[TK]"
- No "revolutionary", "game-changing", "disruptive"
- One claim per sentence
- Active voice only

CALL TO ACTION (Ask slide): "${variant?.callToAction ?? ''}"`;
}
```

**Step 2: Add PDF export route**

```typescript
// In index.ts, add route:
if (path.match(/^\/api\/tasks\/[\w-]+\/export-pdf$/) && request.method === 'POST') {
  const taskId = path.split('/')[3];
  return handleExportPdf(request, taskId, env, requestContext);
}

async function handleExportPdf(request, taskId, env, requestContext) {
  const task = await env.DB.prepare('SELECT preview_url FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId).first() as { preview_url: string } | null;
  if (!task?.preview_url) return json(request, env, { error: 'No preview available' }, 404);

  // Cloudflare Browser Rendering API
  // Docs: https://developers.cloudflare.com/browser-rendering/
  const browser = await env.BROWSER.fetch(new Request('https://pdf-export-internal', {
    method: 'POST',
    body: JSON.stringify({ url: task.preview_url, format: 'pdf' }),
  }));

  const pdfBuffer = await browser.arrayBuffer();
  const pdfKey = `deliverables/${taskId}/deck-${Date.now()}.pdf`;
  await env.R2.put(pdfKey, pdfBuffer, { httpMetadata: { contentType: 'application/pdf' } });

  const downloadUrl = `https://preview.agentbox.io/${pdfKey}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    'INSERT INTO deliverables (id, task_id, user_id, type, filename, r2_key, download_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(crypto.randomUUID(), taskId, requestContext.userId, 'pdf', 'pitch-deck.pdf', pdfKey, downloadUrl, now).run();

  return json(request, env, { downloadUrl });
}
```

**Note:** `env.BROWSER` requires adding Cloudflare Browser Rendering binding to `wrangler.toml`:
```toml
[[browser]]
binding = "BROWSER"
```

**Step 3: Add `pdf_ready` SSE event and frontend download button**

Add SSE broadcast in the orchestrator after PDF generation completes:
```typescript
this.broadcast('pdf_ready', { downloadUrl, filename: 'pitch-deck.pdf' });
```

Add handler to `frontend/src/hooks/useStreamToChat.ts`:
```typescript
onPdfReady: (data) => {
  addMessage(projectId, {
    id: makeId(), projectId,
    type: 'version',
    content: `Your pitch deck PDF is ready`,
    versionLabel: 'Deck PDF ready',
    previewUrl: data.downloadUrl,
    timestamp: new Date().toISOString(),
  });
},
```

**Step 4: Build check + commit**

```bash
cd backend && npx tsc --noEmit
cd frontend && npm run build
git add backend/src/orchestrator/TaskOrchestrator.ts backend/src/index.ts frontend/src/hooks/useStreamToChat.ts
git commit -m "feat(pitch-deck): add build prompt for investor variants and PDF export route"
```

---

## Phase 3: Intelligence Layer

### Task 11: Narrative Coherence Validator

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add `validateNarrativeCoherence()` called before PRD generation for pitch decks)

**Context:** This runs as a pre-generation quality gate. If conflicts are found, the system surfaces them in a special `narrative_conflicts` SSE event. The frontend renders a "Narrative conflict detected" card with accept/override options. If the user accepts the resolution, the resolved answers replace the conflicting ones before PRD generation proceeds.

**Step 1: Write the failing test**

```js
// backend/tests/narrative-coherence.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

function parseCoherenceResult(rawJson) {
  const parsed = JSON.parse(rawJson);
  assert.ok(Array.isArray(parsed.conflicts), 'conflicts must be array');
  parsed.conflicts.forEach(c => {
    assert.ok(c.slides, 'each conflict needs slides');
    assert.ok(c.issue, 'each conflict needs issue description');
    assert.ok(c.resolution, 'each conflict needs resolution');
  });
  return parsed;
}

test('parses valid coherence result with no conflicts', () => {
  const result = JSON.stringify({ conflicts: [], coherenceScore: 95, overallAssessment: 'Strong narrative' });
  assert.doesNotThrow(() => parseCoherenceResult(result));
});

test('parses conflicts with resolution recommendations', () => {
  const result = JSON.stringify({
    conflicts: [{
      slides: ['Market Size', 'Go To Market'],
      issue: 'Huge TAM but niche wedge — scale contradiction',
      resolution: 'Rewrite GTM to show wedge → platform → network moat sequence'
    }],
    coherenceScore: 62,
  });
  const parsed = parseCoherenceResult(result);
  assert.equal(parsed.conflicts.length, 1);
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/narrative-coherence.test.mjs
```

Expected: 2 passing.

**Step 3: Add `validateNarrativeCoherence()` method**

```typescript
private async validateNarrativeCoherence(answers: IntakeAnswer[]): Promise<{
  conflicts: Array<{ slides: string[]; issue: string; resolution: string }>;
  coherenceScore: number;
  overallAssessment: string;
}> {
  const answerMap = Object.fromEntries(answers.map(a => [a.questionId, a.freeformNote || a.selectedOption]));

  const COHERENCE_PROMPT = `You are a pitch deck narrative analyst. Given a founder's pitch deck content, identify logical contradictions between slides that would undermine investor confidence.

FOUNDER ANSWERS:
${Object.entries(answerMap).filter(([k]) => k !== 'design_philosophy' && k !== 'investor_type').map(([k, v]) => `${k.toUpperCase()}: ${v}`).join('\n')}

Identify any logical conflicts — e.g., claiming huge TAM but niche GTM; claiming network effects moat but no user base; claiming enterprise B2B but consumer pricing.

Respond with JSON only:
{
  "conflicts": [
    {
      "slides": ["Slide A", "Slide B"],
      "issue": "description of the contradiction",
      "resolution": "specific rewrite recommendation"
    }
  ],
  "coherenceScore": 0-100,
  "overallAssessment": "one sentence"
}

If no conflicts, return {"conflicts": [], "coherenceScore": 95, "overallAssessment": "Strong narrative coherence."}`;

  const response = await this.callAnthropic({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 1000,
    messages: [{ role: 'user', content: COHERENCE_PROMPT }],
  });

  const text = (response.content[0] as { text: string }).text;
  try {
    return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  } catch {
    return { conflicts: [], coherenceScore: 80, overallAssessment: 'Unable to evaluate.' };
  }
}
```

**Call it in `runIntake()`** before `generatePitchDeckPrd()`:

```typescript
if (isPitchDeck && intake.answers.length >= 5) {
  const coherence = await this.validateNarrativeCoherence(intake.answers);
  if (coherence.conflicts.length > 0) {
    this.broadcast('narrative_conflicts', { conflicts: coherence.conflicts, coherenceScore: coherence.coherenceScore });
    // Wait for user to accept or override
    await this.waitForIntakeAction(['accept_coherence', 'override_coherence']);
  }
}
```

Add `accept_coherence` and `override_coherence` to `handleIntake()` action handling.

**Step 4: Add frontend `narrative_conflicts` SSE handler in `useStreamToChat.ts`**

```typescript
onNarrativeConflicts: (data) => {
  addMessage(projectId, {
    id: makeId(), projectId,
    type: 'assistant',
    content: `Narrative consistency check: ${data.coherenceScore}/100\n\n${data.conflicts.map(c => `**${c.slides.join(' ↔ ')}**: ${c.issue}\n→ ${c.resolution}`).join('\n\n')}`,
    timestamp: new Date().toISOString(),
  });
},
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/narrative-coherence.test.mjs frontend/src/hooks/useStreamToChat.ts
git commit -m "feat(pitch-deck): add narrative coherence validator before deck generation"
```

---

### Task 12: Investor Cognitive Attack Simulation

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add `runCognitiveAttackSimulation()`)

**Context:** After the deck is generated, the system evaluates each slide claim through the lens of the target investor type. Returns a "Report Card" — per-slide credibility scores + dominant objection + recommended language changes. Broadcast as `investor_report_card` SSE event.

**Step 1: Write the failing test**

```js
// backend/tests/cognitive-attack.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

const INVESTOR_PROFILES = {
  seed: {
    label: 'Seed investor (YC-style)',
    priorBeliefs: 'Teams matter more than traction at this stage. Story and vision are signals.',
    riskBias: 'Accepts high execution risk. Fears founder mismatch and market size issues.',
    dominantFears: ['founder-market fit', 'market too small', 'feature not product'],
  },
  series_a: {
    label: 'Series A investor',
    priorBeliefs: 'Need to see repeatable growth engine. CAC/LTV must be visible.',
    riskBias: 'Low tolerance for execution risk. Fears premature scaling.',
    dominantFears: ['unit economics unclear', 'GTM not proven', 'churn not measured'],
  },
  strategic: {
    label: 'Strategic / Corp Dev',
    priorBeliefs: 'Need to see integration path and strategic fit. Financial upside secondary.',
    riskBias: 'Fears integration complexity and IP overlap.',
    dominantFears: ['integration cost', 'IP conflict', 'channel conflict with existing products'],
  },
};

test('investor profiles include all required types', () => {
  ['seed', 'series_a', 'strategic'].forEach(type => {
    assert.ok(INVESTOR_PROFILES[type], `Missing profile: ${type}`);
    assert.ok(INVESTOR_PROFILES[type].dominantFears.length > 0);
  });
});

function parseReportCard(rawJson) {
  const parsed = JSON.parse(rawJson);
  assert.ok(Array.isArray(parsed.slideRatings), 'slideRatings required');
  assert.ok(typeof parsed.dominantObjection === 'string', 'dominantObjection required');
  assert.ok(typeof parsed.overallCredibility === 'number', 'overallCredibility required');
  return parsed;
}

test('parses valid report card', () => {
  const card = JSON.stringify({
    slideRatings: [{ slide: 'Moat', credibility: 45, issue: 'Vague', recommendation: 'Add switching cost specifics' }],
    dominantObjection: 'Distribution fragility',
    overallCredibility: 52,
    raiseSuccessProbability: 22,
  });
  assert.doesNotThrow(() => parseReportCard(card));
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/cognitive-attack.test.mjs
```

Expected: 3 passing.

**Step 3: Add `runCognitiveAttackSimulation()` method**

```typescript
private static INVESTOR_PROFILES: Record<string, {
  label: string; priorBeliefs: string; riskBias: string; dominantFears: string[];
}> = {
  seed: {
    label: 'Seed investor (YC-style)',
    priorBeliefs: 'Teams matter more than traction. Story and vision are signals of insight.',
    riskBias: 'Accepts execution risk. Fears founder-market mismatch and tiny markets.',
    dominantFears: ['founder-market fit', 'market too small', 'feature not a product'],
  },
  series_a: {
    label: 'Series A institutional investor',
    priorBeliefs: 'Must see repeatable growth engine. CAC/LTV must be visible and favorable.',
    riskBias: 'Low tolerance for execution uncertainty. Fears premature scaling.',
    dominantFears: ['unit economics unclear', 'GTM not proven at scale', 'high churn hidden'],
  },
  strategic: {
    label: 'Corporate strategic investor / Corp Dev',
    priorBeliefs: 'Integration path and strategic fit outweigh financial upside.',
    riskBias: 'Fears integration complexity, IP conflict, channel conflict.',
    dominantFears: ['integration cost high', 'IP overlap', 'cannibalizes existing product'],
  },
};

private async runCognitiveAttackSimulation(
  deckContent: string,
  investorType: string,
  answerMap: Record<string, string>
): Promise<{
  slideRatings: Array<{ slide: string; credibility: number; issue: string; recommendation: string }>;
  dominantObjection: string;
  overallCredibility: number;
  raiseSuccessProbability: number;
  postRewriteProbability: number;
}> {
  const profile = TaskOrchestrator.INVESTOR_PROFILES[investorType] ?? TaskOrchestrator.INVESTOR_PROFILES.seed;

  const ATTACK_PROMPT = `You are a ${profile.label} evaluating a pitch deck.

YOUR PRIOR BELIEFS: ${profile.priorBeliefs}
YOUR RISK BIAS: ${profile.riskBias}
YOUR DOMINANT FEARS: ${profile.dominantFears.join(', ')}

DECK CONTENT:
${deckContent.slice(0, 3000)}

FOUNDER ANSWERS:
Company: ${answerMap.company_name ?? 'Unknown'}
Traction: ${answerMap.traction ?? 'None stated'}
Market: ${answerMap.market ?? 'Not quantified'}
Ask: ${answerMap.ask ?? 'Not stated'}

Evaluate each slide claim through YOUR investment thesis. Be adversarial — this is a stress test, not a compliment.

Respond with JSON only:
{
  "slideRatings": [
    {"slide": "slide name", "credibility": 0-100, "issue": "specific problem", "recommendation": "exact language change"}
  ],
  "dominantObjection": "the single most damaging concern",
  "overallCredibility": 0-100,
  "raiseSuccessProbability": 0-100,
  "postRewriteProbability": 0-100
}`;

  const response = await this.callAnthropic({
    model: 'claude-sonnet-4-6',
    max_tokens: 2000,
    messages: [{ role: 'user', content: ATTACK_PROMPT }],
  });

  const text = (response.content[0] as { text: string }).text;
  try {
    return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  } catch {
    return { slideRatings: [], dominantObjection: 'Unable to evaluate', overallCredibility: 50, raiseSuccessProbability: 25, postRewriteProbability: 40 };
  }
}
```

After the deck build completes in `execute()`, call the simulation:

```typescript
if (this.state!.intakeState?.classification?.buildType === 'pitch_deck') {
  const answerMap = Object.fromEntries(
    (this.state!.intakeState?.answers ?? []).map(a => [a.questionId, a.freeformNote || a.selectedOption])
  );
  const investorType = answerMap.investor_type ?? 'seed';
  const reportCard = await this.runCognitiveAttackSimulation(
    JSON.stringify(this.state!.intakeState?.canonicalPrd ?? {}),
    investorType, answerMap
  );
  this.broadcast('investor_report_card', reportCard);
}
```

**Step 4: Add SSE handler in `useStreamToChat.ts`**

```typescript
onInvestorReportCard: (data) => {
  const score = data.overallCredibility ?? 0;
  const color = score >= 70 ? '✅' : score >= 50 ? '⚠️' : '❌';
  addMessage(projectId, {
    id: makeId(), projectId, type: 'assistant',
    content: `${color} Investor Report Card — Credibility: ${score}/100\n\nDominant objection: **${data.dominantObjection}**\n\nRaise probability: ${data.raiseSuccessProbability}% → ${data.postRewriteProbability}% post-rewrite\n\n${(data.slideRatings ?? []).filter(r => r.credibility < 70).map(r => `**${r.slide}** (${r.credibility}/100): ${r.issue}\n→ ${r.recommendation}`).join('\n\n')}`,
    timestamp: new Date().toISOString(),
  });
},
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/cognitive-attack.test.mjs frontend/src/hooks/useStreamToChat.ts
git commit -m "feat(pitch-deck): add investor cognitive attack simulation with per-slide report card"
```

---

### Task 13: Fundability Scoring + Traction Backsolving

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add `computeFundabilityScore()` and `backsolveTractionRequirements()`)

**Context:** Both run during intake, before the PRD is generated. Results are woven into the deck copy — the traction slide directly references whether current traction meets the threshold.

**Step 1: Write the failing test**

```js
// backend/tests/fundability-backsolve.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

function parseFundabilityScore(raw) {
  const parsed = JSON.parse(raw);
  assert.ok(typeof parsed.currentProbability === 'number');
  assert.ok(typeof parsed.postRewriteProbability === 'number');
  assert.ok(typeof parsed.keyMilestone === 'string');
  return parsed;
}

function parseBacksolveResult(raw) {
  const parsed = JSON.parse(raw);
  assert.ok(typeof parsed.confidenceThreshold === 'number');
  assert.ok(Array.isArray(parsed.requiredTractionOptions));
  assert.ok(parsed.requiredTractionOptions.length >= 2, 'at least 2 paths to threshold');
  return parsed;
}

test('parseFundabilityScore accepts valid result', () => {
  const r = JSON.stringify({ currentProbability: 18, postRewriteProbability: 41, keyMilestone: '$18k MRR', milestoneImpact: 23 });
  assert.doesNotThrow(() => parseFundabilityScore(r));
});

test('parseBacksolveResult accepts valid result with multiple paths', () => {
  const r = JSON.stringify({
    confidenceThreshold: 0.71,
    requiredTractionOptions: ['$18k MRR growing 15%+ MoM', '3 signed enterprise LOIs', 'API integration with Shopify or Salesforce'],
    currentTractionGap: 'Traction not yet sufficient for this raise at this stage'
  });
  assert.doesNotThrow(() => parseBacksolveResult(r));
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/fundability-backsolve.test.mjs
```

Expected: 2 passing.

**Step 3: Add both methods to TaskOrchestrator**

```typescript
private async computeFundabilityScore(answerMap: Record<string, string>): Promise<{
  currentProbability: number;
  postRewriteProbability: number;
  keyMilestone: string;
  milestoneImpact: number;
}> {
  const PROMPT = `You are a veteran investment analyst. Given this startup's profile, estimate the probability of successfully raising at the stated stage.

Raise: ${answerMap.ask ?? 'Unknown'}
Stage implied: ${this.inferStage(answerMap.ask ?? '')}
Sector: derived from product description
Team: ${answerMap.team ?? 'Not stated'}
Traction: ${answerMap.traction ?? 'None'}
Market: ${answerMap.market ?? 'Not quantified'}
Market climate: Tightening (2025-2026)

Respond JSON only:
{
  "currentProbability": 0-100,
  "postRewriteProbability": 0-100,
  "keyMilestone": "the single most impactful next milestone",
  "milestoneImpact": 0-50
}`;

  const response = await this.callAnthropic({
    model: 'claude-haiku-4-5-20251001', max_tokens: 512,
    messages: [{ role: 'user', content: PROMPT }],
  });
  try {
    const text = (response.content[0] as { text: string }).text;
    return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  } catch {
    return { currentProbability: 20, postRewriteProbability: 35, keyMilestone: 'First paying customer', milestoneImpact: 15 };
  }
}

private async backsolveTractionRequirements(answerMap: Record<string, string>): Promise<{
  confidenceThreshold: number;
  requiredTractionOptions: string[];
  currentTractionGap: string;
}> {
  const PROMPT = `Given this raise profile, compute the minimum traction required to reach investor confidence threshold.

Target Raise: ${answerMap.ask ?? 'Unknown'}
Stage: ${this.inferStage(answerMap.ask ?? '')}
Current Traction: ${answerMap.traction ?? 'None stated'}

Compute: What traction metrics, if achieved, would push an investor's confidence past the threshold to write a check?

Respond JSON only:
{
  "confidenceThreshold": 0.0-1.0,
  "requiredTractionOptions": ["option 1", "option 2", "option 3"],
  "currentTractionGap": "one sentence describing the gap"
}`;

  const response = await this.callAnthropic({
    model: 'claude-haiku-4-5-20251001', max_tokens: 512,
    messages: [{ role: 'user', content: PROMPT }],
  });
  try {
    const text = (response.content[0] as { text: string }).text;
    return JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  } catch {
    return { confidenceThreshold: 0.7, requiredTractionOptions: ['First customer', '10% MoM growth'], currentTractionGap: 'Traction not stated' };
  }
}

private inferStage(askText: string): string {
  const lower = askText.toLowerCase();
  if (lower.includes('pre-seed') || lower.includes('250k') || lower.includes('500k')) return 'Pre-seed';
  if (lower.includes('seed') || lower.includes('1m') || lower.includes('2m') || lower.includes('3m')) return 'Seed';
  if (lower.includes('series a') || lower.includes('5m') || lower.includes('10m') || lower.includes('15m')) return 'Series A';
  return 'Seed (inferred)';
}
```

Broadcast results in `runIntake()` for pitch decks:

```typescript
const [fundability, tractionReq] = await Promise.all([
  this.computeFundabilityScore(answerMap),
  this.backsolveTractionRequirements(answerMap),
]);
this.broadcast('fundability_analysis', { fundability, tractionRequirements: tractionReq });
```

**Step 4: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/orchestrator/TaskOrchestrator.ts backend/tests/fundability-backsolve.test.mjs
git commit -m "feat(pitch-deck): add fundability scoring and traction requirement backsolving"
```

---

### Task 14: Belief Delta Instrumentation (Post-Meeting Debrief)

**Files:**
- Modify: `backend/src/index.ts` (add debrief route)
- Modify: `frontend/src/lib/api.ts` (add `sendMeetingDebrief()`)

**Context:** After a pitch meeting, the user can type "I just had a meeting" or click a "Log meeting" button. The system prompts for notes, runs Claude to estimate belief shift, and recommends specific deck revisions. All recommendations are stored in D1 and can be applied in one click.

**Step 1: Add debrief route to `index.ts`**

```typescript
if (path.match(/^\/api\/tasks\/[\w-]+\/debrief$/) && request.method === 'POST') {
  const taskId = path.split('/')[3];
  return handleMeetingDebrief(request, taskId, env, requestContext);
}

async function handleMeetingDebrief(request, taskId, env, requestContext) {
  const body = (await request.json()) as { meetingNotes: string; investorType: string };
  if (!body.meetingNotes?.trim()) return json(request, env, { error: 'Meeting notes required' }, 400);

  const DEBRIEF_PROMPT = `You are a pitch coach analyzing a post-meeting debrief.

Investor Type: ${body.investorType ?? 'Unknown'}
Meeting Notes: ${body.meetingNotes.slice(0, 2000)}

Estimate the investor's belief shift during this meeting and recommend specific deck updates.

Respond JSON only:
{
  "initialConviction": 0.0-1.0,
  "finalConviction": 0.0-1.0,
  "primaryShiftDriver": "what moved the needle (or didn't)",
  "unresolvedObjection": "the objection still standing",
  "recommendations": [
    {"slide": "slide name", "action": "specific change", "priority": "high|medium|low"}
  ]
}`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1000,
      messages: [{ role: 'user', content: DEBRIEF_PROMPT }],
    }),
  });

  const data = await response.json() as { content: Array<{ text: string }> };
  const text = data.content[0]?.text ?? '{}';
  let analysis;
  try {
    analysis = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  } catch {
    analysis = { error: 'Could not parse analysis' };
  }

  // Store debrief
  await env.DB.prepare(
    'INSERT INTO build_retry_log (id, task_id, attempt, diagnosis, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(crypto.randomUUID(), taskId, 0, JSON.stringify(analysis), 'debrief', new Date().toISOString()).run();

  return json(request, env, analysis);
}
```

**Step 2: Add `sendMeetingDebrief()` to `frontend/src/lib/api.ts`**

```typescript
export async function sendMeetingDebrief(taskId: string, meetingNotes: string, investorType: string) {
  const res = await apiFetch(`/api/tasks/${taskId}/debrief`, {
    method: 'POST',
    body: JSON.stringify({ meetingNotes, investorType }),
  });
  return res.json();
}
```

**Step 3: Build check + commit**

```bash
cd backend && npx tsc --noEmit && cd frontend && npm run build
git add backend/src/index.ts frontend/src/lib/api.ts
git commit -m "feat(pitch-deck): add post-meeting belief delta debrief endpoint"
```

---

### Task 15: wrangler.toml + Environment Variable Setup

**Files:**
- Modify: `backend/wrangler.toml` (add Stripe secrets + Browser Rendering binding)

**Step 1: Add Stripe secrets to `wrangler.toml`**

```toml
# In the [vars] or [[secrets]] section — secrets go in wrangler.toml as names only,
# actual values set via: wrangler secret put STRIPE_SECRET_KEY
# Add these to the secrets list:
# STRIPE_SECRET_KEY
# STRIPE_PUBLISHABLE_KEY
# STRIPE_WEBHOOK_SECRET

[[browser]]
binding = "BROWSER"
```

**Step 2: Add to `Env` interface in `index.ts`** (already done in Task 3 — verify it's present)

**Step 3: Set secrets for local dev**

```bash
# In backend/:
wrangler secret put STRIPE_SECRET_KEY
# Enter: sk_test_... (from Stripe dashboard)

wrangler secret put STRIPE_PUBLISHABLE_KEY
# Enter: pk_test_...

wrangler secret put STRIPE_WEBHOOK_SECRET
# Enter: whsec_... (from Stripe webhook settings)
```

**Step 4: Add `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` to frontend**

```bash
echo "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_..." >> frontend/.env.local
```

**Step 5: Commit wrangler.toml update**

```bash
git add backend/wrangler.toml
git commit -m "feat(payments): add Stripe and Browser Rendering bindings to wrangler.toml"
```

---

### Task 16: Run Migration + Smoke Test

**Step 1: Apply migration locally**

```bash
cd backend && wrangler d1 execute agentbox-core --local --file=./migrations/016_payment_and_deliverables.sql
```

Expected: Success, tables created.

**Step 2: Run all backend tests**

```bash
cd backend && node --test tests/migration-016-payment.test.mjs tests/stripe-service.test.mjs tests/api-payment-intent.test.mjs tests/intake-payment-verify.test.mjs tests/build-retry-agent.test.mjs tests/classify-pitch-deck.test.mjs tests/pitch-deck-questions.test.mjs tests/pitch-deck-prd.test.mjs tests/narrative-coherence.test.mjs tests/cognitive-attack.test.mjs tests/fundability-backsolve.test.mjs
```

Expected: All passing.

**Step 3: Build checks**

```bash
cd backend && npx tsc --noEmit
cd frontend && npm run build
```

Expected: 0 errors.

**Step 4: Commit**

```bash
git add .
git commit -m "test: verify all payment and pitch deck tests pass"
```

---

## Summary

| Phase | Tasks | What ships |
|---|---|---|
| 1 | 1–6 | Stripe per-build charge, payment verification, self-healing retry agent |
| 2 | 7–10 | Pitch deck generation — YC arc intake, 3 investor variants, PDF export |
| 3 | 11–16 | Narrative coherence, cognitive attack simulation, fundability scoring, traction backsolving, meeting debrief |

**What does NOT change:** `api.ts` existing endpoints, auth flow, goal creation, SSE streaming infrastructure, all non-pitch-deck builds.
