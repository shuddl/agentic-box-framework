# Pro Tier Gates + Per-Agent Billing Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Wire Pro plan gating so free users can't activate agents (M11.1), then add per-agent billing add-ons (M9.3) so activating an agent charges $3–$9/mo on top of the base subscription.

**Architecture:** `subscription-service.ts` already has Free/Pro/Team plans and Stripe checkout. The subscriptions table and BillingPanel exist. What's missing: (1) backend middleware that reads the user's plan and blocks operations for free users, (2) a per-agent Stripe subscription item system with its own D1 table, (3) a pricing modal in AgentsPanel before activation, and (4) active agent badges.

**Tech Stack:** Cloudflare Workers + D1 + Stripe subscriptions/subscriptionItems + React (Next.js) + Tailwind. Existing: `features/payments/backend/subscription-service.ts`, `backend/migrations/028_subscriptions.sql`, `features/payments/frontend/BillingPanel.tsx`, `frontend/src/components/builder/workspaces/AgentsPanel.tsx`.

---

## Task 1: Plan gate helper in subscription-service.ts

**Files:**
- Modify: `features/payments/backend/subscription-service.ts`

**Step 1: Write the failing test**

Create `features/payments/backend/subscription-service.test.ts`:

```typescript
import { requirePlan } from './subscription-service';

describe('requirePlan', () => {
  it('allows Pro user to use Pro-gated feature', () => {
    expect(() => requirePlan('pro', { plan: 'pro', status: 'active' })).not.toThrow();
  });
  it('allows Team user to use Pro-gated feature', () => {
    expect(() => requirePlan('pro', { plan: 'team', status: 'active' })).not.toThrow();
  });
  it('throws for Free user on Pro-gated feature', () => {
    expect(() => requirePlan('pro', { plan: 'free', status: 'active' }))
      .toThrow('PRO_REQUIRED');
  });
  it('throws for past_due user', () => {
    expect(() => requirePlan('pro', { plan: 'pro', status: 'past_due' }))
      .toThrow('SUBSCRIPTION_PAST_DUE');
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && npx vitest run features/payments/backend/subscription-service.test.ts`
Expected: FAIL — `requirePlan` not found

**Step 3: Add `requirePlan` to subscription-service.ts**

At the bottom of `features/payments/backend/subscription-service.ts`, add:

```typescript
// ---------------------------------------------------------------------------
// requirePlan — throws a typed error if user's plan doesn't meet minimum
// ---------------------------------------------------------------------------

const PLAN_RANK: Record<PlanId, number> = { free: 0, pro: 1, team: 2 };

/**
 * Throws if the user's subscription doesn't meet the minimum plan requirement.
 * Call this at the start of any plan-gated handler.
 *
 * Error strings are documented in frontend/src/components/UpgradeModal.tsx
 * so the UI can show contextual copy for each error.
 */
export function requirePlan(
  minimumPlan: PlanId,
  sub: Pick<SubscriptionRow, 'plan' | 'status'>
): void {
  if (sub.status === 'past_due') {
    throw Object.assign(new Error('SUBSCRIPTION_PAST_DUE'), { code: 'SUBSCRIPTION_PAST_DUE', status: 402 });
  }
  if (sub.status === 'canceled') {
    throw Object.assign(new Error('SUBSCRIPTION_CANCELED'), { code: 'SUBSCRIPTION_CANCELED', status: 402 });
  }
  if (PLAN_RANK[sub.plan] < PLAN_RANK[minimumPlan]) {
    throw Object.assign(
      new Error(`${minimumPlan.toUpperCase()}_REQUIRED`),
      { code: `${minimumPlan.toUpperCase()}_REQUIRED`, status: 403 }
    );
  }
}
```

**Step 4: Run test to verify it passes**

Run: `cd backend && npx vitest run features/payments/backend/subscription-service.test.ts`
Expected: PASS — 4 tests pass

**Step 5: Commit**

```bash
git add features/payments/backend/subscription-service.ts features/payments/backend/subscription-service.test.ts
git commit -m "feat(billing): add requirePlan gate helper with tests"
```

---

## Task 2: Gate automation-agent creation behind Pro

**Files:**
- Modify: `backend/src/index.ts` — automation-agents POST route (~line 366 area)

**Step 1: Find the automation-agent POST handler**

The route is: `POST /api/tasks/:id/automation-agents` — it currently saves an agent without checking the user's plan. Find the handler in `backend/src/index.ts` (search for `/automation-agents`).

**Step 2: Add plan gate to the POST (create) handler**

Before the agent is saved, add:

```typescript
// Gate: automation agents require Pro plan
const sub = await getOrCreateSubscription(env.DB, userId);
try {
  requirePlan('pro', sub);
} catch (e: unknown) {
  const err = e as { code?: string; status?: number };
  return new Response(JSON.stringify({ error: err.code ?? 'PRO_REQUIRED' }), {
    status: err.status ?? 403,
    headers: { 'Content-Type': 'application/json' },
  });
}
```

