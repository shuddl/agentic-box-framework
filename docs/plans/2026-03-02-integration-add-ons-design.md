# AgentBox Integration Add-Ons — Design Document

**Date:** 2026-03-02
**Status:** APPROVED
**Depends on:** M1 (Working Build Loop) — must be complete before any integration milestone ships

---

## 1. Context

Every business tool eventually needs to talk to the outside world. The client tracker needs to send emails. The booking system needs to take payments. The intake form needs to authenticate users. Today, the moment a non-technical user hits one of these needs, they're back to square one — hiring a developer, posting on Upwork, or abandoning the project.

AgentBox already builds the app. The next unlock is making the app *work in the real world* — connected to Stripe, sending emails, storing data in a real database, gating access behind login screens. And doing it the same way we do everything else: the user describes what they need in plain language, and AgentBox figures out the wiring.

**Why now:** The build loop works. Users can describe a problem, get a working app at a real URL, and iterate on it via chat. But every app currently runs on localStorage — no payments, no auth, no persistent data, no email. Users hit the ceiling within their first session. The gap between "working demo" and "real business tool" is exactly where AgentBox loses people.

**Why we win:**
- We already own the full stack — the build engine, the hosting, the deployment pipeline. Adding integrations is extending what we control, not stitching together third-party services.
- We can make integration setup conversational. "Do you need to charge customers?" is a question, not a configuration screen. The user says yes, we collect their Stripe key, and the generated app has a working checkout flow. No docs to read, no SDKs to install.
- We monetize naturally. Integrations are the *value inflection point* — the moment the app goes from toy to tool. Charging for integrations (not for the base build) aligns price with value. The user pays more only when the app does more.

**The competitive frame:** Bolt, Lovable, and v0 generate code. If you want Stripe, you copy-paste their output into your own project and wire it up yourself. AgentBox generates a *deployed, working app with Stripe already processing payments*. The user never touches code, never reads API docs, never manages keys beyond pasting them once.

---

## 2. Usage Scenarios

### Scenario 1: "I need clients to pay me online"

**Who:** Maria runs a wedding photography studio (6 employees, $800K revenue). She uses AgentBox to build a client portal where couples can view proofs, select packages, and leave comments.

**The moment:** Maria's app is live. A client asks "can I just pay the deposit through here?" Maria opens the chat and types: *"Add a way for clients to pay their deposit online with a credit card."*

**What happens:**
1. Claude detects this requires payment processing. It asks: *"I'll add Stripe checkout so clients can pay deposits by card. Do you have a Stripe account? If not, I can walk you through creating one — it takes about 5 minutes."*
2. Maria has one. Claude asks for her publishable key and secret key, explains what each is, tells her exactly where to find them in the Stripe dashboard.
3. Claude adds a pricing tier to the proposal: *"Payment integration: +$29/mo add-on. This covers secure payment processing in your app. Stripe's own transaction fees (2.9% + 30¢) apply separately."*
4. Maria approves. Claude generates a checkout page with deposit amounts tied to her packages, a Stripe-powered payment form, and a confirmation screen. The payment flow is live at her existing URL within minutes.
5. Maria never sees an API doc, never installs a library, never configures a webhook. She tests it by running a $1 charge on her own card.

### Scenario 2: "Only my team should see this"

**Who:** Derek manages a plumbing company (12 technicians, 3 office staff). He built a job dispatch board — techs see their daily assignments, office staff assigns new jobs.

**The moment:** Derek realizes the dispatch board is public — anyone with the URL can see client addresses and job details. He types: *"Lock this down so only my team can log in."*

**What happens:**
1. Claude detects this requires authentication. It asks: *"I'll add login so only people you invite can access the app. Do you want email/password login, or should they sign in with Google?"*
2. Derek picks email/password — his techs aren't all on Google.
3. Claude adds auth: a login screen, a simple invite flow where Derek enters team email addresses, password reset. No add-on cost — basic auth is included in every plan.
4. Derek enters his team's emails. Each person gets an invite link. The dispatch board now shows a login screen to anyone without credentials.
5. Derek never configures Clerk, never sets up an auth provider, never manages user tables. He sees a "Team" tab in his app where he can add or remove people.

