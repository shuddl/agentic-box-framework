# AgentBox V2 — Platform Complete Design

**Date:** 2026-03-03
**Owner:** Spencer
**Approved approach:** Option C — Platform Layers (four sequential, each independently shippable)

---

## What This Is

AgentBox V2 takes the platform from a functional-but-incomplete build tool to a complete ecosystem where users can:

- **Host** — deploy apps to custom domains, one-click publish
- **Market** — generate landing pages, run growth experiments, build marketing assets
- **Make money** — charge their app's end users (SaaS-in-a-box), sell to clients (agency delivery), sell templates to other AgentBox users
- **Launch** — go from built app to live product with real users in one session
- **Hire** — activate specialized AI agents on demand (researcher, copywriter, data analyst, SEO specialist)
- **Build complex apps** — auth, payments, real-time, background jobs, file storage, email, external APIs all working

Two admin dashboards:
- **Platform admin (Spencer)** — all users, all apps, billing, usage, error rates, feature flags
- **Per-app control panel (users)** — manage app users, subscriptions, analytics, custom domain, redeploy, rollback

---

## Development Philosophy

1. **Vertical slices** — every task = backend + frontend + wiring + types. Never backend-only.
2. **Observable** — every feature has a visible trace in at least one dashboard.
3. **Progressive** — each layer is independently shippable. Stop after any layer and the platform still works.
4. **Revenue-validated** — within each layer, monetization features get priority.
5. **No backwards-incompatible changes** without a migration and a UI that tolerates old + new data.
6. **YAGNI** — build exactly what the feature needs. No speculative configs, no future-proofing knobs.

---

## Current State (Confirmed Working)

- Conversational intake (chips, no form)
- `build_backend` → `_runtime.json` → D1 tables (auto-created)
- `build_frontend` → multi-file vanilla JS → R2 → preview-worker
- Base-href injection in preview-worker (M1 API URL fix done)
- Auth primitives in preview-worker (PBKDF2 sessions, `_auth/*` routes)
- Opus on every AI call, Gemini QA gate
- CI/CD working (auto-deploy on push to main)

---

## Confirmed Gaps (must close before V2 features)

| Gap | Location | Impact |
|-----|----------|--------|
| Iterative updates don't modify `_runtime.json` or ALTER TABLE | TaskOrchestrator `handleIterativeUpdate` | Schema changes silently fail |
| Rollback doesn't restore `_runtime.json` | `handleRollback` | Runtime config diverges from frontend after rollback |
| Table prefix validation missing | preview-worker `executeOperation` | Cross-app data access possible |
| Growth/Operate workspaces get empty props | BuilderView → store | Both tabs always show empty state |
| `onIntakeQuestion` / `intake_question` dead code | `api.ts` lines 1071, 1222 | Stale, harmless but confusing |

---

## Layer 0 — Foundation Verification

**Goal:** Close all gaps. Verified end-to-end build loop — create → iterate → rollback — with real data persisting.

### Tasks

**0a. Iterative runtime updates**
- `handleIterativeUpdate` detects schema-affecting requests (new field, new table, remove field)
- Fetches current `_runtime.json` from R2
- Updates the schema (adds/removes column config)
- Runs `ALTER TABLE {appId}_{table} ADD COLUMN {name} {type}` in D1
- Re-runs `build_frontend` with updated schema context
- File: `backend/src/orchestrator/TaskOrchestrator.ts`

**0b. Rollback restores runtime config**
- `persist()` saves `_runtime.json` blob at every checkpoint alongside frontend files
- `handleRollback` restores `_runtime.json` from checkpoint R2 key
- Note: D1 schema changes are NOT rolled back (data preservation, intentional)
- File: `backend/src/orchestrator/TaskOrchestrator.ts`

**0c. Table prefix validation**
- `executeOperation()` in preview-worker validates every table name matches `^{appId}_[a-z_]+$` before any SQL
- Rejects with 403 if table doesn't belong to this app
- File: `preview-worker/src/index.ts`

**0d. Wire Growth + Operate workspaces**
- `handleIterativeUpdate` (or `build_frontend` completion) broadcasts `growth_data` and `operate_data` SSE events
- `useStreamToChat` maps them into store state
- `BuilderView` passes store state as props to `GrowthWorkspace` and `OperateWorkspace`
- Files: `frontend/src/hooks/useStreamToChat.ts`, `frontend/src/store.ts`, `frontend/src/components/builder/BuilderView.tsx`

**0e. Remove dead intake code**
- Delete `onIntakeQuestion` type (line 1071) and `intake_question` SSE mapping (line 1222) from `frontend/src/lib/api.ts`

---

## Layer 1 — Platform Runtime (M4–M5 Complete)

**Goal:** Generated apps can send email, run background jobs, call LLMs, integrate external APIs, handle real-time events, and accept payments.

### Email (Resend via preview-worker)

