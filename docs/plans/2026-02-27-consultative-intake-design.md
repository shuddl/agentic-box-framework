# Consultative Intake Flow — Design

**Date:** 2026-02-27
**Status:** Approved

---

## Problem

The current intake treats the user's first message as a complete product brief. It immediately classifies the request, sometimes skips all conversation via the "smart shortcut," and surfaces technical build decisions (design philosophy, auth, payments) as the first questions a user sees. It assumes a technical user who already knows what they want to build.

AgentBox's actual users are solo founders and operational professionals who arrive with a **vague need or idea** — not a spec. The intake must serve them.

---

## Goal

Replace the existing intake with a genuinely consultative conversation that:

1. Meets users where they are — a vague idea is a valid starting point
2. Discovers the problem and business context before any build decisions
3. Makes intelligent assumptions from context and states them explicitly
4. Generates two parallel documents: a user-friendly proposal and a hidden technical spec
5. Allows the user to refine the proposal iteratively before approving
6. Ties payment and PDF download cleanly to the approved proposal

---

## Approach

**Full replacement of the intake flow** (Approach C). The existing `classifyRequest()` and `generateCanonicalPrd()` are reused under the hood. What changes is everything the user sees and the question strategy.

---

## The Three-Act Flow

### Act 1 — Discovery (1–2 question rounds)

AgentBox opens with a warm, plain-language acknowledgment of the user's idea and asks one question at a time. Questions focus entirely on **problem and business context** — never on technical decisions.

**Round 1 — The Problem:**
- What's the pain or gap this addresses?
- Who experiences it?
- How do they deal with it today?

**Round 2 — The Context (if needed):**
- Is this for personal use, a team, or customers?
- What does success look like once this exists?

Questions are conversational in tone — plain English, no jargon, one concept per question.

The "smart shortcut" that bypasses all consultation is removed. Every task goes through at least one round of discovery.

### Act 2 — Transition

After gathering enough context, AgentBox signals the shift with a real message in the chat:

> *"Got it — I have a clear picture of what you need. I'm going to make a few assumptions to fill in the gaps, then put together a detailed plan. Give me a moment."*

This is not a system status message. It is a conversational moment — the user knows what's coming.

### Act 3 — Proposal + Iteration

Two documents are generated simultaneously:

- **User-facing Proposal** — shown to user, editable, included as PDF with completed build
- **Technical Build Spec** — hidden from user, used by the build engine

User can request changes conversationally: *"add a mobile version"*, *"remove the payments section"*, *"make phase 1 simpler"*. Each change updates both documents atomically. When satisfied, user approves and pays to start the build.

---

## The User-Facing Proposal

Written entirely in plain language for a non-technical founder. No code, no architecture, no jargon.

### Sections

1. **The Idea** — One paragraph: what this is, the problem it solves, who it's for
2. **Who It's For** — Description of the target user and their situation
3. **What It Does** — Features framed as *"You can…"* / *"Your users can…"*
4. **What's Not Included** — Items deliberately out of scope, with brief reasons
5. **How We'll Build It** — Phases described as outcomes, not technical steps
6. **What Success Looks Like** — How both parties know the build is complete
7. **Our Assumptions** — Explicit list of assumptions made to fill gaps — user can correct before approving

### PDF Delivery

After the build completes, the user can download their proposal as a polished PDF. This is included with the build — no additional charge.

---

## The Technical Build Spec (Hidden)

Same structure as the current `CanonicalPrd`:

```typescript
{
  productName, oneLiner, pages, designPhilosophy,
  designTokens, fontImports, hasDataLayer, hasAuth,
  phaseGates, estimatedTokens, priceCents,
  outOfScope, successDefinition
}
```

Generated in parallel with the user-facing proposal. Never displayed to the user. Used by the build engine's `executeStep()` to guide code generation.

---

## Pricing

```
actualTokenCostCents = estimatedTokens × 0.0009
buildPriceCents      = actualTokenCostCents × 150
```

The 150× multiplier ensures healthy margin while keeping prices reasonable:

