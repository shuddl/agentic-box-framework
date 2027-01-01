# AgentBox v1 Concierge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the v1 concierge studio in `docs/FOUNDATIONAL_PRD.md`: guided entry, model-priced alignment, 50/50 Stripe milestones, specialist QA on every launch order, and unlock of source, credentials, and a custom domain only after the second 50%.

**Architecture:** Keep the current Next.js + Cloudflare Workers + D1 + R2 + Durable Object stack. Add concierge contracts under `features/concierge/` and wire them through existing `backend/src/index.ts`, `TaskOrchestrator`, quote, Stripe, preview, and admin surfaces. Factory, Grow, Operate, the sandbox, and the client portal stay reachable. A full UI overhaul is the last task.

**Tech Stack:** Next.js 14, Cloudflare Workers, Durable Objects, D1, R2, Stripe, Vitest, Playwright.

## Global Constraints

- `docs/FOUNDATIONAL_PRD.md` governs v1. Where `docs/PRD.md` conflicts, follow `docs/FOUNDATIONAL_PRD.md`.
- AgentBox sells anything a buyer could hire on Upwork. The model prices the request. The catalog is not limited to four build categories.
- Buyer entry is category cards and guided questions, not a blank chat box. Chat then takes the client through an expert alignment document.
- Client pays 50% up front and leaves a card with Stripe. Second 50% charges automatically when the delivery milestone is hit.
- Work the product cannot build is routed to a specialist after alignment and the 50% payment.
- Specialist QA is required on every launch order. Specialists do not need to be hidden.
- Source files, credentials, and a custom domain unlock after the second 50%.
- Buyers get 3 free iterations. The buyer can request a refund of the second 50%. The first 50% stays paid.
- For v1, leave Factory, Grow, Operate, the sandbox, and the client portal in place. UI overhaul waits until the end of v1.
- First payment charges `Math.ceil(total_price_cents / 2)` in integer cents. Second payment is `total_price_cents - first_milestone_cents`.
- Concierge orders are not blocked behind monthly Pro-tier subscription modals during project delivery.
- Follow `docs/DEVELOPMENT_RULES.md`: vertical slices, FE/BE parity, shared types, additive migrations, auth on new endpoints.
- TDD: write the failing test, watch it fail, then write minimal code. REQUIRED SUB-SKILL: superpowers:test-driven-development.
- Buyer-facing labels must not contain `LLM`, `D1`, `schema`, `token`, `webhook`, or `prompt`.
- Do not implement this plan in the planning PR. This document is the implementation spec only.

## Assumptions locked for implementation

These resolve PRD gaps. Change them only with a documented product decision.

1. Category-card selection does not count as one of the `<= 3` buyer turns. Turns are the guided questions.
2. The four cards (Website/Funnel, Web App/Portal, Investor Pitch Deck, Storefront/Tool) stay as entry examples. A secondary "Something else" field accepts any other Upwork-style request. That field is not the primary blank-chat greeting.
3. The model returns `priceCents` as a positive integer. `SPECIALIST_HOURLY_RATE_CENTS` may still inform return-time estimates. It does not set `priceCents`.
4. `paymentDue` becomes `'half_upfront'`. `'full_upfront'` is retired for concierge orders.
5. Blueprint assumption toggles are allowed until the buyer approves. Approval writes `scope_hash`. Later toggles require a new approval and a new hash. Payment locks the approved hash.
6. Canonical hash input is `JSON.stringify` of the blueprint object with keys sorted recursively.
7. Unauthenticated buyers may complete intake and see a priced blueprint (FEAT-01). Payment, specialist actions, downloads, credentials, and custom domain require the existing authenticated `user_id`.
8. `2` retries per step means 1 initial attempt + 2 retries, matching current `MAX_BUILD_RETRIES = 2` loop `MAX_BUILD_RETRIES + 1`.
9. Delivery milestone is the transition to `READY_FOR_CLIENT_REVIEW` after specialist QA. The second 50% charges automatically at that transition. Unlock waits for second-milestone `payment_intent.succeeded`.
10. Buyer review and the 3 free iterations happen on the live preview while handoff assets stay locked. Iterations do not require the second 50%.
11. If the automatic second charge fails, the order stays `READY_FOR_CLIENT_REVIEW`, assets stay HTTP 402, and the buyer sees a plain retry message. No silent unlock.
12. A refund request after a successful second charge refunds only the second PaymentIntent. The first PaymentIntent stays `succeeded`.
13. `LAUNCH_SPECIALIST_FIRST_MODE` is treated as on for every v1 launch order. Passing AI builds still enter `AWAITING_SPECIALIST`.
14. Specialist bounce on failed post-handback smoke checks is capped at 3. After 3, the ticket stays `AWAITING_SPECIALIST` and an operator log is written. The buyer still sees calm Stage 3 copy.
15. Preview HTML/JS remains visible. "Source files" means export/download endpoints (`/export`, `/export-zip`, `/export-pptx`, `/files`, `/files/:path`), not the iframe preview URL.
16. Credentials unlock means returning decrypted handoff secrets created for that order after milestone 2. User secret-profile CRUD for the buyer's own API keys stays on the existing secrets routes and is not a substitute for order handoff credentials.
17. Custom-domain unlock applies to `POST/GET/DELETE /api/tasks/:id/custom-domain`, `POST .../custom-domain/verify`, and legacy `POST /api/tasks/:id/domain`.
18. Hosting subscriptions that already exist stay. They must not gate concierge delivery.
19. `features/node_modules` is not part of this work.