`_runtime.json` email config:
```json
{
  "email": {
    "provider": "resend",
    "fromName": "{{appName}}",
    "fromEmail": "noreply@{{appId}}.agentbox.app",
    "templates": [
      { "id": "welcome", "subject": "Welcome to {{appName}}", "html": "..." },
      { "id": "invoice", "subject": "Invoice #{{number}}", "html": "..." }
    ]
  }
}
```

- Preview-worker auto-registers `POST /api/_email/send` — validates template ID, substitutes variables, sends via Resend API
- `build_backend` prompt updated: when app needs email (welcome, notifications, invoices), include email config
- `build_frontend` generates "send email" buttons wired to `POST /api/_email/send`

### Background Jobs (AppRuntime DO)

New Durable Object: `AppRuntime` — one instance per `appId`, keyed by `app:{appId}`.

```json
{
  "jobs": [
    {
      "id": "daily_digest",
      "schedule": "0 9 * * 1",
      "steps": [
        { "type": "db_query", "table": "clients", "filter": {} },
        { "type": "email", "template": "digest", "to": "{{owner_email}}" }
      ]
    }
  ]
}
```

- Preview-worker initializes AppRuntime DO on first API request for apps with `jobs[]`
- AppRuntime reads `_runtime.json`, sets `alarm()` for next schedule
- On alarm: executes steps (D1 query → LLM → email → external API), logs to `{appId}_job_runs`
- Max 100 job runs/day per app (capped, not billed as overage)

### LLM Calls in Generated Apps

```json
{
  "llm": {
    "provider": "anthropic",
    "endpoints": [
      { "id": "classify", "prompt": "Classify this support ticket: {{text}}", "maxTokens": 200 }
    ]
  }
}
```

- Preview-worker auto-registers `POST /api/_llm/{endpointId}` — substitutes variables, proxies to Anthropic (using platform key, metered by app)
- LLM usage tracked in `{appId}_llm_usage` table (tokens, cost, endpoint)

### External APIs

```json
{
  "integrations": [
    { "id": "hubspot", "type": "rest", "baseUrl": "https://api.hubapi.com", "authType": "bearer", "authHeader": "Authorization" }
  ]
}
```

- Preview-worker auto-registers `POST /api/_proxy/{integrationId}` — forwards request with stored credentials
- User's API keys stored in R2 at `app-secrets/{appId}/integrations.json` (encrypted at rest)

### Real-time (WebSocket via AppRuntime DO)

- AppRuntime DO handles WebSocket upgrade at `wss://preview.box.j--a.net/{previewId}/ws`
- Clients subscribe to channels: `{ "type": "subscribe", "channel": "orders" }`
- Server-side events (job completion, new record insert) broadcast to subscribed clients
- `build_frontend` generates WebSocket connection code when `realtime.enabled: true` in runtime config

### Stripe in Generated Apps (SaaS-in-a-box)

```json
{
  "payments": {
    "provider": "stripe",
    "mode": "subscription",
    "plans": [{ "id": "pro", "name": "Pro", "priceId": "price_xxx", "amount": 2900, "interval": "month" }],
    "successUrl": "/dashboard",
    "cancelUrl": "/pricing"
  }
}
```

- Preview-worker auto-registers: `POST /api/_payments/checkout` → Stripe Checkout Session, `POST /api/_payments/webhook` → handle events
- Stripe webhook secret stored in app secrets
- `build_frontend` generates pricing page, upgrade flow, subscription status check
- Subscription gating: protected routes check `{appId}_subscriptions` table for active plan

---

## Layer 2 — Launch + Hosting + Money

**Goal:** User can publish their app to a real URL, deliver it to a client, monetize it, and sell templates.

### One-Click Publish

- "Publish" button in TopBar triggers: assign permanent `{appId}.box.j--a.net` subdomain, mark task `status=published`
- Published apps redirect `preview.box.j--a.net/{previewId}/` → `{appId}.box.j--a.net/`
- Published status shown in per-app control panel with shareable link

### Custom Domain (Complete Flow)

The DNS UI for custom domains already exists (`CustomDomainSettings.tsx`). Complete the backend:
- `POST /api/tasks/{id}/custom-domain` — validates domain ownership via TXT record check, provisions Cloudflare custom hostname
- Status polling: `GET /api/tasks/{id}/custom-domain/status` → pending/active/error
- Preview-worker routes `Host` header to correct app (already partially implemented)

### Agency Delivery

- "Deliver to client" flow: generates a client-facing share link with branding stripped, instructions for use
- "Export" option: ZIP download of all frontend files + `_runtime.json` + deploy instructions
- "Transfer ownership" option: reassign app to a different Clerk user (client takes over the subscription)

### Template Marketplace

- "Publish as template" button — saves current `_runtime.json` + frontend as a reusable template in `task_templates`
- Templates page at `/templates` — browse public templates by category, preview, clone to new project
- Template author gets credit (name + profile link) on template card
- Future: paid templates (author sets price, AgentBox takes 20% cut)