| Build size | Est. tokens | API cost | User price |
|------------|-------------|----------|------------|
| Simple     | 20,000      | $0.18    | ~$27       |
| Medium     | 50,000      | $0.45    | ~$67       |
| Complex    | 100,000     | $0.90    | ~$135      |

Price is shown prominently on the proposal before the user approves. `actualTokenCostCents` is tracked separately in the database for margin analytics.

---

## Payment Flow (Corrected)

### Build Payment

1. User clicks "Approve & Build" on the proposal
2. Frontend calls `POST /api/tasks/{id}/payment-intent`
3. Backend creates a Stripe PaymentIntent AND inserts a `build_payments` record with `status = 'pending'`
4. Backend returns `clientSecret` to frontend
5. Frontend shows Stripe card element — user enters payment info
6. Stripe.js confirms payment → returns `paymentIntentId`
7. Frontend calls `POST /api/tasks/{id}/intake` with `{ type: "approve", paymentIntentId }`
8. Backend verifies payment with Stripe API → marks `build_payments` as `succeeded` → triggers build
9. Stripe webhook (async) provides secondary confirmation

**On build failure:** Payment is automatically refunded via `stripeService.issueRefund()`.

### What's Broken Today (Must Fix)

- `build_payments` record is checked during approval but **never created** — the creation step is missing
- No Stripe API keys in environment (`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_SECRET_KEY`)
- `POST /api/tasks/{id}/payment-intent` endpoint is referenced in frontend but **not implemented** in backend router
- Stripe webhook handler is referenced in `index.ts` line 78 but **not implemented**

### PDF Download

Included with the completed build. No payment gate. A "Download your plan" button appears in the chat after build completion.

---

## What Changes in the Codebase

### Backend — `TaskOrchestrator.ts`

- Replace `runIntake()` with new consultative flow
- New method: `runConsultationRound()` — generates discovery questions (problem/context focused)
- New method: `generateUserFacingProposal()` — produces the plain-language proposal document
- Updated `generateCanonicalPrd()` — now runs in parallel with proposal generation, stays hidden
- Updated pricing formula: `150 × actualTokenCostCents`
- Remove smart shortcut bypass — every task goes through consultation
- New `IntakeState` fields: `userFacingProposal`, `proposalRevisions`

### Backend — `index.ts`

- Add `POST /api/tasks/{id}/payment-intent` endpoint (create PaymentIntent + build_payments record)
- Implement Stripe webhook handler (`handleStripeWebhook`)

### Backend — `stripe-service.ts`

- No structural changes — `createPaymentIntent`, `verifyPayment`, `issueRefund` stay as-is

### Frontend — `IntakePrdReview.tsx`

- Rename and rebuild as `ProposalReview.tsx`
- Remove all technical language
- Show user-facing proposal sections
- Add iterative refinement input (change requests)
- Add "Download your plan" PDF button (appears post-build)

### Frontend — `IntakeQuestionCard.tsx`

- Update question types to support discovery questions (problem/context focused)
- Remove design philosophy picker from intake questions (handled internally now)

### New: PDF Generation

- Backend endpoint: `GET /api/tasks/{id}/proposal-pdf`
- Generates PDF from `userFacingProposal` data
- Returns download URL (R2 or direct stream)
- Gated: only available after build status = `completed`

### Database

- New column on `build_payments`: `actual_token_cost_cents` (for margin tracking)
- Ensure `build_payments` record creation is wired to payment intent creation

---

## Out of Scope (This Design)

- Subscription / recurring billing
- Multi-user / team accounts
- Invoice generation
- Proposal sharing (public link)

---

## Success Criteria

- A user with a vague idea (no technical knowledge) can describe their need in plain language and receive a clear, readable proposal they understand and trust
- Every build goes through at least one round of discovery before a proposal is generated
- The build price reflects 150× actual token cost
- Payment flow works end-to-end in production (PaymentIntent created, verified, build starts)
- PDF of the user-facing proposal is downloadable after build completion
- The technical PRD is never exposed to the user