## File structure

Create:

- `backend/migrations/047_concierge_v1.sql` — additive order, payment, packet, lock, iteration, and refund columns/tables
- `features/concierge/shared/types.ts` — shared contracts
- `features/concierge/shared/milestones.ts` — integer-cent split
- `features/concierge/shared/hash.ts` — canonical JSON + SHA-256
- `features/concierge/shared/jargon.ts` — buyer-label scan
- `features/concierge/backend/quote.ts` — model-priced quote builder
- `features/concierge/backend/intake.ts` — guided questions + blueprint compile
- `features/concierge/backend/payments.ts` — first/second PaymentIntents, card on file
- `features/concierge/backend/state.ts` — order state transitions
- `features/concierge/backend/packet.ts` — `SpecialistActionPacket`
- `features/concierge/backend/locks.ts` — specialist file hashes + overwrite assert
- `features/concierge/backend/unlock.ts` — 402 gate
- `features/concierge/backend/iterations.ts` — 3 free iterations
- `features/concierge/backend/refunds.ts` — second-50% refund
- `features/concierge/frontend/CategoryEntry.tsx` — cards + guided questions
- `features/concierge/frontend/AlignmentBlueprint.tsx` — vivid blueprint
- `features/concierge/frontend/StudioProgress.tsx` — 4-stage tracker
- `features/concierge/frontend/SpecialistWorkbench.tsx` — claim/complete/handback
- `features/concierge/frontend/ReviewUnlock.tsx` — preview, iterations, locked handoff, refund request
- Matching `*.test.ts` / `*.test.tsx` next to each unit

Modify:

- `backend/src/quote/quote-contract.ts` and `quote-contract.test.ts`
- `backend/src/stripe-service.ts`
- `backend/src/index.ts` — payment intent, webhook, export, files, domain routes
- `backend/src/orchestrator/TaskOrchestrator.ts` — intake, quote, approve, fulfillment, retries, buyer error copy
- `backend/src/routes/custom-domains.ts` and `backend/src/routes/secrets.ts` only as needed to call the unlock gate
- `backend/src/env.ts` — no new required secret beyond existing Stripe keys
- `frontend/src/components/home/HomeView.tsx` and `HomeView.templates.test.tsx`
- `frontend/src/components/builder/intake/IntakePrdReview.tsx` and test
- `frontend/src/components/builder/ChatMessage.tsx` — charge first 50%, not full price
- `frontend/src/hooks/useStripePayment.ts` — confirm card and leave it on the customer
- `frontend/src/lib/api.ts` and `frontend/src/types.ts`
- `frontend/src/components/builder/TopBar.tsx` and `ShareModal.tsx` — hide/disable export until unlock; show 402 copy
- `frontend/src/app/admin/page.tsx` and `features/admin/frontend/AdminDashboard.tsx` — mount workbench without removing metrics
- `frontend/src/app/billing/page.tsx` — concierge copy; do not block delivery with Pro modals

Do not delete Factory, Grow, Operate, sandbox, or client-portal routes.

---

### Task 1: Shared milestone math and quote contract

**Files:**
- Create: `features/concierge/shared/types.ts`
- Create: `features/concierge/shared/milestones.ts`
- Create: `features/concierge/shared/milestones.test.ts`
- Create: `features/concierge/backend/quote.ts`
- Create: `features/concierge/backend/quote.test.ts`
- Modify: `backend/src/quote/quote-contract.ts`
- Modify: `backend/src/quote/quote-contract.test.ts`
- Modify: `frontend/src/types.ts`

**Interfaces:**
- Consumes: existing `REQUEST_TYPES`, `classifyRequest`
- Produces:
  - `splitMilestones(totalPriceCents: number): { firstMilestoneCents: number; secondMilestoneCents: number }`
  - `ConciergeQuote` with `priceCents`, `firstMilestoneCents`, `secondMilestoneCents`, `paymentDue: 'half_upfront'`, `revisionsIncluded: 3`
  - `buildConciergeQuote(...)`

- [ ] **Step 1: Write the failing milestone test**

