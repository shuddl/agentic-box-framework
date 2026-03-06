# V3 Vision: AgentBox
**Date:** 2026-03-06
**Author:** Fractional CTO Review
**Status:** Strategic direction document — not a feature spec

---

## Tagline

**AgentBox builds your business tool, deploys it, and keeps it running — all in a conversation.**

A stranger reads that sentence and immediately knows: (1) you describe what you need, (2) it builds a real deployed app, (3) it doesn't stop after the build. That's the product.

---

## What Exists Today (Honest State)

AgentBox today is a capable but confused product. The build engine works — users can describe a problem in plain language, get a working multi-file web app deployed at a live preview URL, and iterate on it via chat. The Grow and Operate modes generate valuable artifacts (ICE-ranked growth experiments, runbooks with SLOs and playbooks) but are nearly invisible once a build completes. The intake flow is thorough but shows no progress. The mode selector has zero explanation. The post-build experience says "Your build is complete." and stops.

The product has more capability than users can discover. V3 is about closing that gap.

---

## The Core Loop (What Makes Users Stay)

The V3 flywheel works like this:

1. **User builds** — describes a business problem, gets a working app at a real URL in one conversation
2. **App does something real** — data persists, payments process, team can log in; this is where the user transitions from "demo" to "tool I rely on"
3. **User tells someone** — sends the URL to a client, a partner, their team; the URL works and looks professional
4. **That person asks "how did you build this?"** — the answer is "AgentBox, took me 20 minutes"
5. **That person builds** — same cycle repeats

The flywheel breaks at step 2 today. The app uses localStorage, has no auth, can't take payments. The user hits the ceiling within their first session and goes back to Upwork. V3 prevents that exit.

---

## What Makes AgentBox One-of-One

Five capabilities that are structurally difficult for competitors to replicate:

**1. Full-stack ownership on Cloudflare Workers**
AgentBox doesn't generate code you host yourself. It generates a deployed app — files in R2, served by a Worker, persisted in D1, at a real URL within minutes. Bolt and Lovable generate code you have to deploy. v0 generates components you have to integrate. AgentBox generates *something running*. This is a different product category.

**2. Conversational integration setup**
When a user says "let clients pay online," AgentBox doesn't open a Stripe documentation tab. It walks the user through finding their key, collects it encrypted, generates the checkout flow, and deploys it — all in the same chat. The user never reads an API doc. This is not achievable by code-generation tools that don't own the deployment layer.

**3. Post-build lifecycle (Grow + Operate)**
No other tool tells you what happens after you launch. AgentBox's Grow mode produces ICE-ranked growth experiments, landing page variants, and marketing copy for the app it just built — contextualized to the actual product, not generic advice. Operate mode generates runbooks, SLOs, and playbooks specific to the app's architecture. These modes are structurally possible because AgentBox retains the full context of every build.

**4. Versioned rollback and iterative refinement**
Every build creates a versioned checkpoint in R2. Users can request changes in natural language and roll back instantly if something breaks. The orchestrator maintains structured manifests that make targeted updates possible without regenerating from scratch. This is closer to git for non-technical users.

**5. The add-on economy**
Because AgentBox owns the full stack, it can add capabilities to running apps — not just during the initial build. A user can add Stripe payments to an app built three months ago with a single chat message. No other tool can do this because no other tool has continuous control over the deployed app.

---

## The User Journey in V3

**Starting point:** A property manager named Jennifer has 22 units and is drowning in email threads about maintenance requests.

**Step 1 — Landing**
Jennifer lands on agentbox.com. The headline is the tagline. Below it, three cards describe the three modes with concrete example outputs: "Create App — Turn your idea into a working web app at a live URL" / "Get Users — Landing pages, A/B tests, and marketing copy" / "Run It — Monitoring runbooks, health checks, and incident playbooks." She clicks "Create App."

**Step 2 — Intake**
She types: "I need a portal where tenants can submit maintenance requests with photos, and I can assign them to contractors." A progress header appears: "Setting up your app — 2 questions." The intake asks two things: what kind of data does she track today, and does she want tenants to log in or submit anonymously. She answers in 90 seconds via quick-response chips.

**Step 3 — Proposal**
A structured proposal card appears: "Tenant Maintenance Portal — what it does, what it includes, what it costs." She sees line items: base app included in Pro plan, file uploads included, database included. She clicks "Start Building." A live step checklist appears.

