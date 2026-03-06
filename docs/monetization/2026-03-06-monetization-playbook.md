# AgentBox Monetization Playbook
**Date:** 2026-03-06
**Author:** Fractional CTO Review
**Status:** Approved for implementation planning

---

## Executive Summary

AgentBox has a working build engine, a subscription service with Stripe plumbing, and a marketplace backend — but no coherent monetization story that users can act on. The product owner's core constraint is correct: **land with the build, expand with add-ons.** A user's willingness to pay is highest immediately after their app does something real. That is the moment to sell.

This playbook defines the complete monetization model: post-build artifact inventory, add-on catalogue with trigger moments and pricing, tier architecture, and the exact post-build upsell screen design. Every recommendation is grounded in what exists in the codebase today versus what needs to be built.

---

## Phase 1: Post-Build Value Inventory

### What the user has received after a build completes

**Preview URL**
Format: `https://preview.box.j--a.net/{previewId}/`
Served by: Cloudflare Worker (preview-worker) from R2
Lifespan: Indefinite — no TTL enforced. Lives as long as R2 objects exist.
Problem: The URL looks like a staging environment. Users are reluctant to share a URL that says "preview.box.j--a.net." This is the primary conversion barrier for the Custom Domain add-on.

**Generated source files**
Location: R2 under `previews/{userId}/{previewId}/` — index.html, styles.css, app.js, additional pages
User-accessible: Not directly. No "download source" button in the UI.
Agency export: `exportProject()` returns a JSON blob (machine-readable task config), not the actual HTML/CSS/JS files.
Gap: Users who want to self-host or hand off to a developer cannot do so with the current export.

**Backend runtime config**
Location: R2 at `previews/{userId}/{previewId}/_runtime.json`
User-visible: No. Contains API endpoint definitions if build_backend ran. Not surfaced anywhere in the UI.

**Structured manifest**
Location: R2 at `_manifest.json` and `_structured_manifest.json`
User-visible: No. Machine-readable file map used for iterative updates. The orchestrator reads this on re-build to avoid regenerating unchanged files.

**D1 task record**
Tables: `tasks` (status, goal_type, preview_url, published_at), `previews` (r2_prefix, preview_url), `build_versions` (versioned checkpoints)
User-visible: Partially — the preview URL is shown in the UI. Version number shown in TopBar. Published status shown as a pill.

**Agency export / share link**
Share link: Only available for `pitch_deck | prd | growth | operate` module types. Web app builds have no public share link creation flow — the Share button opens a team collaboration modal, not a link generator.
Agency export: JSON blob, not source files. Available via ShareModal for the listed module types only — not surfaced for the default 'build' goalType.

### What is the user's job to be done after the build?

Ranked by frequency and urgency based on the journey audit:

1. **Show someone** (highest urgency) — "I built this, let me share it." No public link for web app builds. The Share button opens team invites, not a shareable URL. This is a P0 UX gap that blocks word-of-mouth.
2. **Make it real** — "Can I use this for my actual business?" The app uses localStorage, has no auth, and lives at a preview URL. Three add-ons unlock this: real database, auth, and custom domain.
3. **Keep it running** — "What happens if something breaks?" OperateWorkspace exists but is invisible post-build. No link from the completion state.
4. **Grow it** — "How do I get users for this?" GrowthWorkspace exists but is invisible post-build. No link from the completion state.
5. **Sell it / hand it off** — "I built this for a client." Agency export is JSON, not source files. No branding removal. No white-label option surfaced.
6. **Add features** — "Can I add Stripe?" Integrations are designed (add-ons design doc approved 2026-03-02) but not implemented. Users have to ask in chat and get an "I can't do that yet" response.

---

## Phase 2: Add-On Catalogue

### Design principle

Every add-on is presented at one specific moment — the exact point in the user journey where its absence creates friction. Not in a settings panel. Not in a pricing page. In context, in the conversation or immediately post-build.

---

### Add-On 1: Custom Domain