### Scenario 3: "I'm losing data when I close the browser"

**Who:** Priya runs an accounting firm (8 staff). She built an engagement tracker — clients, deadlines, document status. She's been using it daily for two weeks.

**The moment:** Priya clears her browser cache while troubleshooting something else. Her entire client list disappears. She types: *"All my data is gone! I need this to save permanently, not just in my browser."*

**What happens:**
1. Claude explains: *"Right now your data is stored in your browser's local storage, which gets cleared when you clear your cache. I'll upgrade your app to use a real database so your data is safe on the server and accessible from any device."*
2. No API key needed — AgentBox provisions a D1 database automatically. This is infrastructure AgentBox owns.
3. Claude migrates the data layer: replaces localStorage calls with API calls to a backend that reads/writes D1. Existing seed data is preserved. The app looks and works identically, but data now persists server-side.
4. Add-on pricing: *"Cloud database: +$19/mo. Your data is backed up daily and accessible from any device."*
5. Priya approves. The app rebuilds. She adds a test client, closes the browser, reopens — it's there. She never hears the words "D1", "migration", or "schema."

### Scenario 4: "Send me an email when a new lead comes in"

**Who:** Carlos runs a marketing agency (4 people). He built an intake form for prospective clients — name, company, budget, project description.

**The moment:** Carlos realizes he has to manually check the app to see if anyone submitted. He types: *"Email me whenever someone fills out the intake form."*

**What happens:**
1. Claude detects this requires email integration. It asks: *"I'll send you an email notification whenever a new form is submitted. What email address should notifications go to?"*
2. Carlos gives his email. No API key needed — AgentBox sends transactional emails through its own infrastructure (Resend or Mailgun, managed by AgentBox).
3. Claude adds a webhook on form submission that fires an email with the lead details formatted cleanly. No add-on cost for basic notifications (included in plan). Bulk email or custom domain email is an add-on.
4. Carlos submits a test form. Email arrives in 30 seconds. He never configures SMTP, never sees a webhook URL, never touches an email service dashboard.

### Scenario 5: "I need to upload documents"

**Who:** Jennifer runs a property management company (22 units). She built a tenant portal — lease info, maintenance requests, payment history.

**The moment:** Tenants keep emailing her photos of maintenance issues. She types: *"Let tenants upload photos when they submit a maintenance request."*

**What happens:**
1. Claude detects this requires file storage. No API key needed — AgentBox stores files in R2 (which it already owns).
2. Claude adds a file upload field to the maintenance request form, stores images in R2 under the tenant's ID, displays them in the request detail view.
3. No add-on cost for basic storage (first 1GB included). Additional storage is an add-on: *"+$9/mo for up to 10GB."*
4. Jennifer submits a test request with a photo. It appears in the detail view. She never hears "R2", "object storage", or "CORS."

### Scenario 6: The checkout lane

**Who:** Any of the above — the moment they need a paid integration.

**The flow (consistent across all add-ons):**
1. User describes a need in plain language
2. Claude identifies the integration required
3. Claude explains what it'll do, in human terms
4. If the integration requires the user's API key (Stripe, Twilio, etc.): Claude tells them exactly where to find it, with step-by-step instructions
5. If the integration uses AgentBox-owned infrastructure (database, file storage, email): no key needed, Claude just does it
6. Claude shows the add-on price inline in the chat: *"This adds [capability] for +$X/mo"*
7. User approves → Claude builds it → app updates live
8. The add-on appears on their next invoice automatically

**What the user never does:** Read API documentation. Configure webhooks. Set up a database. Manage credentials beyond pasting a key once. Debug integration errors.

---

## 3. Milestones

*This section changes the most. Treat it as a living roadmap — reorder, split, merge, cut as you learn.*

