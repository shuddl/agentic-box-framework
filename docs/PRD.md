# AgentBox — Product Requirements Document

**Version:** 2.0
**Date:** 2026-03-02
**Owner:** Spencer
**Status:** ACTIVE — This document governs all development decisions. No feature is built without tracing back to a milestone defined here. No milestone is skipped.

---

## 1. The Problem

Small business owners and team leaders outgrow their manual processes — spreadsheets, email chains, generic SaaS tools — but can't get a custom solution built. The options they face:

- **Dev shop quote:** $10,000–$50,000, 3–6 months, no guarantee of quality, no ongoing support.
- **Upwork:** 50 bids from strangers, no way to evaluate quality, project ends at delivery, no maintenance.
- **No-code tools (Webflow, Bubble, Airtable):** Require technical thinking to configure, hit hard ceilings on complexity, and still leave the user doing the work.
- **AI app builders (Lovable, Bolt, v0):** Built for developers who already know what they want technically. Produce code, not solutions.

None of these start from the business problem. All of them require the customer to already understand the solution.

---

## 2. The Solution

AgentBox starts from the problem, not the spec.

A user describes what is broken in their business — in plain language. AgentBox has a consultative conversation to understand the need, proposes a plain-language plan, builds the tool iteratively, deploys it to a real URL, and continues to maintain and improve it over time. The user never touches a terminal, never writes a line of code, never manages a server, never hires a freelancer.

AgentBox is the only platform that takes a business problem all the way to a running, maintained, improving application — with zero technical knowledge required at any stage.

---

## 3. North Star

> **"Describe what's broken in your business. AgentBox builds the tool to fix it, hosts it, and keeps it running — no developers, no freelancers, no spreadsheet workaround."**

The comparison frame is not Lovable or Bolt. It is Upwork. We are cheaper, faster, and we don't disappear after delivery.

---

## 4. Ideal Customer Profile

### Who they are

**Primary ICP: The Spreadsheet-Trapped Operator**

| Attribute | Detail |
|-----------|--------|
| Business size | 3–50 employees |
| Revenue | $300K–$5M ARR |
| Technical knowledge | None. Does not know what an API is. |
| Current tool stack | Spreadsheets + 2–4 mismatched SaaS tools + email |
| Industry | Horizontal — any service business (logistics, professional services, agencies, trades, healthcare-adjacent, real estate) |
| Trigger | "We need to get off spreadsheets" / "I got a $15K quote" / "I posted on Upwork and had no idea how to pick" / "I know AI can do this but I don't know where to start" |

### Who they are NOT

- Developers or technical founders building their own startup
- Enterprise IT departments
- Students building side projects
- People who already know they want a React app

### The key insight

They know the **problem** ("my team tracks client projects across five spreadsheets and things fall through the cracks") but not the **solution** ("I need a project management CRM"). AgentBox's consultative intake discovers the solution on their behalf. They are not asked to write a technical brief. They describe the pain; AgentBox figures out what to build.

This is different from "people who don't know what they want." They know exactly what they want — the spreadsheet problem gone. They just can't translate that into a technical specification.

### The Upwork benchmark

| | Upwork | AgentBox |
|--|--------|----------|
| Time to working v1 | 2–4 weeks | Under 1 hour |
| Cost | $2,000–$10,000 per project | $99–$299/month |
| Ongoing maintenance | None (freelancer is gone) | Included |
| Quality guarantee | None | Rollback to last working version |
| Technical knowledge required | Must write a brief | Describe the problem |
| Iteration after delivery | Hire again | Chat to change it |

---

## 5. What AgentBox Builds

AgentBox builds any web application that:

- Is deliverable as HTML + CSS + JavaScript (React or vanilla)
- Relies on public or standard APIs (not proprietary partner integrations)
- Fits in a single deployed application (not distributed enterprise systems)
- Is usable by a non-technical person once deployed

### Examples in scope

- Client portal (file sharing, project status, messaging)
- Internal CRM (contact tracking, deal pipeline, follow-up reminders)
- Booking and scheduling system
- Intake form with automated routing and notifications
- Team dashboard (task tracking, KPI display, project status)
- Inventory tracker
- Reporting tool pulling from public sources
- Invoice and proposal generator
- Knowledge base or internal wiki
- Simple e-commerce or payment collection page

