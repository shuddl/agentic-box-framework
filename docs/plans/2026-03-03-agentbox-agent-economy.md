# AgentBox Agent Economy — M9, M10, M11

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** After M0–M8 stabilizes and ships the complete build platform, these three milestones turn AgentBox into a persistent-agent economy: users deploy AI agents that run their business 24/7, buy/sell agents from a marketplace, and eventually operate at team/enterprise scale.

**Architecture:** AppRuntime Durable Object (planned in M4) becomes the execution engine for persistent agents. Agents are JSON-configured steps that run on cron schedules, respond to events, call Claude/Gemini for reasoning, and take real actions on external services. The marketplace is a listing layer over existing R2 + D1 infrastructure. Teams are Clerk Organizations wired to multi-seat Stripe subscriptions.

**Revenue model:** Per-agent add-ons ($3–$9/mo per active agent) + marketplace rev share (30%) + team/enterprise tiers ($149–$399+/mo).

---

## M9 — Persistent Agent Economy

### What an Agent Is

An "agent" is a background worker attached to a user's project. It runs on a cron schedule or event trigger, can read/write to the project's D1 tables, call external services, invoke LLMs for reasoning, and send notifications. Users configure them in natural language; the system generates the `_runtime.json` `jobs[]` config.

A complete agent job step looks like:

```json
{
  "id": "weekly_revenue_summary",
  "schedule": "0 9 * * 1",
  "label": "Weekly Revenue Report",
  "steps": [
    { "type": "db_query", "table": "orders", "filter": "created_at > last_week()", "output": "orders" },
    { "type": "llm", "model": "claude-sonnet-4-6", "prompt": "Summarize this week's revenue from {{orders}}. Include total, top products, and one recommendation.", "input": "{{orders}}", "output": "summary" },
    { "type": "email", "to": "{{owner_email}}", "subject": "Your Weekly Revenue Summary", "body": "{{summary}}" }
  ]
}
```

### M9.1 — AppRuntime DO Job Executor

**Files:**
- Create: `preview-worker/src/app-runtime.ts` (or complete existing stub)
- Modify: `preview-worker/src/index.ts`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

**Backend tasks:**
1. `AppRuntime` Durable Object:
   - On first API request for an app with `jobs[]` in `_runtime.json`, preview-worker stubs the DO: `env.APP_RUNTIME.get(env.APP_RUNTIME.idFromName(appId))`
   - DO constructor: reads `_runtime.json` from R2, extracts `jobs[]`, calls `this.ctx.storage.setAlarm()` for earliest next run
   - `alarm()` handler: executes all due jobs, reschedules next alarm
   - Job step executor: routes `type` field to handler function:
     - `db_query` → D1 SELECT with parameterized filters
     - `db_insert` / `db_update` → D1 write with `{appId}_` table prefix
     - `external_api` → `fetch()` to configured URL with API key from `_runtime.json` secrets
     - `llm` → Anthropic API (`claude-sonnet-4-6` default, `claude-haiku-4-5` for cheap steps)
     - `email` → Resend API
     - `slack` → Slack webhook POST
     - `webhook` → POST to configured URL with job output as body
     - `image_generate` → Gemini `gemini-3-pro-image-preview`
   - Log each execution to `{appId}_job_runs` table: `id, job_id, started_at, finished_at, status, output_json, error`
   - Cap: 200 executions/day per app (write to D1 counter, reject if over)

2. External service step handlers (in `app-runtime.ts`):
   - **Slack:** `POST https://hooks.slack.com/services/{webhook}` with `{ text: "..." }`
   - **Gmail/Email:** Resend API `POST /emails` — `to`, `from`, `subject`, `html`
   - **Google Sheets:** Google Sheets API v4 `spreadsheets.values.append` with OAuth2 service account (from `_runtime.json` secrets blob)
   - **Notion:** Notion API `POST /v1/pages` to append a block to a database
   - **Airtable:** Airtable API `POST /v0/{baseId}/{tableId}` to create records
   - **HTTP Webhook:** Generic `fetch(url, { method, headers, body })` — user configures all params
   - **LLM (Claude):** Anthropic Messages API — system prompt from job config, user message from step input
   - **LLM (Gemini):** Same Gemini endpoint used by image gen but with text-only modality