### Integration Milestone 0 (IM0) — Detection & Pricing Rails

**Goal:** Claude reliably detects what integrations an app needs during intake, shows the user a clear cost breakdown, and collects approval before building. No actual integrations ship yet — just the rails everything else rides on.

**Why first:** Every integration milestone after this depends on two things working: (1) Claude knows what the app needs, (2) the user sees and approves the cost. Build the tracks before the train.

**What ships:**
- `classifyRequest()` upgraded from boolean flags to a structured integration manifest: `{ integrations: [{ type: 'payments' | 'auth' | 'database' | 'email' | 'file-storage' | 'external-api', reason: string, requiresUserKey: boolean, addOnPrice: number }] }`
- Classification runs during `plan()` phase, results embedded in the proposal shown to the user
- Proposal template updated: each detected integration shows as a line item with plain-language description and monthly price
- User approves the full proposal (including add-ons) before build starts — no surprise charges
- Add-on pricing table stored in a single config (`integration-pricing.ts`), not scattered across code
- `INTEGRATIONS_ENABLED` feature flag gates everything — when false, classifier still runs but add-ons are suppressed from proposals and builds fall back to localStorage-only apps

**Pricing table (starting point, will change):**

| Integration | Monthly | User key required? | AgentBox infra? |
|---|---|---|---|
| Cloud database (D1) | $19 | No | Yes |
| Auth (email/password) | $0 (included) | No | Yes |
| Auth (social login) | $9 | No | Yes |
| Payments (Stripe) | $29 | Yes | No |
| Email notifications | $0 (included, 100/day) | No | Yes |
| Email bulk/custom domain | $19 | Yes (Resend/Mailgun) | No |
| File storage (first 1GB) | $0 (included) | No | Yes |
| File storage (up to 10GB) | $9 | No | Yes |
| SMS/voice (Twilio) | $19 + usage | Yes | No |
| External API connector | $9 per API | Yes | No |

**What does NOT ship:** Any actual integration code. The app still builds with localStorage. But the proposal now says "v1 will use browser storage; cloud database will be added in a follow-up build" if database was detected.

**Build engine sub-agents/skills needed:** None yet. This is classifier + UI only.

**Done when:**
- [ ] `classifyRequest()` returns structured integration manifest
- [ ] Proposal includes integration line items with prices
- [ ] User approval covers the full cost (base + add-ons)
- [ ] Feature flag gates all integration behavior
- [ ] Pricing config lives in one file, not hardcoded across the codebase

---

### IM1 — Cloud Database (D1 Provisioning)

**Goal:** Apps that need persistent data get a real database instead of localStorage. This is the integration with the highest demand (every serious app needs it) and the lowest complexity (no user API keys, AgentBox owns the infra).

**Why second:** De-risks the hardest architectural question first — how does AgentBox provision and manage per-app databases? Every subsequent integration that stores data (auth, payments, file metadata) depends on this being solved.

**What ships:**
- **Database provisioning sub-agent:** When the build engine detects `integration.type === 'database'`, it provisions a D1 database namespaced to the task/project. Schema is auto-generated from the data model Claude designed during planning.
- **Data layer swap:** `build_frontend` prompt updated — when database integration is active, Claude generates API calls to a backend data service instead of localStorage. The `data.js` file becomes an API client instead of a localStorage wrapper.
- **Backend data service:** A Cloudflare Worker route (or Durable Object method) that provides CRUD endpoints for the app's D1 database. Endpoints: `GET/POST /api/app/{taskId}/data/{collection}`, `GET/PUT/DELETE /api/app/{taskId}/data/{collection}/{id}`
- **Migration on iterate:** When the user adds a field via chat ("add an email column to the clients table"), Claude generates a D1 migration, applies it, and updates the data service — no downtime, no data loss.
- **Seed data migration:** If the app was previously running on localStorage and the user upgrades to database, Claude generates a one-time migration script that imports their existing localStorage data into D1.