```ts
import { describe, expect, it } from 'vitest';
import { splitMilestones } from './milestones';

describe('splitMilestones', () => {
  it('ceils the first half and assigns the remainder to the second', () => {
    expect(splitMilestones(30000)).toEqual({ firstMilestoneCents: 15000, secondMilestoneCents: 15000 });
    expect(splitMilestones(30001)).toEqual({ firstMilestoneCents: 15001, secondMilestoneCents: 15000 });
  });

  it('rejects non-integer or sub-minimum totals', () => {
    expect(() => splitMilestones(49)).toThrow(/integer cents/);
    expect(() => splitMilestones(10.5)).toThrow(/integer cents/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && npx vitest run ../features/concierge/shared/milestones.test.ts`
Expected: FAIL with module not found or `splitMilestones` not defined

- [ ] **Step 3: Write minimal milestone implementation**

```ts
export function splitMilestones(totalPriceCents: number): {
  firstMilestoneCents: number;
  secondMilestoneCents: number;
} {
  if (!Number.isInteger(totalPriceCents) || totalPriceCents < 50) {
    throw new Error('Total price must be an integer number of cents of at least 50.');
  }
  const firstMilestoneCents = Math.ceil(totalPriceCents / 2);
  return { firstMilestoneCents, secondMilestoneCents: totalPriceCents - firstMilestoneCents };
}
```

- [ ] **Step 4: Write the failing quote test**

```ts
import { describe, expect, it } from 'vitest';
import { buildConciergeQuote } from './quote';

describe('buildConciergeQuote', () => {
  it('keeps a translation request and uses the model price, not hours times rate', () => {
    const quote = buildConciergeQuote({
      restatedRequest: 'Translate the employee handbook into Spanish and deliver a PDF',
      deliverable: 'Spanish handbook PDF',
      included: ['Translated handbook', 'PDF file', 'One terminology pass'],
      excluded: ['Printing', 'Legal certification', 'Other languages'],
      acceptanceChecks: ['PDF is Spanish', 'Handbook sections are present', 'File opens'],
      assumptions: ['US English source'],
      modelPriceCents: 42000,
      specialistHours: 3,
    });
    expect(quote.requestType).toBe('translation');
    expect(quote.priceCents).toBe(42000);
    expect(quote.firstMilestoneCents).toBe(21000);
    expect(quote.secondMilestoneCents).toBe(21000);
    expect(quote.paymentDue).toBe('half_upfront');
    expect(quote.revisionsIncluded).toBe(3);
  });
});
```

- [ ] **Step 5: Run test to verify it fails**

Run: `cd backend && npx vitest run ../features/concierge/backend/quote.test.ts`
Expected: FAIL with `buildConciergeQuote` not defined

- [ ] **Step 6: Implement `buildConciergeQuote` and switch `ClientQuote.paymentDue` to `'half_upfront'`**

`buildConciergeQuote` classifies with existing `classifyRequest`, requires `modelPriceCents` integer `>= 50`, calls `splitMilestones`, sets `paymentDue: 'half_upfront'`. Update `quote-contract.ts` types and `resolvePaymentAmountCents` so the default charge amount is `firstMilestoneCents` when that field exists, otherwise keep rejecting missing prices. Update `quote-contract.test.ts` expectations from `full_upfront` / full `priceCents` to half-upfront first charge.

- [ ] **Step 7: Run tests to verify they pass**

Run: `cd backend && npx vitest run ../features/concierge/shared/milestones.test.ts ../features/concierge/backend/quote.test.ts src/quote/quote-contract.test.ts`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add features/concierge backend/src/quote frontend/src/types.ts
git commit -m "feat: price concierge quotes in integer-cent 50/50 milestones"
```

---

### Task 2: Guided home entry

**Files:**
- Create: `features/concierge/frontend/CategoryEntry.tsx`
- Create: `features/concierge/frontend/CategoryEntry.test.tsx`
- Create: `features/concierge/shared/intake-copy.ts`
- Modify: `frontend/src/components/home/HomeView.tsx`
- Modify: `frontend/src/components/home/HomeView.templates.test.tsx`

**Interfaces:**
- Consumes: `createGoal(instruction, title, goalType)`
- Produces: `CategoryEntry` props `{ onStart: (payload: { category: string; answers: string[]; requestText: string }) => void }`
- Guided questions, max 3: business name; what finished work looks like; anything that must be included or left out. Turn 2+ shows `Use Recommended Defaults`.

- [ ] **Step 1: Write the failing entry test**

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import CategoryEntry from './CategoryEntry';

describe('CategoryEntry', () => {
  it('shows category cards and does not show a blank chat composer as the primary entry', async () => {
    const onStart = vi.fn();
    render(<CategoryEntry onStart={onStart} />);
    expect(screen.getByRole('button', { name: /Website/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Web App/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Pitch Deck/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Storefront/i })).toBeTruthy();
    expect(screen.queryByPlaceholderText(/book appointments/i)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Website/i }));
    expect(screen.getByText(/business name/i)).toBeTruthy();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npx vitest run ../features/concierge/frontend/CategoryEntry.test.tsx`
Expected: FAIL with module not found

- [ ] **Step 3: Implement `CategoryEntry` and mount it from `HomeView`**