### What AgentBox does NOT build (yet)

| Category | Why | Path |
|----------|-----|------|
| Native mobile apps (iOS/Android) | Fundamentally different deployment stack | Future roadmap |
| Proprietary integrations (QuickBooks deep sync, carrier-specific freight APIs, EHR systems) | Requires partner agreements, not buildable with public APIs | Human-in-loop routing (see §8) |
| Enterprise systems at scale (millions of rows, complex auth hierarchies) | Out of scope for current architecture | Future roadmap |
| Physical world integrations (IoT, hardware) | Outside web platform | Out of scope |

---

## 6. The Complete User Journey

### 6.1 First visit (no account)

1. Land on homepage — headline: **"What problem does your business need to solve?"**
2. See 3–5 real examples of tools AgentBox has built, with before/after (what they replaced)
3. See the Upwork comparison prominently: faster, cheaper, maintained
4. Type their first prompt or choose a starter prompt
5. If Clerk auth enabled: prompted to sign in to proceed
6. If no auth: proceeds to intake

### 6.2 Consultative Intake

1. AI reads their prompt and asks 2–4 targeted clarifying questions (not a form — a conversation)
2. Based on answers, AI generates a **plain-language proposal**: what it will build, what it won't include in v1, what success looks like
3. User sees the proposal in the chat pane — can request changes, approve, or revise
4. Price displayed on proposal (if payment enabled)
5. User clicks **Approve & Build**

### 6.3 Build Phase

1. AI begins building — user sees real-time progress in the chat pane (build checklist with steps animating in)
2. Build is **iterative**: v1 MVP is the smallest working version. AI builds v1 first, deploys it, then builds v2 while user uses v1.
3. Each version is a checkpoint. If v2 fails, it resets to v1 and retries — user never sees a broken app.
4. When v1 completes: auto-assigned URL appears (`[slug].box.j--a.net`) — user can share this immediately
5. Version indicator shows in the builder: "v1 live · v2 building…"
6. User can open the live URL in the preview pane or in a new tab

### 6.4 Iteration via Chat

1. With the app live, user chats naturally: "add a column for client email" / "make the header darker" / "fix the search to also search by company name"
2. AI identifies which files to change, makes targeted patches, deploys a new version
3. Preview updates without page reload
4. If the change breaks something, rollback to previous version is one click
5. Each iteration is logged in the version history

### 6.5 Custom Domain (M2+)

1. User can connect their own domain (DNS instructions auto-generated) OR
2. Purchase a domain through AgentBox (Cloudflare Registrar API) — DNS auto-configured, no technical steps
3. App redeploys to custom domain automatically

### 6.6 Grow Phase (M3+)

1. After app is built: "Ready to get users? Let me help."
2. AI generates a marketing landing page for the tool (different subdomain, SEO-optimized, email capture)
3. AgentBox provides analytics on who's using the app and how

### 6.7 Operate Phase (M4+)

1. AgentBox monitors the deployed app continuously
2. Weekly digest in the UI and via email: usage stats, errors detected, improvements made
3. If the app has errors: AI attempts auto-fix, deploys patch, notifies user
4. If auto-fix fails: escalates to human-in-loop queue

### 6.8 Human-in-Loop for Out-of-Scope Work

1. If user requests something AgentBox can't build alone (proprietary integration, complex custom API, etc.), AI identifies this during intake
2. Shows in the proposal: "This requires custom integration work — estimated $X, 3 business days"
3. User approves → routed to vetted partner contractor through the platform
4. Delivered back through the AgentBox interface — user never leaves the ecosystem
5. AgentBox owns the client relationship and takes a margin on the partner work

---

## 7. Technical Architecture (Non-Negotiable)

These decisions are locked. No subagent changes these without explicit approval.

| Layer | Technology | Notes |
|-------|-----------|-------|
| Frontend | Next.js 14, Cloudflare Pages | Current UI is the foundation — build on top of it, do not replace |
| Backend | Cloudflare Workers (Durable Objects) | TaskOrchestrator manages all build state |
| Database | D1 (SQLite) | tasks + previews tables, migrations versioned |
| File storage | R2 | Generated app files stored per-task |
| Auth | Cloudflare Access or x-user-id | REQUIRE_CLOUDFLARE_ACCESS; local DEV_BYPASS_AUTH |
| AI | Claude via Anthropic API | Sonnet for complex tasks, Haiku for lightweight |
| Preview serving | Cloudflare Worker (preview-worker) | Serves R2 files to iframe |
| Domain management | Cloudflare Registrar API + Workers Routes | M2 feature |
| Payments | Stripe | REQUIRE_PAYMENT feature flag |