**Trigger moment:** Immediately post-build, as card #1 in the post-build panel. Also surfaced in ControlPanel > Domain tab (already exists in the UI).

**User-facing value prop:** "Launch at yourbrand.com instead of preview.box.j--a.net — takes 20 minutes."

**Pricing:** $19/month (or $149/year — saves $79). Free for Agency plan.

**What's already built:**
- `CustomDomainSettings` component exists in PreviewPane
- DNS instruction UI exists
- ControlPanel > Domain tab exists

**What needs to be built:**
- Cloudflare API integration to verify CNAME and auto-provision SSL
- Webhook to update `previews` table with custom domain URL
- Billing: Stripe subscription add-on item (use existing subscription service)

**Implementation complexity:** M

**Expected conversion rate:** High. The preview URL is the most visible signal that this is a "demo" rather than a "real" product. Custom domain removes that signal immediately.

---

### Add-On 2: Real Database (Cloud Storage)

**Trigger moment:** (a) Post-build panel, card #2 when user is on Free plan. (b) When user reports "my data disappeared" in chat — Claude identifies this as the localStorage ceiling and offers the upgrade inline.

**User-facing value prop:** "Right now your data lives in your browser — clear your cache and it's gone. This saves it permanently, accessible from any device."

**Pricing:** $19/month. Included in Pro plan.

**What's already built:**
- D1 provisioning infrastructure (AgentBox already uses D1)
- `database-provisioner` sub-agent designed in integration add-ons doc
- `data-service-generator` sub-agent designed

**What needs to be built:**
- `database-provisioner` sub-agent implementation (create per-app D1, generate schema)
- `data-service-generator` sub-agent implementation (CRUD Worker endpoints)
- build_frontend prompt update: when database active, generate API calls instead of localStorage
- localStorage → D1 seed migration for existing apps upgrading
- Billing: Stripe subscription add-on item

**Implementation complexity:** L (this is the foundational integration — all auth, payments, email depend on it)

**Expected conversion rate:** Medium-High. Power users who build serious tools will hit the localStorage ceiling fast. Solo founders with client-facing apps feel this immediately.

---

### Add-On 3: Accept Payments (Stripe)

**Trigger moment:** (a) Post-build panel, card #3 (shown when intake classification detected commerce intent). (b) In-chat: user says "I need to charge customers" or "add a checkout" — Claude identifies Stripe integration needed and presents the add-on inline.

**User-facing value prop:** "Add a credit card checkout to your app — clients pay you online, deposits auto-confirmed, receipts emailed. Setup takes 10 minutes."

**Pricing:** $29/month. One-time: consider $49 setup fee (optional) + $29/month ongoing for payment processing infrastructure hosting.

**What's already built:**
- `STRIPE_PRICE_AGENT_LITE/STANDARD/POWER` env vars suggest Stripe infrastructure is running
- `stripe-generator` sub-agent designed in add-ons doc
- `api-key-collector` sub-agent designed (reusable for key collection flows)
- Stripe subscription service already runs for AgentBox's own billing

**What needs to be built:**
- `stripe-generator` sub-agent: generates checkout page, PaymentIntent Worker endpoint, webhook handler, transaction history UI
- `api-key-collector` skill: walks user through Stripe dashboard → key retrieval → encrypted storage
- Key vault: encrypted storage for user-provided API keys (Stripe, Resend, etc.)
- Transaction history view in generated app (Payments tab)
- Billing: Stripe subscription add-on item for the $29/month

**Implementation complexity:** L (requires key collection, Worker endpoint, webhook, transaction storage — plus Depends on IM1 database)

**Expected conversion rate:** High for commerce-adjacent apps (booking, invoicing, service businesses). Medium overall — not every app needs payments.

---

### Add-On 4: Real Authentication

**Trigger moment:** (a) In-chat: user says "lock this down" or "only my team should access this." (b) When intake classification detects multi-user or role-based requirements.

**User-facing value prop:** "Add login so only the people you invite can access your app — email invites, password reset, role-based access included."