Replace the hero `ChatInput` in `HomeView.tsx` with `CategoryEntry`. Keep `StandingWall`, project cards, and existing Grow/Operate links. On finish, compose `instruction` of at least 10 characters from category + answers + something-else text, then call existing `handleCreate`. Leave `ChatInput` for `BuilderView` alignment chat.

- [ ] **Step 4: Update home tests and run**

Run: `cd frontend && npx vitest run src/components/home/HomeView.templates.test.tsx ../features/concierge/frontend/CategoryEntry.test.tsx`
Expected: PASS. Home no longer requires the old chat placeholder.

- [ ] **Step 5: Commit**

```bash
git add features/concierge/frontend features/concierge/shared/intake-copy.ts frontend/src/components/home
git commit -m "feat: start concierge orders from category cards and guided questions"
```

---

### Task 3: Alignment blueprint, jargon scan, and scope hash

**Files:**
- Create: `features/concierge/shared/hash.ts`
- Create: `features/concierge/shared/hash.test.ts`
- Create: `features/concierge/shared/jargon.ts`
- Create: `features/concierge/shared/jargon.test.ts`
- Create: `features/concierge/backend/intake.ts`
- Create: `features/concierge/backend/intake.test.ts`
- Create: `features/concierge/frontend/AlignmentBlueprint.tsx`
- Create: `features/concierge/frontend/AlignmentBlueprint.test.tsx`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (`runIntake`, proposal compile)
- Modify: `frontend/src/components/builder/intake/IntakePrdReview.tsx`
- Modify: `frontend/src/components/builder/intake/IntakePrdReview.test.tsx`

**Interfaces:**
- Produces:
  - `canonicalJson(value: unknown): string`
  - `sha256Hex(text: string): Promise<string>`
  - `assertBuyerCopy(labels: string[]): void`
  - `VividAlignmentBlueprint` with `businessName`, `previewHeadline`, `deliverables` (>=3), `exclusions` (>=3), `assumedDefaults` (>=4 each with 1–2 swaps and `priceDeltaCents`), `totalPriceCents`, `firstMilestoneCents`, `secondMilestoneCents`, `revisionsIncluded: 3`
  - `compileAlignment(input): Promise<{ canonicalSpec: CanonicalSpec; blueprint: VividAlignmentBlueprint }>`

- [ ] **Step 1: Write failing hash, jargon, and blueprint tests**

```ts
import { describe, expect, it } from 'vitest';
import { canonicalJson } from './hash';
import { assertBuyerCopy } from './jargon';

it('hashes key-order-independent JSON', () => {
  expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
});

it('rejects banned buyer jargon', () => {
  expect(() => assertBuyerCopy(['Pay the webhook'])).toThrow(/webhook/);
  expect(() => assertBuyerCopy(['First payment due now'])).not.toThrow();
});
```

```ts
import { compileAlignment } from './intake';

it('builds a vivid blueprint with real business name, 3 deliverables, 3 exclusions, 4 defaults, and 3 iterations', async () => {
  const result = await compileAlignment({
    businessName: 'North Shore Bakery',
    requestText: 'Website for North Shore Bakery with menu and booking',
    answers: ['North Shore Bakery', 'A site customers can read and book from', 'No online store'],
    modelPriceCents: 50000,
  });
  expect(result.blueprint.businessName).toBe('North Shore Bakery');
  expect(result.blueprint.previewHeadline.includes('Lorem Ipsum')).toBe(false);
  expect(result.blueprint.deliverables.length).toBeGreaterThanOrEqual(3);
  expect(result.blueprint.exclusions.length).toBeGreaterThanOrEqual(3);
  expect(result.blueprint.assumedDefaults.length).toBeGreaterThanOrEqual(4);
  expect(result.blueprint.revisionsIncluded).toBe(3);
  expect(result.blueprint.firstMilestoneCents).toBe(25000);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npx vitest run ../features/concierge/shared/hash.test.ts ../features/concierge/shared/jargon.test.ts ../features/concierge/backend/intake.test.ts`
Expected: FAIL, modules missing

- [ ] **Step 3: Implement hash, jargon, compile, and blueprint UI**