**Frontend tasks:**
3. New "Agents" tab in builder sidebar (`frontend/src/components/builder/AgentsPanel.tsx`):
   - Lists all configured agents with status (active, paused, last run, next run)
   - "Add Agent" button → natural language input → AI generates job config → shows preview → save
   - Per-agent toggle (enable/disable)
   - "Run Now" button for manual trigger
   - Execution history: last 20 runs, status, output summary

4. `frontend/src/lib/api.ts`: Add agent API calls:
   - `GET /api/tasks/:id/agents` — list agents from `_runtime.json`
   - `POST /api/tasks/:id/agents` — add agent (takes `{ description: string }`, AI generates config)
   - `PATCH /api/tasks/:id/agents/:jobId` — enable/disable/update
   - `DELETE /api/tasks/:id/agents/:jobId` — remove
   - `GET /api/tasks/:id/agents/:jobId/runs` — execution history

5. `backend/src/index.ts`: Add all agent routes (authenticated, project-owner-only)

**Tests:**
- `app-runtime.test.ts`: mock D1 + external services — verify step routing works for each type
- `AgentsPanel.test.tsx`: renders agent list, add agent flow shows preview

---

### M9.2 — AI-Native Agent Configuration

Instead of users writing JSON configs, they describe what they want in plain English. Claude generates the job config.

**Backend tasks:**
1. `POST /api/tasks/:id/agents/preview` — accepts `{ description: string }`, calls Claude to generate job config JSON, returns it WITHOUT saving
2. Claude prompt (system): Given the available step types and the project's `_runtime.json` table schemas, generate a valid `jobs[]` entry for the following request. Return ONLY valid JSON, no explanation. Available step types: db_query, db_insert, llm, email, slack, webhook, external_api, image_generate. Use the tables in the project schema as `db_*` source/destination.
3. Validate generated JSON schema before returning — reject malformed step configs

**Frontend tasks:**
4. AgentsPanel "Add Agent" flow:
   - Input: "What should this agent do?" (textarea, 500 char max)
   - Shows loading state with cycling phrases: "Thinking about your agent...", "Building the steps...", "Checking the config..."
   - Renders preview card: agent name, trigger, step list in plain English ("Every Monday at 9am → Read last week's orders → Summarize with AI → Email you")
   - "Activate" button commits the config; "Adjust" lets user edit description and regenerate

---

### M9.3 — Per-Agent Billing

**Backend tasks:**
1. `features/billing/backend/agent-billing.ts`:
   - `enableAgent(userId, taskId, jobId, planType)` → `createSubscriptionItem(userId, 'agent_compute')` via Stripe
   - Agent compute prices (Stripe Price IDs, create via dashboard):
     - `agent_lite`: $3/mo — max 24 runs/day, no LLM steps
     - `agent_standard`: $5/mo — max 48 runs/day, LLM steps allowed
     - `agent_power`: $9/mo — max 200 runs/day, all step types, priority queue
   - `disableAgent(userId, taskId, jobId)` → removes Stripe subscription item
   - Store agent billing state in `agent_subscriptions(id, user_id, task_id, job_id, stripe_item_id, plan_type, status, created_at)` (migration 036)

2. `backend/src/index.ts`:
   - Before activating agent: check if user has a base subscription; if free tier, prompt upgrade
   - `POST /api/tasks/:id/agents/:jobId/activate` → calls `enableAgent`, returns billing confirmation
   - `DELETE /api/tasks/:id/agents/:jobId` → calls `disableAgent`

**Frontend tasks:**
3. AgentsPanel: "Activate" shows pricing modal before committing:
   - Three tier cards (Lite $3/mo, Standard $5/mo, Power $9/mo)
   - Shows what user gets (runs/day, step types)
   - Stripe payment element for first agent (subsequent agents just add to existing subscription)
4. AgentsPanel: Active agents show "Active · $5/mo" badge; paused agents show "Paused"

**Tests:**
- `agent-billing.test.ts`: activate → Stripe item created → deactivate → item removed
- `AgentsPanel.test.tsx`: shows pricing modal before activation

---

### M9 Gate Tests:
1. Create a "send me a daily email with my top 5 open tasks" agent → agent runs → email received ✓
2. Agent with Slack step → message appears in Slack channel ✓
3. Agent with LLM step → Claude generates real summary ✓
4. Billing: activating agent adds $5/mo to Stripe subscription ✓
5. Execution history visible in AgentsPanel ✓

---

## M10 — Agent Marketplace

### What It Is

A public listing at `box.j--a.net/marketplace/agents` where builders publish reusable agent templates. A buyer installs one with one click — the agent config forks into their workspace with their credentials. Builders set their own price; AgentBox takes 30%.

