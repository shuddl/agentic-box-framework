# Stage 2 MVP Launch Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Ship a production-ready Shopify -> 3D configure -> render/export -> publish workflow with strict FE/BE parity gates and launch guardrails.

**Architecture:** Add a typed Stage 2 contract layer first, then implement a thin vertical slice across backend API, frontend API client/state, and UI workflow screens. Each sprint must end with contract tests, parity checks, and ops readiness evidence. Use idempotent job APIs for render/publish and typed state machines to prevent FE/BE drift.

**Tech Stack:** Cloudflare Workers + D1 (`backend`), Next.js/TypeScript (`frontend`), Node test runner, FE/BE parity CI (`scripts/check-fe-be-parity.sh`), release evidence docs.

---

### Task 1: Contract Freeze (Sprint 1)

**Files:**
- Create: `backend/src/stage2/contracts.ts`
- Create: `frontend/src/lib/stage2-contracts.ts`
- Modify: `backend/tests/api-contracts.test.mjs`
- Test: `backend/tests/api-contracts.test.mjs`

**Step 1: Write failing contract parity test**

```js
test('stage 2 frontend and backend contract route maps stay in sync', () => {
  const backendRoutes = backendStage2Contracts.match(/'\/api\/[^']+'/g) || [];
  const frontendRoutes = frontendStage2Contracts.match(/'\/api\/[^']+'/g) || [];
  assert.deepEqual(backendRoutes.sort(), frontendRoutes.sort());
});
```

**Step 2: Run test to verify it fails**

Run: `cd backend && npm run test:integration`
Expected: FAIL with missing Stage 2 contract files.

**Step 3: Implement shared Stage 2 contract files**

```ts
export const STAGE2_ROUTE_MAP = { shopifyConnection: '/api/shopify/connection', ... } as const;
export type RenderStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
```

**Step 4: Run tests to verify it passes**

Run: `cd backend && npm run test:integration`
Expected: PASS for Stage 2 contract parity.

**Step 5: Commit**

```bash
git add backend/src/stage2/contracts.ts frontend/src/lib/stage2-contracts.ts backend/tests/api-contracts.test.mjs
git commit -m "feat(stage2): freeze shared API contracts for MVP flow"
```

### Task 2: Backend Route Scaffold + Persistence (Sprint 1)

**Files:**
- Create: `backend/src/stage2/routes.ts`
- Create: `backend/migrations/013_stage2_mvp_contracts.sql`
- Modify: `backend/src/index.ts`
- Modify: `backend/package.json`
- Test: `backend/tests/api-contracts.test.mjs`

**Step 1: Add failing route presence test**

```js
assert.match(stage2Source, /\/api\/shopify\/connection/);
assert.match(stage2Source, /\/api\/studio\/sessions/);
assert.match(stage2Source, /\/api\/renders/);
assert.match(stage2Source, /\/api\/publish\/shopify/);
```

**Step 2: Run integration test to confirm failure**

Run: `cd backend && npm run test:integration`
Expected: FAIL because handler/migration not implemented.

**Step 3: Implement minimal production-safe route handlers**

```ts
export async function handleStage2Route(request, env, requestContext) {
  if (path === '/api/shopify/connection' && method === 'GET') return handleGetShopifyConnection(...);
  // ... render/publish handlers with idempotency and typed errors
}
```

**Step 4: Add migration and hook into db:migrate**

Run migration file additions for:
- `stage2_shopify_connections`
- `stage2_studio_sessions`
- `stage2_render_jobs`
- `stage2_publish_jobs`

**Step 5: Run tests**

Run: `cd backend && npm run test:integration`
Expected: PASS.

**Step 6: Commit**

```bash
git add backend/src/stage2/routes.ts backend/migrations/013_stage2_mvp_contracts.sql backend/src/index.ts backend/package.json backend/tests/api-contracts.test.mjs
git commit -m "feat(stage2): add MVP API route scaffold and persistence tables"
```

### Task 3: Frontend API Parity Binding (Sprint 1)

**Files:**
- Modify: `frontend/src/lib/api.ts`
- Create: `frontend/src/lib/stage2-contracts.ts`
- Test: `scripts/check-fe-be-parity.sh`

**Step 1: Add Stage 2 API methods using existing request pipeline**

```ts
export async function createRenderJob(payload, options = {}) {
  return request(STAGE2_ROUTE_MAP.renders, { method: 'POST', headers, body: JSON.stringify(payload) });
}
```