**Pricing:**
- Email/password (basic): Included in Pro plan
- Social login (Google/GitHub): $9/month add-on

**What's already built:**
- Auth backend designed (auth-generator sub-agent in add-ons doc)
- Existing AgentBox Clerk auth gives familiarity with auth patterns

**What needs to be built:**
- `auth-generator` sub-agent: login page, registration, route guards, team invite by email
- AgentBox-managed auth service (Clerk under the hood, scoped per-app)
- Team management UI generated into the app (Team tab)
- Social login as paid add-on (OAuth provider config)
- Billing: Stripe subscription add-on for social login tier

**Implementation complexity:** L (Depends on IM1 database for user storage)

**Expected conversion rate:** High for B2B tools (client portals, internal dashboards, team tools). These apps always need auth.

---

### Add-On 5: File Uploads

**Trigger moment:** In-chat: user says "let users upload photos/documents/attachments."

**User-facing value prop:** "Add drag-and-drop file uploads to your app — photos, PDFs, documents stored securely. First 1GB included."

**Pricing:**
- First 1GB: Included in all plans (AgentBox already owns R2)
- Up to 10GB: $9/month
- Up to 100GB: $29/month

**What's already built:**
- `FileUploader.tsx` exists in `features/storage/frontend/`
- R2 already used for build artifacts — extending to user file storage is an infrastructure decision, not new infra
- `file-storage-generator` designed in add-ons doc

**What needs to be built:**
- Presigned upload URL Worker endpoint
- File metadata storage in per-app D1 (file records per entity)
- Image optimization on upload (thumbnail generation)
- File display components in generated apps
- Storage quota enforcement per billing tier
- Billing: Stripe subscription add-on for storage tiers

**Implementation complexity:** M (Depends on IM1 database for file metadata)

**Expected conversion rate:** Medium. Activated for specific use cases (maintenance portals, document management, profile photos).

---

### Add-On 6: Email Notifications

**Trigger moment:** In-chat: user says "email me when a form is submitted" or "send confirmation emails."

**User-facing value prop:** "Get an email every time something happens in your app — form submissions, new records, status changes. No setup required."

**Pricing:**
- Basic notifications (100/day): Included in all plans (AgentBox sends via its own Resend account)
- Custom domain email (your@company.com): $19/month (user provides Resend key)
- Bulk email (1,000+/day): $19/month