This is distinct from the M6 App Marketplace (which sells complete apps). The Agent Marketplace sells **ongoing capabilities** — things that run in the background, not things you install once.

### M10.1 — Agent Template Schema

**Backend tasks:**
1. Migration `037_agent_marketplace.sql`:
   ```sql
   CREATE TABLE agent_templates (
     id TEXT PRIMARY KEY,
     creator_user_id TEXT NOT NULL,
     title TEXT NOT NULL,
     description TEXT NOT NULL,
     category TEXT NOT NULL, -- 'finance'|'marketing'|'ops'|'data'|'hr'|'dev'
     price_cents INTEGER NOT NULL DEFAULT 0, -- 0 = free
     agent_tier TEXT NOT NULL DEFAULT 'agent_standard', -- which billing tier this agent needs
     config_template TEXT NOT NULL, -- JSON with {{variable}} placeholders
     required_variables TEXT NOT NULL DEFAULT '[]', -- JSON array of { key, label, type, description }
     status TEXT NOT NULL DEFAULT 'draft', -- draft|published|suspended
     install_count INTEGER NOT NULL DEFAULT 0,
     rating_avg REAL DEFAULT NULL,
     rating_count INTEGER NOT NULL DEFAULT 0,
     thumbnail_url TEXT,
     created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
     published_at DATETIME
   );

   CREATE TABLE agent_installs (
     id TEXT PRIMARY KEY,
     template_id TEXT NOT NULL,
     buyer_user_id TEXT NOT NULL,
     seller_user_id TEXT NOT NULL,
     task_id TEXT NOT NULL, -- which project it's installed into
     job_id TEXT NOT NULL, -- the resolved job ID in _runtime.json
     amount_cents INTEGER NOT NULL,
     stripe_payment_intent_id TEXT,
     variables_json TEXT NOT NULL DEFAULT '{}', -- buyer's provided values
     status TEXT NOT NULL DEFAULT 'active',
     created_at DATETIME DEFAULT CURRENT_TIMESTAMP
   );

   CREATE TABLE agent_reviews (
     id TEXT PRIMARY KEY,
     template_id TEXT NOT NULL,
     reviewer_user_id TEXT NOT NULL,
     install_id TEXT NOT NULL,
     rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
     body TEXT,
     created_at DATETIME DEFAULT CURRENT_TIMESTAMP
   );
   ```

2. `backend/src/index.ts` routes:
   - `POST /api/marketplace/agents` — publish template (authenticated, validates config_template JSON)
   - `GET /api/marketplace/agents` — browse (filter: category, price_range, min_rating, search)
   - `GET /api/marketplace/agents/:id` — detail + sample config
   - `POST /api/marketplace/agents/:id/install` — purchase + fork config into user's project
   - `GET /api/marketplace/agents/my-templates` — seller dashboard
   - `GET /api/marketplace/agents/my-installs` — buyer library
   - `POST /api/marketplace/agents/:id/reviews` — leave review (must have installed)
   - `GET /api/admin/marketplace/agents/pending` — moderation queue (admin-only)
   - `POST /api/admin/marketplace/agents/:id/approve` — approve/reject

### M10.2 — Install Flow

When a buyer clicks "Install":

1. Show variable input form: for each `required_variables` entry, show a labeled input (API key, email address, Slack webhook URL, etc.)
2. If `price_cents > 0`: show Stripe payment element
3. On confirm: `POST /api/marketplace/agents/:id/install` with `{ taskId, variables }`
4. Backend: resolve `config_template` with buyer's variables → generate valid job config → append to project's `_runtime.json` → activate agent billing → record install in D1
5. Redirect to AgentsPanel showing the newly installed agent

**Frontend tasks:**
- `features/marketplace/frontend/AgentMarketplacePage.tsx`: Grid with category filters, search, price filter, rating filter, trending/new badges
- `features/marketplace/frontend/AgentListingDetail.tsx`: Description, step-by-step breakdown in plain English (no raw JSON visible to buyers), reviews, pricing, install button
- `features/marketplace/frontend/AgentInstallModal.tsx`: Variable input form + Stripe payment element
- `features/marketplace/frontend/PublishAgentForm.tsx`: Builder publishes — fill in title, description, category, price, paste config JSON, define variables
- `features/marketplace/frontend/SellerAgentDashboard.tsx`: Active installs, earnings, per-template stats, reviews received

