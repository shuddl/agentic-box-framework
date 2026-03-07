# Integrate Stage 2 and Billing Branches Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Surgically apply unmerged features from two old worktree branches (`stage2-mvp-exec` and `worktree-agent-aa361493`) onto current main without merging the branches directly (they diverged before V3 and would regress hundreds of files).

**Architecture:** All branches were created as worktrees before the V3 production merge. Direct `git merge` would import stale code from before V3. Instead: create a fresh integration branch off current main, then use `git checkout <sha> -- <path>` for new files and targeted code insertion for shared files.

**Tech Stack:** TypeScript, Next.js (frontend), Cloudflare Workers (backend), vitest + node:test (backend tests), React Testing Library (frontend tests)

---

## Branch Audit — What Goes Where

| Branch | Status | Action |
|---|---|---|
| `stage2-mvp-exec` | 1 commit not on main — Stage 2 Shopify workflow | Cherry-pick specific files |
| `worktree-agent-aa361493` | 1 commit not on main — billing plan gating + PlanSelector | Cherry-pick specific files |
| `worktree-agent-ac70102a` | ControlPanel + SpecialistAgentsPanel already on main | Skip |
| `worktree-agent-a4bc497d` | Agency delivery already on main | Skip |
| `codex/paid-pilot-v1-impl` | Old Feb 17 planning docs + binary PDFs | Skip |
| `feat/v3-production-launch` | Already merged to main | Skip |

---

## Pre-flight

### Task 0: Handle uncommitted changes and create integration branch

**Files:**
- Check: `frontend/src/hooks/useStreamToChat.ts` (has uncommitted changes)

**Step 1: Stash the uncommitted change**

```bash
git stash push -m "useStreamToChat uncommitted" -- frontend/src/hooks/useStreamToChat.ts
```

**Step 2: Confirm clean working tree**

```bash
git status
```

Expected: clean.

**Step 3: Create the integration branch**

```bash
git checkout -b integration/stage2-billing
```

**Step 4: Verify we're on main's tip**

```bash
git log --oneline -3
```

Expected: top commit is `08a1232 docs(plan): Tier 1 build loop fixes implementation plan`.

---

## Part 1: Stage 2 Shopify Workflow (from `stage2-mvp-exec`, commit `584881e`)

**What the stage2 commit adds that is NOT already on main:**
- Full `backend/src/stage2/routes.ts` (main has 14-line stub, branch has 651-line implementation)
- `frontend/src/features/stage2/StudioWorkflow.tsx` (new)
- `frontend/src/features/stage2/state-machine.ts` (new)
- `frontend/src/features/stage2/__tests__/state-machine.test.ts` (new)
- `isPublishTerminalStatus` helper in `frontend/src/lib/api.ts`
- `StudioWorkflow` render in `frontend/src/app/page.tsx`
- Stage 2 reliability test in `backend/tests/api-contracts.test.mjs`
- `docs/observability.md` (new)

**What is already on main (no action needed):**
- `backend/src/env.ts` additions (`isAllowedOrigin`, `resolveAllowedOrigin`) — already there
- `backend/src/orchestrator/TaskOrchestrator.ts` CORS change — already applied
- `frontend/src/lib/stage2-contracts.ts` — already exists
- All Stage 2 API client functions (`createStudioSession`, `getShopifyConnection`, etc.) — already in `api.ts`

---

### Task 1: Bring in the full Stage 2 backend routes implementation

**Files:**
- Replace: `backend/src/stage2/routes.ts`

**Step 1: Check out the file directly from the stage2 commit**

```bash
git checkout 584881e -- backend/src/stage2/routes.ts
```

**Step 2: Verify the file was updated**

```bash
wc -l backend/src/stage2/routes.ts
```

Expected: ~651 lines (was 14 before).

**Step 3: Run the backend TypeScript check**

```bash
cd backend && npx tsc --noEmit
```

Expected: no errors.

**Step 4: Commit**

```bash
git add backend/src/stage2/routes.ts
git commit -m "feat(stage2): full routes implementation — render, publish, Shopify connect"
```

---

### Task 2: Bring in the Stage 2 frontend components

**Files:**
- Create: `frontend/src/features/stage2/StudioWorkflow.tsx`
- Create: `frontend/src/features/stage2/state-machine.ts`
- Create: `frontend/src/features/stage2/__tests__/state-machine.test.ts`

