# Payment System + Pitch Deck Vertical Design

**Date:** 2026-02-24
**Status:** Approved

---

## Overview

Two features designed together because they share a dependency: payment must exist before pitch decks can be monetized, and pitch decks are the first premium vertical that justifies the pricing model.

**Payment system:** Stripe Elements embedded in the intake PRD review card. Charge before build. Self-healing retry agent on failure.

**Pitch deck vertical:** Investor-grade pitch decks as hosted web apps. YC narrative arc intake. Three investor-type variants generated simultaneously. PDF export. The first vertical where AgentBox's aesthetic system and narrative intelligence combine into a product no existing tool matches.

---

## Part 1: Stripe Payment System

### Architecture

**Payment flow (per build):**

1. User completes intake → `IntakePrdReview` shows price + "I agree to pay $X.XX" checkbox
2. Checking the agreement reveals an embedded Stripe Elements card form inline beneath the checkbox
3. User enters card → clicks **Approve & Build**
4. Frontend calls `POST /api/tasks/{id}/payment-intent` → backend creates Stripe `PaymentIntent` for `priceCents`, returns `{clientSecret}`
5. Frontend calls `stripe.confirmCardPayment(clientSecret, {payment_method: {card: cardElement}})` — Stripe handles 3DS/SCA natively
6. On payment success, frontend calls `sendIntakeAction({type: 'approve', paymentIntentId})`
7. DO's `handleIntake('approve')` calls Stripe API server-side to verify `PaymentIntent.status === 'succeeded'` before allowing `execute()` to proceed
8. Build starts only after server-side verification passes

**Why charge before build (not after):** Prevents the free-build exploit where users can abandon after getting a working product. The price agreement UX already sets expectations.

**New API surface:**

```
POST /api/tasks/{id}/payment-intent
  → { clientSecret: string, publishableKey: string }

POST /api/webhooks/stripe
  → handles payment_intent.succeeded, charge.refunded
```

**New environment variables:**
```
STRIPE_SECRET_KEY
STRIPE_PUBLISHABLE_KEY
STRIPE_WEBHOOK_SECRET
```

### Self-Healing Retry Agent

On build failure (`onError` SSE event or DO `execute()` throwing), instead of immediately refunding:

1. **Capture failure context:** error message, last 50 lines of build log, the canonical PRD
2. **Diagnostic prompt:** Claude analyzes failure → returns structured diagnosis: `{rootCause, fixStrategy, retryContext}`
3. **Retry:** Re-enter `execute()` with `retryContext` prepended to the system prompt ("Previous attempt failed because X. This time, Y.")
4. **Max 2 auto-retries.** If 3rd attempt fails, auto-issue Stripe refund via `stripe.refunds.create({payment_intent: id})` and notify user via chat message
5. **Admin log:** Every failure + retry is written to `build_retry_log` D1 table with diagnosis, attempt number, and outcome

**Admin notification:** On failure (any attempt), write to a `build_failures` table queryable by admin dashboard. No email for now — polling endpoint sufficient.

### D1 Schema

```sql
-- migration: 016_payment_and_retry.sql
CREATE TABLE IF NOT EXISTS build_payments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  stripe_payment_intent_id TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending, succeeded, refunded
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS build_retry_log (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  attempt INTEGER NOT NULL,
  error_summary TEXT,
  diagnosis TEXT,
  fix_strategy TEXT,
  outcome TEXT, -- succeeded, failed, refunded
  created_at TEXT NOT NULL
);
```

### Frontend Changes

**`IntakePrdReview.tsx`** — after checkbox is checked, render `<CardElement>` from `@stripe/react-stripe-js`. Disable Approve & Build until payment is confirmed.

**New component: `StripeWrapper.tsx`** — `Elements` provider wrapping the builder view, loads Stripe.js once.

**New hook: `useStripePayment.ts`** — handles `createPaymentIntent` API call + `confirmCardPayment` + error state.

---

## Part 2: Pitch Deck Vertical

### What It Produces

A **hosted, full-screen web pitch deck** with:
- Keyboard / arrow navigation (← → spacebar)
- Full-screen slides with smooth transitions
- The user's chosen design philosophy applied (same 5 aesthetics as the main product)
- A "Download PDF" button that returns a compiled PDF (Cloudflare Browser Rendering API)
- A shareable URL the founder can send directly to investors