### Build Architecture: Iterative Checkpoints

The build engine operates in versions, not monolithic builds:

```
User approves proposal
       ↓
Build v1 (MVP — minimum working feature set)
       ↓
v1 deployed → preview URL active → user can use immediately
       ↓
Build v2 (next layer of features from proposal)
       ↓
  ┌─── v2 success → deploy → user sees v2, v1 archived
  └─── v2 failure → reset to v1 → retry v2
       ↓
Build v3... continue until proposal complete
```

Each version is a git-style checkpoint stored in Durable Object state. Rollback is instant — no rebuild required.

### UI Foundation (Locked)

The current split-pane builder UI is the product foundation:
- Left: conversational chat pane (intake, build progress, iteration)
- Right: live preview iframe
- Top: TopBar with project title, version indicator, rollback, share/publish

Do not replace this. Add to it.

---

## 8. Feature Flags

All non-MVP features are gated behind flags. Flags are set in `wrangler.toml` (backend) and `NEXT_PUBLIC_*` env vars (frontend). Both must be set together — never one without the other.

| Flag | Default | Controls |
|------|---------|----------|
| `REQUIRE_PAYMENT` | false | Stripe payment enforcement |
| `REQUIRE_CLOUDFLARE_ACCESS` | false | Access JWT gate when enabled |
| `GROW_ENABLED` | false | Grow phase features |
| `OPERATE_ENABLED` | false | Operate phase features |
| `CUSTOM_DOMAIN_PURCHASE` | false | In-app domain buying |

---

## 9. What Is NOT in This Product

These are explicit removals. If a subagent proposes building these, it is out of scope:

- **Pitch deck generator** — Different ICP (VC-funded founders), different use case. Removed.
- **PRD Studio** — Developer/PM tool, not business operator tool. Removed.
- **Growth lab ICE scoring** — Requires existing users and growth expertise. Premature.
- **Shopify/3D render integration (Stage 2)** — Previous product, wrong direction. Removed.
- **VEQI measurement** — Internal metric irrelevant to north star. Removed.
- **Capability agent "skills" stubs** — Redesigned around actual ICP needs in Grow/Operate phases. The 7 old stubs (data-pipeline, email-automation, etc.) are deleted.

---

## 10. Platform Runtime & Primitives

### Context

Every AI app builder stops at code generation. Lovable, Bolt, and v0 output React components. If you need a database, auth, payments, background jobs, or API integrations — you're on your own. You export the code, spin up infrastructure, configure services, and become a developer whether you wanted to or not.

AgentBox doesn't generate code for users to deploy. AgentBox runs the app. The generated frontend, the database, the authentication, the payment processing, the background jobs, the email notifications — all of it runs on AgentBox infrastructure. The user never provisions a server, never manages a database, never configures a webhook. They describe what they need, and it works at a URL.

This is possible because AgentBox doesn't generate arbitrary backend code. It generates a **declarative runtime config** — a structured specification of tables, endpoints, triggers, schedules, and integrations. The AgentBox runtime interprets this config against built-in platform capabilities. Claude decides WHAT the app needs. The runtime handles HOW it executes.

**Why now:** The build loop works (M1). Users can get a working app at a real URL. But every app runs on localStorage — one browser cache clear and all data is gone. No login, no payments, no email, no background tasks. Users hit the ceiling in their first session. The platform runtime is what makes AgentBox apps real business tools instead of disposable demos.

**Why we win:** We own the full stack. Cloudflare Workers, D1, R2, Durable Objects — all of it is infrastructure we control. Adding capabilities is extending our own platform, not integrating third-party services. And because the runtime is declarative (not arbitrary code), we can guarantee security, enforce isolation between apps, and meter usage precisely.

### Usage Scenarios

**Scenario A: "Build me a client project tracker"**