### Stripe for AgentBox Users (Platform Billing)

The `REQUIRE_PAYMENT` flag and Stripe integration already exist. Complete the billing loop:
- Subscription tiers: Free (1 app, no custom domain), Pro ($23/mo, 5 apps, custom domain), Agency ($99/mo, unlimited)
- Metered usage tracked per user (LLM tokens, job runs, file storage MB)
- Billing portal: user can upgrade/downgrade/cancel from per-app control panel

---

## Layer 3 — Platform Admin + AI Agents on Demand

**Goal:** Spencer has operational visibility. Users have specialized AI help.

### Spencer's Admin Dashboard (`/admin`)

Protected by `RELEASE_OWNER` email check (already exists in backend). New route: `GET /api/admin/*`.

Panels:
- **Users** — list all Clerk users, app count, subscription status, last active, MRR
- **Apps** — all tasks across all users, status, preview URL, error count, last deploy
- **Revenue** — MRR, churn, new subs this month, LTV by cohort
- **Usage** — LLM token burn by day, job runs, file storage, API proxy calls
- **Errors** — aggregated error log across all apps, sorted by frequency
- **Feature flags** — toggle `REQUIRE_PAYMENT`, `GROW_ENABLED`, `INTEGRATIONS_ENABLED` from UI without redeploy

Frontend: new Next.js route `/admin` with auth guard checking user email.

### Per-App Control Panel

New tab in BuilderView: "Control Panel" (shown only when `status=published`).

Sections:
- **App users** — table of `{appId}_users`, with role management, invite link generator, deactivate button
- **Subscriptions** — list of `{appId}_subscriptions`, revenue to date, active plans
- **Analytics** — pageviews, DAU/WAU/MAU, top pages, traffic sources (already partially built in GrowthWorkspace — consolidate here)
- **Domain** — custom domain status, DNS instructions, SSL status
- **Danger zone** — redeploy, rollback selector, delete app

### AI Agents on Demand

Specialized agents available as activatable modules in the chat sidebar.

Available agents:
- **Researcher** — deep web research, compiles findings into structured reports, saves to R2
- **Copywriter** — generates landing page copy, email sequences, ad creative from brand context
- **Data Analyst** — queries `{appId}_*` tables, generates charts/insights, answers business questions
- **SEO Specialist** — audits generated app for SEO, generates meta tags, sitemap, structured data
- **Growth Advisor** — runs ICE-scored experiment backlog, suggests next experiment based on analytics

Implementation:
- New `AgentPanel.tsx` in builder sidebar — lists available agents, activate/deactivate
- Activated agent receives current project context (`_runtime.json`, PRD, analytics)
- Runs as a standard `executeStep()` action in the orchestrator with specialized prompt
- Output streamed to chat as standard `chat_message` events

---

## Files Created / Modified (Summary)

**New files:**
- `frontend/src/app/admin/page.tsx` — admin dashboard route
- `frontend/src/components/admin/` — UsersPanel, AppsPanel, RevenuePanel, UsagePanel, ErrorsPanel, FeatureFlagsPanel
- `frontend/src/components/builder/ControlPanel.tsx` — per-app control panel tab
- `backend/src/routes/admin.ts` — admin API routes

**Modified files:**
- `backend/src/orchestrator/TaskOrchestrator.ts` — iterative runtime updates, rollback runtime restore, agent on-demand actions
- `preview-worker/src/index.ts` — table prefix validation, email endpoints, LLM proxy, external API proxy, AppRuntime DO init, payment endpoints
- `frontend/src/hooks/useStreamToChat.ts` — growth_data + operate_data event handlers
- `frontend/src/store.ts` — growthData + operateData state slices
- `frontend/src/components/builder/BuilderView.tsx` — pass store data to workspaces, add ControlPanel tab
- `frontend/src/components/builder/TopBar.tsx` — Publish button, agent panel toggle
- `frontend/src/lib/api.ts` — remove dead intake code, add admin + agent APIs
- `backend/wrangler.toml` — AppRuntime DO binding
- `backend/migrations/025_app_runtime.sql` — job_runs, llm_usage tables
- `backend/migrations/026_admin_views.sql` — aggregate views for admin dashboard

---

## Success Criteria per Layer

**Layer 0:** Build "client project tracker" → add 3 records → type "add email field" → field appears, data preserved → rollback → previous version loads. Zero empty workspace tabs.

**Layer 1:** Build "weekly digest email app" → sends welcome email on signup → daily job runs and emails → Stripe checkout completes → subscription status gates access.

**Layer 2:** App published at `{appId}.box.j--a.net` → custom domain connected → share link sent to "client" → template published and cloneable.

**Layer 3:** Spencer logs into `/admin` → sees all users and revenue → user activates Copywriter agent → receives landing page copy in chat.