**What's already built:**
- `email-generator` sub-agent designed in add-ons doc
- `EmailSettings` component exists (for AgentBox's own notification emails)

**What needs to be built:**
- Transactional email Worker using AgentBox's Resend account
- `email-generator` sub-agent: generates trigger logic, HTML email templates
- Rate limiting per app per day
- Custom domain email: key collection via `api-key-collector`, user Resend key stored encrypted
- Email delivery status visible in app (sent/failed badge)

**Implementation complexity:** M (lower if scoped to basic notifications only)

**Expected conversion rate:** High. "Email me when X happens" is the most universally understood business automation.

---

### Add-On 7: Analytics

**Trigger moment:** Post-build panel, contextual card when app is a marketing page or customer-facing tool. Also in-chat: "how do I know if people are using this?"

**User-facing value prop:** "See who's visiting your app — how many people, where they come from, what they click. No cookies, no GDPR headaches."

**Pricing:** $9/month (Plausible.io embedded via AgentBox's account, scoped per app)

**What's already built:** Nothing.

**What needs to be built:**
- Plausible (or equivalent) account with sub-domain per app provisioning
- Script injection into generated apps (add `<script>` tag to index.html)
- Analytics view in BuilderView (link to Plausible dashboard or embedded iframe)
- Billing: Stripe subscription add-on

**Implementation complexity:** S (mostly script injection + billing wiring)

**Expected conversion rate:** Medium. Motivated users care about traffic; early-stage founders often don't. Price at $9 makes it easy to justify.

---

### Add-On 8: SEO Optimization

**Trigger moment:** Post-build, shown for public-facing web apps. In-chat: "I want people to find this on Google."

**User-facing value prop:** "Get found on Google — meta tags, Open Graph cards, sitemap, and structured data added to your app automatically."

**Pricing:** $29 one-time per app (not recurring — it's a one-time enhancement, not a subscription).

**What's already built:** Nothing.

**What needs to be built:**
- SEO audit orchestrator step: analyzes app content and generates meta tags, Open Graph, schema.org JSON-LD, sitemap.xml
- Injects into index.html during a post-build enhancement pass
- Billing: Stripe one-time charge (not subscription)

**Implementation complexity:** S-M (Claude generates the SEO content easily; injection into existing files is the complexity)

**Expected conversion rate:** Medium. High for landing pages and public-facing tools. Low for internal dashboards.

---

### Add-On 9: AI Maintenance Subscription

**Trigger moment:** (a) 30 days after build, triggered by a scheduled job that sends an in-app notification: "Claude hasn't checked your app in 30 days. Want a health check?" (b) Operate workspace, surfaced as a "Subscribe to weekly maintenance" CTA.

**User-facing value prop:** "Every week, Claude reviews your app for broken features, slow load times, and security issues — and fixes anything it finds."

**Pricing:** $29/month per app.

**What's already built:**
- OperateWorkspace with health checks, SLO table, error tracking, auto-fix tab
- `onOperateComplete` SSE event populates fix history

**What needs to be built:**
- Scheduled job system (Cloudflare Cron Triggers) to run weekly health checks
- Health check orchestrator step: loads app manifest, runs validation, generates fix plan, applies fixes
- Notification to user: "Claude fixed 2 issues in your app this week" with changelog
- Billing: Stripe subscription add-on

**Implementation complexity:** L (requires scheduled job infrastructure and reliable auto-fix pipeline)

**Expected conversion rate:** Medium. Strong for users whose apps are business-critical and who have limited technical capacity to maintain them themselves.

---

### Add-On 10: Agency Export

**Trigger moment:** ShareModal "Agency Delivery" section (already exists in UI). Pro plan users see it automatically.

**User-facing value prop:** "Remove AgentBox branding and download clean source files — HTML, CSS, and JavaScript — ready to self-host or hand off to a client."

**Pricing:** $49 per project (one-time). Included in Agency plan.

**What's already built:**
- ShareModal has "Agency Delivery" section with `exportProject()` call
- Export downloads JSON blob (`export-{id}.json`)

**What needs to be built:**
- Backend: generate zip file from R2 files (index.html, styles.css, app.js + pages) instead of JSON
- Remove any AgentBox-specific comments or attribution from generated code
- Frontend: change download link from `.json` to `.zip`
- Billing: Stripe one-time charge per project

**Implementation complexity:** S (R2 files already exist; zip packaging is the work)

**Expected conversion rate:** High for agencies and freelancers. Low for end users.

---

### Add-On 11: White-Label

**Trigger moment:** Agency plan upgrade prompt shown when user has 3+ clients/projects.

**User-facing value prop:** "Resell AI-built apps under your own brand — your clients see your company name, not AgentBox."

**Pricing:** Agency plan ($149/month, includes white-label).

**What's already built:**
- Agency plan defined in subscription-service.ts (Team plan at $149 — reframe as Agency)
- Marketplace listings support `creatorUserId` and resale pricing

**What needs to be built:**
- Custom branding config: logo, color scheme, domain for the AgentBox UI itself (for white-label resellers)
- Client portal: resellers can send clients a link to their branded build environment
- Remove "AgentBox" from all generated app footers when white-label is active

**Implementation complexity:** XL (UI white-labeling is a significant architecture change)

**Expected conversion rate:** Low volume, high LTV. Target: agencies doing 5+ client builds per month.

---

### Add-On 12: Ongoing AI Updates (Per-Update Billing)

**Trigger moment:** After a user's first iterative update completes. "You just updated your app with one message. You can do this any time — $0 for the first 5 changes/month, then $5 each."

**User-facing value prop:** "Change anything in your app with a single message — pricing, features, design, copy. No code required."

**Pricing:**
- Free tier: 5 updates/month
- Pro tier: Unlimited updates (already included)
- Free tier overage: $5 per update beyond 5/month

**What's already built:**
- Iterative update via chat already works — `createGoalComment` → orchestrator re-execution
- Version tracking in D1 (`build_versions` table)

**What needs to be built:**
- Usage tracking: count iterative updates per user per billing period
- Overage billing: Stripe metered billing for updates beyond free tier
- In-chat notification: "You've used 4 of 5 free updates this month. Upgrade for unlimited."

**Implementation complexity:** S-M (orchestrator already does the work; this is billing plumbing)

**Expected conversion rate:** High. This is the core product behavior — billing it creates natural upgrade pressure to Pro.

---

## Phase 3: Tier Architecture

### Design constraints

- Free tier must create genuine, shareable value — drives word-of-mouth
- Pro tier must be obviously worth it for a solo founder building one serious tool
- Agency tier must make the math work for someone billing clients $2,000+/project

---

### Free — Starter

**Price:** $0/month

**Included:**
- 3 builds/month
- Preview URL (preview.box.j--a.net)
- localStorage only (no persistent data)
- 5 iterative updates/month
- File uploads (100MB)
- Email notifications (10/day)
- Community support

**What's NOT included (the upsell):**
- Custom domain
- Production database (D1)
- Real authentication
- Stripe payments
- Analytics
- Agency export

**Conversion trigger:** First time the user (a) tries to share the app and sees the preview URL, (b) loses data by clearing their browser, or (c) reaches 3 builds in a month.

**Free tier goal:** Users build something real enough to show someone else. That someone signs up.

---

### Pro — Builder

**Price:** $49/month or $399/year (saves $189)

**Included:**
- Unlimited builds
- Custom domain (1 domain included)
- Production database (D1, provisioned per app)
- Real auth (email/password) for generated apps
- File uploads (5GB)
- Email notifications (500/day)
- 10 automation agents
- Analytics (Plausible)
- Iterative updates: unlimited
- Priority email support

**Available as paid add-ons:**
- Additional custom domains: $9/month each
- Stripe payments integration: $29/month per app
- Social login (Google/GitHub): $9/month per app
- AI Maintenance subscription: $29/month per app
- Agency export: $49 per project

**Conversion trigger:** Post-build upsell panel after first completed build. The panel shows the three highest-value Pro features (custom domain, real database, auth) against the free tier limitations.

**Pro tier goal:** One solo founder with one serious tool they use daily. $49/month is covered the first week they save a contractor invoice by using the app instead.

---

### Agency — Deliver

**Price:** $149/month or $1,199/year (saves $589)

**Included:**
- Everything in Pro
- 5 client workspaces (separate projects, separate branding per client)
- Agency export included for all projects (zip files, branding removed)
- White-label preview domains (preview.youragency.com)
- Client handoff portal (read-only link per client)
- Unlimited custom domains
- Stripe payments included for all apps
- AI Maintenance included for all apps
- Dedicated support (email + Slack)

**What's NOT included:**
- Full white-label UI (custom logo/domain for the AgentBox interface itself — contact for enterprise)

**Conversion trigger:** When user has 3+ completed projects OR when they first download an agency export.

**Agency tier goal:** An agency building 3-10 client apps per month. At $149/month and billing clients $1,500–$5,000 each, this is a 10-100x ROI on the subscription.

---

## Phase 4: The Post-Build Upsell Screen

### Context

The highest-intent moment in the product is the 30 seconds after "Your build is complete." fires. The user has just seen their idea become a working app. They're excited. They're asking "what do I do with this?" The current answer is: a text link that says "Download your plan." This is the product's single biggest missed revenue opportunity.

### Design

**Trigger:** `complete` SSE event fires → `PostBuildCallout` component renders below the completion message in ChatPane (already exists as a skeleton in the codebase — `PostBuildCallout.tsx` is referenced in recent commits).

**Layout:** A card with:
1. Headline: **"Your app is live. Here's how to make it real."**
2. Subhead (gray): *"Your preview is ready — these add-ons turn it into a business tool."*
3. Three add-on cards in a horizontal row (or stacked on mobile)
4. Three navigation buttons below the cards

### Add-On Cards (Priority Order)

Cards are selected dynamically based on the user's plan and the app's intake classification. Default order for Free tier users:

**Card 1: Custom Domain**
- Icon: 🌐
- Headline: "Launch at yourbrand.com"
- Subhead: "Your app lives at a preview URL right now. A custom domain makes it real."
- Price: **$19/mo**
- CTA: "Connect Domain" → opens ControlPanel > Domain tab OR triggers billing + domain setup flow

**Card 2: Save Your Data**
- Icon: 💾
- Headline: "Your data disappears when you clear your browser"
- Subhead: "Upgrade to cloud storage — your records stay safe, accessible from any device."
- Price: **$19/mo** (or "Included in Pro")
- CTA: "Upgrade Storage" → triggers database provisioner + billing

**Card 3: Accept Payments** (shown when intake detected commerce/service business)
- Icon: 💳
- Headline: "Add a checkout to your app"
- Subhead: "Clients pay you online — Stripe setup in 10 minutes."
- Price: **$29/mo**
- CTA: "Add Payments" → opens key collection flow in chat

*Alternative Card 3 (if no commerce detected):*
**Accept Payments → replaced by Real Auth**
- Icon: 🔒
- Headline: "Lock it down"
- Subhead: "Add login so only your team or customers can access your app."
- Price: **$9/mo** (social login add-on) or "Included in Pro"
- CTA: "Add Login"

### Navigation Buttons (Below Cards)

Three secondary actions for users who don't want to buy now:

1. **"Share your app"** (primary) → Creates a public preview link + copies to clipboard. Free. This is the highest-priority free action — gets the URL out into the world.
2. **"Get more users →"** → Switches to Grow mode for the current project (opens GrowthWorkspace)
3. **"Set up monitoring →"** → Switches to Operate mode for the current project (opens OperateWorkspace)

Below those: the existing "Download your plan PDF" link, promoted to a properly styled button.

### After Purchase

When a user clicks "Connect Domain" or "Upgrade Storage":
1. Stripe Checkout opens (or modal if already Pro)
2. On success, Claude begins applying the add-on via a new orchestrator step
3. Chat shows: "Adding cloud database to your app... this takes about 2 minutes."
4. Progress card appears with steps
5. When complete: "Done — your data is now saved permanently. Here's how to test it: [link]"

The user experiences an add-on purchase as a conversation continuation, not a settings change.

---

## Phase 5: UX Clarity — Mode Confusion Fix

### Option A: Rename + One-Line Descriptor (Recommended for immediate implementation)

Replace the bare single-word labels with a name + one-line description. Already partially done (Create App / Get Users / Run It rename in recent commits) — complete the implementation.

```
[Create App]                  [Get Users]                      [Run It]
Turn your idea into a         Landing pages, A/B tests,       Monitoring, runbooks,
working web app               and marketing copy              and maintenance
```

**Plan toggle rename:** "Review Plan First" with tooltip: "See what Claude will build before it starts. Approve or adjust before any code runs."

**Plan toggle behavior fix (required alongside rename):** The Plan toggle must not create a new project. It must attach a pre-build review checkpoint to the current request in the same project context. Approving the plan executes in the same project — no orphaned plan_only projects.

**Copy change effort:** XS
**Logic change effort (Plan toggle):** L
**Trade-offs:** Labels are clearer but users still have to choose. Doesn't solve the "what if I'm not sure which mode" problem.

---

### Option B: Contextual Mode Cards (Recommended for V3 milestone)

Replace the segmented button group with three expandable cards. Each card is ~140px wide and shows:

```
┌─────────────────────┐  ┌─────────────────────┐  ┌─────────────────────┐
│  Create App         │  │  Get Users          │  │  Run It             │
│                     │  │                     │  │                     │
│  You'll get:        │  │  You'll get:        │  │  You'll get:        │
│  A working web app  │  │  ICE-ranked growth  │  │  A runbook + SLOs   │
│  at a live URL      │  │  experiments + copy │  │  + incident scripts │
│                     │  │                     │  │                     │
│  [Try "Track        │  │  [Try "Get more     │  │  [Try "Set up       │
│   client projects"] │  │   signups"]         │  │   monitoring"]      │
└─────────────────────┘  └─────────────────────┘  └─────────────────────┘
```

Clicking a card selects the mode. The starter prompt chip inside auto-populates the input if clicked.

**Trade-offs:** Better first-run clarity. Takes more horizontal space. Works for most screen widths. Slightly more build time than Option A.

---

### Option C: Single Input, Intent Detection (V3 stretch goal)

One text input. After the user types (on blur or after a short debounce), Claude infers the most likely mode:

```
"I need a client invoice tracker"
↓
[Claude suggests: Create App — you'll get a working web app at a live URL]  [Change →]
```

The suggestion badge appears inline. User can click "Change" to switch modes before submitting. If Claude is wrong, user corrects once and the suggestion updates.

**Trade-offs:** Eliminates the mode-selection cognitive step entirely. Requires an inference call (small Claude call) before submission — adds 1-2 seconds of latency. Technically achievable. Best UX of the three options. Build after Option A is live.

---

## Implementation Priority

| Priority | Item | Effort | Revenue Impact |
|----------|------|--------|----------------|
| P0 | Post-build panel (PostBuildCallout) with 3 add-on cards | M | Directly unlocks all add-on revenue |
| P0 | Public share link for web app builds | M | Enables word-of-mouth |
| P0 | Mode labels + one-line descriptions (Option A) | XS | Reduces confusion-driven churn |
| P0 | Plan toggle behavior fix (no orphaned projects) | L | Reduces churn from confused users |
| P1 | Per-app D1 provisioning (database-provisioner sub-agent) | L | Unlocks database, auth, payments add-ons |
| P1 | Agency export as zip (R2 files, not JSON) | S | Converts agency users to Agency plan |
| P1 | Custom domain automation (DNS + SSL) | M | $19/month recurring per customer |
| P2 | Stripe payments integration (stripe-generator) | L | $29/month recurring, high-value segment |
| P2 | Basic auth generation (auth-generator) | L | Unlocks B2B tool segment |
| P2 | Post-build add-on billing (one-click Stripe charge) | M | Converts post-build interest to revenue |
| P2 | Analytics injection (Plausible) | S | $9/month recurring, easy win |
| P3 | AI Maintenance subscription (scheduled health check) | L | $29/month recurring, retention play |
| P3 | White-label / Agency plan | XL | High LTV, low volume |

---

## Revenue Model Summary

**MRR drivers (steady state):**
- Pro plan: $49/month × estimated 60% of active users
- Agency plan: $149/month × estimated 15% of active users
- Add-on revenue (custom domain, database, payments, analytics, AI maintenance): est. $15–40 ARPU uplift for Pro users who purchase 1-3 add-ons

**One-time revenue:**
- Agency export: $49 per project
- SEO package: $29 per project
- App Store submission: $299 per project

**Free-to-paid conversion levers:**
1. Data loss (localStorage ceiling) → database add-on or Pro upgrade
2. Preview URL sharing → custom domain add-on or Pro upgrade
3. Build limit (3/month) → Pro upgrade
4. Update limit (5/month) → Pro upgrade

**GTM framing:** AgentBox is not "an app builder." It is the only tool that builds, deploys, and maintains your business tool — all in a conversation. The pricing reflects the three phases of that relationship: build (free to start), make it real (Pro), and keep it running (add-ons + Agency).
