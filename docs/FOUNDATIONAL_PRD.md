# AgentBox Concierge Platform — Foundational Product & Alignment Document (v1.0)

**Status:** This document governs v1.

## 1. Mission & UX-Backwards Design Mandate
- **One-Sentence Mission:** We deliver finished work a buyer could hire on Upwork—software, websites, presentations, digital tools, and any other Upwork-style request—combining expert alignment and, where the product can build, AI scaffolding with human specialist completion under a fixed 50% start / 50% completion milestone model. The model prices each request.
- **Target Buyer (ICP):** Founders, small-business owners, and operators accustomed to hiring freelancers on Upwork who are unfamiliar or uncomfortable with AI tools, dislike writing prompts, and want accountable delivery rather than another tool to learn.
- **Core UX Principles (Working Backwards from Buyer Emotion):**
  1. **No Blank Chat Box:** Greeting a non-technical buyer with an empty prompt input shifts cognitive labor onto the buyer. Entry begins with clear outcome selections and plain-English choices so the buyer feels guided from the first second. Buyer entry is category cards and guided questions, not a blank chat box.
  2. **Heavy Assumptions Over Interrogation:** Intake caps user effort at <= 3 lightweight interactions. The system infers technical stack, layout structure, hosting, auth, and responsive behavior automatically, surfacing those choices as plain-English, 1-tap adjustable defaults. Chat then takes the client through an expert alignment document.
  3. **Vivid Alignment Before Payment:** Before paying a cent, the buyer sees a concrete visual blueprint populated with their real business name, goal, included deliverables, and explicit exclusions—removing ambiguity before work begins.
  4. **Buyer Surface for v1:** For v1, Factory, Grow, Operate, the sandbox, and the client portal stay in place. Do not require hiding them. A UI overhaul waits until the end of v1. Concierge orders are not blocked behind monthly Pro-tier subscription modals during project delivery.
  5. **Visible Specialist Delivery:** Specialists do not need to be hidden. The product does not need to claim the work is AI-only. When the product can build the request, AI executes everything within its verified capability boundary, hands a structured step list to a specialist for remaining gaps and for required launch QA, and resumes non-destructively after specialist completion to verify and return the finished project. If the request is not something the product can build, it routes to a specialist to execute after alignment and the 50% payment.

## 2. Personas & Jobs to Be Done

### PERSONA-01: Traditional Service Buyer (Upwork Alternative Seeker)
- **Primary JTBD:** "When I need work I would otherwise hire on Upwork—a website, web app, pitch deck, business tool, or another Upwork-style request—I want to confirm that the builder understands my exact vision within minutes and pay a predictable 50% / 50% milestone price so I get a finished product without managing freelancers or learning AI."
- **Quantified Friction Today:** 3–7 days wasted interviewing Upwork freelancers; frequent scope misunderstandings; unpredictable hourly billing or stalled delivery.
- **Win Criterion:** Reaches full visual and scope alignment in <= 3 minutes, pays the first 50% milestone with confidence and leaves a card with Stripe, interacts with a working staging build, and is charged the second 50% automatically when the delivery milestone is hit. The buyer may request a refund of the second 50%; the first 50% is kept.

### PERSONA-02: Fulfillment Specialist (Launch Delivery Backbone)
- **Primary JTBD:** "When an order enters my queue after alignment and the first 50% payment, I want the exact locked client blueprint, any working AI-generated codebase/assets, and an ordered step-by-step completion checklist so I can finish remaining custom work, execute requests the product cannot build, complete required QA on every launch order, and hand the work back."
- **Quantified Friction Without Guardrails:** Reverse-engineering half-broken AI code or having subsequent AI passes overwrite manual fixes.
- **Win Criterion:** Claims an order with zero ambiguity, completes listed steps locally or in-workbench, locks modified files against AI overwrite, and hands back to AI in <= 60 minutes on standard scopes.

### PERSONA-03: Platform Operator / Capability Engineer
- **Primary JTBD:** "When specialists complete manual steps across live client orders, I want structured telemetry on which step categories consumed the most specialist minutes so we automate the highest-volume bottlenecks week by week."
- **Win Criterion:** Live client orders ship reliably via specialists at launch while the ratio of autonomous AI completion rises steadily from real production diff data.

## 3. Core Go-Live Features (Tier-1 Launch Scope Only)

### FEAT-01: Heavy-Assumption Guided Intake (Zero-Blank-Chat Entry)
- **User Story:**
  - `GIVEN` an unauthenticated or newly signed-in buyer landing on the platform
  - `WHEN` the buyer selects a project category card (examples: Website/Funnel, Web App/Portal, Investor Pitch Deck, or Storefront/Tool) or otherwise submits an Upwork-style request, answers <= 3 plain-English business context questions, and chat takes the client through an expert alignment document
  - `THEN` the intake engine populates all unstated technical and UX defaults automatically, the model prices the request, and the system compiles a structured `CanonicalSpec` + `VividAlignmentBlueprint` in <= 4,000ms. The catalog is not limited to four build categories; any Upwork-style request can be priced and fulfilled.
