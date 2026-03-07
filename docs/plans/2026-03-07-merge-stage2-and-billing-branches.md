# Merge stage2-mvp-exec and worktree-agent-aa361493 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the 3 blocking issues on each of two branches so they can be cleanly merged into `main`.

**Architecture:** Each branch is worked on independently in sequence. Fix the exact issues identified in code review, run existing tests to confirm nothing regressed, then merge to main. No new features — surgical fixes only.

**Tech Stack:** TypeScript, Next.js (frontend), Cloudflare Workers (backend), vitest (both), React Testing Library (frontend)

---

## Branch 1: `stage2-mvp-exec` (3 fixes)

### Task 1: Gate `StudioWorkflow` behind `NEXT_PUBLIC_STAGE2_ENABLED`

**Context:** `StudioWorkflow` is unconditionally rendered for every user on every page load and fires `getShopifyConnection()` on mount. It must be hidden by default and only shown for Stage 2 pilot users.

**Files:**
- Modify: `frontend/src/app/page.tsx` (line 1296 — the `<StudioWorkflow />` render)
- Modify: `frontend/.env.example` (add the new flag)

**Step 1: Check out the branch**

```bash
git checkout stage2-mvp-exec
```

**Step 2: Wrap the render in a feature-flag check**

Open `frontend/src/app/page.tsx`. Find line 1296:

```tsx
<StudioWorkflow />
```

Replace with:

```tsx
{process.env.NEXT_PUBLIC_STAGE2_ENABLED === 'true' && <StudioWorkflow />}
```

**Step 3: Document the env var in `.env.example`**

Open `frontend/.env.example`. If a `NEXT_PUBLIC_STAGE2_ENABLED` line doesn't already exist, append:

```
# Stage 2 Shopify workflow — set to 'true' for pilot accounts only
NEXT_PUBLIC_STAGE2_ENABLED=false
```

**Step 4: Run the frontend type-check to confirm no TypeScript errors**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors.

**Step 5: Run existing frontend tests**

```bash
cd frontend && npm test
```