No PowerPoint. No Notion. No Canva. A real URL, hosted, professional.

### How It Plugs In

`classifyRequest()` detects pitch deck intent → returns `buildType: 'pitch_deck'` in addition to existing fields.

Intake questions branch based on `buildType`. Instead of generic product questions, the AI walks the **YC narrative arc**:

| Slide | Intake Question |
|---|---|
| Title | Company name, one-liner (< 10 words) |
| Problem | The specific pain, who suffers, how bad |
| Solution | What you built, key differentiator |
| Why Now | Market shift, regulation, technology unlock |
| Market | TAM / SAM / SOM (rough numbers OK) |
| Product | Key features, how it works |
| Traction | Revenue, users, waitlist, LOIs, growth rate |
| Team | Founders, relevant experience, why you |
| Business Model | How you charge, unit economics |
| Ask | How much raising, what it funds, timeline |

Design philosophy question follows (affects all slide aesthetics).

Final intake question: **"Who are you pitching?"**

### Investor-Specific Variants

Three deck variants generated simultaneously (like the growth engine variants):

| Variant | Investor Type | Emphasis |
|---|---|---|
| Seed / Pre-seed | Angel, pre-seed VCs | Team-forward, vision-large, bold ask. Less traction required. Narrative: "why us, why now." |
| Series A / Growth | Institutional VCs | Metrics-forward, unit economics, clear GTM. "Prove the machine works." |
| Strategic / Corp Dev | Corporate partners, strategics | Partnership angle, roadmap alignment, integration story. Less VC narrative, more "why acquire or partner." |

Claude generates all 3 in parallel. Each variant shares the same slides but with:
- Different copy emphasis (story vs. metrics vs. synergy)
- Different slide ordering (team early for seed; traction early for Series A)
- Different call-to-action language on the Ask slide

User sees 3 variant previews in the preview pane. Picks one to finalize. Can still request revisions on the chosen variant before PDFing.

### Generation Approach

`build_frontend` for pitch decks produces:
```
index.html    — full deck (12 slides, arrow navigation, full-screen)
styles.css    — design philosophy tokens + slide-specific layout
app.js        — keyboard shortcuts, slide counter, presenter mode toggle
```

The system prompt for pitch deck generation includes:
- Locked slide structure (12 slides, YC arc order for variant chosen)
- Investor-type calibration block ("This is a Seed deck. Emphasize team and vision. Metrics are secondary.")
- Anti-filler rules: "Use specific numbers. Never write 'revolutionary' or 'game-changing.' One claim per sentence."
- 5 reference structure examples from YC S24/W25 public decks

### PDF Export

**Mechanism:** Cloudflare Browser Rendering API (Puppeteer-compatible). Worker navigates to the hosted preview URL, captures each slide (full-screen screenshot), compiles to PDF via `pdf-lib`.

**Trigger:** User clicks "Download PDF" in the preview pane → `POST /api/tasks/{id}/export-pdf` → Workers KV job queue → async PDF generation → presigned R2 URL returned via SSE event `pdf_ready`.

**Delivery:** PDF URL appears as a chat message ("Your deck PDF is ready — [Download]"). Also stored in `deliverables` table.

### New D1 Table

```sql
-- added to migration 016
CREATE TABLE IF NOT EXISTS deliverables (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL, -- 'pdf', 'zip', 'url'
  filename TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  download_url TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL
);
```

---

## Why These Two Together

- Payment gates every build. Pitch decks are the first build type where a $50–150 charge is obviously reasonable.
- The investor-variant system (3 decks simultaneously) justifies the premium over Tome or Beautiful.ai even before considering the visual system.
- PDF export closes the "handoff" loop the portal currently lacks — the user gets a deliverable they own and can share without login.

---

## Out of Scope (This Design)

- Saved card / Stripe Customer (add later as "remember my card" opt-in)
- Subscription billing
- Shopify storefronts (next vertical after pitch decks ship)
- Marketing ad generation (requires Nano Banana integration, separate design)
- Admin billing dashboard (stub D1 table sufficient for now)
- Custom domain for hosted deck (can share preview URL for now)