**Sub-agent: `database-provisioner`**
- Input: task ID, data model (collections + fields from plan phase)
- Actions: create D1 database, generate schema SQL, seed with sample data, return connection info
- Called by: build engine after `build_frontend`, before preview deploy

**Sub-agent: `data-service-generator`**
- Input: data model, task ID
- Actions: generate CRUD Worker endpoints for each collection, wire to D1
- Called by: build engine during `build_backend`

**Done when:**
- [ ] New apps with `database` integration get a provisioned D1 instance
- [ ] Generated app makes API calls instead of localStorage calls
- [ ] Data persists across browser clears and devices
- [ ] Adding a field via chat produces a D1 migration
- [ ] localStorage-to-D1 migration works for existing apps upgrading

---

### IM2 — Auth (Login & Team Access)

**Goal:** Apps can be locked behind login. Users can invite their team by email. No API keys required — AgentBox manages auth infrastructure.

**Why third:** Auth is the second most requested capability after persistent data, and it depends on IM1 (user accounts need to be stored somewhere). Auth also has zero user-key friction — AgentBox owns the auth infra.

**What ships:**
- **Auth injection sub-agent:** When `integration.type === 'auth'` is detected, Claude generates a login page, registration flow, and route guards. The generated app checks auth state before rendering protected routes.
- **Auth backend:** AgentBox-managed auth service (could be Clerk under the hood, could be a custom Worker — implementation detail). Provides: register, login, logout, invite-by-email, password reset. Scoped per-app (users of App A are not users of App B).
- **Team management UI:** The app owner (AgentBox user) sees a "Team" tab in their generated app where they can add/remove members by email.
- **Role support (basic):** Owner (full access) and Member (restricted access). Claude decides which pages are owner-only vs. member-accessible based on the app's purpose.
- **Social login (add-on):** If the user wants Google/GitHub login, that's a paid add-on. Claude asks during intake: "Do you want email/password login, or should users sign in with Google?"

**Sub-agent: `auth-generator`**
- Input: auth type (email/password or social), app data model, protected routes
- Actions: generate login/register pages, route guards, team management UI, wire to auth backend
- Called by: build engine after data layer is established

**Done when:**
- [ ] Generated apps have working login/registration
- [ ] App owner can invite team members by email
- [ ] Unauthenticated users see login screen, not app content
- [ ] Password reset works
- [ ] Social login works as paid add-on

---

### IM3 — File Storage (Uploads)

**Goal:** Generated apps can accept file uploads — images, documents, PDFs. Files stored in R2 (AgentBox-owned, no user key needed).

**Why here:** File uploads are common (maintenance photos, document portals, profile images) and depend on IM1 (file metadata stored in database). Uses AgentBox infra, so no key collection complexity.

**What ships:**
- **Upload component generator:** Claude generates a drag-and-drop file upload component when the app needs it. Files go to R2 via a presigned URL endpoint.
- **R2 file service:** Worker endpoint that generates presigned upload URLs and serves files. Scoped per-app: `r2://apps/{taskId}/uploads/{fileId}`
- **File metadata in D1:** Upload records stored in the app's database (filename, size, type, upload date, associated record ID)
- **Image optimization:** Images auto-resized on upload (thumbnail + full size) via Worker

**Sub-agent: `file-storage-generator`**
- Input: which forms/entities need file uploads, file type constraints
- Actions: generate upload UI components, presigned URL endpoint, file display components
- Called by: build engine when `file-storage` integration detected

**Done when:**
- [ ] Users can upload files through generated apps
- [ ] Files persist in R2, survive browser clears
- [ ] File metadata queryable (list uploads for a record)
- [ ] Images display inline in the app
- [ ] Storage quota enforced per pricing tier

---

### IM4 — Email Notifications

**Goal:** Generated apps can send email — form submission alerts, status change notifications, weekly digests.

**Why here:** Email is the most requested "glue" integration. Depends on IM1 (need database for email logs/templates). Uses AgentBox-owned infra for basic notifications, so no key collection.