**Step 1: Check out the three new files from the stage2 commit**

```bash
git checkout 584881e -- \
  frontend/src/features/stage2/StudioWorkflow.tsx \
  frontend/src/features/stage2/state-machine.ts \
  "frontend/src/features/stage2/__tests__/state-machine.test.ts"
```

**Step 2: Verify the files exist**

```bash
ls -la frontend/src/features/stage2/
```

Expected: `StudioWorkflow.tsx`, `state-machine.ts`, `__tests__/` directory with `state-machine.test.ts`.

**Step 3: Run TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors. If you see an error about missing types, check that `frontend/src/lib/stage2-contracts.ts` exists (it should — it's already on main).

**Step 4: Run the state machine tests**

```bash
cd frontend && npx vitest run src/features/stage2
```

Expected: all pass.

**Step 5: Commit**

```bash
git add frontend/src/features/stage2/
git commit -m "feat(stage2): StudioWorkflow component + state machine"
```

---

### Task 3: Add `isPublishTerminalStatus` to api.ts

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Step 1: Find the insertion point**

Open `frontend/src/lib/api.ts`. Search for `getPublishJob`. It should look like:

```typescript
export async function getPublishJob(publishJobId: string): Promise<PublishResponse> {
  const path = STAGE2_ROUTE_MAP.getPublishJob(publishJobId);
  return request<PublishResponse>(path);
}
```

**Step 2: Add the helper immediately after `getPublishJob`**

Add after the closing `}` of `getPublishJob`:

```typescript

export function isPublishTerminalStatus(status: PublishResponse['status']): boolean {
  return status === 'published' || status === 'failed';
}
```

**Step 3: Run TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors.

**Step 4: Commit**

```bash
git add frontend/src/lib/api.ts
git commit -m "feat(stage2): add isPublishTerminalStatus helper to api.ts"
```

---

### Task 4: Wire StudioWorkflow into page.tsx (feature-flagged)

**Files:**
- Modify: `frontend/src/app/page.tsx`

**Step 1: Read the current page.tsx**

Open `frontend/src/app/page.tsx`. It is ~60 lines. The `AuthGatedApp` function has a `SignedIn` block.

**Step 2: Add the import at the top**

After the existing imports (after `import { useRouter } from 'next/navigation';`), add:

```typescript
import { StudioWorkflow } from '@/features/stage2/StudioWorkflow';
```

**Step 3: Add the feature-flagged render inside `AuthGatedApp`**

Find the `<SignedIn>` block:

```tsx
<SignedIn>
  {selectedProjectId ? (
    <BuilderView key={selectedProjectId} clerkEnabled={true} />
  ) : (
    <HomeView clerkEnabled={true} />
  )}
</SignedIn>
```

Replace with:

```tsx
<SignedIn>
  {selectedProjectId ? (
    <BuilderView key={selectedProjectId} clerkEnabled={true} />
  ) : (
    <HomeView clerkEnabled={true} />
  )}
  {/* Stage 2 Shopify workflow — pilot accounts only */}
  {process.env.NEXT_PUBLIC_STAGE2_ENABLED === 'true' && <StudioWorkflow />}
</SignedIn>
```

**Step 4: Document the env var in `.env.example`**

Open `frontend/.env.example`. If `NEXT_PUBLIC_STAGE2_ENABLED` is not already there, append:

```
# Stage 2 Shopify workflow — set to 'true' for pilot accounts only
NEXT_PUBLIC_STAGE2_ENABLED=false
```

**Step 5: Run TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors.

**Step 6: Commit**

```bash
git add frontend/src/app/page.tsx frontend/.env.example
git commit -m "feat(stage2): render StudioWorkflow in page.tsx behind NEXT_PUBLIC_STAGE2_ENABLED"
```

---

### Task 5: Add stage2 reliability test and observability doc

**Files:**
- Modify: `backend/tests/api-contracts.test.mjs`
- Create: `docs/observability.md`

**Step 1: Check out observability.md from the stage2 commit**

```bash
git checkout 584881e -- docs/observability.md
```

**Step 2: Add the stage2 test to api-contracts.test.mjs**

Open `backend/tests/api-contracts.test.mjs`. At the end of the file (before any closing or after the last `test(...)` block), add:

```javascript
test('stage 2 render and publish reliability guards are present', () => {
  const stage2Source = readFileSync(new URL('../src/stage2/routes.ts', import.meta.url), 'utf8');
  assert.match(stage2Source, /Idempotency-Key/);
  assert.match(stage2Source, /stage2\.render\.idempotent_hit/);
  assert.match(stage2Source, /stage2\.render\.created/);
  assert.match(stage2Source, /stage2\.render\.completed/);
  assert.match(stage2Source, /Render is not completed/);
  assert.match(stage2Source, /stage2\.error\.publish_invalid_render/);
  assert.match(stage2Source, /stage2\.publish\.created/);
  assert.match(stage2Source, /stage2\.publish\.completed/);
  assert.match(stage2Source, /'queued'/);
  assert.match(stage2Source, /'pushing'/);
  assert.match(stage2Source, /'published'/);
});
```

> **Note:** The `readFileSync` import must already be present at the top of the test file. If it is not, add `import { readFileSync } from 'fs';` at the top.

**Step 3: Run the test to verify it passes**

```bash
cd backend && node --test tests/api-contracts.test.mjs
```

Expected: all pass (including the new stage2 test).

**Step 4: Commit**

```bash
git add backend/tests/api-contracts.test.mjs docs/observability.md
git commit -m "test(stage2): reliability guard assertions in api-contracts + observability doc"
```

---

## Part 2: Billing Plan Gating (from `worktree-agent-aa361493`, commit `67a4979`)

**What the billing commit adds that is NOT already on main:**
- `GET /api/user/plan` handler (returns plan, limits, upgradeCta)
- Plan-gating for agent creation and custom domain routes
- Free-tier build limit (3/month) inside `handleCreateTask`
- `getPlan()` and `requirePlan()` helpers defined inline in `index.ts`
  - NOTE: `requirePlan` is already imported from `features/payments/backend/subscription-service` on main. The billing commit defines its own inline `getPlan` — add it without removing the existing import.
- `features/billing/frontend/PlanSelector.tsx` (new file)
- `frontend/src/app/billing/page.tsx` (main has a 13-line stub using `BillingPanel` — replace with the full implementation)
- `frontend/src/components/UpgradePrompt.tsx` (new)
- `UserPlan` interface + `getUserPlan()` in `frontend/src/lib/api.ts`
- 403 structured error handling for `upgrade_required` / `build_limit_reached` in `api.ts`
- "Plan" link in TopBar
- "Billing" link in HomeView

**What is already on main (no action needed):**
- `@features/*` path alias in `frontend/tsconfig.json` and `frontend/next.config.mjs`

---

### Task 6: Add `getPlan` helper and plan route + gating to backend/src/index.ts

**Files:**
- Modify: `backend/src/index.ts`

This task makes three insertions at three different locations in `index.ts`.

**Step 1: Add the `getPlan` function near the end of the file**

Open `backend/src/index.ts`. Search for `function withCors(` — this is near the end of the file. Immediately **before** `function withCors(`, insert:

```typescript
// ── Plan helper ───────────────────────────────────────────────────────────
// Reads plan from subscriptions table. Defaults to 'free' if no row exists.
// Note: requirePlan() is imported from subscription-service above.

async function getPlan(userId: string, db: D1Database): Promise<string> {
  try {
    const sub = await db
      .prepare('SELECT plan FROM subscriptions WHERE user_id = ? LIMIT 1')
      .bind(userId)
      .first<{ plan: string }>();
    return sub?.plan ?? 'free';
  } catch {
    return 'free';
  }
}

```

**Step 2: Add the `GET /api/user/plan` route handler**

Find the health-check handler block. It looks like:

```typescript
if (path === '/api/health' && request.method === 'GET') {
  return json(request, env, { status: 'ok', timestamp: new Date().toISOString(), version: '1.1.0' });
}
```

Immediately **after** the health check block (after its closing `}`), insert:

```typescript

        // ── Plan helpers ──────────────────────────────────────────────────────
        if (path === '/api/user/plan' && request.method === 'GET') {
          const plan = await getPlan(requestContext.userId, env.DB);
          const sub = await env.DB
            .prepare('SELECT * FROM subscriptions WHERE user_id = ? LIMIT 1')
            .bind(requestContext.userId)
            .first<{ plan: string; status: string; stripe_subscription_id: string | null; created_at: string }>();

          const monthlyBuilds = await env.DB
            .prepare("SELECT COUNT(*) as n FROM tasks WHERE user_id = ? AND created_at >= date('now','start of month')")
            .bind(requestContext.userId)
            .first<{ n: number }>();

          console.log('plan_api_get', { userId: requestContext.userId, plan });
          return json(request, env, {
            plan,
            status: sub?.status ?? 'inactive',
            stripeSubscriptionId: sub?.stripe_subscription_id ?? null,
            limits: {
              buildsPerMonth: plan === 'free' ? 3 : -1,
              buildsUsedThisMonth: monthlyBuilds?.n ?? 0,
              agents: plan === 'free' ? 0 : plan === 'pro' ? 10 : plan === 'team' ? 25 : -1,
              customDomain: plan !== 'free',
              marketplaceSelling: plan !== 'free',
            },
            upgradeCta: plan === 'free'
              ? 'Upgrade to Pro — $49/mo for unlimited builds, 10 agents, and custom domains'
              : null,
          });
        }

        // ── Plan-gating: agent creation requires Pro ───────────────────────
        if (path.match(/^\/api\/tasks\/[^/]+\/automation-agents$/) && request.method === 'POST') {
          const plan = await getPlan(requestContext.userId, env.DB);
          if (!requirePlan(plan, 'pro')) {
            console.log('plan_gate_blocked', { route: 'create_agent', userId: requestContext.userId, plan });
            return json(request, env, {
              error: 'upgrade_required',
              plan,
              minPlan: 'pro',
              message: 'Creating agents requires Pro plan ($49/mo)',
            }, 403);
          }
        }

        // ── Plan-gating: custom domain requires Pro ────────────────────────
        if (path.match(/^\/api\/tasks\/[^/]+\/custom-domain$/) && request.method === 'POST') {
          const plan = await getPlan(requestContext.userId, env.DB);
          if (!requirePlan(plan, 'pro')) {
            console.log('plan_gate_blocked', { route: 'custom_domain', userId: requestContext.userId, plan });
            return json(request, env, {
              error: 'upgrade_required',
              plan,
              minPlan: 'pro',
              message: 'Custom domains require Pro plan ($49/mo)',
            }, 403);
          }
        }
```

**Step 3: Add build limit check inside `handleCreateTask`**

Search for `handleCreateTask`. Inside it, find the rate-limit check:

```typescript
return json(request, env, { error: 'Rate limit exceeded: max 200 goals/day' }, 429);
```

Immediately **after** that entire `if` block (after its `}`), insert:

```typescript

  // ── Free plan: 3 builds/month limit ───────────────────────────────────
  const userPlan = await getPlan(requestContext.userId, env.DB);
  if (userPlan === 'free') {
    const thisMonth = await env.DB
      .prepare("SELECT COUNT(*) as n FROM tasks WHERE user_id = ? AND created_at >= date('now','start of month')")
      .bind(requestContext.userId)
      .first<{ n: number }>();
    if ((thisMonth?.n ?? 0) >= 3) {
      console.log('plan_gate_blocked', { route: 'create_task', userId: requestContext.userId, plan: userPlan, buildsThisMonth: thisMonth?.n });
      return json(request, env, {
        error: 'build_limit_reached',
        plan: userPlan,
        limit: 3,
        message: 'Free plan: 3 builds/month. Upgrade to Pro for unlimited builds.',
      }, 403);
    }
  }
```

**Step 4: Run the backend TypeScript check**

```bash
cd backend && npx tsc --noEmit
```

Expected: no errors. If you see `getPlan is not defined`, verify the function was inserted at the top level (inside the module but outside any other function).

**Step 5: Run backend integration tests**

```bash
cd backend && node --test tests/api-contracts.test.mjs
```

Expected: all pass.

**Step 6: Commit**

```bash
git add backend/src/index.ts
git commit -m "feat(billing): GET /api/user/plan, plan gating, free-tier build limit"
```

---

### Task 7: Bring in the new billing frontend files

**Files:**
- Create: `features/billing/frontend/PlanSelector.tsx`
- Replace: `frontend/src/app/billing/page.tsx`
- Create: `frontend/src/components/UpgradePrompt.tsx`

**Step 1: Check out the three files from the billing commit**

```bash
git checkout 67a4979 -- \
  features/billing/frontend/PlanSelector.tsx \
  frontend/src/app/billing/page.tsx \
  frontend/src/components/UpgradePrompt.tsx
```

**Step 2: Verify the files**

```bash
wc -l features/billing/frontend/PlanSelector.tsx frontend/src/app/billing/page.tsx frontend/src/components/UpgradePrompt.tsx
```

Expected: ~192, ~178, ~58 lines respectively.

**Step 3: Run TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors. The billing page imports `PlanSelector` via `@features/billing/frontend/PlanSelector` — this alias is already in `tsconfig.json` and `next.config.mjs` on main.

**Step 4: Commit**

```bash
git add features/billing/frontend/PlanSelector.tsx frontend/src/app/billing/page.tsx frontend/src/components/UpgradePrompt.tsx
git commit -m "feat(billing): PlanSelector, full billing page, UpgradePrompt component"
```

---

### Task 8: Add billing types + getUserPlan + 403 error handling to api.ts

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Step 1: Add the `UserPlan` interface and `getUserPlan` function**

Open `frontend/src/lib/api.ts`. Find a logical end-of-file location (or the billing section if there is one). Append:

```typescript
// ── Billing / Plan ────────────────────────────────────────────────────────
// Mirrors the shape returned by GET /api/user/plan.
// -1 in numeric limit fields means "unlimited".

export interface UserPlan {
  plan: string;
  status: string;
  stripeSubscriptionId: string | null;
  limits: {
    buildsPerMonth: number;
    buildsUsedThisMonth: number;
    agents: number;
    customDomain: boolean;
    marketplaceSelling: boolean;
  };
  upgradeCta: string | null;
}

export async function getUserPlan(): Promise<UserPlan> {
  return request<UserPlan>('/api/user/plan');
}
```

**Step 2: Add structured 403 error handling to the `request()` function**

Open `frontend/src/lib/api.ts`. Find the `request()` function. Inside it, find the section that handles non-ok responses — it likely looks something like:

```typescript
if (!res.ok) {
  const err = await res.json().catch(() => ({ error: 'Request failed' })) as { error?: string; ... };
  throw new ApiError(res.status, err.error ?? 'Request failed', err.error);
}
```

Add the 403 structured error handling **before** the generic throw, so it becomes:

```typescript
if (!res.ok) {
  const err = await res.json().catch(() => ({ error: 'Request failed' })) as {
    error?: string;
    plan?: string;
    minPlan?: string;
    message?: string;
    code?: string;
    limit?: number;
  };

  // Surface upgrade-required and build-limit errors with structured metadata
  // so callers can render an UpgradePrompt component with the right context.
  if (res.status === 403 && (err.error === 'upgrade_required' || err.error === 'build_limit_reached')) {
    const upgradeErr = new ApiError(
      403,
      err.message ?? 'Upgrade required',
      err.error
    ) as ApiError & { plan: string; minPlan: string };
    upgradeErr.plan = err.plan ?? 'free';
    upgradeErr.minPlan = err.minPlan ?? 'pro';
    throw upgradeErr;
  }

  throw new ApiError(res.status, err.error ?? 'Request failed', err.error);
}
```

> If the existing error handling already destructures `err.message`, `err.code`, etc., just add the 403 guard block before the existing `throw` — don't duplicate the `err` declaration.

**Step 3: Run TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors.

**Step 4: Commit**

```bash
git add frontend/src/lib/api.ts
git commit -m "feat(billing): UserPlan type, getUserPlan(), 403 upgrade error handling"
```

---

### Task 9: Add Plan link to TopBar and Billing link to HomeView

**Files:**
- Modify: `frontend/src/components/builder/TopBar.tsx`
- Modify: `frontend/src/components/home/HomeView.tsx`

#### TopBar — Plan link

**Step 1: Add `Link` import to TopBar.tsx**

Open `frontend/src/components/builder/TopBar.tsx`. Check if `Link` from `next/link` is already imported. If not, add:

```typescript
import Link from 'next/link';
```

**Step 2: Find the right-side button group in TopBar**

Search for `<SignedIn>` block containing `<UserButton`. The area just before `<UserButton>` has the right-side controls. Find the `<div className="flex items-center gap-2">` that wraps the right side (around line 201 or wherever the right-side controls start).

Add the Plan link inside `<SignedIn>`, before `<UserButton>`:

```tsx
<SignedIn>
  <Link
    href="/billing"
    className="flex h-7 items-center border border-[var(--border)] px-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
    title="Billing & Plan"
  >
    Plan
  </Link>
  <UserButton afterSignOutUrl="/sign-in" />
</SignedIn>
```

> The `<SignedIn>` block with `<UserButton>` is near the bottom of the component's right side.

#### HomeView — Billing link

**Step 3: Add `Link` import to HomeView.tsx**

Open `frontend/src/components/home/HomeView.tsx`. Check if `Link` from `next/link` is already imported. If not, add it.

**Step 4: Find the Recent Projects section header**

Search for `Recent projects` text:

```tsx
<span className="type-mono-label">Recent projects</span>
<div className="flex-1 h-px bg-[var(--border)] animate-line-draw" .../>
```

Add the Billing link after the divider, inside the same `div.mb-6.flex`:

```tsx
<div className="mb-6 flex items-center gap-4">
  <span className="type-mono-label">Recent projects</span>
  <div className="flex-1 h-px bg-[var(--border)] animate-line-draw" style={{ animationDelay: '600ms' }} />
  <Link
    href="/billing"
    className="shrink-0 font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition-colors"
  >
    Billing
  </Link>
</div>
```

**Step 5: Run TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors.

**Step 6: Commit**

```bash
git add frontend/src/components/builder/TopBar.tsx frontend/src/components/home/HomeView.tsx
git commit -m "feat(billing): Plan link in TopBar, Billing link in HomeView"
```

---

## Part 3: Verification

### Task 10: Run all tests

**Step 1: Frontend tests**

```bash
cd frontend && npm test
```

Expected: all pass.

**Step 2: Backend integration tests**

```bash
cd backend && node --test tests/api-contracts.test.mjs
```

Expected: all pass including the new stage2 test.

**Step 3: Backend vitest tests**

```bash
cd backend && npx vitest run
```

Expected: all pass.

**Step 4: TypeScript check both sides**

```bash
cd frontend && npx tsc --noEmit && cd ../backend && npx tsc --noEmit
```

Expected: no errors on either side.

---

### Task 11: Restore the stashed change and merge to main

**Step 1: Pop the stash**

```bash
git stash pop
```

**Step 2: Check what was stashed**

```bash
git diff frontend/src/hooks/useStreamToChat.ts
```

Review the change. If it's intentional work, commit it:

```bash
git add frontend/src/hooks/useStreamToChat.ts
git commit -m "fix(hooks): [describe the useStreamToChat change]"
```

If it was accidental or already merged elsewhere, revert it:

```bash
git checkout -- frontend/src/hooks/useStreamToChat.ts
```

**Step 3: Merge the integration branch to main**

```bash
git checkout main
git merge --no-ff integration/stage2-billing -m "feat: integrate Stage 2 workflow and billing plan gating"
```

Expected: clean fast-forward or merge commit with no conflicts.

**Step 4: Run a final smoke test on main**

```bash
cd frontend && npm test
cd backend && node --test tests/api-contracts.test.mjs && npx vitest run
```

Expected: all pass.

**Step 5: Delete the integration branch**

```bash
git branch -d integration/stage2-billing
```

---

## Assumptions

1. `team` plan agent limit is 25 (halfway between pro=10 and business=unlimited). Change the `agents: ... plan === 'team' ? 25 : -1` line in Task 6 and the PlanSelector display text if the product has a different number.
2. `NEXT_PUBLIC_STAGE2_ENABLED=false` is the correct default. Pilot accounts will need it set to `true` in their Cloudflare Pages env config. Backend Stage 2 endpoints are auth-protected but not plan-gated (Stage 2 is a separate product tier handled outside the current plan system).
3. The billing page upgrade CTA sends users to email support (mailto) — Stripe self-serve checkout is deferred to M11.2.
4. The `requirePlan` already imported from `features/payments/backend/subscription-service` and the inline `getPlan` in Task 6 do not conflict — `requirePlan` from subscription-service takes `(plan, sub)` while the plan-gate calls use `getPlan(userId, db)` to fetch the plan first.