Rosa runs a marketing agency (8 people). She types her request. Claude generates a runtime config:
- Tables: `clients`, `projects`, `tasks`, `notes`
- Endpoints: CRUD for each table, filtered queries, search
- Frontend: 5 pages with navigation, forms, list views
- Triggers: none (simple CRUD app)

The runtime creates the tables in D1, the preview-worker starts handling `/api/*` requests by interpreting the endpoint config. Rosa's app stores data in a real database from day one. She doesn't know what D1 is. She adds a client, closes her browser, opens it on her phone — the client is there.

**Scenario B: "Build me an AI SDR for my freight brokerage"**

Marcus runs a freight brokerage (15 brokers). He wants automated lead generation and outbound email sequences. Claude generates a runtime config:
- Tables: `leads`, `companies`, `email_sequences`, `email_sends`, `conversations`
- Endpoints: CRUD + lead scoring query + sequence status
- Scheduled jobs: `every 6 hours → scrape DAT board postings via external API → classify with LLM → insert into leads`
- Scheduled jobs: `every 30 minutes → check email_sequences for next_send_at < now → draft email with LLM → send via email primitive`
- LLM calls: lead classification prompt, email drafting prompt
- External API: DAT board API (Marcus provides key)
- Email: outbound via AgentBox email infra

The runtime sets up DO alarms for the scheduled jobs. Every 6 hours, it fetches lead data, runs it through Claude for classification, and inserts qualified leads. Every 30 minutes, it checks for emails due to send, drafts them with Claude, and sends them. Marcus sees leads appearing in his dashboard. He never configures a cron job, never sets up an email service, never writes a prompt.

**Scenario C: "Build me something like Monday.com for my construction crew"**

Tanya runs a general contractor firm (22 workers). She wants task boards, assignment tracking, real-time status updates. Claude generates:
- Tables: `boards`, `groups`, `items`, `columns`, `updates`, `users`
- Endpoints: CRUD + board views + item filters + assignment queries
- Real-time: WebSocket channels per board — when a foreman updates a task status on site, the office sees it instantly
- Auth: email/password login, role-based (admin, foreman, worker)
- File storage: photo uploads on task completion

The runtime handles WebSocket connections via Durable Objects, auth via built-in session management, file uploads via R2. Tanya invites her foremen. They update statuses from their phones on job sites. The office sees changes live. Nobody installs anything. Nobody manages a server.

### The 10 Platform Primitives

These are the built-in capabilities that the runtime provides. Claude composes them based on what the app needs. They are not plugins or add-ons — they are the platform.

| # | Primitive | What the runtime provides | Claude generates |
|---|-----------|--------------------------|-----------------|
| 1 | **Multi-file scaffold** | Serves multiple frontend files with proper routing | File manifest with paths and contents |
| 2 | **Data layer** | D1 tables, CRUD endpoints, query execution | Table schemas + endpoint configs (declarative) |
| 3 | **Auth** | Login, registration, sessions, roles, invite-by-email | Auth config: which routes are protected, which roles exist |
| 4 | **Background jobs** | DO alarms execute scheduled tasks | Job configs: schedule + action sequence |
| 5 | **Real-time** | WebSocket channels via DO, pub/sub per entity | Channel config: which entities broadcast changes |
| 6 | **LLM integration** | Claude API calls from the runtime, metered per app | Prompt templates + trigger conditions |
| 7 | **Email** | Transactional email via Resend/Mailgun | Email templates + trigger events |
| 8 | **File storage** | Upload/download via R2, presigned URLs | Which entities accept file attachments |
| 9 | **Payments** | Stripe checkout, webhooks, transaction tracking | Products/prices + checkout flow config |
| 10 | **External APIs** | Server-side fetch with managed keys + caching | API endpoint configs + response mapping |

### Declarative Runtime Architecture

Claude does NOT generate arbitrary backend code. Claude generates a **runtime config** stored in R2 alongside the frontend files:

```
previews/{userId}/{previewId}/
  ├── index.html          (frontend)
  ├── styles.css          (frontend)
  ├── app.js              (frontend)
  ├── _manifest.json      (file listing)
  ├── _runtime.json       (NEW — declarative backend config)
  └── _checkpoints/       (version history)
```

The `_runtime.json` file declares everything the app needs:

