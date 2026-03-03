# AgentBox M1–M8 Complete Design

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Take AgentBox from current state (broken build loop) to a complete autonomous task execution platform where a non-technical user describes a business problem and gets a fully working, maintained web application — with database, auth, files, background jobs, email, AI, payments, real-time, custom domains, growth tools, and self-healing ops.

**Architecture:** Extend the existing preview-worker to interpret `_runtime.json` for all synchronous primitives (data, auth, files, email, LLM, payments, external APIs). Add one `AppRuntime` Durable Object per app for stateful primitives (background jobs, real-time WebSocket channels). Claude handles every request — no partner routing, no human-in-loop marketplace.

**Billing:** One-time build fee upfront + flat $23/mo hosting. No overage billing. No per-primitive add-ons.

**Table isolation:** Strict `{appId}_{tableName}` prefix enforcement on every D1 query. Preview-worker validates table names before execution — no cross-app access possible.

---

## Current State (What Works)

- Consultative intake: classify → 2 rounds of discovery questions → proposal → approve/revise
- `build_backend`: generates `_runtime.json` (table schemas, endpoints, seed data), creates D1 tables
- `build_frontend`: generates multi-file vanilla JS app (index.html + styles.css + app.js + pages), uploads to R2
- Preview-worker: serves static files from R2, interprets `_runtime.json` for `/api/*` CRUD routes against D1
- SSE streaming of all build events to frontend
- Rollback to any checkpoint version
- Image generator (Gemini)
- Brand kit upload + logo apply
- Clerk auth on the platform itself (not on generated apps)

## Current Bugs (Must Fix First)

1. **API URL bug:** Generated apps call `fetch('/api/tablename')` which resolves to `preview.box.j--a.net/api/tablename` — missing the `/{previewId}/` prefix. Every app with a database has broken API calls.
2. **activePreviewId recovery:** If DO hibernates between `build_backend` and `build_frontend`, `activePreviewId` is null. `build_frontend` has fallback logic to query D1, but this must be verified.

---

## M1 — Working Build Loop

### What needs to happen

1. **Fix API URL bug.** Two options:
   - **Option A (recommended):** Inject `<base href="/{previewId}/">` into the HTML `<head>` when serving `index.html` from the preview-worker. All relative URLs (`fetch('/api/...')`, `<link href="/styles.css">`) then resolve correctly. No changes to `build_frontend` prompt.
   - **Option B:** Change the `build_frontend` prompt to tell Claude the API base URL is `/{previewId}/api/...`. Requires previewId to be known at prompt time.
   - **Decision:** Option A. The preview-worker injects the `<base>` tag at serve time. Zero prompt changes needed. Works for all existing and future builds.

2. **Verify activePreviewId recovery.** Read the `build_frontend` code path when `activePreviewId` is null. If it correctly queries D1 for the latest preview, no fix needed. If not, add `active_preview_id TEXT` column to the `tasks` table and persist it in `persist()`.

3. **End-to-end smoke test.** Submit "build me a client project tracker" → verify:
   - App loads at `preview.box.j--a.net/{previewId}/`
   - Add 3 clients via the app's UI
   - Data persists (close browser, reopen, data is there)
   - Iterative update: "add a column for email" → preview updates
   - Rollback: revert to previous version → previous version loads

### Files to modify

- `preview-worker/src/index.ts` — inject `<base>` tag when serving index.html
- `backend/src/orchestrator/TaskOrchestrator.ts` — verify activePreviewId recovery path, fix if needed

---

## M2 — Platform Runtime (Data Layer Polish)

The data layer already works via `_runtime.json` + preview-worker. M2 is about hardening it.

### What needs to happen

1. **Strict table prefix enforcement.** In the preview-worker's `executeOperation()` function, validate that every table name matches `{appId}_{tableName}` pattern before executing any SQL. Reject queries that reference tables without the correct prefix. This prevents any cross-app data access.