Expected: all tests pass (StudioWorkflow has no direct test file — we're just confirming no regressions in other tests).

**Step 6: Commit**

```bash
git add frontend/src/app/page.tsx frontend/.env.example
git commit -m "fix(stage2): gate StudioWorkflow behind NEXT_PUBLIC_STAGE2_ENABLED"
```

---

### Task 2: Add behavioral unit tests for `isAllowedOrigin` and `isPagesPreviewMatch`

**Context:** The CORS helpers in `backend/src/env.ts` only have structural presence-checks (string matching in `api-contracts.test.mjs`). The `isPagesPreviewMatch` function has undocumented subdomain-of-pages-subdomain behavior. We need real behavioral unit tests in vitest.

**Files:**
- Create: `backend/src/env.test.ts`

**Step 1: Write the failing tests**

Create `backend/src/env.test.ts` with this content:

```typescript
import { describe, it, expect } from 'vitest';
import { isAllowedOrigin, resolveAllowedOrigin } from './env';

describe('isAllowedOrigin', () => {
  it('returns true for an exact match', () => {
    expect(isAllowedOrigin('https://app.example.com', ['https://app.example.com'])).toBe(true);
  });

  it('returns false when origin is not in the list', () => {
    expect(isAllowedOrigin('https://evil.com', ['https://app.example.com'])).toBe(false);
  });

  it('returns false for empty allowedOrigins', () => {
    expect(isAllowedOrigin('https://app.example.com', [])).toBe(false);
  });

  it('returns false for empty origin string', () => {
    expect(isAllowedOrigin('', ['https://app.example.com'])).toBe(false);
  });

  it('matches wildcard *.example.com against https subdomain', () => {
    expect(
      isAllowedOrigin('https://foo.example.com', ['https://*.example.com'])
    ).toBe(true);
  });

  it('rejects http:// when wildcard is https://', () => {
    expect(
      isAllowedOrigin('http://foo.example.com', ['https://*.example.com'])
    ).toBe(false);
  });

  it('matches a pages.dev subdomain when allowed is the root pages.dev hostname', () => {
    // isPagesPreviewMatch: origin.hostname.endsWith(`.${allowed.hostname}`)
    // so myapp-pr123.myapp.pages.dev matches allowed myapp.pages.dev
    expect(
      isAllowedOrigin('https://myapp-pr123.myapp.pages.dev', ['https://myapp.pages.dev'])
    ).toBe(true);
  });

  it('does not match a pages.dev domain under a different parent', () => {
    expect(
      isAllowedOrigin('https://evil.pages.dev', ['https://myapp.pages.dev'])
    ).toBe(false);
  });

  it('returns true for exact pages.dev match', () => {
    expect(
      isAllowedOrigin('https://myapp.pages.dev', ['https://myapp.pages.dev'])
    ).toBe(true);
  });

  it('does not match non-pages.dev URL via isPagesPreviewMatch', () => {
    // isPagesPreviewMatch requires allowed.hostname to end with .pages.dev
    expect(
      isAllowedOrigin('https://sub.example.com', ['https://example.com'])
    ).toBe(false);
  });
});

describe('resolveAllowedOrigin', () => {
  it('returns the matching origin when it is allowed', () => {
    expect(
      resolveAllowedOrigin('https://app.example.com', ['https://app.example.com', 'https://other.com'])
    ).toBe('https://app.example.com');
  });

  it('returns the first allowed origin when the origin is not allowed', () => {
    expect(
      resolveAllowedOrigin('https://evil.com', ['https://app.example.com'])
    ).toBe('https://app.example.com');
  });

  it('returns null when origin is not allowed and list is empty', () => {
    expect(resolveAllowedOrigin('https://evil.com', [])).toBeNull();
  });

  it('returns null when origin is null and list is empty', () => {
    expect(resolveAllowedOrigin(null, [])).toBeNull();
  });

  it('returns first allowed origin when origin is null', () => {
    expect(resolveAllowedOrigin(null, ['https://app.example.com'])).toBe('https://app.example.com');
  });
});
```

**Step 2: Run tests to verify they fail (no env.ts yet on the test runner)**

```bash
cd backend && npx vitest run src/env.test.ts
```

Expected: some tests fail because `isAllowedOrigin` doesn't exist as an import yet — or they all pass immediately because the functions already exist. If they all pass immediately, that's fine — move to step 3.

**Step 3: Verify all env tests pass**

```bash
cd backend && npx vitest run src/env.test.ts
```

Expected: all tests PASS. If any fail, read the failure message and fix the test assertion (the implementation is already written — we are documenting its behavior, not changing it).

**Step 4: Run all backend vitest tests to confirm no regressions**

```bash
cd backend && npx vitest run
```

Expected: all tests pass.

**Step 5: Commit**

```bash
git add backend/src/env.test.ts
git commit -m "test(backend): behavioral unit tests for isAllowedOrigin and resolveAllowedOrigin"
```

---

### Task 3: Replace inline terminal status check with `isPublishTerminalStatus`

**Context:** `api.ts` exports `isPublishTerminalStatus` but `StudioWorkflow.tsx` duplicates the check inline (`finalStatus === 'published' || finalStatus === 'failed'`). Replace the inline check with the exported helper to keep them in sync.

**Files:**
- Modify: `frontend/src/features/stage2/StudioWorkflow.tsx` (line 193)

**Step 1: Find the import block in StudioWorkflow.tsx**

Open `frontend/src/features/stage2/StudioWorkflow.tsx`. Find the import from `@/lib/api` at the top of the file (around line 10-15). It should look something like:

```typescript
import {
  getShopifyConnection,
  // ... other imports
} from '@/lib/api';
```

Add `isPublishTerminalStatus` to that import list.

**Step 2: Replace the inline check**

Find line 193 (approximately):

```typescript
if (finalStatus === 'published' || finalStatus === 'failed') break;
```

Replace with:

```typescript
if (isPublishTerminalStatus(finalStatus)) break;
```

**Step 3: Run TypeScript type-check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors.

**Step 4: Run frontend tests**

```bash
cd frontend && npm test
```

Expected: all pass.

**Step 5: Commit**

```bash
git add frontend/src/features/stage2/StudioWorkflow.tsx
git commit -m "fix(stage2): use isPublishTerminalStatus helper instead of inline check"
```

---

### Task 4: Merge `stage2-mvp-exec` into `main`

**Step 1: Switch to main and pull latest**

```bash
git checkout main
git pull
```

**Step 2: Merge the branch**

```bash
git merge stage2-mvp-exec
```

Expected: clean merge, no conflicts. If there are conflicts in `frontend/src/app/page.tsx` or `frontend/src/lib/api.ts`, they will be in sections not touched by main — resolve by accepting both changes.

**Step 3: Run all tests on the merged result**

```bash
cd frontend && npm test
cd backend && npx vitest run
```

Expected: all pass.

**Step 4: Delete the branch**

```bash
git branch -d stage2-mvp-exec
```

---

## Branch 2: `worktree-agent-aa361493` (3 fixes)

### Task 5: Fix the plan gate regex for automation agents

**Context:** The gate that enforces Pro plan for agent creation matches `POST /api/tasks/:id/agents` but the real endpoint on main is `POST /api/tasks/:id/automation-agents`. The gate never fires in practice — agent creation is completely ungated.

**Files:**
- Modify: `backend/src/index.ts` (line 140 — the agent gate regex)

**Step 1: Check out the branch**

```bash
git checkout worktree-agent-aa361493
```

**Step 2: Find and fix the wrong regex**

Open `backend/src/index.ts`. Find line ~140:

```typescript
if (path.match(/^\/api\/tasks\/[^/]+\/agents$/) && request.method === 'POST') {
```

Replace with:

```typescript
if (path.match(/^\/api\/tasks\/[^/]+\/automation-agents$/) && request.method === 'POST') {
```

**Step 3: Run the backend integration tests to confirm the route still exists**

```bash
cd backend && node --test tests/api-contracts.test.mjs
```

Expected: all tests pass.

**Step 4: Commit**

```bash
git add backend/src/index.ts
git commit -m "fix(billing): plan gate regex — /automation-agents not /agents"
```

---

### Task 6: Remove double DB query in `GET /api/user/plan`

**Context:** The handler calls `getPlan()` (which does `SELECT plan FROM subscriptions WHERE user_id = ?`) and then immediately does a second `SELECT * FROM subscriptions WHERE user_id = ?` on the same table for the same user. One round trip is wasted on every billing page load.

**Files:**
- Modify: `backend/src/index.ts` (lines 108-135 — the `/api/user/plan` handler)

**Step 1: Find the handler block**

Open `backend/src/index.ts`. Find the `/api/user/plan` GET handler. It currently looks like this:

```typescript
if (path === '/api/user/plan' && request.method === 'GET') {
  const plan = await getPlan(requestContext.userId, env.DB);      // <-- REMOVE THIS LINE
  const sub = await env.DB
    .prepare('SELECT * FROM subscriptions WHERE user_id = ? LIMIT 1')
    .bind(requestContext.userId)
    .first<{ plan: string; status: string; stripe_subscription_id: string | null; created_at: string }>();

  const monthlyBuilds = await env.DB
    ...

  console.log('plan_api_get', { userId: requestContext.userId, plan });
  return json(request, env, {
    plan,
    ...
```

**Step 2: Replace with the single-query version**

Replace the handler with:

```typescript
if (path === '/api/user/plan' && request.method === 'GET') {
  const sub = await env.DB
    .prepare('SELECT plan, status, stripe_subscription_id FROM subscriptions WHERE user_id = ? LIMIT 1')
    .bind(requestContext.userId)
    .first<{ plan: string; status: string; stripe_subscription_id: string | null }>();

  const plan = sub?.plan ?? 'free';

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
```

Note the `agents` line is also updated to define `team` as 25 (see Task 7 below — do both in the same edit here).

**Step 3: Run the backend integration tests**

```bash
cd backend && node --test tests/api-contracts.test.mjs
```

Expected: all pass.

**Step 4: Commit**

```bash
git add backend/src/index.ts
git commit -m "fix(billing): remove double DB query on GET /api/user/plan"
```

---

### Task 7: Align `team` plan agent limits between API and `PlanSelector`

**Context:** The backend returns `agents: -1` (unlimited) for `team` plan, but `PlanSelector.tsx` shows "10 active agents" for Pro and lists team as having more — creating a mismatch. The review notes team should have a defined limit. If the `agents` line in Task 6 wasn't already updated, do it now.

**Files:**
- Modify: `backend/src/index.ts` (the `agents` limit inside the `/api/user/plan` response — done in Task 6 if you followed it exactly)
- Verify: `features/billing/frontend/PlanSelector.tsx` (check what it says for team agents)

**Step 1: Check PlanSelector to see what it says for team agents**

Open `features/billing/frontend/PlanSelector.tsx`. Find the `team` plan definition. Look for the agents feature entry.

**Step 2: Confirm the API value matches**

The API should return:
- `free`: `agents: 0`
- `pro`: `agents: 10`
- `team`: `agents: 25` (or whatever PlanSelector shows for team — align to match)
- `business`: `agents: -1` (unlimited)

If PlanSelector shows "25 active agents" for team, set the API to `25`. If it shows something different, use that number. The key rule: both sources must agree.

**Step 3: Update PlanSelector if the wording doesn't match**

If PlanSelector currently shows "10 active agents" for team (same as pro), update the team plan's agents feature text to match the number you chose (e.g., "25 active agents").

**Step 4: Run frontend type-check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors.

**Step 5: Run all tests**

```bash
cd frontend && npm test
cd backend && node --test tests/api-contracts.test.mjs
```

Expected: all pass.

**Step 6: Commit**

```bash
git add backend/src/index.ts features/billing/frontend/PlanSelector.tsx
git commit -m "fix(billing): align team plan agent limits between API and PlanSelector UI"
```

---

### Task 8: Merge `worktree-agent-aa361493` into `main`

**Step 1: Switch to main and pull latest**

```bash
git checkout main
git pull
```

**Step 2: Merge the branch**

```bash
git merge worktree-agent-aa361493
```

Expected: clean merge. The billing branch only touches `backend/src/index.ts` (new routes at different positions), `features/billing/frontend/PlanSelector.tsx` (new file), `frontend/src/app/billing/page.tsx` (new file), `frontend/src/components/UpgradePrompt.tsx` (new file), `frontend/src/components/builder/TopBar.tsx` (additive change at a non-conflicting position), `frontend/src/lib/api.ts` (additive), `next.config.mjs`, and `tsconfig.json`. None of these conflict with recent main commits.

If `backend/src/index.ts` has a conflict (likely, since main has added routes since this branch diverged), resolve by keeping all routes from both sides — new routes are simple `if` blocks that don't overlap.

**Step 3: Run all tests on the merged result**

```bash
cd frontend && npm test
cd backend && node --test tests/api-contracts.test.mjs
cd backend && npx vitest run
```

Expected: all pass.

**Step 4: Delete the branch**

```bash
git branch -d worktree-agent-aa361493
```

---

## Assumptions

1. `team` plan agent limit set to 25 (arbitrary but reasonable between pro=10 and business=unlimited). If product has a different number in mind, change `agents: plan === 'team' ? 25 : -1` in Task 6 and the PlanSelector text in Task 7 to match.
2. `NEXT_PUBLIC_STAGE2_ENABLED=false` is the right default — pilot customers will need this set to `true` in their Vercel/Pages deployment config. Backend routing for Stage 2 endpoints is not gated (they are already protected by auth).
3. The `isPagesPreviewMatch` subdomain behavior (where `myapp-pr123.myapp.pages.dev` matches `myapp.pages.dev`) is documented by the tests as intentional, not changed. If the team decides it's too permissive, it's a one-line fix in `env.ts` — not in scope here.

---

## Part 3: Consultative PRD Intake — Problem Compression & Architecture-Only Questions

These tasks change the AI behavior during the intake conversation. The goal: when a user submits a build request, the system immediately compresses the problem into a structured understanding (role / current behavior / pain / target outcome / success metric), makes aggressive operational assumptions, asks only architecture-changing questions, derives a canonical operating loop before PRD generation, and renders the PRD in a deliberate order with clarification questions last.

All changes are in `backend/src/orchestrator/TaskOrchestrator.ts` except Task 12 which also touches two frontend files.

---

### Task 9: Update GREET phase to do problem compression before asking any questions

**Context:** Currently the GREET phase "opens with a confident acknowledgment, then asks 1-2 high-signal questions." The new behavior: immediately rewrite the user's request into a structured problem frame (user role / current behavior / pain point / target outcome / measurable success), state it as confident assertions, then ask exactly ONE architecture-changing question. Never ask: email vs SMS, how many records, timeline, team size. Assume and document everything operational.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (lines 2175–2191 — the `YOUR TASK:` block inside `generateConsultantResponse()`)

**Step 1: Find the YOUR TASK block**

Open `backend/src/orchestrator/TaskOrchestrator.ts`. Find line 2175 — it's inside the `generateConsultantResponse()` method. The block currently starts with:

```
YOUR TASK:
1. Write a natural, conversational response (2-4 sentences max).
2. If this is the GREET phase, open with a confident acknowledgment of what they want, then ask 1-2 high-signal questions to uncover the most important unknowns.
3. If DISCOVER: ask focused follow-ups about what matters most — who uses it, what the core workflow is, what data is involved. Do NOT use numbered lists. Embed questions naturally.
4. If CONVERGE: summarize what you understand and ask if anything is missing before you write the plan.
5. Decide if we have enough to generate a build plan. You need: the core problem, who uses it, and what the main workflow is. You do NOT need every detail — make assumptions and note them.

If the user gave a very clear, detailed request, you can be ready after 1-2 exchanges.
If the request is vague, ask more.
```

**Step 2: Replace the YOUR TASK block**

Replace that entire block (from `YOUR TASK:` to `If the request is vague, ask more.`) with:

```
YOUR TASK:
1. If this is the GREET phase:
   - FIRST: Rewrite the request as a structured problem compression — state each as a confident assertion, not a question:
     * User role: Who this person is in operational terms (e.g. "a freight broker", not "someone in logistics")
     * Current behavior: What they do today, tool by tool, step by step
     * Pain point: What specifically breaks, slows, or fails in that workflow
     * Target outcome: What the system should do instead
     * Measurable success: The one number or outcome that changes if this works (time saved %, volume handled, accuracy %, $ recovered)
   - Make aggressive assumptions for all operational details: email over SMS, ~50-200 target entities, publicly available data sources, solo or small team, ASAP timeline. Add ALL assumptions to newAssumptions.
   - THEN: Ask exactly ONE question — but ONLY if it is architecture-changing. Examples:
     * "Does this need to connect to an existing TMS, CRM, or ERP — or should it work standalone?"
     * "Should the system make automatic decisions or surface recommendations for you to approve?"
     * "Does this need to handle multiple companies/organizations or just your own?"
   - Never ask: email vs SMS, how many records, timeline, team size, industry role. Assume and document.
   - Keep the whole message under 5 sentences. Format: [compression paragraph] [one architecture question].

2. If this is DISCOVER or CONVERGE: see tasks below.

3. If you have the core problem, who uses it, and the main workflow — set readyForPrd to true.
   If the user gave a clear, detailed request, you can be ready after 1 exchange.
```

**Step 3: Run the backend TypeScript check**

```bash
cd backend && npx tsc --noEmit
```

Expected: no errors (this is a string template change — TypeScript will not flag it).

**Step 4: Manual smoke test — submit a build request in the UI**

Start the dev server and submit a build request like "I want to build a freight rate negotiation tool." Verify the GREET response:
- Includes a problem compression (role / behavior / pain / outcome / metric) stated as assertions
- Includes exactly ONE architecture-changing question
- Does NOT ask email vs SMS, team size, or timeline
- `newAssumptions` in the broadcast payload includes at least 2 assumptions

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(intake): GREET phase compresses problem before asking architecture questions"
```

---

### Task 10: Restrict DISCOVER and CONVERGE phases to architecture-changing questions only

**Context:** Currently DISCOVER "asks focused follow-ups about who uses it, what the core workflow is, what data is involved." The new behavior: ask at most ONE question per turn, and ONLY if it would change what the system is (not how it operates). Everything else gets assumed and documented. This makes the intake faster and forces the system to be more decisive.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (lines 2175–2191 — same `YOUR TASK:` block, DISCOVER/CONVERGE instructions)

**Step 1: Find the DISCOVER/CONVERGE instructions**

In the same `YOUR TASK:` block you edited in Task 9, find point 2 (the one you just wrote as a placeholder: `2. If this is DISCOVER or CONVERGE: see tasks below.`).

**Step 2: Replace that placeholder with the full DISCOVER/CONVERGE instructions**

Replace:
```
2. If this is DISCOVER or CONVERGE: see tasks below.
```

With:
```
2. If this is DISCOVER or CONVERGE:
   - Ask at most ONE question per turn.
   - Ask ONLY if the answer would change the architecture — what the system is, stores, or decides.
   - Architecture-changing questions (use these or similar):
     * "Does this need to connect to an existing system (TMS, CRM, ERP, spreadsheet)?"
     * "Should the system learn and improve over time, or is the logic fixed?"
     * "Does this need to handle multiple organizations or just one?"
     * "Does this need to make final decisions automatically, or flag items for a human to review?"
   - NEVER ask: email vs SMS (assume email), how many records (assume 50-200), timeline (assume ASAP), team size (assume 1-5 people), data source type (assume web/public + user upload).
   - Everything you don't ask: document as a specific assumption in newAssumptions.
   - Format: one short confident sentence acknowledging what you just heard, then at most one question.
```

**Step 3: Run backend TypeScript check**

```bash
cd backend && npx tsc --noEmit
```

Expected: no errors.

**Step 4: Manual smoke test**

Submit a build request and proceed through 2-3 conversation turns. Verify:
- Each turn has at most 1 question
- Questions are architecture-related (not "email or SMS?")
- The `intake_consultant_state` broadcast shows assumptions growing with each turn

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(intake): DISCOVER/CONVERGE asks only architecture-changing questions, assumes everything else"
```

---

### Task 11: Add `deriveOperatingLoop()` private method and wire it before PRD generation

**Context:** Before generating the PRD, the system should articulate the product's canonical operating loop — the repeating cycle that makes it valuable. This is used in the synthesis message shown to the user and injected into the PRD context. Example: `Ingest rate request → Score market position → Generate counter-offer → Parse carrier reply → Update scores → Learn → (loop)`.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`
  - Line 221: add `operatingLoop?: string` to `IntakeState`
  - After line 2262 (`extractRequirements` method ends): add new `deriveOperatingLoop()` private method
  - Line 3379: update `generateSynthesisMessage()` call to include the operating loop

**Step 1: Add `operatingLoop` to `IntakeState`**

Open `TaskOrchestrator.ts`. Find line 221, which ends the `IntakeState` interface:

```typescript
  assumptions?: Array<{ field: string; assumption: string; confirmed: boolean }>;
  prdVersion?: number;
}
```

Replace with:

```typescript
  assumptions?: Array<{ field: string; assumption: string; confirmed: boolean }>;
  prdVersion?: number;
  operatingLoop?: string;
}
```

**Step 2: Add the `deriveOperatingLoop()` private method**

After the closing brace of `extractRequirements()` (around line 2262), insert:

```typescript
  /**
   * Articulates the canonical operating loop for the product — the repeating
   * cycle that makes it valuable. Called before PRD generation so both the
   * synthesis message and the user-facing proposal include it.
   */
  private async deriveOperatingLoop(
    instruction: string,
    requirements: IntakeState['extractedRequirements']
  ): Promise<string> {
    const reqContext = requirements
      ? Object.entries(requirements)
          .filter(([, v]) => v && (Array.isArray(v) ? v.length > 0 : true))
          .map(([k, v]) => `- ${k}: ${Array.isArray(v) ? v.join(', ') : v}`)
          .join('\n')
      : '(none)';

    const response = await this.claude(
      `Define the canonical operating loop for this product — the repeating cycle that makes it valuable.

ORIGINAL REQUEST: "${instruction}"
WHAT WE KNOW:
${reqContext}

Write the operating loop as a single line of 4-8 named stages, each 2-5 words.
Format: Stage1 → Stage2 → Stage3 → ... → StageN → (loop)

Example for a freight rate negotiation tool:
Ingest rate request → Score market position → Generate counter-offer → Parse carrier reply → Update scores → Learn → (loop)

Example for a lead outreach tool:
Import leads → Score by fit → Craft email → Send → Parse reply → Update CRM → (loop)

Example for a compliance monitoring tool:
Ingest filings → Extract key terms → Flag deviations → Alert team → Log resolution → (loop)

Respond with ONLY the operating loop string — no explanation, no JSON, no markdown.`,
      150
    );

    return response.text.trim();
  }
```

**Step 3: Call `deriveOperatingLoop()` in the PRD_DRAFT flow and update `generateSynthesisMessage()`**

Find the PRD_DRAFT section around line 3378. Currently it is:

```typescript
    // Synthesis message
    const synthesisMessage = await this.generateSynthesisMessage(
      this.state.instruction,
      intake.answers
    );
```

Replace with:

```typescript
    // Derive operating loop — the repeating cycle that makes this product valuable
    const operatingLoop = await this.deriveOperatingLoop(
      this.state.instruction,
      intake.extractedRequirements
    );
    intake.operatingLoop = operatingLoop;
    await this.persist();

    // Synthesis message
    const synthesisMessage = await this.generateSynthesisMessage(
      this.state.instruction,
      intake.answers
    );
```

Also update `generateSynthesisMessage()` (around line 2123) to include the operating loop in the prompt. Find the inner `this.claude(...)` call and update the prompt to include it:

Find:
```typescript
WHAT YOU LEARNED:
${answeredContext || '(no additional context)'}

Write a SHORT (2-4 sentences) transition message to the user.
```

Replace with:
```typescript
WHAT YOU LEARNED:
${answeredContext || '(no additional context)'}

OPERATING LOOP:
${/* pass operatingLoop as a parameter */ ''}

Write a SHORT (2-4 sentences) transition message to the user.
```

Wait — `generateSynthesisMessage()` doesn't currently accept an `operatingLoop` parameter. You need to update the method signature too.

Find `generateSynthesisMessage`:
```typescript
  private async generateSynthesisMessage(
    instruction: string,
    answers: IntakeAnswer[]
  ): Promise<string> {
```

Replace with:
```typescript
  private async generateSynthesisMessage(
    instruction: string,
    answers: IntakeAnswer[],
    operatingLoop?: string
  ): Promise<string> {
```

And update the prompt inside it to include the loop when present:

Find:
```typescript
WHAT YOU LEARNED:
${answeredContext || '(no additional context)'}

Write a SHORT (2-4 sentences) transition message to the user.
```

Replace with:
```typescript
WHAT YOU LEARNED:
${answeredContext || '(no additional context)'}
${operatingLoop ? `\nOPERATING LOOP: ${operatingLoop}` : ''}

Write a SHORT (2-4 sentences) transition message to the user. If an operating loop is provided, mention it briefly ("At its core, this system works like: [loop]").
```

Update the call site to pass `operatingLoop`:

Find (around line 3379, after your edit in Step 3):
```typescript
    const synthesisMessage = await this.generateSynthesisMessage(
      this.state.instruction,
      intake.answers
    );
```

Replace with:
```typescript
    const synthesisMessage = await this.generateSynthesisMessage(
      this.state.instruction,
      intake.answers,
      operatingLoop
    );
```

**Step 4: Run TypeScript check**

```bash
cd backend && npx tsc --noEmit
```

Expected: no errors.

**Step 5: Manual smoke test**

Submit a build request, answer 1-2 questions, trigger PRD generation. Verify that:
- The synthesis message mentions the operating loop (e.g. "At its core, this works like: Ingest → Score → Send → Learn → (loop)")
- `intake.operatingLoop` is stored in the persisted state (check via the task state debug endpoint if one exists, or add a `console.log`)

**Step 6: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(intake): derive canonical operating loop before PRD generation"
```

---

### Task 12: Update PRD output order — new fields, correct section sequence, assumptions first

**Context:** The `UserFacingProposal` type and the `generateUserFacingProposal()` prompt need new fields and a deliberate output order. The required order is: restated problem → user/operator roles → current workflow → proposed workflow → assumptions → core modules → key data entities → scoring logic → MVP scope → future scope → success metrics → clarification questions (LAST). The frontend `IntakePrdReview.tsx` must render sections in this order.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`
  - Lines 133–155: `UserFacingProposal` interface — add new optional fields
  - Lines ~2278–2341: `generateUserFacingProposal()` prompt — add new fields and enforce order
- Modify: `frontend/src/types.ts` — mirror the new `UserFacingProposal` fields
- Modify: `frontend/src/components/builder/intake/IntakePrdReview.tsx` — render sections in required order

**Step 1: Add new fields to `UserFacingProposal` in `TaskOrchestrator.ts`**

Find the `UserFacingProposal` interface (line 133):

```typescript
interface UserFacingProposal {
  ...
  mvpScope?: string;
  nextSteps?: string[];
}
```

Add before the closing `}`:

```typescript
  keyDataEntities?: string[];        // 2-4 main data objects the system stores and reasons about
  scoringLogic?: string;             // How the system makes decisions/scores (omit if not applicable)
  futureScope?: string[];            // 2-4 capabilities explicitly deferred to V2+
  clarificationQuestions?: string[]; // Architecture questions that still need human input (shown LAST, optional)
```

**Step 2: Update the `generateUserFacingProposal()` prompt to produce the new fields**

Find the JSON schema in the `generateUserFacingProposal()` method (around line 2290). The schema currently starts with `"productName"`. Replace the entire JSON template (from the first `{` to the matching `}` before the `RULES:` comment) with:

```json
{
  "productName": "2-4 word name, title case",
  "theIdea": "One paragraph (2-3 sentences): restate the business problem in plain language. What breaks today, for whom, and what this fixes.",
  "whoItsFor": "1-2 sentences: the user role in operational terms (not job title — what they DO and what they're responsible for).",
  "workflowBefore": "1-2 sentences: how they handle this today — what tools, what steps, what they have to do manually.",
  "workflowAfter": "1-2 sentences: how this works once the tool is running — what the system does so they don't have to.",
  "ourAssumptions": [
    "Specific, aggressive assumption we made to fill a gap — include units and quantities where possible"
  ],
  "coreFeatures": [
    "Short name of a core capability (2-5 words)"
  ],
  "keyDataEntities": [
    "Main data object the system stores or reasons about (e.g. 'Rate requests', 'Carrier scores', 'Lane history')"
  ],
  "scoringLogic": "One sentence describing how the system scores, ranks, or decides — or omit this field if the product has no scoring/intelligence layer.",
  "whatItDoes": [
    "You can do X",
    "Your users can do Y"
  ],
  "mvpScope": "One sentence: the minimum working version — what it does, what it does NOT do yet.",
  "futureScope": [
    "Capability explicitly deferred to V2+"
  ],
  "whatSuccessLooksLike": "One sentence: the measurable outcome that proves this is working (time saved, volume, accuracy %, $ recovered).",
  "clarificationQuestions": [
    "Architecture question that still needs a human answer before we can finalize the design (omit if none)"
  ],
  "howWeWillBuildIt": [
    "First, you will have a working [outcome].",
    "Then, [next outcome] will be live.",
    "Finally, [polish outcome]."
  ],
  "dataSources": [
    "Specific data source or system the tool connects to"
  ],
  "notIncluded": [
    { "item": "Name of excluded capability", "reason": "Why it is out of scope for V1" }
  ],
  "risks": [
    { "risk": "Something that could go wrong", "mitigation": "How we handle it" }
  ]
}
```

Also update the `RULES:` section in that prompt. Find:

```
RULES:
- productName: 2-4 words, title case
- whatItDoes: 4-8 items, all starting with "You can" or "Your users can"
- coreFeatures: 3-6 short capability names
- dataSources: 1-4 data sources or "None identified" if not applicable
- notIncluded: 2-4 items that set realistic expectations
- risks: 2-3 risks with mitigations
- howWeWillBuildIt: 3-5 phases described as outcomes
- mvpScope: One sentence defining the first version
- nextSteps: 2-3 items
- ourAssumptions: 2-4 things inferred from context that the user should confirm
- NEVER mention: HTML, CSS, JavaScript, API, database, localStorage, component, endpoint, deploy, server
```

Replace with:

```
RULES:
- productName: 2-4 words, title case
- ourAssumptions: 3-6 specific, aggressive assumptions with quantities where possible (e.g. "Email outreach, not SMS", "~50-200 carriers per lane", "Publicly available FMCSA data")
- coreFeatures: 3-6 short capability names (2-5 words each)
- keyDataEntities: 2-4 main data objects (include the system's own derived objects, not just user inputs)
- scoringLogic: omit this field entirely if there is no scoring, ranking, or AI decision layer
- whatItDoes: 3-6 items, all starting with "You can" or "Your users can"
- mvpScope: One sentence — include what is AND is NOT in V1
- futureScope: 2-4 items that are clearly V2+ — do not include anything in V1
- whatSuccessLooksLike: must include a measurable number or metric
- clarificationQuestions: ONLY architecture questions that change what the system is or stores. If none, return an empty array.
- howWeWillBuildIt: 3-4 phases as outcome sentences — no technical language
- notIncluded: 2-4 items
- risks: 2-3 items
- NEVER mention: HTML, CSS, JavaScript, API, database, localStorage, component, endpoint, deploy, server
```

**Step 3: Parse the new fields in `generateUserFacingProposal()`**

Find where the `proposal` object is assembled from `raw` (around line 2347):

```typescript
    const proposal: UserFacingProposal = {
      productName: (raw.productName as string) || 'Your Project',
      ...
      nextSteps: (raw.nextSteps as string[]) || undefined,
    };
```

Add the new fields inside that object:

```typescript
      keyDataEntities: (raw.keyDataEntities as string[]) || undefined,
      scoringLogic: (raw.scoringLogic as string) || undefined,
      futureScope: (raw.futureScope as string[]) || undefined,
      clarificationQuestions: Array.isArray(raw.clarificationQuestions) && (raw.clarificationQuestions as string[]).length > 0
        ? (raw.clarificationQuestions as string[])
        : undefined,
```

**Step 4: Run backend TypeScript check**

```bash
cd backend && npx tsc --noEmit
```

Expected: no errors.

**Step 5: Update `UserFacingProposal` in `frontend/src/types.ts`**

Open `frontend/src/types.ts`. Find the `UserFacingProposal` type or interface. Add the same four fields:

```typescript
  keyDataEntities?: string[];
  scoringLogic?: string;
  futureScope?: string[];
  clarificationQuestions?: string[];
```

**Step 6: Update `IntakePrdReview.tsx` to render sections in required order**

Open `frontend/src/components/builder/intake/IntakePrdReview.tsx`. Find the proposal rendering block (the `if (proposal)` branch, starting around line 49).

The current section order inside `<div className="p-5 space-y-5">` is:
1. productName
2. The Idea (theIdea)
3. Who It's For (whoItsFor)
4. What It Does (whatItDoes)
5. Workflow Before/After (workflowBefore, workflowAfter)
6. Core Features (coreFeatures)
7. Data Sources (dataSources)
8. Not Included (notIncluded)
9. Risks (risks)
10. How We'll Build It (howWeWillBuildIt)
11. MVP Scope (mvpScope)
12. Our Assumptions (ourAssumptions)
... then nextSteps, approve/revise buttons

Reorder the sections so they appear in this sequence:

1. productName (keep as-is)
2. The Idea (theIdea) — "Restated business problem"
3. Who It's For (whoItsFor) — "User/operator roles"
4. Workflow (workflowBefore + workflowAfter) — "Current workflow" + "Proposed workflow"
5. Our Assumptions (ourAssumptions) — MOVED UP — "Assumptions" before modules
6. Core Features (coreFeatures) — "Core modules"
7. **Key Data Entities** (keyDataEntities) — NEW section
8. **Scoring Logic** (scoringLogic) — NEW section, only if present
9. What It Does (whatItDoes) — keep
10. MVP Scope (mvpScope)
11. **Future Scope** (futureScope) — NEW section
12. What Success Looks Like (whatSuccessLooksLike)
13. Data Sources, Not Included, Risks (keep at end)
14. How We'll Build It (howWeWillBuildIt)
15. **Clarification Questions** (clarificationQuestions) — NEW section, LAST before buttons

Add these new sections using the same styling patterns already in use:

```tsx
{/* Key Data Entities */}
{proposal.keyDataEntities && proposal.keyDataEntities.length > 0 && (
  <section className="space-y-1.5">
    <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Key Data</div>
    <div className="flex flex-wrap gap-1.5">
      {proposal.keyDataEntities.map((e, i) => (
        <span key={i} className="border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]">
          {e}
        </span>
      ))}
    </div>
  </section>
)}

{/* Scoring Logic */}
{proposal.scoringLogic && (
  <section className="space-y-1.5">
    <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Intelligence Layer</div>
    <p className="text-sm leading-relaxed text-[var(--text-secondary)] italic">{proposal.scoringLogic}</p>
  </section>
)}

{/* Future Scope */}
{proposal.futureScope && proposal.futureScope.length > 0 && (
  <section className="space-y-1.5">
    <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Future Scope (V2+)</div>
    <ul className="space-y-1">
      {proposal.futureScope.map((item, i) => (
        <li key={i} className="text-sm text-[var(--text-tertiary)]">— {item}</li>
      ))}
    </ul>
  </section>
)}

{/* Clarification Questions — LAST */}
{proposal.clarificationQuestions && proposal.clarificationQuestions.length > 0 && (
  <section className="space-y-1.5 border-t border-[var(--border)] pt-4">
    <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)]">Needs Your Input</div>
    <ul className="space-y-1.5">
      {proposal.clarificationQuestions.map((q, i) => (
        <li key={i} className="text-sm text-[var(--text-primary)]">? {q}</li>
      ))}
    </ul>
  </section>
)}
```

**Step 7: Run frontend TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: no errors.

**Step 8: Run frontend tests**

```bash
cd frontend && npm test
```

Expected: all pass (new optional fields are additive, existing tests won't break).

**Step 9: Manual smoke test**

Submit a build request, go through intake, let the proposal generate. Verify:
- Sections appear in the required order
- `ourAssumptions` appears BEFORE `coreFeatures`
- `clarificationQuestions` appears LAST (below everything else, with accent border)
- `keyDataEntities` and `scoringLogic` appear when returned
- `futureScope` distinguishes V2+ from MVP

**Step 10: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts frontend/src/types.ts frontend/src/components/builder/intake/IntakePrdReview.tsx
git commit -m "feat(intake): enforce PRD output order — assumptions first, operating loop, clarification questions last"
```