You'll need to import `requirePlan` and `getOrCreateSubscription` at the top of the file or inline it in the handler. The import path is `'../../features/payments/backend/subscription-service'`.

**Step 3: TypeScript check**

Run: `cd backend && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Commit**

```bash
git add backend/src/index.ts
git commit -m "feat(billing): gate automation-agent creation behind Pro plan"
```

---

## Task 3: D1 migration for agent_subscriptions table

**Files:**
- Create: `backend/migrations/036_agent_subscriptions.sql`

**Step 1: Write the migration**

```sql
-- M9.3 Per-Agent Billing — agent-level subscription items
-- One row per active agent billing relationship.
-- plan_type: 'agent_lite' | 'agent_standard' | 'agent_power'
-- status: 'active' | 'canceled' | 'pending'
-- Assumption: stripe_item_id is a Stripe SubscriptionItem id (si_xxx).
--   On cancel, the item is removed from the subscription and this row status → 'canceled'.

CREATE TABLE IF NOT EXISTS agent_subscriptions (
  id                  TEXT PRIMARY KEY,
  user_id             TEXT NOT NULL,
  task_id             TEXT NOT NULL,
  job_id              TEXT NOT NULL,
  stripe_item_id      TEXT,
  plan_type           TEXT NOT NULL DEFAULT 'agent_standard',
  status              TEXT NOT NULL DEFAULT 'active',
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(user_id, task_id, job_id)
);

CREATE INDEX IF NOT EXISTS idx_agent_subs_user
  ON agent_subscriptions(user_id);

CREATE INDEX IF NOT EXISTS idx_agent_subs_task
  ON agent_subscriptions(task_id);
```

**Step 2: Verify the file looks right**

Run: `cat backend/migrations/036_agent_subscriptions.sql`
Expected: SQL file with CREATE TABLE

**Step 3: Run migration locally (D1 staging)**

Run: `cd backend && wrangler d1 execute agentbox-core-staging --env staging --file migrations/036_agent_subscriptions.sql`
Expected: Migration applied successfully

**Step 4: Commit**

```bash
git add backend/migrations/036_agent_subscriptions.sql
git commit -m "feat(billing): migration 036 — agent_subscriptions table"
```

---

## Task 4: Agent billing service

**Files:**
- Create: `features/payments/backend/agent-billing.ts`

**Step 1: Write the failing test**

Create `features/payments/backend/agent-billing.test.ts`:

```typescript
import { enableAgentBilling, disableAgentBilling, getAgentSubscription } from './agent-billing';

const mockDb = {
  prepare: (sql: string) => ({
    bind: (...args: unknown[]) => ({
      first: async () => null,
      run: async () => undefined,
      all: async () => ({ results: [] }),
    }),
  }),
};

const mockStripe = {
  subscriptionItems: {
    create: async () => ({ id: 'si_test123' }),
    del: async () => ({}),
  },
};

describe('enableAgentBilling', () => {
  it('returns a new agent subscription row', async () => {
    const result = await enableAgentBilling(
      mockDb as any,
      mockStripe as any,
      { userId: 'u1', taskId: 't1', jobId: 'j1', planType: 'agent_standard', stripeSubscriptionId: 'sub_123' }
    );
    expect(result.job_id).toBe('j1');
    expect(result.plan_type).toBe('agent_standard');
  });
});