**What ships:**
- **Notification trigger generator:** Claude identifies events that should trigger emails (form submitted, status changed, deadline approaching) and generates trigger logic.
- **Email service:** AgentBox-managed transactional email via Resend or Mailgun. Rate-limited per app (100/day free tier, higher with add-on).
- **Email templates:** Claude generates HTML email templates that match the app's visual style. Stored in R2.
- **Custom domain email (add-on):** If user wants emails to come from `notifications@theircompany.com` instead of `noreply@agentbox.app`, they provide their Resend/Mailgun key and domain.

**Sub-agent: `email-generator`**
- Input: trigger events, recipient logic, email content requirements
- Actions: generate email templates, trigger functions, email service integration
- Called by: build engine when `email` integration detected

**Done when:**
- [ ] Form submissions trigger email notifications
- [ ] Emails are formatted HTML, not plain text
- [ ] Rate limiting enforced per plan
- [ ] Custom domain email works as add-on with user's key
- [ ] Email delivery status visible in app (sent/failed)

---

### IM5 — Payments (Stripe)

**Goal:** Generated apps can collect payments — checkout pages, subscription billing, invoicing. Requires user's Stripe API key.

**Why here (not earlier):** Payments are high-value but also high-complexity and high-risk. By this point, database (IM1), auth (IM2), and email (IM4) are all working — Stripe depends on all three (store transactions, authenticate buyers, send receipts). This is also the first integration requiring a user API key, so the key collection UX needs to be nailed.

**What ships:**
- **Key collection flow:** When Claude detects payments are needed, it walks the user through getting their Stripe publishable + secret key. Step-by-step instructions with screenshots linked. Keys stored encrypted in AgentBox's backend, never exposed to the generated app's client-side code.
- **Checkout generator:** Claude generates a checkout page with product/price selection, Stripe Elements payment form, and confirmation page. Supports one-time payments and subscriptions.
- **Payment backend:** Worker endpoint that creates Stripe PaymentIntents/Checkout Sessions using the user's key. Handles webhooks for payment confirmation.
- **Transaction history:** Payment records stored in the app's D1 database. App owner sees a "Payments" tab with transaction list, amounts, statuses.
- **Receipt emails:** On successful payment, receipt email sent to buyer (using IM4 email infra).

**Sub-agent: `stripe-generator`**
- Input: pricing model (one-time/subscription), products, amounts, Stripe keys
- Actions: generate checkout UI, payment backend endpoints, webhook handler, transaction tracking
- Called by: build engine when `payments` integration detected AND user has provided Stripe keys

**Key collection sub-agent: `api-key-collector`**
- Input: integration type, instructions for finding the key
- Actions: present step-by-step key retrieval guide in chat, validate key format, store encrypted
- Called by: build engine before any user-key integration builds
- Reusable across Stripe, Twilio, Resend, any external service

**Done when:**
- [ ] Key collection flow guides user to their Stripe dashboard
- [ ] Generated app has working checkout that processes real payments
- [ ] Webhook confirms payment and updates app state
- [ ] Transaction history visible to app owner
- [ ] Test mode works (Stripe test keys) before going live

---

### IM6 — External API Connectors

**Goal:** Generated apps can pull data from third-party APIs — weather, stock prices, Google Sheets, Airtable, any public REST API.

**Why last:** This is the most open-ended integration. Every API is different. Depends on IM1 (cache API responses in database), IM2 (auth for API keys), and the key collection flow from IM5. This is also where AgentBox starts approaching the "human-in-loop" boundary — some integrations are too complex for automated generation.