```json
{
  "tables": [...],
  "endpoints": [...],
  "auth": { "enabled": true, "type": "email_password", "roles": [...] },
  "jobs": [...],
  "realtime": { "channels": [...] },
  "triggers": [...],
  "integrations": { "stripe": {...}, "email": {...}, "llm": [...] }
}
```

The preview-worker reads this config and handles API requests by interpreting it — not by executing arbitrary code. This guarantees security (no code injection), isolation (apps can only access their own tables), and reliability (the runtime is tested once, not per-app).

### Pricing Model (Updated)

Base build fee (one-time, per build complexity) + monthly platform fee based on which primitives are active:

| Primitive | Monthly | Notes |
|-----------|---------|-------|
| Data layer (D1) | $19 | Included in any app with server-side data |
| Auth (email/password) | Included | Free with any plan |
| Auth (social login) | $9 | Google/GitHub SSO |
| Background jobs | $9 | Per-app, up to 100 executions/day |
| Real-time channels | $9 | WebSocket connections |
| LLM integration | $19 + usage | Claude API calls metered per 1K tokens |
| Email (100/day) | Included | Basic notifications |
| Email (bulk/custom domain) | $19 | User's email service key |
| File storage (1 GB) | Included | Basic uploads |
| File storage (10 GB) | $9 | Extended storage |
| Payments (Stripe) | $29 | User's Stripe key |
| External API connector | $9/api | User's API key |

---

## 11. Milestones

### Milestone 1 — Working Build Loop (In Progress)
**Goal:** A non-technical user can submit a business problem, approve a proposal, and receive a working app at a real URL they can share — within one hour.

**Done when:**
- [x] Preview-worker deployed to production and serving app files from R2
- [x] Preview URL auto-assigned on every completed build
- [x] Preview iframe in builder loads and displays the live app
- [x] Iterative chat works: user sends message → AI patches file → preview updates
- [x] Version indicator in TopBar
- [x] Rollback button wired to checkpoint state in TopBar
- [x] Build failure resets to last checkpoint
- [ ] Fix 3 pre-existing TypeScript errors (lines 2039, 2965, useStreamToChat 348)
- [ ] Fix frontend `next build` failure (stale node_modules)
- [ ] End-to-end smoke test: submit "build me a client project tracker" → working app at real URL

**What does NOT ship in M1:** Platform runtime, integrations, custom domains, Grow, Operate, payment enforcement.

---

### Milestone 2 — Platform Runtime
**Goal:** Generated apps run on real server-side infrastructure — database, API endpoints, auth — not just localStorage in the browser. This is what makes AgentBox apps real business tools.

**Why this is M2 (not later):** Every user hits the localStorage ceiling in their first session. Without a real backend, AgentBox is a demo builder. With the runtime, it's a platform. This is the unlock that justifies charging monthly.

**Done when:**
- [ ] Preview-worker upgraded: handles `/api/*` routes by interpreting `_runtime.json` config
- [ ] Preview-worker has D1 binding (shared `agentbox-core` database)
- [ ] `build_backend` rewritten: generates `_runtime.json` (declarative config), not arbitrary Worker code
- [ ] D1 schema execution: `CREATE TABLE` runs during build for app-specific tables (prefixed by app ID)
- [ ] Frontend generated with `fetch('/api/...')` calls instead of localStorage
- [ ] Data persists across browser clears, devices, users
- [ ] Iterative updates work on both frontend files AND runtime config
- [ ] Rollback restores both frontend files AND database schema
- [ ] End-to-end test: "build me a client tracker" → add 3 clients → clear browser → data still there

**What does NOT ship in M2:** Auth, background jobs, real-time, email, payments, LLM, file uploads. Just the data layer.

---

### Milestone 3 — Auth + File Storage
**Goal:** Generated apps can be locked behind login and accept file uploads. No user API keys needed — AgentBox-owned infrastructure.

**Done when:**
- [ ] Auth primitive in runtime: login, registration, session management, invite-by-email
- [ ] Route protection: runtime enforces auth on configured endpoints
- [ ] Team management: app owner adds/removes users via email
- [ ] Role support: owner vs member, Claude assigns roles based on app purpose
- [ ] File upload primitive: drag-and-drop upload component, R2 storage, presigned URLs
- [ ] File metadata in D1 (filename, size, type, associated record)
- [ ] End-to-end test: "build a dispatch board, lock it to my team" → login works, unauthorized users blocked

