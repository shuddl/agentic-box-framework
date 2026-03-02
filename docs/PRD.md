# AgentBox — Product Requirements Document

**Version:** 1.0
**Date:** 2026-03-01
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
| Auth | Clerk | NEXT_PUBLIC_ENABLE_CLERK_AUTH feature flag |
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
| `NEXT_PUBLIC_ENABLE_CLERK_AUTH` | true | Auth gate |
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

## 10. Milestones

### Milestone 1 — Working Build Loop
**Goal:** A non-technical user can submit a business problem, approve a proposal, and receive a working app at a real URL they can share — within one hour.

**Done when:**
- [ ] Preview-worker deployed to production and serving app files from R2
- [ ] Preview URL auto-assigned (`[slug].box.j--a.net`) on every completed build
- [ ] Preview iframe in builder loads and displays the live app
- [ ] Iterative chat works: user sends message → AI patches file → preview updates
- [ ] Version indicator in TopBar: "v1 live · building v2..."
- [ ] Rollback button wired to checkpoint state in TopBar
- [ ] Build failure resets to last checkpoint — user sees "v2 failed, staying on v1" not an error screen
- [ ] End-to-end test: submit "build me a client project tracker" → working app at real URL in < 60 minutes

**What does NOT ship in M1:** Custom domain purchase, Grow phase, Operate phase, payment enforcement.

---

### Milestone 2 — Zero-Friction Onboarding
**Goal:** A non-technical person who has never heard of AgentBox can land, understand the product, and have a working app in one session without asking for help.

**Done when:**
- [ ] Homepage headline reframed: "What problem does your business need to solve?"
- [ ] 3 real deployed app examples on homepage (not mockups — actual builds)
- [ ] Starter prompts on homepage tuned to ICP pain ("Track my client projects without spreadsheets" / "Build an intake form that routes new leads automatically")
- [ ] Upwork comparison visible on homepage: time, cost, maintenance
- [ ] Custom domain: user can connect their own domain with guided DNS instructions
- [ ] Domain purchase: user can buy a domain through AgentBox (Cloudflare Registrar API)
- [ ] DNS auto-configures to their deployed app — no manual steps

---

### Milestone 3 — Grow Phase v1
**Goal:** After a user has a deployed app, AgentBox helps them get their first external users.

**Done when:**
- [ ] "Grow" section appears in builder after app is live (GROW_ENABLED flag)
- [ ] AI generates a marketing landing page for the built tool (separate subdomain, SEO copy, email capture form)
- [ ] Analytics panel: total visits, unique users, top pages for the deployed app
- [ ] Share link with optional email gate (user shares, visitors must enter email to access)

---

### Milestone 4 — Operate Phase v1
**Goal:** Users stay on AgentBox long-term because it actively maintains their app.

**Done when:**
- [ ] Health monitoring: AgentBox checks the deployed app every 5 minutes (already partially built in health-check-worker)
- [ ] Weekly digest email: visits, errors detected, improvements made automatically
- [ ] Error surfacing in builder UI: when deployed app has 5xx errors, shown in sidebar
- [ ] Auto-fix attempt: AI diagnoses error, patches file, redeploys — notifies user of fix
- [ ] Human-in-loop queue: for errors AI can't fix, routes to partner with quoted price and timeline
- [ ] OPERATE_ENABLED flag enables all of the above

---

### Milestone 5 — Human-in-Loop Marketplace (Stretch)
**Goal:** AgentBox handles any Upwork-level request, even ones requiring human expertise.

**Done when:**
- [ ] During intake, AI identifies if request requires proprietary integration or complexity beyond scope
- [ ] Shows price estimate and timeline in the proposal
- [ ] User approves → job posted to internal partner queue
- [ ] Partner delivers through AgentBox platform — user never sees external contractor
- [ ] AgentBox invoices client, pays partner, keeps margin

---

## 11. Success Metrics

| Milestone | Primary Metric | Target |
|-----------|---------------|--------|
| M1 | Time from prompt to live URL | < 60 minutes |
| M1 | End-to-end success rate (no crashes, real URL loads) | > 80% |
| M2 | Onboarding completion rate (homepage → working app in one session) | > 40% |
| M2 | Activation rate (users who share their app URL with someone) | > 30% |
| M3 | 30-day retention | > 50% |
| M4 | 90-day retention | > 40% |
| All | NPS from non-technical users | > 50 |

---

## 12. Development Rules (Active)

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

## 13. Open Questions (Decisions Required Before Implementation)

These are items not yet resolved. They must be decided before the milestone that depends on them.

| Question | Needed By | Options |
|----------|-----------|---------|
| Preview subdomain format | M1 | `[slug].box.j--a.net` vs `preview.box.j--a.net/[task-id]` |
| Pricing model | M2 | Monthly subscription vs per-build credits vs hybrid |
| Partner network for human-in-loop | M4 | Build internal roster vs Upwork API vs Toptal partnership |
| Domain purchase margin | M2 | Pass through Cloudflare cost vs markup |
| Data retention policy for built apps | M2 | How long are inactive apps kept alive? |