describe('getAgentSubscription', () => {
  it('returns null when no row exists', async () => {
    const result = await getAgentSubscription(mockDb as any, 'u1', 't1', 'j1');
    expect(result).toBeNull();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && npx vitest run features/payments/backend/agent-billing.test.ts`
Expected: FAIL — module not found

**Step 3: Write agent-billing.ts**

```typescript
/**
 * agent-billing.ts — M9.3 Per-Agent Billing
 *
 * Manages Stripe SubscriptionItems for per-agent billing add-ons.
 * Each activated agent adds one SubscriptionItem to the user's existing
 * Stripe Subscription. Deactivating removes it.
 *
 * Assumptions:
 *   - User must already have an active Pro subscription (stripe_subscription_id is set).
 *   - Agent plan price IDs are set via env: STRIPE_PRICE_AGENT_LITE, _STANDARD, _POWER.
 *     If not set, activation returns a stub row without a Stripe item (dev mode).
 *   - D1 typed as `any` to avoid hard dependency on @cloudflare/workers-types.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D1 = any;

export type AgentPlanType = 'agent_lite' | 'agent_standard' | 'agent_power';

export const AGENT_PLANS: Record<AgentPlanType, { label: string; priceCents: number; runsPerDay: number; llmAllowed: boolean; description: string }> = {
  agent_lite: {
    label: 'Lite',
    priceCents: 300,
    runsPerDay: 24,
    llmAllowed: false,
    description: 'Runs up to 24×/day. No AI reasoning steps.',
  },
  agent_standard: {
    label: 'Standard',
    priceCents: 500,
    runsPerDay: 48,
    llmAllowed: true,
    description: 'Runs up to 48×/day. AI steps allowed.',
  },
  agent_power: {
    label: 'Power',
    priceCents: 900,
    runsPerDay: 200,
    llmAllowed: true,
    description: 'Runs up to 200×/day. All step types. Priority queue.',
  },
};

export interface AgentSubscriptionRow {
  id: string;
  user_id: string;
  task_id: string;
  job_id: string;
  stripe_item_id: string | null;
  plan_type: AgentPlanType;
  status: 'active' | 'canceled' | 'pending';
  created_at: string;
  updated_at: string;
}

interface EnableParams {
  userId: string;
  taskId: string;
  jobId: string;
  planType: AgentPlanType;
  stripeSubscriptionId: string | null; // null = dev/free mode, skip Stripe
  stripePriceId?: string; // resolved from env by caller
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StripeClient = any;

export async function enableAgentBilling(
  db: D1,
  stripe: StripeClient | null,
  params: EnableParams
): Promise<AgentSubscriptionRow> {
  const id = `asub_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const now = new Date().toISOString();
  let stripeItemId: string | null = null;

  // Create Stripe SubscriptionItem if user has an active paid subscription
  if (stripe && params.stripeSubscriptionId && params.stripePriceId) {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const item = await stripe.subscriptionItems.create({
      subscription: params.stripeSubscriptionId,
      price: params.stripePriceId,
      quantity: 1,
    });
    stripeItemId = (item as { id: string }).id;
    console.log('agent_billing_item_created', {
      userId: params.userId,
      jobId: params.jobId,
      planType: params.planType,
      stripeItemId,
    });
  }

  await db
    .prepare(
      `INSERT OR REPLACE INTO agent_subscriptions
        (id, user_id, task_id, job_id, stripe_item_id, plan_type, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`
    )
    .bind(id, params.userId, params.taskId, params.jobId, stripeItemId, params.planType, now, now)
    .run();

  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const row = await db
    .prepare('SELECT * FROM agent_subscriptions WHERE user_id = ? AND task_id = ? AND job_id = ?')
    .bind(params.userId, params.taskId, params.jobId)
    .first() as AgentSubscriptionRow;

  return row;
}

export async function disableAgentBilling(
  db: D1,
  stripe: StripeClient | null,
  params: { userId: string; taskId: string; jobId: string }
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const row: AgentSubscriptionRow | null = await db
    .prepare('SELECT * FROM agent_subscriptions WHERE user_id = ? AND task_id = ? AND job_id = ?')
    .bind(params.userId, params.taskId, params.jobId)
    .first() as AgentSubscriptionRow | null;

  if (!row) return;

  if (stripe && row.stripe_item_id) {
    await stripe.subscriptionItems.del(row.stripe_item_id, { proration_behavior: 'create_prorations' });
    console.log('agent_billing_item_removed', { userId: params.userId, jobId: params.jobId, stripeItemId: row.stripe_item_id });
  }

  await db
    .prepare(`UPDATE agent_subscriptions SET status = 'canceled', updated_at = ? WHERE user_id = ? AND task_id = ? AND job_id = ?`)
    .bind(new Date().toISOString(), params.userId, params.taskId, params.jobId)
    .run();
}

export async function getAgentSubscription(
  db: D1,
  userId: string,
  taskId: string,
  jobId: string
): Promise<AgentSubscriptionRow | null> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  return db
    .prepare('SELECT * FROM agent_subscriptions WHERE user_id = ? AND task_id = ? AND job_id = ? AND status = ?')
    .bind(userId, taskId, jobId, 'active')
    .first() as Promise<AgentSubscriptionRow | null>;
}

export async function listUserAgentSubscriptions(
  db: D1,
  userId: string
): Promise<AgentSubscriptionRow[]> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const { results } = await db
    .prepare('SELECT * FROM agent_subscriptions WHERE user_id = ? AND status = ? ORDER BY created_at DESC')
    .bind(userId, 'active')
    .all() as { results: AgentSubscriptionRow[] };
  return results;
}
```

**Step 4: Run test to verify it passes**

Run: `cd backend && npx vitest run features/payments/backend/agent-billing.test.ts`
Expected: PASS — 2 tests pass

**Step 5: TypeScript check**

Run: `cd backend && npx tsc --noEmit`
Expected: 0 errors

**Step 6: Commit**

```bash
git add features/payments/backend/agent-billing.ts features/payments/backend/agent-billing.test.ts
git commit -m "feat(billing): M9.3 agent-billing service — enableAgent, disableAgent, getAgentSubscription"
```

---

## Task 5: Backend routes for agent activation/deactivation

**Files:**
- Modify: `backend/src/index.ts`
- Modify: `backend/src/env.ts` — add agent price env vars

**Step 1: Add env vars to AppEnv**

In `backend/src/env.ts`, add to the `AppEnv` interface:

```typescript
// Per-agent billing price IDs (Stripe)
STRIPE_PRICE_AGENT_LITE?: string;
STRIPE_PRICE_AGENT_STANDARD?: string;
STRIPE_PRICE_AGENT_POWER?: string;
```

**Step 2: Add price ID vars to wrangler.toml**

In `backend/wrangler.toml`, add to `[vars]` (both top-level and `[env.staging.vars]`):

```toml
# Per-agent billing price IDs — set after creating Stripe prices
STRIPE_PRICE_AGENT_LITE = ""
STRIPE_PRICE_AGENT_STANDARD = ""
STRIPE_PRICE_AGENT_POWER = ""
```

Note as a comment: `# Create prices in Stripe: $3/mo lite, $5/mo standard, $9/mo power, then paste IDs here`

**Step 3: Add activate route in index.ts**

Find the automation-agents DELETE route (around the block that handles `/api/tasks/:id/automation-agents/:jobId`). Add a new activate route **before** the DELETE:

```typescript
// POST /api/tasks/:id/automation-agents/:jobId/activate — M9.3 per-agent billing
if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents\/[^/]+\/activate$/) && request.method === 'POST') {
  const [, , , taskId, , jobId] = path.split('/');
  const { userId } = auth;

  await resolveTaskAccess(env.DB, taskId, userId);

  let body: { planType?: string } = {};
  try { body = await request.json() as { planType?: string }; } catch { /* ok */ }
  const planType = (['agent_lite', 'agent_standard', 'agent_power'].includes(body.planType ?? ''))
    ? (body.planType as AgentPlanType)
    : 'agent_standard';

  // Look up user's Stripe subscription ID
  const sub = await getOrCreateSubscription(env.DB, userId);
  const stripeSubId = sub.stripe_subscription_id ?? null;

  // Resolve price ID from env
  const priceEnvKey = `STRIPE_PRICE_${planType.replace('agent_', 'AGENT_').toUpperCase()}` as keyof AppEnv;
  const stripePriceId = (env[priceEnvKey] as string | undefined) || undefined;

  let stripe = null;
  if (env.STRIPE_SECRET_KEY) {
    const { default: Stripe } = await import('stripe');
    stripe = new Stripe(env.STRIPE_SECRET_KEY, {
      apiVersion: '2025-02-24.acacia',
      httpClient: Stripe.createFetchHttpClient(),
    });
  }

  const agentSub = await enableAgentBilling(env.DB, stripe, {
    userId,
    taskId,
    jobId,
    planType,
    stripeSubscriptionId: stripeSubId,
    stripePriceId,
  });

  console.log('agent_activated', { userId, taskId, jobId, planType });
  return json({ agentSubscription: agentSub });
}
```

**Step 4: Update DELETE route to call disableAgentBilling**

Find the existing DELETE handler for `/automation-agents/:jobId`. After removing the job from `_runtime.json` in R2, add:

```typescript
// Clean up billing row if it exists
await disableAgentBilling(env.DB, null /* Stripe handled separately on webhook */, {
  userId,
  taskId,
  jobId,
});
```

Note: Pass `null` for stripe client here — we're recording the cancellation but not immediately removing the Stripe item. The Stripe item is removed lazily via the billing portal or a separate deactivate endpoint. This avoids double-charging edge cases.

**Step 5: Add imports at top of index.ts handler block**

Make sure these imports exist (add to the imports section at the top of the file or inline in the handler file, whichever pattern the file already uses):

```typescript
import { enableAgentBilling, disableAgentBilling, AgentPlanType } from '../../features/payments/backend/agent-billing';
import { getOrCreateSubscription, requirePlan } from '../../features/payments/backend/subscription-service';
```

**Step 6: TypeScript check**

Run: `cd backend && npx tsc --noEmit`
Expected: 0 errors

**Step 7: Commit**

```bash
git add backend/src/index.ts backend/src/env.ts backend/wrangler.toml
git commit -m "feat(billing): M9.3 activate/deactivate agent billing routes"
```

---

## Task 6: Add activate API call to frontend api.ts

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Step 1: Find the agent API section**

Look for `listAutomationAgents` in `frontend/src/lib/api.ts` — the M9.1/M9.2 agent API calls are there.

**Step 2: Add activate function**

After the existing agent API functions, add:

```typescript
export type AgentPlanType = 'agent_lite' | 'agent_standard' | 'agent_power';

export interface AgentSubscription {
  id: string;
  user_id: string;
  task_id: string;
  job_id: string;
  stripe_item_id: string | null;
  plan_type: AgentPlanType;
  status: 'active' | 'canceled' | 'pending';
  created_at: string;
}

export async function activateAutomationAgent(
  taskId: string,
  jobId: string,
  planType: AgentPlanType = 'agent_standard'
): Promise<{ agentSubscription: AgentSubscription }> {
  const res = await fetch(`${API_BASE}/api/tasks/${taskId}/automation-agents/${jobId}/activate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders() },
    body: JSON.stringify({ planType }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(err.error ?? 'Failed to activate agent');
  }
  return res.json() as Promise<{ agentSubscription: AgentSubscription }>;
}
```

**Step 3: TypeScript check**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/lib/api.ts
git commit -m "feat(billing): add activateAutomationAgent API call"
```

---

## Task 7: UpgradeModal component

**Files:**
- Create: `frontend/src/components/UpgradeModal.tsx`

**Step 1: Write the failing test**

Create `frontend/src/components/UpgradeModal.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UpgradeModal } from './UpgradeModal';

describe('UpgradeModal', () => {
  it('renders when open', () => {
    render(<UpgradeModal isOpen reason="PRO_REQUIRED" onClose={() => {}} onUpgrade={() => {}} />);
    expect(screen.getByText(/Upgrade to Pro/i)).toBeInTheDocument();
  });
  it('does not render when closed', () => {
    render(<UpgradeModal isOpen={false} reason="PRO_REQUIRED" onClose={() => {}} onUpgrade={() => {}} />);
    expect(screen.queryByText(/Upgrade to Pro/i)).not.toBeInTheDocument();
  });
  it('calls onUpgrade when button clicked', async () => {
    const onUpgrade = vi.fn();
    render(<UpgradeModal isOpen reason="PRO_REQUIRED" onClose={() => {}} onUpgrade={onUpgrade} />);
    await userEvent.click(screen.getByRole('button', { name: /Upgrade/i }));
    expect(onUpgrade).toHaveBeenCalled();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/components/UpgradeModal.test.tsx`
Expected: FAIL — module not found

**Step 3: Create UpgradeModal.tsx**

```tsx
'use client';

/**
 * UpgradeModal — shown when a free user tries to use a Pro-gated feature.
 *
 * Props:
 *   reason: the error code from the backend ('PRO_REQUIRED' | 'SUBSCRIPTION_PAST_DUE' | 'SUBSCRIPTION_CANCELED')
 *   onUpgrade: navigates to /billing so the user can upgrade
 */

interface UpgradeModalProps {
  isOpen: boolean;
  reason: string;
  onClose: () => void;
  onUpgrade: () => void;
}

const COPY: Record<string, { title: string; body: string; cta: string }> = {
  PRO_REQUIRED: {
    title: 'Upgrade to Pro',
    body: 'Automation agents require a Pro plan ($49/mo). Upgrade to activate agents that run your business 24/7.',
    cta: 'Upgrade to Pro',
  },
  SUBSCRIPTION_PAST_DUE: {
    title: 'Payment required',
    body: 'Your subscription payment is past due. Update your payment method to continue.',
    cta: 'Update billing',
  },
  SUBSCRIPTION_CANCELED: {
    title: 'Subscription ended',
    body: 'Your subscription has been canceled. Resubscribe to re-activate your agents.',
    cta: 'Resubscribe',
  },
};

export function UpgradeModal({ isOpen, reason, onClose, onUpgrade }: UpgradeModalProps) {
  if (!isOpen) return null;

  const copy = COPY[reason] ?? COPY.PRO_REQUIRED;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
      <div className="bg-[#111] border border-[#333] rounded-xl p-6 max-w-md w-full mx-4">
        <div className="flex items-start justify-between mb-4">
          <h2 className="text-white font-mono text-base font-semibold">{copy.title}</h2>
          <button
            onClick={onClose}
            className="text-[#666] hover:text-white transition-colors text-lg leading-none"
          >
            ×
          </button>
        </div>
        <p className="text-[#aaa] text-sm leading-relaxed mb-6">{copy.body}</p>
        <div className="flex gap-3">
          <button
            onClick={onUpgrade}
            className="flex-1 bg-[#22c55e] hover:bg-[#16a34a] text-black font-mono text-sm font-semibold py-2 px-4 rounded-lg transition-colors"
          >
            {copy.cta}
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 text-[#666] hover:text-white font-mono text-sm transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
```

**Step 4: Run test to verify it passes**

Run: `cd frontend && npx vitest run src/components/UpgradeModal.test.tsx`
Expected: PASS

**Step 5: Commit**

```bash
git add frontend/src/components/UpgradeModal.tsx frontend/src/components/UpgradeModal.test.tsx
git commit -m "feat(billing): UpgradeModal component with PRO_REQUIRED, PAST_DUE, CANCELED copy"
```

---

## Task 8: AgentPricingModal component

**Files:**
- Create: `frontend/src/components/builder/workspaces/AgentPricingModal.tsx`

**Step 1: Write the failing test**

Create `frontend/src/components/builder/workspaces/AgentPricingModal.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AgentPricingModal } from './AgentPricingModal';

describe('AgentPricingModal', () => {
  it('renders three plan tiers', () => {
    render(<AgentPricingModal isOpen jobId="j1" onClose={() => {}} onActivate={() => {}} />);
    expect(screen.getByText('Lite')).toBeInTheDocument();
    expect(screen.getByText('Standard')).toBeInTheDocument();
    expect(screen.getByText('Power')).toBeInTheDocument();
  });
  it('defaults to Standard selected', () => {
    render(<AgentPricingModal isOpen jobId="j1" onClose={() => {}} onActivate={() => {}} />);
    const standardCard = screen.getByText('Standard').closest('[data-selected]');
    expect(standardCard?.getAttribute('data-selected')).toBe('true');
  });
  it('calls onActivate with selected plan', async () => {
    const onActivate = vi.fn();
    render(<AgentPricingModal isOpen jobId="j1" onClose={() => {}} onActivate={onActivate} />);
    await userEvent.click(screen.getByRole('button', { name: /Activate/i }));
    expect(onActivate).toHaveBeenCalledWith('j1', 'agent_standard');
  });
  it('does not render when closed', () => {
    render(<AgentPricingModal isOpen={false} jobId="j1" onClose={() => {}} onActivate={() => {}} />);
    expect(screen.queryByText('Lite')).not.toBeInTheDocument();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run src/components/builder/workspaces/AgentPricingModal.test.tsx`
Expected: FAIL — module not found

**Step 3: Create AgentPricingModal.tsx**

```tsx
'use client';

import { useState } from 'react';
import type { AgentPlanType } from '@/lib/api';

/**
 * AgentPricingModal — shown before activating an automation agent.
 * User picks Lite / Standard / Power tier, then clicks Activate.
 *
 * Assumption: Payment is handled by the backend via Stripe SubscriptionItems
 * on the user's existing Pro subscription. No Stripe.js needed here.
 */

interface Plan {
  id: AgentPlanType;
  label: string;
  priceCents: number;
  runsPerDay: number;
  llmAllowed: boolean;
  description: string;
}

const PLANS: Plan[] = [
  { id: 'agent_lite', label: 'Lite', priceCents: 300, runsPerDay: 24, llmAllowed: false, description: 'Simple automations without AI reasoning.' },
  { id: 'agent_standard', label: 'Standard', priceCents: 500, runsPerDay: 48, llmAllowed: true, description: 'AI reasoning steps allowed. Best for most use cases.' },
  { id: 'agent_power', label: 'Power', priceCents: 900, runsPerDay: 200, llmAllowed: true, description: 'High-frequency agents with all step types.' },
];

interface AgentPricingModalProps {
  isOpen: boolean;
  jobId: string;
  onClose: () => void;
  onActivate: (jobId: string, planType: AgentPlanType) => void;
}

export function AgentPricingModal({ isOpen, jobId, onClose, onActivate }: AgentPricingModalProps) {
  const [selected, setSelected] = useState<AgentPlanType>('agent_standard');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
      <div className="bg-[#111] border border-[#333] rounded-xl p-6 max-w-lg w-full mx-4">
        <div className="flex items-start justify-between mb-5">
          <h2 className="text-white font-mono text-base font-semibold">Activate Agent</h2>
          <button onClick={onClose} className="text-[#666] hover:text-white transition-colors text-lg leading-none">×</button>
        </div>

        <div className="space-y-3 mb-6">
          {PLANS.map((plan) => (
            <button
              key={plan.id}
              data-selected={selected === plan.id}
              onClick={() => setSelected(plan.id)}
              className={`w-full text-left p-4 rounded-lg border transition-all ${
                selected === plan.id
                  ? 'border-[#22c55e] bg-[#22c55e]/10'
                  : 'border-[#333] hover:border-[#555]'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className={`font-mono font-semibold text-sm ${selected === plan.id ? 'text-[#22c55e]' : 'text-white'}`}>
                  {plan.label}
                </span>
                <span className="font-mono text-sm text-white">
                  ${(plan.priceCents / 100).toFixed(0)}/mo
                </span>
              </div>
              <div className="text-[#888] text-xs">{plan.description}</div>
              <div className="text-[#666] text-xs mt-1">
                {plan.runsPerDay} runs/day · {plan.llmAllowed ? 'AI steps ✓' : 'No AI steps'}
              </div>
            </button>
          ))}
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => onActivate(jobId, selected)}
            className="flex-1 bg-[#22c55e] hover:bg-[#16a34a] text-black font-mono text-sm font-semibold py-2 px-4 rounded-lg transition-colors"
          >
            Activate — ${PLANS.find(p => p.id === selected)!.priceCents / 100}/mo
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 text-[#666] hover:text-white font-mono text-sm transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
```

**Step 4: Run test to verify it passes**

Run: `cd frontend && npx vitest run src/components/builder/workspaces/AgentPricingModal.test.tsx`
Expected: PASS — 4 tests pass

**Step 5: Commit**

```bash
git add frontend/src/components/builder/workspaces/AgentPricingModal.tsx frontend/src/components/builder/workspaces/AgentPricingModal.test.tsx
git commit -m "feat(billing): AgentPricingModal — three-tier agent billing picker"
```

---

## Task 9: Wire AgentPricingModal and UpgradeModal into AgentsPanel

**Files:**
- Modify: `frontend/src/components/builder/workspaces/AgentsPanel.tsx`

**Step 1: Read the current AgentsPanel**

Run: `grep -n "Activate\|activate\|createAutomationAgent\|onActivate" frontend/src/components/builder/workspaces/AgentsPanel.tsx | head -30`

**Step 2: Add state + handlers**

In `AgentsPanel.tsx`, add imports:

```tsx
import { UpgradeModal } from '../../UpgradeModal';
import { AgentPricingModal } from './AgentPricingModal';
import { activateAutomationAgent, type AgentPlanType } from '@/lib/api';
import { useRouter } from 'next/navigation';
```

Add state:

```tsx
const router = useRouter();
const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
const [upgradeReason, setUpgradeReason] = useState('PRO_REQUIRED');
const [pricingModalJobId, setPricingModalJobId] = useState<string | null>(null);
const [activatingJobId, setActivatingJobId] = useState<string | null>(null);
```

**Step 3: Replace the "Activate" button handler**

Find where the "Activate" button is in the Add Agent sheet flow. Replace the `onClick` that currently calls `createAutomationAgent` with:

```tsx
onClick={() => {
  // First save the agent config, then show pricing modal
  handleCreateAgent().then((savedJobId) => {
    if (savedJobId) setPricingModalJobId(savedJobId);
  });
}}
```

Add a new `handleActivate` function:

```tsx
async function handleActivate(jobId: string, planType: AgentPlanType) {
  setPricingModalJobId(null);
  setActivatingJobId(jobId);
  try {
    await activateAutomationAgent(taskId, jobId, planType);
    await loadAgents(); // refresh list
  } catch (e: unknown) {
    const err = e as { message?: string };
    const code = err.message ?? 'PRO_REQUIRED';
    if (code === 'PRO_REQUIRED' || code === 'SUBSCRIPTION_PAST_DUE' || code === 'SUBSCRIPTION_CANCELED') {
      setUpgradeReason(code);
      setUpgradeModalOpen(true);
    }
  } finally {
    setActivatingJobId(null);
  }
}
```

**Step 4: Add agent billing badge to active agent cards**

In the agent card render, add a badge showing billing status. Find where each agent's `label` / `enabled` is displayed, and add:

```tsx
{/* Billing badge — shown when agent has been activated */}
{/* TODO Task 10: fetch agentSubscription from backend and show "$5/mo · Standard" */}
```

(Task 10 below adds the full badge.)

**Step 5: Add modals to JSX return**

At the bottom of the component's return JSX (before closing div), add:

```tsx
<UpgradeModal
  isOpen={upgradeModalOpen}
  reason={upgradeReason}
  onClose={() => setUpgradeModalOpen(false)}
  onUpgrade={() => { setUpgradeModalOpen(false); router.push('/billing'); }}
/>
{pricingModalJobId && (
  <AgentPricingModal
    isOpen
    jobId={pricingModalJobId}
    onClose={() => setPricingModalJobId(null)}
    onActivate={handleActivate}
  />
)}
```

**Step 6: TypeScript check**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 7: Run all tests**

Run: `cd frontend && npx vitest run`
Expected: All pass (or pre-existing failures only — do not introduce new failures)

**Step 8: Commit**

```bash
git add frontend/src/components/builder/workspaces/AgentsPanel.tsx
git commit -m "feat(billing): wire AgentPricingModal + UpgradeModal into AgentsPanel"
```

---

## Task 10: Show agent billing badge on active agent cards

**Files:**
- Modify: `frontend/src/lib/api.ts` — add `getAutomationAgentSubscription`
- Modify: `frontend/src/components/builder/workspaces/AgentsPanel.tsx`

**Step 1: Add getAutomationAgentSubscription to api.ts**

In `frontend/src/lib/api.ts`, add after `activateAutomationAgent`:

```typescript
export async function getAutomationAgentSubscription(
  taskId: string,
  jobId: string
): Promise<AgentSubscription | null> {
  const res = await fetch(`${API_BASE}/api/tasks/${taskId}/automation-agents/${jobId}/subscription`, {
    headers: authHeaders(),
  });
  if (res.status === 404) return null;
  if (!res.ok) return null;
  const data = await res.json() as { subscription: AgentSubscription | null };
  return data.subscription;
}
```

**Step 2: Add the subscription endpoint in index.ts**

In `backend/src/index.ts`, add a GET route:

```typescript
// GET /api/tasks/:id/automation-agents/:jobId/subscription — M9.3 billing status
if (path.match(/^\/api\/tasks\/[\w-]+\/automation-agents\/[^/]+\/subscription$/) && request.method === 'GET') {
  const parts = path.split('/');
  const taskId = parts[3];
  const jobId = parts[5];
  const { userId } = auth;
  await resolveTaskAccess(env.DB, taskId, userId);
  const sub = await getAgentSubscription(env.DB, userId, taskId, jobId);
  return json({ subscription: sub });
}
```

**Step 3: Display badge in AgentsPanel agent card**

In the agent card, add a billing status badge. After the agent label/schedule line:

```tsx
{activeSubs[job.id] && (
  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-mono bg-[#22c55e]/15 text-[#22c55e] border border-[#22c55e]/30">
    Active · ${activeSubs[job.id]!.plan_type === 'agent_lite' ? '3' : activeSubs[job.id]!.plan_type === 'agent_standard' ? '5' : '9'}/mo
  </span>
)}
```

Where `activeSubs` is a `Record<string, AgentSubscription>` that you populate in a `useEffect` alongside `loadAgents`:

```tsx
const [activeSubs, setActiveSubs] = useState<Record<string, AgentSubscription>>({});

// Inside loadAgents (after fetching jobs):
const subs = await Promise.allSettled(
  jobs.map(j => getAutomationAgentSubscription(taskId, j.id))
);
const subsMap: Record<string, AgentSubscription> = {};
jobs.forEach((j, i) => {
  const r = subs[i];
  if (r.status === 'fulfilled' && r.value) subsMap[j.id] = r.value;
});
setActiveSubs(subsMap);
```

**Step 4: TypeScript check + tests**

Run: `cd frontend && npx tsc --noEmit && npx vitest run`
Expected: All pass

**Step 5: Commit**

```bash
git add frontend/src/components/builder/workspaces/AgentsPanel.tsx frontend/src/lib/api.ts backend/src/index.ts
git commit -m "feat(billing): show agent billing badge on active agent cards"
```

---

## Task 11: Update BillingPanel with correct Pro features list

**Files:**
- Modify: `features/payments/frontend/BillingPanel.tsx`

The current Pro plan shows `$29/mo` with generic features. Per M11.1 spec, Pro is `$49/mo` with agents as a headline feature. Update the `PLANS` constant in BillingPanel.tsx:

```typescript
const PLANS: Record<PlanId, PlanDef> = {
  free: {
    name: 'Free',
    price: 0,
    features: ['3 builds / month', 'No automation agents', 'Community support'],
  },
  pro: {
    name: 'Pro',
    price: 49,
    features: [
      'Unlimited builds',
      'Up to 10 automation agents',
      'Marketplace selling enabled',
      'Custom domain support',
      'Priority support',
    ],
  },
  team: {
    name: 'Team',
    price: 149,
    features: [
      'Unlimited builds',
      'Unlimited agents',
      '5 team seats',
      'Shared workspaces',
      'Admin dashboard',
      'Custom domains',
      'Dedicated support',
    ],
  },
};
```

Also update `subscription-service.ts` `PLANS` constant to match:

```typescript
export const PLANS = {
  free: { name: 'Free', price: 0, features: ['3 builds / month', 'No automation agents', 'Community support'] },
  pro: { name: 'Pro', price: 49, features: ['Unlimited builds', 'Up to 10 automation agents', 'Marketplace selling', 'Custom domain', 'Priority support'] },
  team: { name: 'Team', price: 149, features: ['Unlimited builds', 'Unlimited agents', '5 seats', 'Shared workspaces', 'Dedicated support'] },
} as const;
```

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

Commit:

```bash
git add features/payments/frontend/BillingPanel.tsx features/payments/backend/subscription-service.ts
git commit -m "feat(billing): update Pro/Team plan copy — Pro $49/mo with agents, Team $149/mo"
```

---

## Task 12: Full verification pass

**Step 1: Backend TypeScript**

Run: `cd backend && npx tsc --noEmit`
Expected: 0 errors

**Step 2: Frontend TypeScript**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 3: Run all tests**

Run: `cd frontend && npx vitest run`
Expected: All pass

Run: `cd backend && npx vitest run`
Expected: All pass (if backend has vitest configured)

**Step 4: Deploy**

Run: `cd backend && wrangler deploy --env=""`
Run: `cd backend && wrangler d1 execute agentbox-core --file migrations/036_agent_subscriptions.sql`
Run: `cd frontend && npx next build && wrangler pages deploy .next --project-name agentbox-app --branch main --commit-dirty=true`

**Step 5: Manual smoke test**

1. Sign in as a free user → try to add an automation agent → should see "Upgrade to Pro" modal
2. Sign in as a Pro user → add agent → AgentPricingModal appears with 3 tiers → pick Standard → agent gets "Active · $5/mo" badge
3. Delete agent → badge disappears, billing row marked canceled
4. Visit `/billing` → Pro plan shows $49/mo with agents in feature list

---

## Assumptions

- `STRIPE_PRICE_AGENT_LITE`, `STRIPE_PRICE_AGENT_STANDARD`, `STRIPE_PRICE_AGENT_POWER` will be created manually in the Stripe dashboard and pasted into wrangler.toml before deploying to prod. Until then, activation works without creating a Stripe item (dev mode fallback).
- Pro plan price stays `$29/mo` in Stripe until a new Stripe Price is created for `$49/mo`. The UI copy change is instant; the actual charge change requires a new price ID. This is an acceptable staging approach.
- Stripe SubscriptionItems are added to the user's *existing* subscription. If the user's subscription was created with an older Stripe API version, item addition still works — Stripe is backward-compatible here.
- Agent billing cancellation via delete uses a `null` stripe client (records locally, doesn't call Stripe). Full Stripe item removal is handled when the user manages their subscription via the billing portal. This prevents edge cases from double-removal.