**Step 2: Add typed route-template helper**

```ts
function buildStage2Path(template: string, params: Record<string, string>): string { ... }
```

**Step 3: Run parity check**

Run: `./scripts/check-fe-be-parity.sh`
Expected: PASS (backend and frontend both changed).

**Step 4: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/lib/stage2-contracts.ts
git commit -m "feat(stage2): add typed frontend API bindings for MVP contracts"
```

### Task 4: Studio Happy Path UI (Sprint 2)

**Files:**
- Create: `frontend/src/features/stage2/StudioWorkflow.tsx`
- Create: `frontend/src/features/stage2/state-machine.ts`
- Modify: `frontend/src/app/page.tsx`
- Test: `frontend/src/features/stage2/__tests__/state-machine.test.ts`

**Step 1: Write failing state machine tests**
- Validate each stage supports empty/loading/success/recoverable/blocking.
- Validate backend status enum -> UI state mapping.

**Step 2: Implement state machine + workflow shell**
- Connect Shopify
- Product select
- Model load
- Configure
- Render
- Publish

**Step 3: Verify keyboard/accessibility states**
- `aria-live` updates on async status transitions.
- Full keyboard flow completion.

**Step 4: Run tests/lint**

Run: `cd frontend && npm run lint`
Expected: PASS.

### Task 5: Render/Publish Reliability Hardening (Sprint 3)

**Files:**
- Modify: `backend/src/stage2/routes.ts`
- Modify: `backend/tests/api-contracts.test.mjs`
- Modify: `docs/observability.md`

**Step 1: Add retry + idempotency behavior tests**
- Duplicate `Idempotency-Key` returns same job IDs.
- Non-completed render blocks publish with typed error.

**Step 2: Implement queue-safe retry semantics**
- No blind POST retries.
- Manual retry with same key.

**Step 3: Add structured metrics**
- `stage2.render.created`
- `stage2.render.completed`
- `stage2.publish.completed`
- `stage2.error.*`

### Task 6: Shopify Publish UX Completion (Sprint 4)

**Files:**
- Modify: `frontend/src/features/stage2/StudioWorkflow.tsx`
- Modify: `frontend/src/lib/api.ts`
- Modify: `backend/src/stage2/routes.ts`

**Step 1: Implement publish panel states**
- queued -> pushing -> published
- throttled/recoverable error -> retry CTA
- blocking error -> explicit resolution guidance

**Step 2: Add funnel instrumentation**
- `shopify_connect_started`
- `product_selected`
- `model_load_succeeded`
- `render_started`
- `render_completed`
- `publish_succeeded`

### Task 7: Launch Ops Gate (Sprint 5)

**Files:**
- Modify: `docs/launch-runbook.md`
- Create: `docs/release-evidence/2026-02-20/stage2-mvp-go-live.md`
- Modify: `.github/workflows/quality.yml`

**Step 1: Add go/no-go checklist automation hooks**
- parity script
- backend integration tests
- frontend lint/e2e smoke

**Step 2: Document rollback protocol**
- trigger thresholds
- owner matrix
- canary progression

**Step 3: Capture launch evidence**
- KPI snapshot
- incident drill notes
- alert routing verification

### Task 8: Verification Gate (Before PR / Release)

**Files:**
- Verify only (no file creation required)

**Step 1: Run backend verification**

Run: `cd backend && npm run typecheck && npm run test:integration`
Expected: PASS.

**Step 2: Run frontend verification**

Run: `cd frontend && npm run lint`
Expected: PASS.

**Step 3: Run parity verification**

Run: `./scripts/check-fe-be-parity.sh`
Expected: PASS.

**Step 4: Produce release evidence**
- Save outputs and command logs into `docs/release-evidence/<date>/`.

---

## Acceptance Gates by Sprint

- **S1 gate:** contract freeze + route scaffold + parity tests green.
- **S2 gate:** user completes happy path on staging with no manual API calls.
- **S3 gate:** retry/idempotency behavior proven with no duplicate artifacts.
- **S4 gate:** publish UX complete with typed recoverable/blocking states.
- **S5 gate:** runbook + canary + rollback rehearsal signed off.

## Out-of-Scope (MVP)

- AR/360/video rendering
- Advanced collaborative editing
- Multi-store org and billing expansion
- Non-essential visual effects pipeline