**Step 4 — Preview**
Four minutes later, the app is live at a preview URL. She sees it in an iframe — login screen, maintenance request form with photo upload, a dashboard showing open/assigned/closed requests. She types "make the status badges colors — green for assigned, red for open." The app updates in 90 seconds.

**Step 5 — Post-Build**
Immediately after the build, a panel appears: "Your app is live. Make it real." Three add-on cards: Custom Domain ($19/mo), Accept Payments (not relevant — dismissed), Real Database (already included in her plan). She clicks "Get a domain" and sets up tenantportal.jenniferproperties.com. DNS instructions appear in chat, and the app is live at her domain in 20 minutes.

**Step 6 — Share**
She clicks Share in the top bar. A modal gives her a public link to the preview and a copy button. She sends the URL to a tenant as a test. The tenant can submit a request, upload a photo, and see a confirmation. Jennifer sees it appear in her dashboard in real time.

**Step 7 — Grow**
Six weeks later, Jennifer wants to find new tenants. She clicks "Get Users" in the nav (visible because her project exists). She types "help me get more tenants to sign up." Grow mode analyzes her current app and produces three experiments: a referral program, a neighborhood-targeted landing page, and a copy test for her waitlist form. She marks one as "running" and gets copy + targeting instructions.

**Step 8 — Operate**
Three months later, her tenant portal is business-critical. She clicks "Run It." Operate mode generates a runbook: health check schedule, what to do if tenants can't log in, backup procedures. She downloads the PDF and shares it with her property manager. The checklist items persist when she marks them complete.

**Outcome:** Jennifer has a business-critical tool she built in a conversation, upgraded via chat, and maintains with a runbook she didn't have to write. She tells every property manager she knows.

---

## The Post-Build Economy

The add-on model is not revenue extraction — it's the difference between a demo and a tool. Every add-on represents a capability gap that was blocking real use.

**The post-build screen** (highest-intent moment in the product): appears immediately after a build completes. Three add-on cards, ranked by conversion urgency:

1. **Custom Domain** — $19/mo — "Launch at yourdomain.com." One-click. The preview URL looks like a staging environment. A custom domain makes it real.
2. **Real Database** — $19/mo (included in Pro) — "Your data disappears if you clear your browser. This fixes that." For Free tier users, this is the critical upsell.
3. **Accept Payments** — $29/mo — "Add a Stripe checkout to your app. Clients pay you online."

Below the cards: three navigation buttons — "Share your app" (generates a public link), "Get more users" (enters Grow mode), "Set up monitoring" (enters Operate mode).

**The add-on catalogue:**

| Add-on | Price | What it unlocks |
|--------|-------|-----------------|
| Custom Domain | $19/mo | Professional URL at yourdomain.com |
| Real Database | $19/mo | Data persists server-side across devices |
| Accept Payments | $29/mo | Stripe checkout in your generated app |
| Basic Auth | Included | Login/password for your team |
| Social Login | $9/mo | Google/GitHub sign-in for end users |
| File Uploads | Included (1GB) | Photos, documents in your app |
| Email Notifications | Included (100/day) | Alerts when forms are submitted |
| Analytics | $9/mo | Visitor counts, click tracking |
| SEO Package | $29 one-time | Meta tags, sitemap, structured data |
| Agency Export | $49/project | Zip of source files, branding removed |
| AI Maintenance | $29/mo | Weekly Claude health check and auto-fix |
| App Store Submission | $299 one-time | iOS + Google Play submission, we handle paperwork |
| White-Label | Agency plan | Your brand, your clients never see AgentBox |

Every add-on is one conversation. The user doesn't navigate to a settings panel — they describe what they need, Claude identifies the add-on, and it's applied to the running app.

---

## The Modes — Renamed and Clarified

The three modes (and the Plan toggle) redefined for V3:

**Create App** (was: Build)
> "Turn your idea into a working web app at a live URL."
> Output: A deployed multi-file web application with live preview, versioned rollback, and iterative chat updates.

**Get Users** (was: Grow)
> "Landing pages, A/B tests, and marketing copy for your app."
> Output: ICE-ranked growth experiments, landing page variants, and ready-to-run copy for the top experiments. Exportable.

**Run It** (was: Operate)
> "Monitoring, runbooks, and maintenance automation for your app."
> Output: Downloadable runbook (Markdown), SLO table, incident playbooks, and a persistent deployment checklist.