### M10.3 — Revenue Split + Payouts

**Backend tasks:**
1. Use Stripe Connect (established in M6.4):
   - On install purchase: create PaymentIntent for full amount, capture 100%
   - After capture: `stripe.transfers.create({ amount: price * 0.7, currency: 'usd', destination: creator_stripe_account_id })`
   - Record both sides in `ledger_events`
2. Free agents (price_cents = 0): no payment flow, still tracked in `agent_installs`

**Tests:**
- `agent-marketplace.test.ts`: publish → install → buyer has agent in workspace → creator receives 70%
- `AgentMarketplacePage.test.tsx`: renders grid, filter by category works

### M10 Gate Tests:
1. Builder publishes "Weekly Slack Summary" agent template at $7/mo → appears in marketplace
2. Buyer installs → enters Slack webhook URL → agent activates in their workspace → runs → Slack message delivered
3. Builder receives 70% payout to Stripe Connect account
4. Review posted → rating updates on listing

---

## M11 — Teams + Enterprise

### M11.1 — Pro Tier ($49/mo)

Pro is the individual power user tier. It unlocks everything in M9 + M10 without seat limits.

**Backend tasks:**
1. Add `pro` plan to `subscriptions` table and Stripe Products:
   - Free: 3 builds/mo, no agents, no marketplace selling
   - Pro ($49/mo): unlimited builds, 10 active agents, marketplace selling enabled, custom domain, priority support label
2. `backend/src/index.ts`: plan gating middleware — check `subscription.plan` before high-value operations:
   - Agents: require Pro+
   - Marketplace selling: require Pro+
   - Custom domain: require Pro+

**Frontend tasks:**
3. `features/billing/frontend/PlanSelector.tsx`: Updated plan comparison table (Free / Pro / Team / Business)
4. Soft gates: when Free user tries to add agent → shows plan upgrade modal with "Upgrade to Pro" CTA
5. Settings > Billing: shows current plan, usage, upgrade/downgrade, invoice history

### M11.2 — Team Tier ($149/mo, 5 seats)

**Backend tasks:**
1. Migration `038_teams.sql`:
   ```sql
   CREATE TABLE teams (
     id TEXT PRIMARY KEY,
     owner_user_id TEXT NOT NULL,
     name TEXT NOT NULL,
     clerk_org_id TEXT UNIQUE,
     stripe_subscription_id TEXT,
     plan TEXT NOT NULL DEFAULT 'team',
     seat_count INTEGER NOT NULL DEFAULT 5,
     created_at DATETIME DEFAULT CURRENT_TIMESTAMP
   );

   CREATE TABLE team_members (
     id TEXT PRIMARY KEY,
     team_id TEXT NOT NULL,
     user_id TEXT NOT NULL,
     role TEXT NOT NULL DEFAULT 'member', -- owner|admin|member
     invited_by TEXT,
     accepted_at DATETIME,
     created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
     UNIQUE(team_id, user_id)
   );

   CREATE TABLE team_workspaces (
     id TEXT PRIMARY KEY,
     team_id TEXT NOT NULL,
     task_id TEXT NOT NULL, -- shared project
     added_by TEXT,
     created_at DATETIME DEFAULT CURRENT_TIMESTAMP
   );
   ```

2. Clerk Organizations integration:
   - On team creation: `clerkClient.organizations.createOrganization({ name, createdBy: ownerId })`
   - Invite: `clerkClient.organizations.createOrganizationInvitation({ organizationId, emailAddress, role })`
   - Auth middleware: for team workspace requests, verify user is member of team that owns the workspace

3. `backend/src/index.ts`:
   - `POST /api/teams` — create team (owner)
   - `GET /api/teams/mine` — teams user belongs to
   - `POST /api/teams/:id/invite` — send Clerk invite email
   - `DELETE /api/teams/:id/members/:userId` — remove member
   - `POST /api/teams/:id/workspaces/:taskId` — share project with team
   - `GET /api/teams/:id/workspaces` — shared projects

**Frontend tasks:**
4. `features/teams/frontend/TeamDashboard.tsx`: Member list, shared projects, invite form, seat usage counter
5. `frontend/src/components/home/HomeView.tsx`: Team switcher dropdown (personal workspace vs team workspaces)
6. `frontend/src/components/builder/TopBar.tsx`: Show team badge when viewing shared project
7. Settings > Team: manage members, billing, leave team