- **Testable Acceptance Criteria:**
  - [ ] AC-1: Primary landing screen renders structured category cards and guided inputs rather than an open-ended chat transcript. The four cards may remain as entry examples.
  - [ ] AC-2: Question flow enforces a hard ceiling of <= 3 buyer turns (with a "Use Recommended Defaults" fast-forward option on Turn 2+).
  - [ ] AC-3: Output generates >= 4 plain-English assumed defaults, each paired with 1–2 clickable swap alternatives and integer-cent price deltas.
  - [ ] AC-4: Zero technical jargon (`LLM`, `D1`, `schema`, `token`, `webhook`, `prompt`) appears in buyer-facing labels.

### FEAT-02: Vivid Alignment Blueprint & Scope Lock
- **User Story:**
  - `GIVEN` a compiled `VividAlignmentBlueprint` from `FEAT-01`
  - `WHEN` the buyer views the alignment screen and optionally toggles any assumed default
  - `THEN` the UI updates the live visual preview, plain-English deliverables list, explicit "Not Included" boundaries, and fixed 50% / 50% milestone amounts in <= 150ms.
- **Testable Acceptance Criteria:**
  - [ ] AC-1: Visual preview renders the buyer's actual business/project name and domain headlines (zero `Lorem Ipsum` text).
  - [ ] AC-2: Scope block displays >= 3 verifiable included deliverables (`DELIV-01..0N`), >= 3 explicit exclusions, and the included free iteration count (default: `3`). Requirement gathering should make those iterations avoidable.
  - [ ] AC-3: Pricing block displays Total Fixed Price, First 50% Milestone (due now to start work), and Second 50% Milestone (charged automatically when the delivery milestone is hit), computed strictly in integer cents.
  - [ ] AC-4: Approval records a SHA-256 hash of the accepted blueprint JSON so downstream AI and specialists build against an immutable client contract.

### FEAT-03: First 50% Milestone Payment & Rapid Work Trigger
- **User Story:**
  - `GIVEN` a buyer viewing an approved `VividAlignmentBlueprint`
  - `WHEN` the buyer completes Stripe payment for the First 50% Milestone and leaves a card with Stripe
  - `THEN` the Stripe webhook transitions the project state to `MILESTONE_1_PAID`, locks the scope hash, and either enqueues immediate AI build execution within <= 5,000ms when the product can build the request, or routes the order to a specialist to execute when it cannot. The buyer then enters the calm 4-stage Studio Progress view.
- **Testable Acceptance Criteria:**
  - [ ] AC-1: First payment charges `Math.ceil(total_price_cents / 2)` in integer cents via Stripe, leaves a card on file for the automatic second charge, and uses idempotent webhook handling on `payment_intent.succeeded` / `checkout.session.completed`.
  - [ ] AC-2: Duplicate webhook deliveries produce zero duplicate build jobs in D1.
  - [ ] AC-3: Buyer immediately sees a 4-stage progress tracker (*1. Scope Aligned & Started -> 2. Core System Assembly -> 3. Specialist Finishing & QA -> 4. Ready for Review & Final Milestone*).

### FEAT-04: Bounded AI Build Pass & Specialist Step-List Compiler
- **User Story:**
  - `GIVEN` an order in `MILESTONE_1_PAID` that the product can build
  - `WHEN` the orchestrator runs its AI generation and validation pipeline (`sandbox-validator`, `structural-validator`, `smoke-test-runner`)
  - `THEN` AI completes all supported modules within a maximum 2-retry repair budget, snapshots its working bundle to storage, and outputs a structured `SpecialistActionPacket` listing completed items plus numbered human steps (`STEP-01..0N`) for anything remaining and for mandatory launch QA on every order. Orders the product cannot build skip this AI build pass and route to a specialist after alignment and the 50% payment.
- **Testable Acceptance Criteria:**
  - [ ] AC-1: AI repair loops cap strictly at `2` retries per step so stalled generations hand off cleanly instead of burning tokens or hanging Workers.
  - [ ] AC-2: Every `SpecialistActionPacket` contains: (a) locked client blueprint, (b) passing vs. incomplete file manifest, (c) validator diagnostics, and (d) numbered steps naming exact target files and verification checks.
  - [ ] AC-3: Specialist QA is required on every launch order, including passing AI builds, before the order reaches the buyer.
  - [ ] AC-4: Buyer UI displays calm studio progress (*"Stage 3: Specialist Finishing & Quality Verification"*) with zero "AI failed" or error messages.