**What ships:**
- **API connector generator:** Claude generates fetch calls to external APIs, handles auth (API key in header, OAuth token, etc.), parses responses, and displays data in the app.
- **Common API templates:** Pre-built connectors for the most requested APIs: Google Sheets (read/write), Airtable (read/write), OpenWeather, Google Maps, SendGrid. These have tested prompts that produce working code reliably.
- **Custom API support:** For any REST API with public docs, Claude reads the docs (via the API's OpenAPI spec or documentation URL) and generates a connector. User provides their API key.
- **Caching layer:** API responses cached in D1 with configurable TTL to avoid rate limits and reduce latency.
- **Boundary detection:** If Claude determines the integration is too complex for automated generation (proprietary protocols, complex OAuth flows, rate limit management), it flags it: *"This integration needs custom development work. Estimated $X, 3 business days."* → routes to human-in-loop queue (M5 in main PRD).

**Sub-agent: `api-connector-generator`**
- Input: API name, documentation URL or OpenAPI spec, user's API key, data requirements
- Actions: generate API client code, response parsing, data display components, caching config
- Called by: build engine when `external-api` integration detected

**Done when:**
- [ ] Google Sheets connector works (read from and write to a sheet)
- [ ] Generic REST API connector works with user-provided docs
- [ ] API responses cached in D1
- [ ] Complex integrations flagged for human-in-loop instead of generating broken code
- [ ] Rate limiting respected per external API's requirements

---

## Build Engine Flow — How Sub-Agents Get Called

```
User describes need
       ↓
plan() phase
       ↓
classifyRequest() → integration manifest
       ↓
Proposal shown: base app + integration line items + pricing
       ↓
User approves
       ↓
api-key-collector (if any integration needs user keys)
  → walks user through each key
  → validates and stores encrypted
       ↓
build_frontend (v1 — base app with localStorage)
       ↓
database-provisioner (if database integration)
  → creates D1 instance, generates schema
       ↓
data-service-generator (if database integration)
  → generates CRUD API endpoints
       ↓
build_frontend (v2 — swap localStorage → API calls)
       ↓
auth-generator (if auth integration)
  → generates login, registration, route guards
       ↓
file-storage-generator (if file-storage integration)
  → generates upload components, R2 endpoints
       ↓
email-generator (if email integration)
  → generates notification triggers, templates
       ↓
stripe-generator (if payments integration)
  → generates checkout, webhook handler
       ↓
api-connector-generator (if external-api integration)
  → generates API clients, caching
       ↓
validate_parity (ensures frontend ↔ backend match)
       ↓
Deploy preview → user sees working app with all integrations
```

Each sub-agent runs as a step in the TaskOrchestrator action queue. They are specialized prompt templates + code generation routines within the orchestrator, not separate Workers. If any sub-agent fails, the build rolls back to the last successful version (checkpoint system already built).

---

## Complete Sub-Agent & Skill Inventory

| Name | Type | Ships In | User Key? | Purpose |
|---|---|---|---|---|
| `classifyRequest` | Classifier (exists, upgrade) | IM0 | — | Detect integration needs from user prompt |
| `api-key-collector` | Skill | IM5 (reused across) | — | Guide user through API key retrieval |
| `database-provisioner` | Sub-agent | IM1 | No | Create D1 instance, schema, seed data |
| `data-service-generator` | Sub-agent | IM1 | No | Generate CRUD Worker endpoints |
| `auth-generator` | Sub-agent | IM2 | No | Generate login, registration, route guards |
| `file-storage-generator` | Sub-agent | IM3 | No | Generate upload UI, R2 endpoints |
| `email-generator` | Sub-agent | IM4 | No | Generate notification triggers, templates |
| `stripe-generator` | Sub-agent | IM5 | Yes (Stripe) | Generate checkout, webhook, transactions |
| `api-connector-generator` | Sub-agent | IM6 | Yes (varies) | Generate API client code, caching |
| `integration-pricing` | Config | IM0 | — | Single source of truth for add-on prices |
| `key-vault` | Service | IM5 | — | Encrypted storage for user API keys |

No MCPs needed. No external plugins. Everything runs inside the existing Cloudflare Workers architecture. Sub-agents are prompt specializations within TaskOrchestrator, not separate deployments.