---

### Milestone 4 — Background Jobs + Email + LLM
**Goal:** Generated apps can do things on a schedule, send email, and use AI — the primitives that enable AI SDRs, automated reports, and intelligent workflows.

**Done when:**
- [ ] Background job primitive: DO alarms execute scheduled tasks per app
- [ ] Job configs in `_runtime.json`: cron expression + action sequence
- [ ] Email primitive: send transactional email via Resend/Mailgun (AgentBox-managed)
- [ ] Email triggered by app events (form submit, status change, schedule)
- [ ] LLM primitive: Claude API calls from runtime, metered per app
- [ ] LLM triggered by events or scheduled jobs (classification, drafting, analysis)
- [ ] API key vault: encrypted storage for user's third-party API keys
- [ ] External API primitive: server-side fetch with managed keys + response caching
- [ ] End-to-end test: "build an AI SDR" → leads scraped on schedule → classified by AI → outbound emails sent

---

### Milestone 5 — Payments + Real-Time
**Goal:** Generated apps can take money and show live updates. The final primitives that enable e-commerce, collaborative tools, and dashboards.

**Done when:**
- [ ] Payments primitive: Stripe checkout, webhook handling, transaction tracking
- [ ] API key collection flow: Claude walks user through getting Stripe keys
- [ ] Real-time primitive: WebSocket channels via DO, pub/sub per entity
- [ ] Live UI updates when data changes (another user edits, background job completes)
- [ ] End-to-end test: "build a booking system with payments" → customer books, pays, confirmation appears

---

### Milestone 6 — Zero-Friction Onboarding
**Goal:** A non-technical person who has never heard of AgentBox can land, understand the product, and have a working app in one session.

**Done when:**
- [ ] Homepage: "What problem does your business need to solve?"
- [ ] 3 real deployed app examples (not mockups — actual builds running on the platform)
- [ ] Starter prompts tuned to ICP pain
- [ ] Upwork comparison: time, cost, maintenance
- [ ] Custom domain: connect own domain with guided DNS
- [ ] Domain purchase via Cloudflare Registrar API

---

### Milestone 7 — Grow Phase
**Goal:** After a user has a deployed app, AgentBox helps them get their first external users.

**Done when:**
- [ ] AI generates marketing landing page for the built tool
- [ ] Analytics panel: visits, unique users, top pages
- [ ] Share link with optional email gate
- [ ] GROW_ENABLED flag

---

### Milestone 8 — Operate Phase
**Goal:** Users stay on AgentBox long-term because it actively maintains their app.

**Done when:**
- [ ] Health monitoring every 5 minutes
- [ ] Weekly digest email
- [ ] Error surfacing in builder UI
- [ ] Auto-fix attempt: AI diagnoses, patches, redeploys
- [ ] Human-in-loop queue for errors AI can't fix
- [ ] OPERATE_ENABLED flag

---

### Milestone 9 — Human-in-Loop Marketplace (Stretch)
**Goal:** AgentBox handles any request, even ones requiring human expertise.

**Done when:**
- [ ] AI identifies during intake if request exceeds automated scope
- [ ] Price estimate and timeline in proposal
- [ ] User approves → routed to vetted partner
- [ ] Delivered through AgentBox platform
- [ ] AgentBox invoices client, pays partner, keeps margin

---

## 12. End-to-End Dependency Chain

Every connection that must work from user prompt to running app:

```
User types prompt
  → classifyRequest() detects which primitives needed
  → Consultative intake asks clarifying questions
  → plan() generates build steps using primitive-aware actions
  → generateUserFacingProposal() shows plan + pricing with primitive line items
  → User approves
  → api-key-collector (if Stripe/Twilio/external API needed)
  → build_backend generates _runtime.json (declarative config)
  → D1 schema execution: CREATE TABLE for app-specific tables
  → build_frontend generates multi-file app with fetch('/api/...') calls
  → Preview-worker serves frontend files from R2
  → Preview-worker interprets _runtime.json for /api/* requests
  → Preview-worker queries D1 for data operations
  → Preview-worker uses DO alarms for background jobs
  → Preview-worker proxies WebSocket connections for real-time
  → App is live at URL, fully functional
```