**Review Plan First** (was: Plan toggle)
> "See what Claude will build before it starts — approve or adjust before any code is written."
> Behavior fix required: this must stage a plan for the current request in the same project context, not create a new orphaned project.

**Mode detection (V3 stretch goal):** A single input field. After the user types, Claude infers the most likely mode and shows a badge: "Claude suggests: Create App — you'll get a live web app." User can accept or switch. This eliminates the mode-selection step entirely for confident use cases.

---

## The Admin Tier

The admin dashboard in V3 is a control plane, not a read-only view.

**What admins can see (today + V3):**
- Platform metrics: active users, builds this week, revenue MRR, failed builds
- User detail: their projects, chat history, subscription tier, add-ons purchased
- Build detail: step-by-step execution trace, SSE event log, R2 files generated
- Error detail: stack traces linked to specific build steps, frequency by action type

**What admins can do (V3):**
- Trigger a re-build for any failed task with one click
- Impersonate a user (read-only view of their session) to debug their experience
- Delete stale or broken projects
- Manually apply add-ons to a user's account (for support escalations)
- Filter apps by status, goal_type, subscription tier, add-on set
- Export build logs as CSV for analysis

**Admin navigation:** Conditionally visible "Admin" link in TopBar for users in `ADMIN_USER_IDS`. Not hidden behind a URL people have to guess.

---

## Technical Bets

Five architectural decisions that enable the V3 vision:

**1. Double down on the Cloudflare Workers + D1 + R2 stack**
This is the moat. The ability to provision per-app databases, serve files from Workers, and process payments via Workers — all without asking users to manage infrastructure — is not replicable on a different stack without significant re-architecture. Do not migrate to Vercel or AWS. The deployment simplicity (single `wrangler deploy`) is a competitive advantage.

**2. The orchestrator as the source of truth for app state**
The TaskOrchestrator already maintains versioned manifests, build checkpoints, and structured PRDs. In V3, this becomes the foundation for add-on application: any add-on (Stripe, auth, database) is a new orchestrator step applied to an existing project, not a rebuild from scratch. Invest in the manifest format to make targeted file-level updates reliable.

**3. Per-app D1 provisioning as a first-class feature**
Every production app needs persistent data. Today apps use localStorage. The database-provisioner sub-agent design is sound — implement it. Per-app D1 is the unlock for auth, payments, and email (all of which need to store records). This is the single highest-leverage infrastructure investment.

**4. Deprecate the JSON agency export**
The current `exportProject()` returns machine-readable JSON. This is useless to non-technical users. Replace it with a zip of actual HTML/CSS/JS files from R2. The files are already there — this is a packaging change, not a new capability. High user value, low implementation cost.

**5. Build the post-build panel before any new mode**
The highest-ROI UX investment is not a new mode — it's the five minutes after a build completes. The post-build panel (add-on cards + share + grow + operate navigation) converts a completed build into an ongoing relationship. Without it, every build is a transaction that ends. With it, every build is the beginning of a subscription.

---

## What to Build Next (Prioritized)

**P0 — Required before any growth:**
- Post-build panel with add-on cards, share link, and mode navigation
- Public share link for web app builds (extend createShareLink to 'build' goalType)
- Grow/Operate workspace navigation in TopBar for existing projects
- Plan mode fix: stage plan in current project context, not create orphaned project

**P1 — Required for retention:**
- Per-app D1 provisioning (database-provisioner sub-agent)
- Data layer swap in build_frontend (localStorage → API calls when database provisioned)
- Custom domain automation (DNS verification + SSL via Cloudflare API)
- Agency export as zip (HTML/CSS/JS files from R2, not JSON)
- Runbook markdown rendering + download button in OperateWorkspace
- Growth experiment action buttons (mark running, log result, generate copy)
- Checklist state persistence in OperateWorkspace (localStorage-backed minimum)

**P2 — Revenue expansion:**
- Stripe integration (stripe-generator sub-agent + key collection flow)
- Basic auth generation (auth-generator sub-agent)
- Post-build upsell billing: one-click add-on purchase via existing Stripe subscription infrastructure
- Admin action capabilities (retry build, impersonate, delete project)
- Analytics injection (Plausible script added to generated apps)

**P3 — Platform expansion:**
- Marketplace: agents listed, installable, per-use billing
- White-label plan for agencies
- AI Maintenance subscription (scheduled weekly health check + fix)
- App Store submission flow (mobile_release action + human task queue)
- Mode detection via intent inference (single input, Claude suggests mode)