### FEAT-05: Specialist Workbench & Non-Destructive AI Pickup
- **User Story:**
  - `GIVEN` an order in `AWAITING_SPECIALIST` inside `AdminDashboard`
  - `WHEN` a specialist claims the ticket, completes the numbered steps (including full execution when the product cannot build the request, and required QA on every launch order), uploads/commits the updated artifact bundle, logs 3 closeout capability tags, and clicks "Return to AI for Final Delivery"
  - `THEN` the system locks all specialist-modified file hashes, runs AI Finalizer verification (`smoke-test-runner` + deliverable parity check) without overwriting locked files, deploys the interactive review preview, and notifies the buyer.
- **Testable Acceptance Criteria:**
  - [ ] AC-1: Specialist submission records SHA-256 digests for every file touched by the specialist in `specialist_locked_files_json`.
  - [ ] AC-2: AI Finalizer executes in verification-and-packaging mode; any code path attempting to overwrite a specialist-locked file aborts immediately with a hard assertion error.
  - [ ] AC-3: If post-specialist smoke checks fail, the ticket bounces silently back to `AWAITING_SPECIALIST` with exact failure diagnostics before notifying the buyer.
  - [ ] AC-4: Specialist submission requires 3 structured flywheel fields (`gap_category`, `minutes_spent`, `automation_note`) stored in D1 to prioritize ongoing platform capability builds.

### FEAT-06: Client Interactive Review, Bounded Tweaks & Second 50% Milestone Release
- **User Story:**
  - `GIVEN` an order in `READY_FOR_CLIENT_REVIEW` with a live preview URL and plain-English walkthrough checklist
  - `WHEN` the buyer verifies the project, using up to `3` included free in-scope iterations if needed (requirement gathering should make those avoidable)
  - `THEN` the second 50% (`total_price_cents - first_milestone_cents`) charges automatically against the card left at first payment when the delivery milestone is hit. The backend verifies second-milestone payment via Stripe webhook and immediately unlocks final source/file downloads, presentation exports, live custom-domain connection, and handoff credentials. The buyer can request a refund of the second 50%. The first 50% is kept.
- **Testable Acceptance Criteria:**
  - [ ] AC-1: Prior to Second 50% Milestone payment, buyer can interact with the live preview URL, while raw `.zip`/`.pptx` downloads, secrets, credentials, and custom-domain DNS cutover return `HTTP 402 Payment Required` enforced server-side. Source files, credentials, and a custom domain unlock after the second 50% payment.
  - [ ] AC-2: In-scope iteration requests decrement `revisions_remaining` from a starting value of `3` (floor `0`) and create a delta task routed cleanly through AI triage / specialist workbench; out-of-scope additions offer a clear priced add-on pill.
  - [ ] AC-3: When the delivery milestone is hit, the second 50% charges automatically. Upon Second 50% Milestone `payment_intent.succeeded`, preview staging banners clear and all downloadable/domain handoff assets unlock within <= 3,000ms.
  - [ ] AC-4: The buyer can request a refund of the second 50%. The first 50% is kept.

## 4. Explicit Out-of-Scope Boundaries for Launch (Buyer Surface Cleanup)
- **Self-Serve SaaS Token/Subscription Paywalls on Concierge Orders:** Buyers pay the 50% / 50% project milestones; do not block them behind monthly Pro-tier subscription modals during project delivery.
- **Factory, Grow, Operate, sandbox, and client portal:** For v1, leave Factory, Grow, Operate, the sandbox, and the client portal in place. Do not require hiding them. A UI overhaul waits until the end of v1.
- **Unbounded Autonomous Retry Loops:** AI does not spend >2 retries guessing past unfamiliar integrations at launch; specialists close the gap reliably while engineering builds new capabilities asynchronously.

## 5. Non-Functional, Security & Performance Requirements
- **Performance Budgets:** Initial buyer landing LCP `< 2,000ms`; interactive blueprint assumption toggle `< 150ms`; standard Worker API reads/mutations p95 `< 200ms` (excluding async LLM build jobs); D1 indexed queries p95 `< 100ms`.
- **Runtime & Storage Constraints:** Cloudflare Workers stateless request execution (no long-held in-memory promises waiting for human specialists; all waits checkpointed in D1 + job queue); integer-cent currency storage; AES-GCM encrypted customer secrets.
- **Accessibility & Responsiveness:** WCAG 2.1 AA contrast (`>= 4.5:1` body text); full buyer alignment, preview review, and milestone checkout usability across `375px` mobile, `768px` tablet, and `1440px` desktop viewports.