2. **Remove localStorage fallback.** Update the `build_frontend` prompt: when `_runtime.json` exists, ALL data operations must use `fetch('/api/...')`. Remove any instruction that tells Claude to use localStorage as fallback. Apps without a backend still use localStorage (that's fine — they have no _runtime.json).

3. **Iterative updates modify runtime config.** When a user says "add a phone number field to clients", `handleIterativeUpdate` must:
   - Detect that this requires a schema change
   - Update `_runtime.json` (add column to table config)
   - Run `ALTER TABLE {appId}_clients ADD COLUMN phone TEXT` in D1
   - Update the frontend files to show the new field
   - This path already partially exists — verify and complete it.

4. **Rollback restores runtime config.** When rolling back, `handleRollback` must restore `_runtime.json` from the checkpoint. It already restores frontend files. Verify `_runtime.json` is included in checkpoint saves and restores. Note: D1 schema changes (ALTER TABLE) are NOT rolled back — only the runtime config and frontend files. This is intentional: dropping columns loses data.

5. **Query capabilities.** The preview-worker's API handler already supports basic CRUD. Verify it supports:
   - Filtering: `GET /api/items?status=active`
   - Search: `GET /api/items?search=keyword` (LIKE across text columns)
   - Pagination: `GET /api/items?limit=20&offset=40`
   - Sorting: `GET /api/items?sort=created_at&order=desc`
   - Related data: Claude generates join queries in `_runtime.json` endpoint configs

### Files to modify

- `preview-worker/src/index.ts` — table prefix validation, query params
- `backend/src/orchestrator/TaskOrchestrator.ts` — build_frontend prompt (remove localStorage), iterative update runtime config changes, rollback runtime config restore

---

## M3 — Auth + File Storage

### Auth Primitive

Custom session management built into the preview-worker. No Clerk per-app (too expensive, wrong abstraction).

**Runtime config additions:**
```json
{
  "auth": {
    "enabled": true,
    "type": "email_password",
    "roles": ["owner", "member"],
    "protectedRoutes": ["/api/*"],
    "publicRoutes": ["/api/_auth/*"]
  }
}
```

**New tables (auto-created by build_backend):**
- `{appId}_users`: id, email, password_hash, role, created_at
- `{appId}_sessions`: id, user_id, token, expires_at

**New endpoints (auto-registered by preview-worker):**
- `POST /api/_auth/register` — create account (bcrypt password, default role)
- `POST /api/_auth/login` — verify password, create session, set HttpOnly cookie
- `POST /api/_auth/logout` — delete session, clear cookie
- `GET /api/_auth/me` — return current user from session token
- `POST /api/_auth/invite` — owner generates invite link (token in `{appId}_invites` table)

**Middleware in preview-worker:**
- On every `/api/*` request (except `_auth/*`), check for session cookie
- Look up session in D1, verify not expired
- If missing/expired → 401
- Attach `userId` and `role` to request context
- Endpoint configs can specify `requiredRole` — reject if user's role doesn't match

**Frontend generation:**
- When `auth.enabled`, `build_frontend` generates login + register pages
- All API calls include credentials (`fetch('/api/...', { credentials: 'include' })`)
- Unauthorized state redirects to login page

### File Storage Primitive

**Runtime config additions:**
```json
{
  "fileStorage": {
    "enabled": true,
    "maxFileSizeMB": 10,
    "maxTotalMB": 1000,
    "allowedTypes": ["image/*", "application/pdf", "text/*"]
  }
}
```

**New table:** `{appId}_files`: id, filename, size_bytes, mime_type, r2_key, record_type, record_id, uploaded_by, created_at

**New endpoints (auto-registered):**
- `POST /api/_files/upload` — multipart form → R2 at `app-files/{appId}/{fileId}/{filename}`, metadata in D1
- `GET /api/_files/{id}` — returns R2 file with correct Content-Type
- `DELETE /api/_files/{id}` — removes from R2 and D1 (owner or uploader only)

**Frontend generation:**
- When table schemas include `type: 'file'` columns, `build_frontend` generates:
  - Drag-and-drop upload component
  - File preview (images inline, others as download links)
  - File list with delete button

### Files to modify

- `preview-worker/src/index.ts` — auth middleware, auth endpoints, file endpoints
- `backend/src/orchestrator/TaskOrchestrator.ts` — build_backend generates auth/file tables, build_frontend prompt includes auth/file UI instructions
- `backend/src/config/runtime-schema.ts` — add auth and fileStorage to RuntimeConfig type

---

## M4 — Background Jobs + Email + LLM + External APIs

### Background Jobs

**New Durable Object: `AppRuntime`** — one instance per app (keyed by `appId`).

```json
{
  "jobs": [
    {
      "id": "scrape_leads",
      "schedule": "0 */6 * * *",
      "steps": [
        { "type": "external_api", "config": "dat_board", "action": "fetch_new" },
        { "type": "llm", "prompt": "classify_lead", "input": "$result" },
        { "type": "db_insert", "table": "leads", "data": "$result" }
      ]
    }
  ]
}
```

**How it works:**
- Preview-worker, on first API request for an app with `jobs[]`, initializes the AppRuntime DO
- AppRuntime DO reads `_runtime.json` from R2, sets `alarm()` for next job execution
- On alarm: execute job steps sequentially (D1 query, LLM call, email send, API fetch)
- Log execution to `{appId}_job_runs` table (start_time, status, output, error)
- Reschedule alarm for next run
- Max 100 executions/day per app (enforced, not billed as overage — just capped)

### Email

**Resend integration in preview-worker.**

```json
{
  "email": {
    "provider": "resend",
    "fromName": "{{appName}}",
    "templates": [
      {
        "id": "new_submission",
        "trigger": { "event": "record_created", "table": "submissions" },
        "to": "owner",
        "subject": "New submission from {{record.name}}",
        "body": "You have a new submission:\n\n{{record.details}}"
      }
    ]
  }
}
```

- AgentBox holds a shared Resend API key (free tier: 100 emails/day per app)
- Custom domain email: user provides their Resend key via API key vault
- Triggers fire from preview-worker after successful CRUD operations
- Background job steps can also send email
- Templates use `{{field}}` interpolation from record data

### LLM Integration

**Claude API calls proxied through preview-worker/AppRuntime DO.**

```json
{
  "llm": {
    "prompts": [
      {
        "id": "classify_lead",
        "model": "claude-haiku-4-5-20251001",
        "system": "Classify this lead as hot/warm/cold based on...",
        "inputMapping": { "company": "$.name", "description": "$.details" },
        "outputMapping": { "score": "$.classification" }
      }
    ]
  }
}
```

- AgentBox holds the Anthropic API key — user never sees it
- Haiku for all app-generated LLM calls (fast, cheap)
- Triggered by: API endpoint, background job step, or explicit `POST /api/_llm/run`
- No overage billing — flat monthly fee includes reasonable usage
- Hard cap: 1000 LLM calls/day per app (prevents abuse, not billed)

### External APIs

```json
{
  "externalApis": [
    {
      "id": "dat_board",
      "baseUrl": "https://api.dat.com/v3",
      "auth": { "type": "bearer", "secretRef": "dat_api_key" },
      "endpoints": [
        { "id": "fetch_new", "method": "GET", "path": "/loads?posted_after={{lastRun}}" }
      ]
    }
  ]
}
```

- API keys stored in `user_secrets` table (already exists, encrypted)
- Preview-worker proxies all external API calls server-side
- User's browser never sees third-party API keys
- Response caching: configurable TTL per endpoint
- API key collection: during intake, Claude identifies needed keys and generates step-by-step instructions

### Files to create/modify

- `preview-worker/src/app-runtime.ts` — new AppRuntime Durable Object
- `preview-worker/wrangler.toml` — add AppRuntime DO binding, Resend API key
- `preview-worker/src/index.ts` — email triggers after CRUD, LLM proxy endpoint, external API proxy
- `backend/src/orchestrator/TaskOrchestrator.ts` — build_backend generates job/email/llm/api configs, build_frontend prompt includes relevant UI
- `backend/src/config/runtime-schema.ts` — add jobs, email, llm, externalApis to RuntimeConfig type

---

## M5 — Payments + Real-Time

### Payments (Stripe)

```json
{
  "payments": {
    "provider": "stripe",
    "secretRef": "stripe_secret_key",
    "publishableKeyRef": "stripe_publishable_key",
    "products": [
      {
        "id": "booking",
        "name": "Consultation Booking",
        "priceAmount": 15000,
        "priceCurrency": "usd",
        "mode": "payment"
      }
    ]
  }
}
```

- User provides Stripe keys via API key vault
- Preview-worker endpoints:
  - `POST /api/_payments/create-checkout` — creates Stripe Checkout Session
  - `POST /api/_payments/webhook` — handles `checkout.session.completed`, `payment_intent.succeeded`, etc.
  - `GET /api/_payments/transactions` — list payments for this app
- Transaction records in `{appId}_payments` table
- `build_frontend` generates checkout buttons and confirmation pages
- API key collection flow: Claude walks user through getting Stripe keys during intake

### Real-Time (WebSocket)

```json
{
  "realtime": {
    "channels": [
      {
        "id": "board_updates",
        "table": "items",
        "events": ["created", "updated", "deleted"]
      }
    ]
  }
}
```

- AppRuntime DO (created in M4) handles WebSocket connections
- Preview-worker detects `Upgrade: websocket` header → forwards to AppRuntime DO
- After any CRUD operation that affects a tracked table, preview-worker sends notification to AppRuntime DO
- AppRuntime DO broadcasts change to all connected WebSocket clients
- `build_frontend` generates WebSocket client code: connect, reconnect on drop, update UI on message
- Channel authorization: only authenticated users (if auth enabled) can subscribe

### Files to modify

- `preview-worker/src/index.ts` — Stripe endpoints, WebSocket upgrade forwarding, CRUD change notifications
- `preview-worker/src/app-runtime.ts` — WebSocket connection management, broadcast
- `backend/src/orchestrator/TaskOrchestrator.ts` — API key collection in intake, build_backend generates payment/realtime configs
- `backend/src/config/runtime-schema.ts` — add payments, realtime to RuntimeConfig type

---

## M6 — Zero-Friction Onboarding

### Homepage Redesign

- Replace current `HomeView.tsx` with landing-first design
- Hero: "What problem does your business need to solve?"
- 3 real deployed app examples (built on the platform, running live)
- Upwork comparison table (time, cost, maintenance)
- Starter prompts: "My team tracks projects in spreadsheets", "I need a client portal for my agency", "I want to automate follow-up emails for leads"
- Social proof section (when available)
- Auth gate: sign in after first prompt to continue

### Custom Domains

- Builder settings panel: "Connect your domain"
- `POST /api/tasks/{id}/custom-domain` — accepts domain name
  - Generates DNS instructions (CNAME to preview-worker)
  - Stores mapping in D1: `custom_domains` table (domain, preview_id, verified, created_at)
  - Background verification: check DNS propagation, set `verified = true`
- Preview-worker: check `Host` header → look up `custom_domains` table → serve that app
- Domain purchase (Cloudflare Registrar API):
  - `POST /api/domains/check` — availability + price
  - `POST /api/domains/purchase` — buy via Cloudflare API, auto-configure DNS
  - Cost: pass-through + $2/yr markup

### Files to modify

- `frontend/src/components/home/HomeView.tsx` — redesign
- `frontend/src/components/builder/BuilderView.tsx` — add domain settings panel
- `backend/src/index.ts` — custom domain endpoints, domain purchase endpoints
- `preview-worker/src/index.ts` — Host header → custom domain lookup
- New D1 table: `custom_domains`

---

## M7 — Grow Phase

- `GROW_ENABLED` feature flag (backend + frontend)

### Marketing Landing Page

- New orchestrator action: `generate_landing_page`
- Claude generates a marketing page for the user's built app
- Deployed as separate preview (same preview-worker infrastructure)
- Linked from builder UI: "Your marketing page: https://..."

### Analytics

- Preview-worker logs page views: `{appId}_analytics` table (path, referrer, user_agent, timestamp, ip_hash)
- Privacy-respecting: IP hashed, no cookies, no third-party scripts
- Analytics panel in GrowthWorkspace (currently renders empty — wire to real data):
  - Visits, unique visitors (by IP hash), top pages
  - Referral sources
  - Daily/weekly/monthly charts

### Enhanced Share Links

- Extend existing `share_links` table with optional email gate
- Visitor enters email → stored in `{appId}_leads` table → allowed through
- Share link analytics: views, email captures, engagement

### Social Meta Tags

- Preview-worker injects `<meta property="og:...">` tags when serving index.html
- og:title from app name, og:description from app description, og:image auto-generated screenshot

### Files to modify

- `backend/src/orchestrator/TaskOrchestrator.ts` — generate_landing_page action
- `preview-worker/src/index.ts` — analytics logging, social meta injection
- `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx` — wire to analytics data
- `frontend/src/lib/api.ts` — analytics API functions
- `backend/src/index.ts` — analytics query endpoints

---

## M8 — Operate Phase

- `OPERATE_ENABLED` feature flag (backend + frontend)

### Health Monitoring

- Cloudflare Workers Cron trigger: every 5 minutes, ping each active app's preview URL
- Log results to `health_checks` table (already exists)
- If 3 consecutive failures: mark app as unhealthy, surface in OperateWorkspace

### Error Detection

- Preview-worker wraps API route execution in try/catch
- Errors logged to `{appId}_errors` table (endpoint, error_message, stack, timestamp, request_data)
- Error count badge in TopBar
- Error list in OperateWorkspace (currently renders empty — wire to real data)

### Auto-Fix

- When error detected: spawn TaskOrchestrator action `auto_fix`
- Claude reads: error log, current source files from R2 manifest, runtime config
- Claude generates: file patches (same format as iterative updates)
- Deploy new version, log fix attempt
- If fix fails after 2 attempts: create `human_tasks` row, surface in UI as "needs your attention"
- User gets email notification for unresolved errors

### Weekly Digest

- Cron trigger (weekly): compile per-app stats
- Stats: uptime %, error count, API calls, active users (if auth enabled), storage used
- Send digest via Resend to app owner's email
- Also display in OperateWorkspace as a dashboard

### Files to modify

- `preview-worker/src/index.ts` — error logging in API handler
- `backend/src/orchestrator/TaskOrchestrator.ts` — auto_fix action
- `backend/src/index.ts` — cron trigger handler, digest email
- `frontend/src/components/builder/workspaces/OperateWorkspace.tsx` — wire to error/health/digest data
- `frontend/src/lib/api.ts` — health/error/digest API functions

---

## Billing Model

**Simple. No complexity.**

| Item | Cost |
|------|------|
| Build fee (one-time) | Determined during intake based on complexity |
| Monthly hosting | $23/mo flat (includes all primitives) |
| Custom domain | $2/yr markup over Cloudflare cost |

No per-primitive add-ons. No usage tiers. No overage billing. The $23/mo includes: database, auth, file storage, background jobs, email (100/day), LLM calls (1000/day cap), real-time, everything.

Hard caps prevent abuse (not billed, just limited):
- 100 emails/day
- 1000 LLM calls/day
- 100 background job executions/day
- 1 GB file storage (basic), 10 GB (if needed — still flat fee)

### Update integration-pricing.ts

Replace the current per-primitive pricing catalog with the flat model. The proposal UI shows: "Build fee: $X" + "Monthly hosting: $23/mo — includes database, auth, files, AI, email, everything."

---

## Table Prefix Enforcement

**Strict. Non-negotiable. Defense in depth.**

1. **At build time:** `build_backend` prefixes all table names with `{appId}_`. Verified before `CREATE TABLE` execution.

2. **At runtime (preview-worker):** Before executing any SQL:
   ```
   function validateTableAccess(sql: string, appId: string): boolean {
     // Extract all table references from SQL
     // Verify every table starts with `{appId}_`
     // Reject if ANY table doesn't match
   }
   ```

3. **At query construction:** The `executeOperation()` function in preview-worker constructs SQL using `prefixTable(appId, tableName)`. The table name from `_runtime.json` is always prefixed. Raw SQL is never accepted from the frontend.

4. **System tables:** Platform tables (`tasks`, `previews`, `user_secrets`, etc.) have no prefix. The preview-worker NEVER accesses these — only the backend worker does.

---

## Milestone Dependency Chain

```
M1 (fix build loop)
 └── M2 (data layer polish)
      └── M3 (auth + files)
           └── M4 (jobs + email + LLM + APIs)
                └── M5 (payments + real-time)
M6 (onboarding) — can start after M2
M7 (grow) — can start after M3
M8 (operate) — can start after M4
```

M6/M7/M8 are parallel tracks that don't block each other. M1→M5 is the critical path.

---

## Architecture Diagram

```
User Browser
    ↓
Cloudflare Pages (Next.js frontend — the builder UI)
    ↓ API calls to backend
Cloudflare Worker (backend/src/index.ts — platform API)
    ├── Task CRUD, intake, streaming, payments
    ├── TaskOrchestrator DO (one per task — builds the app)
    │     ├── classifyRequest → consultationQuestions → proposal → plan → build
    │     ├── build_backend → generates _runtime.json, creates D1 tables
    │     ├── build_frontend → generates multi-file app, uploads to R2
    │     ├── iterative updates → patches files + runtime config
    │     └── auto_fix → diagnoses errors, deploys patches
    ├── D1 (platform tables: tasks, previews, secrets, health_checks, ...)
    └── R2 (generated app files + _runtime.json + brand kits + ...)

Preview Worker (preview-worker/ — serves generated apps)
    ├── Static files from R2 (index.html, styles.css, app.js, ...)
    ├── <base href="/{previewId}/"> injection (fixes URL bug)
    ├── /api/* → interpret _runtime.json → D1 CRUD (table-prefix enforced)
    ├── /api/_auth/* → session management (M3)
    ├── /api/_files/* → R2 upload/download (M3)
    ├── /api/_payments/* → Stripe proxy (M5)
    ├── /api/_llm/* → Claude proxy (M4)
    ├── Email triggers after CRUD (M4)
    ├── Analytics logging (M7)
    ├── Error logging (M8)
    ├── Custom domain Host header routing (M6)
    ├── og:meta tag injection (M7)
    └── WebSocket upgrade → AppRuntime DO (M5)

AppRuntime DO (one per app — M4+)
    ├── alarm() → background job execution
    ├── Job steps: D1 query, LLM call, email send, external API fetch
    ├── WebSocket channels → real-time broadcasts (M5)
    └── Job execution logging
```

---

## Critical Files

| File | Role | Modified in |
|------|------|------------|
| `preview-worker/src/index.ts` | Serves apps, interprets runtime config | M1-M8 |
| `preview-worker/src/app-runtime.ts` | NEW — AppRuntime DO for jobs + real-time | M4-M5 |
| `preview-worker/wrangler.toml` | Worker config, DO bindings | M1, M4 |
| `backend/src/orchestrator/TaskOrchestrator.ts` | Build orchestration, prompts, actions | M1-M8 |
| `backend/src/index.ts` | Platform API routes | M1-M8 |
| `backend/src/config/runtime-schema.ts` | RuntimeConfig type definitions | M2-M5 |
| `backend/src/config/integration-pricing.ts` | Billing model (rewrite to flat $23/mo) | M2 |
| `frontend/src/components/home/HomeView.tsx` | Landing page | M6 |
| `frontend/src/components/builder/BuilderView.tsx` | Workspace routing | M3-M8 |
| `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx` | Grow phase UI | M7 |
| `frontend/src/components/builder/workspaces/OperateWorkspace.tsx` | Operate phase UI | M8 |
| `frontend/src/lib/api.ts` | Frontend API client | M1-M8 |
| `frontend/src/store.ts` | Zustand state | M3-M8 |
| `frontend/src/hooks/useStreamToChat.ts` | SSE event handling | M3-M8 |

---

## Assumptions

1. **Auth is custom, not Clerk per-app.** Clerk per-app instances would cost $25/mo each and add deployment complexity. Custom bcrypt + session cookies in D1 is simple, free, and sufficient for the ICP.
2. **Email via Resend.** Already referenced in integration-pricing.ts. Free tier sufficient for most apps (100/day). Users with higher volume provide their own key.
3. **LLM calls use Haiku.** Fast, cheap, good enough for classification/drafting. Claude handles the complex work at build time (Sonnet); runtime LLM calls are lightweight.
4. **No overage billing.** Hard caps prevent abuse. If a user consistently hits caps, they're a power user we can upsell later. For now, flat fee keeps it simple.
5. **D1 schema changes are not rolled back.** ALTER TABLE ADD COLUMN is safe to leave in place. DROP COLUMN risks data loss. Rollback restores frontend + runtime config only.
6. **No separate landing page app.** HomeView.tsx IS the landing page. Redesign it in place.
7. **WebSocket via AppRuntime DO.** One DO per app is the right granularity — Cloudflare charges per request, not per DO instance. Hibernation keeps idle apps free.