`compileAlignment` fills defaults for stack, layout, hosting, auth, and responsive behavior as plain-English assumed defaults with swap alternatives and integer-cent deltas. Persist blueprint JSON on the task. Approval endpoint computes `scope_hash` and stores it. `AlignmentBlueprint` shows preview with the real business name, deliverables `DELIV-01..0N`, Not Included list, 3 included iterations, Total Fixed Price, First 50% due now, Second 50% charged automatically at delivery. Toggle updates amounts from stored deltas with no extra network round trip. Wire `IntakePrdReview` to this blueprint for concierge orders. Chat after questions walks the buyer through this document.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npx vitest run ../features/concierge/shared/hash.test.ts ../features/concierge/shared/jargon.test.ts ../features/concierge/backend/intake.test.ts && cd ../frontend && npx vitest run ../features/concierge/frontend/AlignmentBlueprint.test.tsx src/components/builder/intake/IntakePrdReview.test.tsx`
Expected: PASS. Review card shows 50/50 copy, not "Paid in full before work starts".

- [ ] **Step 5: Commit**

```bash
git add features/concierge backend/src/orchestrator/TaskOrchestrator.ts frontend/src/components/builder/intake
git commit -m "feat: compile and approve a hashed vivid alignment blueprint"
```

---

### Task 4: First 50% payment, card on file, webhook start

**Files:**
- Create: `backend/migrations/047_concierge_v1.sql`
- Create: `features/concierge/backend/payments.ts`
- Create: `features/concierge/backend/payments.test.ts`
- Create: `features/concierge/backend/state.ts`
- Create: `features/concierge/backend/state.test.ts`
- Create: `features/concierge/frontend/StudioProgress.tsx`
- Create: `features/concierge/frontend/StudioProgress.test.tsx`
- Modify: `backend/src/stripe-service.ts`
- Modify: `backend/src/index.ts` (`handleCreatePaymentIntent`, `handleStripeWebhook`)
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (approve amount check)
- Modify: `frontend/src/hooks/useStripePayment.ts`
- Modify: `frontend/src/components/builder/ChatMessage.tsx`
- Modify: `frontend/src/lib/api.ts`

**Interfaces:**
- Produces:
  - `createFirstMilestoneIntent({ taskId, userId, quote }): Promise<{ clientSecret: string; paymentIntentId: string }>`
  - PaymentIntent fields: `amount: firstMilestoneCents`, `customer`, `setup_future_usage: 'off_session'`, metadata `{ taskId, userId, milestone: '1' }`
  - `applyMilestoneWebhook(event)` sets `concierge_status = 'MILESTONE_1_PAID'`, stores `stripe_customer_id` and `payment_method_id`, enqueues work once
  - Studio stages: `Scope Aligned & Started`, `Core System Assembly`, `Specialist Finishing & QA`, `Ready for Review & Final Milestone`

Migration `047_concierge_v1.sql` (additive):

```sql
ALTER TABLE tasks ADD COLUMN concierge_status TEXT;
ALTER TABLE tasks ADD COLUMN blueprint_json TEXT;
ALTER TABLE tasks ADD COLUMN scope_hash TEXT;
ALTER TABLE tasks ADD COLUMN first_milestone_cents INTEGER;
ALTER TABLE tasks ADD COLUMN second_milestone_cents INTEGER;
ALTER TABLE tasks ADD COLUMN revisions_remaining INTEGER;
ALTER TABLE tasks ADD COLUMN stripe_customer_id TEXT;
ALTER TABLE tasks ADD COLUMN stripe_payment_method_id TEXT;
ALTER TABLE tasks ADD COLUMN specialist_packet_json TEXT;
ALTER TABLE tasks ADD COLUMN specialist_locked_files_json TEXT;
ALTER TABLE tasks ADD COLUMN can_product_build INTEGER;