### Blockers Identified (Must Be Resolved Before Launch)

| Blocker | Milestone | Risk | Resolution |
|---------|-----------|------|------------|
| `build_backend` is a stub — generates code but nothing executes it | M2 | Critical | Rewrite to generate `_runtime.json` declarative config |
| Preview-worker has no D1 binding | M2 | Critical | Add D1 binding to preview-worker wrangler.toml |
| Preview-worker only serves static files | M2 | Critical | Add `/api/*` route handler that interprets runtime config |
| No D1 table creation during build | M2 | Critical | Execute `CREATE TABLE` statements during build_backend |
| 3 pre-existing TypeScript errors | M1 | Medium | Fix before any deployment |
| Frontend `next build` fails (stale modules) | M1 | Medium | `rm -rf node_modules && npm install` |
| `classifyRequest()` only detects 4 boolean flags | M2 | Medium | Upgrade to detect all 10 primitives (IM0 done) |
| No API key vault | M4 | Medium | Encrypted storage in D1 for user's third-party keys |
| No email service integration | M4 | Medium | Resend/Mailgun account + Worker integration |
| No DO alarm scheduling for apps | M4 | Medium | New AppRuntime DO class with alarm() handler |
| No WebSocket proxy in preview-worker | M5 | Low | Add upgrade handler, proxy to AppRuntime DO |
| Iterative updates don't modify runtime config | M2 | Medium | Extend handleIterativeUpdate to patch `_runtime.json` |

---

## 13. Success Metrics

| Milestone | Primary Metric | Target |
|-----------|---------------|--------|
| M1 | Time from prompt to live URL | < 60 minutes |
| M1 | End-to-end success rate (no crashes, real URL loads) | > 80% |
| M2 | Data persistence (survives browser clear) | 100% |
| M3 | Auth flow completion (login → access) | > 95% |
| M4 | Background job execution rate (scheduled → completed) | > 90% |
| M5 | Payment success rate (checkout → confirmed) | > 95% |
| M6 | Onboarding completion (homepage → working app) | > 40% |
| M7 | 30-day retention | > 50% |
| M8 | 90-day retention | > 40% |
| All | NPS from non-technical users | > 50 |

---

## 14. Development Rules (Active)

Every implementation plan and every subagent must follow these rules. They are in `claude.md` and `.claude/claude.md` in the repository.

1. **FE/BE parity** — every backend change has a frontend surface or written justification
2. **Vertical slices** — one feature = API + UI + wiring + types + error handling, committed together
3. **Shared types** — no hand-coded duplicates; types derived from shared contracts
4. **Never stall** — make a conservative assumption, document it, move forward
5. **Security by default** — all endpoints auth-gated, no secrets to client
6. **Feature flags** — unfinished features flagged in both FE and BE
7. **Project structure** — new features under `features/<feature-name>/`
8. **Testing** — every new endpoint has a happy-path test; every new component has basic rendering verification
9. **UI foundation** — the current dark split-pane builder is the foundation; build on it, never replace it

---

## 15. Open Questions (Decisions Required Before Implementation)

These are items not yet resolved. They must be decided before the milestone that depends on them.

| Question | Needed By | Options |
|----------|-----------|---------|
| Preview subdomain format | M1 | `[slug].box.j--a.net` vs `preview.box.j--a.net/[task-id]` |
| D1 table prefix format | M2 | `app_{taskId}_tablename` vs separate D1 database per app (50K limit) |
| Runtime config schema versioning | M2 | Embed version in `_runtime.json` vs separate migration log |
| Auth implementation | M3 | Custom session management in runtime vs Clerk per-app instances |
| Email provider | M4 | Resend vs Mailgun vs SES — cost, deliverability, API simplicity |
| LLM usage metering and billing | M4 | Per-token billing vs bundled monthly quota vs usage tiers |
| Pricing model | M6 | Monthly subscription vs per-build credits vs hybrid |
| Partner network for human-in-loop | M9 | Build internal roster vs Upwork API vs Toptal partnership |
| Domain purchase margin | M6 | Pass through Cloudflare cost vs markup |
| Data retention policy for built apps | M6 | How long are inactive apps kept alive? |