### M11.3 — Business Tier ($399/mo, 20 seats)

Business adds SSO, custom branding on built apps, and a dedicated support channel.

**Backend tasks:**
1. SSO via Clerk Organizations: Business plan enables Clerk's SAML SSO for the Clerk Organization. Configure via Clerk dashboard (no code required). Gate SAML in middleware by checking `subscription.plan === 'business'`.
2. Custom branding: when Business plan, generated apps can inject `<link rel="icon">` and `<meta name="theme-color">` from team's brand kit instead of defaults.
3. Migration `039_team_branding.sql`: `team_branding(team_id, logo_url, primary_color, accent_color, font_family, updated_at)`

**Frontend tasks:**
4. `features/teams/frontend/BrandingSettings.tsx`: Upload logo, choose colors, preview how generated apps will look
5. BusinessPlan soft gate: when Team user adds >5 members → upgrade modal for Business

### M11.4 — Enterprise (Contact Us)

Enterprise is white-label: customer's own Cloudflare account, their own domain, their own branding throughout. Handled as custom contracts — no self-serve.

**Backend tasks:**
1. Feature flag: `ENTERPRISE_MODE=true` env var changes:
   - Logo in TopBar: reads from `ENTERPRISE_LOGO_URL` env
   - Colors: reads from CSS vars set via `ENTERPRISE_PRIMARY_COLOR`
   - "Powered by AgentBox" footer: hidden when `HIDE_ATTRIBUTION=true`
2. `GET /api/enterprise/config` — returns branding config for frontend to apply

**Frontend tasks:**
3. `frontend/src/app/layout.tsx`: Read enterprise config from API on load, apply CSS variables + logo
4. Landing page: "Enterprise" section with "Contact Us" form → Slack notification to Spencer

---

### M11 Gate Tests:
1. Free user tries to activate agent → upgrade modal appears → upgrades to Pro → agent activates ✓
2. Team owner invites member → member receives email → accepts → can see shared projects ✓
3. Business: custom logo appears in generated app preview ✓
4. Enterprise: `ENTERPRISE_LOGO_URL` env → logo shows in TopBar ✓

---

## Implementation Order

```
Wave 1 (parallel):
  Agent A → M0: Foundation fixes (console errors, dead API, preview worker)
  Agent B → M1.1: Multi-file app generation engine

Wave 2 (parallel, after Wave 1):
  Agent A → M1.2 + M1.3: Backend gen + iterative refinement
  Agent B → M2.1: Email
  Agent C → M2.2: Jobs
  Agent D → M2.3: Storage

Wave 3 (parallel, after Wave 2):
  Agent A → M3: Payments + billing
  Agent B → M4: Growth engine
  Agent C → M5: Operate loop

Wave 4 (parallel, after Wave 3):
  Agent A → M6: Creator platform
  Agent B → M7: Admin system

Wave 5 (after Wave 4):
  Agent A → M8: GTM + onboarding

Wave 6 (after Wave 5):
  Agent A → M9.1 + M9.2: AppRuntime DO + AI config
  Agent B → (parallel) M11.1: Pro tier billing

Wave 7 (parallel, after Wave 6):
  Agent A → M9.3: Agent billing
  Agent B → M10.1 + M10.2: Marketplace schema + install flow
  Agent C → M11.2: Teams

Wave 8 (after Wave 7):
  Agent A → M10.3: Marketplace payouts
  Agent B → M11.3 + M11.4: Business + Enterprise
```

---

## Revenue Projections

| Phase Complete | Monetization Unlocked | Potential MRR (100 paid users) |
|---|---|---|
| M3 | Subscriptions | $2,300 (all Pro) |
| M9 | Agent add-ons | +$3,000 (avg 3 agents/user) |
| M10 | Marketplace rev share | +$1,500 (30% of $5k GMV) |
| M11 | Teams | +$4,500 (10 teams × $450 avg) |
| **Total at full v2** | | **~$11,300/mo** |

Scale to 500 paid users: **~$56,500/mo ARR trajectory**.
Enterprise contracts: 2–3 deals at $2k/mo each adds another **$48k–$72k/yr**.

---

## New Migrations Summary

| # | Migration | Purpose |
|---|-----------|---------|
| 036 | agent_subscriptions | Per-agent billing state |
| 037 | agent_marketplace | Templates, installs, reviews |
| 038 | teams | Team workspaces + members |
| 039 | team_branding | Business-tier brand kit |