CREATE TABLE IF NOT EXISTS concierge_jobs (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  webhook_event_id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS specialist_closeouts (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  gap_category TEXT NOT NULL,
  minutes_spent INTEGER NOT NULL,
  automation_note TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS concierge_refunds (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  milestone INTEGER NOT NULL,
  stripe_refund_id TEXT,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL
);
```

- [ ] **Step 1: Write failing payment and idempotency tests**

```ts
import { describe, expect, it } from 'vitest';
import { firstChargeCents } from './payments';
import { recordPaidJob } from './state';

it('charges the ceiling half, not the full quote', () => {
  expect(firstChargeCents(30001)).toBe(15001);
});

it('records one job for duplicate webhook ids', () => {
  const store = new Map<string, string>();
  expect(recordPaidJob(store, 'evt_1', 'task_1')).toBe('inserted');
  expect(recordPaidJob(store, 'evt_1', 'task_1')).toBe('duplicate');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npx vitest run ../features/concierge/backend/payments.test.ts ../features/concierge/backend/state.test.ts`
Expected: FAIL, modules missing

- [ ] **Step 3: Implement Stripe customer + first PaymentIntent, webhook, and progress UI**

Extend `StripeService` with `createMilestonePaymentIntent` and `chargeSavedCard`. `handleCreatePaymentIntent` ignores client `amountCents` and charges `firstMilestoneCents` from the stored quote. Create or reuse a Stripe customer. Confirming the card attaches the payment method. Webhook handles `payment_intent.succeeded` and `checkout.session.completed` idempotently via existing `stripe_webhook_events` plus `concierge_jobs.webhook_event_id`. On first milestone success, lock `scope_hash`, set `MILESTONE_1_PAID`, enqueue AI build or specialist route. Approve path checks first-milestone amount, not full `priceCents`. `ChatMessage` creates the intent without sending the full price as the charge. Mount `StudioProgress` in the builder for concierge orders.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npx vitest run ../features/concierge/backend/payments.test.ts ../features/concierge/backend/state.test.ts src/quote/quote-contract.test.ts && cd ../frontend && npx vitest run ../features/concierge/frontend/StudioProgress.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add backend/migrations/047_concierge_v1.sql backend/src/stripe-service.ts backend/src/index.ts backend/src/orchestrator/TaskOrchestrator.ts features/concierge frontend/src/hooks/useStripePayment.ts frontend/src/components/builder/ChatMessage.tsx frontend/src/lib/api.ts
git commit -m "feat: charge the first 50 percent and save a card for the remainder"
```

---

### Task 5: Route buildable vs specialist execution; compile the action packet

**Files:**
- Create: `features/concierge/backend/packet.ts`
- Create: `features/concierge/backend/packet.test.ts`
- Create: `features/concierge/backend/capability.ts`
- Create: `features/concierge/backend/capability.test.ts`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (`execute` fulfillment branch, retry loop, buyer error broadcasts)

**Interfaces:**
- Produces:
  - `canProductBuild(requestType: string, requestText: string): boolean` — true for software/website/web-app/storefront/deck the current builders can attempt; false for legal, translation-to-PDF, finance workpapers, and other non-build requests
  - `SpecialistActionPacket { blueprint, files: { path: string; status: 'passing' | 'incomplete' }[], diagnostics: string[], steps: { id: string; targetFiles: string[]; instruction: string; verification: string }[] }`
  - `compilePacket(...)` always appends a final QA step `STEP-QA` for launch verification

- [ ] **Step 1: Write failing routing and packet tests**

```ts
import { canProductBuild } from './capability';
import { compilePacket } from './packet';

it('sends a legal memo to specialist execution and a website to AI build', () => {
  expect(canProductBuild('legal', 'Draft an NDA')).toBe(false);
  expect(canProductBuild('software', 'Build a booking website')).toBe(true);
});

it('always includes launch QA and required packet fields', () => {
  const packet = compilePacket({
    blueprint: { businessName: 'North Shore Bakery' },
    files: [{ path: 'index.html', status: 'passing' }],
    diagnostics: [],
    remainingSteps: [],
  });
  expect(packet.blueprint).toBeTruthy();
  expect(packet.files.length).toBeGreaterThan(0);
  expect(packet.steps.some((step) => step.id === 'STEP-QA')).toBe(true);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npx vitest run ../features/concierge/backend/capability.test.ts ../features/concierge/backend/packet.test.ts`
Expected: FAIL, modules missing

- [ ] **Step 3: Implement routing in TaskOrchestrator**

After `MILESTONE_1_PAID`: if `canProductBuild` is false, skip `fulfillAgreedQuote` AI generation, write a packet whose steps are the full execution checklist plus `STEP-QA`, set `AWAITING_SPECIALIST`. If true, run the existing build/validators with the retry cap, snapshot the bundle, compile the packet including `STEP-QA` even when every file passed, set `AWAITING_SPECIALIST`. Do not mark the order completed. Replace buyer-facing `Build failed` / `AI failed` broadcasts with Stage 3 copy: `Stage 3: Specialist Finishing & Quality Verification`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npx vitest run ../features/concierge/backend/capability.test.ts ../features/concierge/backend/packet.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add features/concierge/backend backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: route unbuildable work to specialists and require launch QA packets"
```

---

### Task 6: Specialist workbench, file locks, flywheel closeout

**Files:**
- Create: `features/concierge/backend/locks.ts`
- Create: `features/concierge/backend/locks.test.ts`
- Create: `features/concierge/frontend/SpecialistWorkbench.tsx`
- Create: `features/concierge/frontend/SpecialistWorkbench.test.tsx`
- Modify: `backend/src/index.ts` — admin routes `GET /api/admin/specialist/queue`, `POST .../claim`, `POST .../handback`
- Modify: `features/admin/frontend/AdminDashboard.tsx`
- Modify: `frontend/src/app/admin/page.tsx`
- Modify: `frontend/src/lib/api.ts`

**Interfaces:**
- Produces:
  - `sha256Files(files: Record<string, string>): Promise<Record<string, string>>`
  - `assertNotLocked(path: string, locked: Record<string, string>): void` throws `specialist-locked file overwrite blocked`
  - Handback body requires `files`, `gap_category`, `minutes_spent`, `automation_note`
  - Auth: existing `ADMIN_USER_IDS` gate

- [ ] **Step 1: Write failing lock and closeout tests**

```ts
import { assertNotLocked } from './locks';

it('aborts overwrite of a specialist-locked path', () => {
  expect(() => assertNotLocked('index.html', { 'index.html': 'abc' })).toThrow(/specialist-locked/);
  expect(() => assertNotLocked('styles.css', { 'index.html': 'abc' })).not.toThrow();
});
```

```tsx
it('requires the three closeout fields before handback', () => {
  render(<SpecialistWorkbench ticket={ticket} onHandback={vi.fn()} />);
  expect(screen.getByLabelText(/gap category/i)).toBeTruthy();
  expect(screen.getByLabelText(/minutes spent/i)).toBeTruthy();
  expect(screen.getByLabelText(/automation note/i)).toBeTruthy();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npx vitest run ../features/concierge/backend/locks.test.ts && cd ../frontend && npx vitest run ../features/concierge/frontend/SpecialistWorkbench.test.tsx`
Expected: FAIL, modules missing

- [ ] **Step 3: Implement queue, claim, commit, locks, and finalizer**

Admin metrics stay. Add a Specialist queue tab. Claim sets assignee. Handback writes files to the preview prefix, stores SHA-256 digests in `specialist_locked_files_json`, stores the three flywheel fields in `specialist_closeouts`. AI Finalizer runs `smoke-test-runner` and deliverable parity in verification-and-packaging mode and calls `assertNotLocked` before any write. Failed smoke returns the ticket to `AWAITING_SPECIALIST` with diagnostics and does not notify the buyer. Success deploys preview, sets `READY_FOR_CLIENT_REVIEW`, notifies the buyer, then Task 7 charges the second 50%.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npx vitest run ../features/concierge/backend/locks.test.ts && cd ../frontend && npx vitest run ../features/concierge/frontend/SpecialistWorkbench.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add features/concierge features/admin backend/src/index.ts frontend/src/app/admin/page.tsx frontend/src/lib/api.ts
git commit -m "feat: add specialist workbench with locked files and required QA handback"
```

---

### Task 7: Automatic second charge, 402 unlock, 3 iterations, second-50% refund

**Files:**
- Create: `features/concierge/backend/unlock.ts`
- Create: `features/concierge/backend/unlock.test.ts`
- Create: `features/concierge/backend/iterations.ts`
- Create: `features/concierge/backend/iterations.test.ts`
- Create: `features/concierge/backend/refunds.ts`
- Create: `features/concierge/backend/refunds.test.ts`
- Create: `features/concierge/frontend/ReviewUnlock.tsx`
- Create: `features/concierge/frontend/ReviewUnlock.test.tsx`
- Modify: `backend/src/index.ts` export/files/pptx/domain handlers
- Modify: `backend/src/routes/custom-domains.ts`
- Modify: `backend/src/stripe-service.ts`
- Modify: `frontend/src/components/builder/TopBar.tsx`
- Modify: `frontend/src/components/builder/ShareModal.tsx`
- Modify: `frontend/src/lib/api.ts`

**Interfaces:**
- Produces:
  - `assertHandoffUnlocked(task): void` throws `{ status: 402 }` unless second milestone `succeeded` and not refunded
  - `chargeSecondMilestone(task)` off-session PaymentIntent for `secondMilestoneCents` using saved customer + payment method, metadata `{ milestone: '2' }`
  - `consumeIteration(remaining: number): number` starts at 3, floor 0
  - `requestSecondRefund(task)` refunds only milestone 2

- [ ] **Step 1: Write failing unlock, iteration, and refund tests**

```ts
import { handoffStatus } from './unlock';
import { consumeIteration } from './iterations';
import { refundableMilestone } from './refunds';

it('returns 402 until the second milestone succeeded', () => {
  expect(handoffStatus({ secondMilestoneStatus: 'pending' })).toBe(402);
  expect(handoffStatus({ secondMilestoneStatus: 'succeeded' })).toBe(200);
});

it('decrements from 3 to 0 and stays at 0', () => {
  expect(consumeIteration(3)).toBe(2);
  expect(consumeIteration(0)).toBe(0);
});

it('refunds milestone 2 only', () => {
  expect(refundableMilestone(2)).toBe(true);
  expect(refundableMilestone(1)).toBe(false);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npx vitest run ../features/concierge/backend/unlock.test.ts ../features/concierge/backend/iterations.test.ts ../features/concierge/backend/refunds.test.ts`
Expected: FAIL, modules missing

- [ ] **Step 3: Implement charge, gates, iterations, refund, and review UI**

On `READY_FOR_CLIENT_REVIEW`, charge the saved card automatically. Webhook success clears staging banners and unlocks downloads/domain/credentials. Until then, `GET /export`, `POST /export-zip`, `POST /export-pptx`, `GET /files`, `GET /files/:path`, handoff credential read, and custom-domain writes return 402 with buyer copy `Pay the second half to download files, receive credentials, and connect a domain.` Preview URL stays available. In-scope iteration POST decrements `revisions_remaining` and creates a delta task through AI triage / specialist workbench. Out-of-scope requests return a priced add-on pill using `buildConciergeQuote`. Refund endpoint accepts buyer request for milestone 2 only. `ReviewUnlock` shows remaining iterations, locked handoff actions, and `Request refund of the second payment`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd backend && npx vitest run ../features/concierge/backend/unlock.test.ts ../features/concierge/backend/iterations.test.ts ../features/concierge/backend/refunds.test.ts && cd ../frontend && npx vitest run ../features/concierge/frontend/ReviewUnlock.test.tsx`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add features/concierge backend/src/index.ts backend/src/routes/custom-domains.ts backend/src/stripe-service.ts frontend/src/components/builder/TopBar.tsx frontend/src/components/builder/ShareModal.tsx frontend/src/lib/api.ts
git commit -m "feat: auto-charge the second 50 percent and unlock handoff after payment"
```

---

### Task 8: Copy, billing gates, and NFR checks

**Files:**
- Modify: `frontend/src/components/home/HomeView.tsx` — remove "pay in full" / "specialist hours" as the price source
- Modify: `frontend/src/app/billing/page.tsx`
- Create: `features/concierge/shared/jargon-scan.test.ts`
- Create: `frontend/tests/concierge-entry.spec.ts`

**Interfaces:**
- Consumes: `assertBuyerCopy`
- Produces: Playwright coverage for cards on `/` at 375, 768, and 1440 widths

- [ ] **Step 1: Write failing jargon and entry e2e tests**

```ts
import { readFileSync } from 'node:fs';
import { assertBuyerCopy } from './jargon';

it('home and blueprint buyer strings omit banned jargon', () => {
  const home = readFileSync('frontend/src/components/home/HomeView.tsx', 'utf8');
  const labels = [...home.matchAll(/>([^<>]{3,80})</g)].map((match) => match[1]);
  expect(() => assertBuyerCopy(labels)).not.toThrow();
});
```

```ts
import { test, expect } from '@playwright/test';

test('buyer entry shows category cards', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: /Website/i })).toBeVisible();
  await expect(page.getByPlaceholder(/book appointments/i)).toHaveCount(0);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd backend && npx vitest run ../features/concierge/shared/jargon-scan.test.ts`
Expected: FAIL until copy is updated

- [ ] **Step 3: Update remaining buyer copy and keep Pro modals off the concierge path**

Home pricing line becomes `The first half is due to start. The second half charges when we deliver.` Billing page may still show hosting. Concierge checkout must not open a Pro subscription modal. Existing Factory/Grow/Operate links remain.

- [ ] **Step 4: Run unit, e2e, typecheck, and lint**

Run: `cd backend && npx vitest run ../features/concierge && npx tsc --noEmit`
Run: `cd frontend && npx vitest run && npx next lint`
Run: `cd frontend && npx playwright test tests/concierge-entry.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend features/concierge
git commit -m "feat: align buyer copy and entry checks with the concierge contract"
```

---

### Task 9: End-of-v1 UI overhaul

**Files:**
- Modify buyer-facing shell only after Tasks 1–8 ship: `frontend/src/components/home/HomeView.tsx`, `frontend/src/components/builder/BuilderView.tsx`, `frontend/src/components/AppContent.tsx`
- Do not start this task before the concierge journey works end to end

**Interfaces:**
- Consumes: completed concierge entry, blueprint, progress, review, unlock
- Produces: a calmer buyer shell. Factory, Grow, Operate, sandbox, and client portal may be restyled or relocated; they are not deleted unless a later product decision says so

- [ ] **Step 1: Write a failing shell test for the post-journey buyer home**

```tsx
it('keeps concierge entry as the primary buyer start after the overhaul', () => {
  render(<HomeView />);
  expect(screen.getByRole('button', { name: /Website/i })).toBeTruthy();
});
```

- [ ] **Step 2: Run test to verify current overhaul work has not started**

Run: `cd frontend && npx vitest run src/components/home/HomeView.templates.test.tsx`
Expected: PASS on Task 2 entry; this task begins only after Tasks 1–8

- [ ] **Step 3: Restyle the buyer shell without changing commercial rules**

Keep 50/50, specialist QA, 3 iterations, and unlock rules unchanged. Do not reintroduce a blank chat box as the primary greeting.

- [ ] **Step 4: Re-run concierge unit and e2e tests**

Run: `cd backend && npx vitest run ../features/concierge && cd ../frontend && npx vitest run && npx playwright test tests/concierge-entry.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add frontend
git commit -m "feat: overhaul buyer UI after the v1 concierge journey works"
```

---

## Self-review

**Spec coverage:** FEAT-01 Tasks 2–3. FEAT-02 Task 3. FEAT-03 Task 4. FEAT-04 Task 5. FEAT-05 Task 6. FEAT-06 Task 7. Principle 4 / section 4 Task 8–9. NFRs Task 8 viewports and copy; integer cents and AES-GCM stay on existing helpers. Refund and first-50% kept: Task 7.

**Placeholder scan:** No TBD/TODO steps. Payment amounts, states, routes, and test commands are named.

**Type consistency:** `priceCents`, `firstMilestoneCents`, `secondMilestoneCents`, `paymentDue: 'half_upfront'`, `revisions_remaining`, `MILESTONE_1_PAID`, `AWAITING_SPECIALIST`, `READY_FOR_CLIENT_REVIEW`, `scope_hash`, `specialist_locked_files_json` are the names later tasks consume.

Plan complete and saved to `docs/superpowers/plans/2027-01-01-v1-concierge.md`. Implementation is out of scope for the planning PR.
