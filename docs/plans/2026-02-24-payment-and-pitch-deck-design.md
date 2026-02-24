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

## Part 3: Pitch Deck Intelligence Layer

The six capabilities that separate this from every other deck tool. All are LLM-based — no external data science infrastructure required. Claude does the reasoning; the system orchestrates it.

### 1. Investor-Specific Cognitive Attack Simulation

After the deck is generated, the system runs it through investor profile models:

```
Investor = a16z partner
Prior belief = marketplaces commoditize
Risk bias = execution > technology
Historical portfolio = B2B infra, API tools

→ probability of disbelief in your moat claim: 72%
→ dominant objection: distribution fragility
→ recommended slide adjustment: move competitive asymmetry slide earlier, reframe moat as workflow lock-in not network effects
```

**Implementation:** A Claude evaluation prompt with a structured investor profile JSON. The system ships with profiles for 12 archetypal investor types (seed generalist, a16z thesis-driven, Sequoia operator-focused, corporate strategic, etc.). User selects which investor they're pitching → system re-evaluates each slide claim → outputs per-claim credibility scores + dominant objection + recommended rewrite.

**Output:** An "Investor Report Card" — each slide rated 0–100 for credibility given this investor type, with specific language recommendations.

### 2. Narrative Coherence Gradient Mapping

Before generating the final deck, the system validates causal consistency across all intake answers:

```
DETECTED: Narrative entropy
  Market Size = "Huge TAM ($80B)"
  Go To Market = "Niche enterprise wedge"
  Moat = "Network effects at scale"
  Roadmap = "Enterprise pivot in Year 2"

CONFLICT: Moat depends on network scale.
          Niche wedge constrains scale timeline.
          Enterprise pivot breaks moat accumulation pathway.

RESOLUTION: Rewrite GTM to explain wedge → platform expansion → network moat sequence.
```

**Implementation:** A structured Claude evaluation pass run on the intake answers before generation. Outputs a `{conflicts: [], resolved: [], rewrites: {}}` JSON. Conflicts are surfaced to the user as an "Inconsistency found" chat message with proposed resolutions. User can accept or override.

### 3. Fundability Scoring

The deck is evaluated through a simulated investment committee model:

```
Target Raise = $2M
Stage = Pre-Seed
Sector = AI Infrastructure
Climate = Tightening (2025)
Team = 2 technical founders, no enterprise background

→ Current fundability estimate: 18%
→ Post-rewrite estimate: 41%
→ With milestone "3 enterprise LOIs": 63%
```

**Implementation:** Structured Claude prompt acting as "a veteran investment analyst." Inputs: the canonical PRD, investor type, market conditions (encoded as a constant updated quarterly), team profile from intake. Outputs: `{currentProbability, postRewriteProbability, keyMilestone, milestoneImpact}`. Displayed as an "Investor Readiness Score" in the sidebar of the deck preview.

### 4. Traction Requirement Backsolving

Instead of asking "what traction do you have," the system computes what traction you *need*:

```
Given:
  Target = $2M raise
  Stage = Pre-Seed
  Sector = AI Infra
  Climate = tightening

→ Minimum confidence threshold = 0.71

Required traction (achieve any one):
  • $18k MRR, growing 15%+ MoM
  • 3 signed enterprise LOIs ($50k+ ACV)
  • API integration with 1 platform partner (Shopify, Salesforce, etc.)

The deck will tell you what to build to make itself believable.
```

**Implementation:** Runs before generating the deck. Output is injected into the "Traction" slide copy with language like "Our current traction of X positions us above the minimum confidence threshold for this raise." If traction is below threshold, the system flags it and shows what would move the needle — giving the founder a roadmap, not just a slide.

### 5. Meeting-Adaptive Live Deck Mode

A presenter mode URL (e.g., `preview.agentbox.io/deck/{id}/present`) with:
- Full-screen slide display
- A small floating AI input in corner: "Ask the AI to adjust"
- User types investor's live objection → system injects a response slide or reorders the next 3 slides

**Implementation:** The present-mode page listens to a WebSocket channel. User input triggers `POST /api/tasks/{id}/deck-adapt` → Claude generates a "bridge slide" (one-slide insert) or reorders remaining slides → WebSocket pushes updated slide JSON to the presenter view. Diff-animated so the slide change is smooth, not jarring.

### 6. Belief Delta Instrumentation

Post-meeting debrief flow in the chat:

```
After your meeting, tell me:
  What did they say? (free text)

Estimated belief shift:
  Initial conviction: 0.34
  Final conviction:   0.52
  Primary shift driver: market inevitability framing
  Unresolved objection: defensibility ("what stops Google?")

Recommended deck updates:
  → Move roadmap slide 2 positions earlier
  → Replace TAM chart with adoption curve
  → Add "switching cost" narrative to Moat slide
```

**Implementation:** Post-meeting, a "How did it go?" prompt appears in chat (triggered by a timer or explicit "I just had a meeting" message). User pastes notes or free-describes. Claude estimates conviction delta and outputs structured recommendations. Recommendations are stored and can be applied in one click ("Apply all recommendations → regenerate affected slides").

---

## Out of Scope (This Design)

- Saved card / Stripe Customer (add later as "remember my card" opt-in)
- Subscription billing
- Shopify storefronts (next vertical after pitch decks ship)
- Marketing ad generation (requires Nano Banana integration, separate design)
- Admin billing dashboard (stub D1 table sufficient for now)
- Custom domain for hosted deck (can share preview URL for now)
