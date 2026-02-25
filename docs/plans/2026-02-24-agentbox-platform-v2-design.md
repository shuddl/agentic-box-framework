# AgentBox Platform v2 Design

**Date:** 2026-02-24
**Status:** Approved
**Scope:** Unified design for four premium modules built on a shared platform foundation

---

## Overview

AgentBox v2 transforms the platform from a general web-app builder into a premium multi-module product studio. Each module is a specialized agent workspace that shares the same underlying infrastructure: SSE streaming, R2 deliverables, D1 analytics, share links, and real-time collaboration. Modules are registered as `templateSlug` entries in the existing `task_templates` table.

**Four modules:**
1. **Pitch Deck Agent** — investor-grade decks with telemetry loop, exports, and share analytics
2. **Intake PRD Studio** — structured PRD generation with competitive analysis and build handoff
3. **Growth Lab** — experiment engine with ICE-ranked experiments and ad creative generation
4. **Deploy & Operate Command Center** — runbooks, incident playbooks, SLOs, and one-click redeploy

**Architecture pattern:** `templateSlug` → specialized intake → specialized orchestrator build flow → specialized workspace UI component that slots into the existing builder shell. All modules produce artifacts stored in R2, streamed via SSE, and shareable via the unified share link system.

---

## Part 1: Shared Platform Infrastructure

### 1.1 Real-Time Collaboration

Every module workspace supports real-time collaboration from day one.

**Mechanism:** A `CollaborationDO` Durable Object per workspace maintains connected WebSocket clients. On connection, the DO sends the current presence state (who's online, which slide/section they're focused on). As users navigate, they broadcast their position. No full CRDT — last-write-wins for content edits, with an edit history log showing who changed what.

**Features:**
- Invite collaborators by email to any workspace (uses existing `collaborators` table)
- Presence indicators: avatar dots on slide thumbnails show who's viewing that slide
- Section-level comments linked to the task comment system (already exists in AgentBox)
- Edit history: per-section change log (user + timestamp + diff summary)

**New D1 table:**
```sql
CREATE TABLE IF NOT EXISTS collaboration_sessions (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  connected_at TEXT NOT NULL,
  last_ping_at TEXT NOT NULL,
  current_section TEXT
);
```

### 1.2 Share Links System (DocSend-Parity)

One share link system used by all modules. A deck, PRD, growth report, or runbook can all be shared with the same gating and analytics primitives.

**New routes:**
```
POST   /api/share-links
GET    /s/:shareToken/*
POST   /api/share-links/:shareToken/events
GET    /api/share-links/:shareToken/analytics
```

**Gating options per link:**
- `require_email` — viewer must enter email before access
- `verify_email` — sends verification link before revealing content
- `watermark` — overlays viewer email on content
- `downloadable` — enable/disable download button
- `expires_at` — automatic expiration

**Analytics captured:**
- Per-view: started_at, completed_at, viewer_hash (SHA-256 of email if collected, else IP+UA hash)
- Per-section/slide: slide_index, dwell_ms, event_type (enter/exit/jump)
- Forwarded viewer detection: if viewer_hash differs from the original recipient within 5 minutes of first access, flag as "forwarded"

**Anti-abuse:** Rate limit event ingestion at 100 events/min/token. Signed session tokens per view (issued at first access, required on subsequent event posts). Payload shape validation.

**New D1 tables:**
```sql
CREATE TABLE IF NOT EXISTS share_links (
  id TEXT PRIMARY KEY,           -- shr_<uuid>
  task_id TEXT NOT NULL,
  deliverable_id TEXT,           -- NULL = share the task preview
  token TEXT UNIQUE NOT NULL,
  module TEXT NOT NULL,          -- pitch_deck | prd | growth | operate
  require_email INTEGER DEFAULT 0,
  verify_email INTEGER DEFAULT 0,
  watermark INTEGER DEFAULT 0,
  downloadable INTEGER DEFAULT 1,
  expires_at TEXT,
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS share_views (
  id TEXT PRIMARY KEY,           -- v_<uuid>
  share_id TEXT NOT NULL,
  viewer_hash TEXT NOT NULL,
  viewer_email TEXT,             -- only stored if email gating enabled
  started_at TEXT NOT NULL,
  completed_at TEXT,
  completion_pct INTEGER,
  is_forwarded INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS share_section_events (
  id TEXT PRIMARY KEY,           -- se_<uuid>
  view_id TEXT NOT NULL,
  section_index INTEGER NOT NULL,
  dwell_ms INTEGER NOT NULL,
  event_type TEXT NOT NULL       -- enter | exit | jump
);
```

### 1.3 Module Template Registry

The existing `task_templates` table stores module configs. Each module registers:

```sql
INSERT INTO task_templates (slug, name, description, input_schema_json, default_phase_gates_json, ui_component, created_at)
VALUES
  ('pitch-deck', 'Pitch Deck Agent', '...', '{"fields": [...]}', '[...]', 'DeckWorkspace', NOW()),
  ('intake-prd-studio', 'Intake PRD Studio', '...', '{"fields": [...]}', '[...]', 'PrdWorkspace', NOW()),
  ('growth-lab', 'Growth Lab', '...', '{"fields": [...]}', '[...]', 'GrowthWorkspace', NOW()),
  ('deploy-operate', 'Deploy & Operate', '...', '{"fields": [...]}', '[...]', 'OperateWorkspace', NOW());
```

The frontend reads the `ui_component` field to know which workspace to render after task creation.

### 1.4 Deliverables and Exports

All modules use the `deliverables` table (migration 016) and the same R2 bucket. Export jobs are queued in D1, processed by a Cloudflare Queue Consumer worker, and broadcast via `deck_export_progress` SSE (renamed to `export_progress` for the shared system).

**Export formats by module:**
- Pitch Deck: PPTX (v1), Google Slides (v1.5), PDF
- PRD Studio: Markdown, PDF
- Growth Lab: PDF report, CSV experiment data
- Operate Command Center: Markdown bundle (ZIP), PDF runbook

---

## Part 2: Pitch Deck Agent (Full v1 + v1.5)

### 2.1 Architecture: Two-Loop Machine

**Loop A — Generate → Render → Export (fast path):**
```
Outline Agent
  → Research Agent (claims + citations per slide)
  → Narrative Agent (storyline + slide objectives for investor variant)
  → Slide Composer (slide JSON spec)
  → Design Linter + 4 Evaluators
  → Renderer (HTML preview built to R2)
  → Export Jobs (PPTX v1, Google Slides v1.5)
```

**Loop B — Measure → Diagnose → Iterate (differentiator):**
```
Share Link Published
  → Per-slide dwell time tracked (visitor JS beacon)
  → Analytics Dashboard (drop-off slide, completion %)
  → "Generate improvements" → Analytics Agent reads dwell data
  → Rewrites weak slides
  → New deck version created
  → New share link (version 2)
```

### 2.2 Orchestrator Flow

`classifyRequest()` detects pitch deck intent (existing) → sets `buildType: 'pitch_deck'`. `runIntake()` branches to pitch deck questions (existing).

New orchestrator method `buildPitchDeckPresentation()` replaces generic `build_frontend` for this build type:

```
Step 1: Outline Agent (deck_outline_ready SSE)
Step 2: Research Agent — per slide, find citations + proof (deck_research_ready SSE)
Step 3: Narrative Agent — calibrate copy for chosen investor variant
Step 4: Slide Composer — produce slide JSON spec (one object per slide)
Step 5: Design Linter — run 4 evaluators, auto-fix or request input if critical failure
Step 6: Renderer — build HTML preview, upload to R2 (preview_updated SSE)
Step 7: Queue PPTX export job (deck_export_progress SSE)
```

### 2.3 Slide JSON Spec

Each slide is a typed JSON object stored in `deck_spec_json` on the `pitch_decks` table:

```typescript
interface SlideSpec {
  index: number;
  slideType: 'title' | 'problem' | 'solution' | 'why_now' | 'market' | 'traction' | 'team' | 'ask' | 'competition' | 'financials';
  headline: string;           // max 80 chars
  bullets: string[];          // max 4 items, max 100 chars each
  visualSlot: string;         // description of chart/image/diagram
  speakerNotes: string;       // talk track for this slide
  citations: Citation[];      // per-slide sources
  lintStatus: 'pass' | 'warn' | 'needs_work';
  lintIssues: string[];
}

interface Citation {
  claim: string;
  source: string;
  url: string;
}
```

### 2.4 Design Linting Evaluators

Four evaluators run on each slide after the Slide Composer step:

| Evaluator | Check | Auto-fix |
|---|---|---|
| `readability_density` | Max 4 bullets, min 28pt font, max 80 chars/headline | Remove bullets, truncate |
| `narrative_coverage` | All Sequoia sections present (purpose/problem/solution/why-now/market/competition/biz-model/team/financials/vision) | Flag missing sections, request input |
| `citation_coverage` | Every factual claim (numbers, statistics, market data) has a source URL | Flag uncited claims |
| `investor_scan_score` | Predicts comprehension score under 2:42 attention budget — too dense = red | Suggest layout change |

If `readability_density` fails, auto-fix is applied immediately. If `narrative_coverage` or `citation_coverage` fails, broadcast `deck_design_lint` SSE with `requiresInput: true` — wait for user to provide missing data.

### 2.5 Brand Kit

Collected during intake (before deck generation):

```typescript
interface BrandKit {
  logoUrl?: string;         // uploaded to R2, served via CDN
  primaryColor: string;     // hex
  accentColor: string;      // hex
  fontFamily: string;       // Google Fonts name or 'custom'
  customFontUrl?: string;   // R2 URL for uploaded .woff2
}
```

Stored in `brand_kit_json` on `pitch_decks` table. When set, brand kit tokens override design philosophy tokens in the Slide Composer prompt. Philosophy tokens apply as fallback.

### 2.6 3-Column Deck Editor (DeckWorkspace)

```
┌────────────────────────────────────────────────────────────────────────────┐
│ Pitch Deck Agent · ACME AI (Seed)                      [Publish] [Export] │
├───────────────┬────────────────────────────────────────┬───────────────────┤
│ Slides        │ Canvas (16:9)                           │ Agent Panel       │
│               │                                         │                   │
│ 01 Title  ✓   │  [HEADLINE]                             │ Fix this slide:   │
│ 02 Problem ✓  │  • bullet 1                             │ • Rewrite headline│
│ 03 Solution ! │  • bullet 2                             │ • Reduce text     │
│ 04 Why Now ✓  │  [visual slot]                          │ • Add proof       │
│ 05 Market  ✓  │  ─────────────────────────────          │ • Add chart       │
│ 06 Traction ✓ │  [Citations: 2 sources]                 │ • Add citation    │
│ 07 Team    ✓  │                                         │ • Change layout   │
│ 08 Ask     !  │  [Investor Scan: off/on]                │                   │
│               │  [Grid: off/on]                         │ Slide status: ⚠   │
│ + Add slide   │  Notes: [speaker talk track here]       │ Issue: headline   │
│               │                                         │ too long (92 ch)  │
├───────────────┴────────────────────────────────────────┴───────────────────┤
│ Telemetry: 3 viewers · 62% completion · Biggest drop: Slide 6 · [Improve] │
└────────────────────────────────────────────────────────────────────────────┘
```

**Keyboard shortcuts:** J/K navigate slides, Cmd/Ctrl+Enter triggers "Regenerate slide", G toggles grid, I toggles Investor Scan overlay.

**Investor Scan overlay:** A heatmap on the slide canvas. Text-dense areas show red (high drop-off risk), clear areas show green. The heatmap is computed from the `investor_scan_score` evaluator output per text block.

### 2.7 Share Links (DocSend-parity)

Publish modal with toggles:
- Require email / Verify email / Watermark / Downloadable / Expiration date

Analytics dashboard (below the share link, visible to owner):
- Total views, unique viewers, avg completion %, avg time spent
- Per-slide dwell time bar chart (longest = most engaging, shortest = drop-off risk)
- "Forwarded viewer detected" event badges
- "Generate improvements" CTA → runs Analytics Agent → rewrites bottom 3 slides by dwell time

### 2.8 PPTX Export

Library: `pptxgenjs` (ESM-compatible, runs in Cloudflare Workers). Each `SlideSpec` maps to a `pptxgen.addSlide()` call with:
- Title text box (headline, brand font)
- Bullet text box (bullets, font size 28pt min)
- Visual placeholder (image or chart shape)
- Footer with citation sources
- Speaker notes via `slide.addNotes(speakerNotes)`

Export warnings recorded in `meta_json` when: brand font not available in PPTX (falls back to Calibri), animations not supported (noted but not blocking), images exceed 5MB (compressed).

Result: PPTX file uploaded to R2, URL returned in `deck_export_progress` SSE, visible in deliverables list.

### 2.9 Google Slides Export (v1.5)

Google OAuth credentials stored encrypted in D1 (per user). `presentations.batchUpdate` API:
1. `CreatePresentationRequest` → get `presentationId`
2. For each slide: `CreateSlideRequest` with unique `objectId`
3. `InsertTextRequest` for headline and bullets
4. `CreateImageRequest` for visual slots
5. `AddSlideNotesRequest` for speaker notes

Requires: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` env vars.

---

## Part 3: Intake PRD Studio

### 3.1 What It Builds

A structured Product Requirements Document artifact — not a deck, not an app. Delivered as formatted Markdown + PDF, shareable via the same share link system.

**PRD sections (always included):**
1. Problem Statement (one paragraph, no fluff)
2. Goals (numbered, each testable)
3. Non-Goals (what we are explicitly NOT building)
4. User Stories (format: "As a [user], I want [action] so that [outcome]")
5. API Surface (endpoints as a table: method, path, auth, purpose)
6. Data Schema (tables as SQL DDL snippets)
7. Success Metrics (quantified KPIs with baseline + target)
8. Competitive Landscape (3-5 competitors, gap matrix)
9. Scope/Risks (likelihood × impact matrix)
10. Cost Estimate (token-based estimate + external API cost + infra cost)
11. Milestone Plan (phase → deliverable → acceptance criteria → estimate)

### 3.2 Orchestrator Flow

```
Intake (6-8 questions: product description, users, problem, constraints, tech stack)
  → PRD Outline Agent (prd_outline_ready SSE)
  → Competitive Analysis Agent (web search → gap matrix) (deck_research_ready SSE, reused)
  → PRD Draft Agent (prd_draft_ready SSE)
  → 4 Evaluators (ambiguity_score, requirement_completeness, testability, non_goals_coverage)
  → Scope/Risk Evaluator (scope_risks_ready SSE)
  → Pricing Agent (cost estimate) (pricing_ready SSE)
  → Final PRD artifact (Markdown → R2, PDF → R2)
```

### 3.3 Evaluators

| Evaluator | Check | Response |
|---|---|---|
| `requirement_completeness` | Every user story has an acceptance criterion | Flag incomplete stories |
| `testability` | Every API has an implied test case, every metric is measurable | Flag untestable requirements |
| `ambiguity_score` | Flags vague language ("fast", "good UX", "scalable") | Suggest specific replacements |
| `non_goals_coverage` | Every stated goal has a corresponding non-goal to bound scope | Add missing non-goals |

### 3.4 Competitive Analysis Agent

Uses Claude with web search tool. Given product description + target market:
1. Identifies 3-5 direct competitors
2. Per competitor: name, pricing, key features, what they lack
3. Generates "Competitive Gap Matrix" table: feature × competitor × AgentBox's product
4. Outputs as a structured Markdown table embedded in PRD section 8

### 3.5 Build Handoff

After PRD approval, a **"Build this PRD"** button appears. One click submits the approved PRD as the task instruction for a new AgentBox build task. The PRD's API surface, schema, and success metrics are passed as structured inputs to the intake flow — skipping the ambiguity questions (the PRD already answered them).

---

## Part 4: Growth Lab

### 4.1 What It Builds

A growth experiment engine. Input: product description, ICP, channel constraints (budget, team size, existing channels), baseline funnel metrics (traffic, sign-up rate, activation rate, retention). Output: 10 prioritized experiments + instrumentation plan + weekly cadence + ad creative per experiment.

### 4.2 Orchestrator Flow

```
Intake (funnel stages + metrics + ICP + channels)
  → Funnel Diagnosis Agent (where is the biggest drop-off?) (funnel_diagnosis_ready SSE)
  → ICP Analysis Agent (who responds to what triggers?)
  → Channel Prioritization Agent (where to find ICP given constraints)
  → Experiment Generator (10 experiments, ICE-scored: Impact × Confidence × Ease) (experiment_plan_ready SSE)
  → Ad Creative Agent (per experiment: 3 headline variants, 2 body variants, CTA) + Nano Banana (image generation)
  → Instrumentation Plan Agent (what to track, how, in existing analytics) (instrumentation_tasks_ready SSE)
  → Weekly Cadence Generator (3 actions this week based on top experiment)
```

### 4.3 ICE Scoring

Each experiment scored:
- **Impact** (1-10): expected lift on primary metric if hypothesis is true
- **Confidence** (1-10): how well-validated is this experiment type for this ICP + channel
- **Ease** (1-10): how fast can it be launched given stated constraints

ICE Score = Impact × Confidence × Ease ÷ 100. Top 3 are "Run this week." Bottom 3 are "Backlog."

### 4.4 Ad Creative Generation

For each of the top 3 experiments:

**Text creative (Claude):**
- 3 headline variants (hook-forward, benefit-forward, curiosity-forward)
- 2 body copy variants (problem-focused vs. outcome-focused)
- 3 CTA variants
- Each variant rated for TOV match to ICP (score 1-10 + reasoning)

**Image creative (Nano Banana API):**
- Input: product description + target emotion (urgency/aspiration/fear/social proof) + ad format
- Output: generated image URL (stored in R2)
- Formats: Meta 1:1 (1080×1080), Meta 9:16 (1080×1920), Google Display 300×250, LinkedIn 1200×627

**Ad Kit per experiment:** All copy variants + image URLs packaged as a JSON manifest + downloadable ZIP. "Launch" button (connects to ad platform APIs in v2).

### 4.5 Growth Dashboard (GrowthWorkspace)

```
┌──────────────────────────────────────────────────────────┐
│ Growth Lab · Helio · Seed stage                          │
├──────────────────────────────────────────────────────────┤
│ Funnel: Traffic → Sign-up → Activation → Retention       │
│ Drop-off: 68% exit at Activation · Biggest gap           │
├──────────────────────────────────────────────────────────┤
│ Top Experiments (ICE ranked)                              │
│                                                           │
│ 1. Onboarding email sequence    ICE: 7.2  [Running]      │
│    Hypothesis: 3-email sequence → +15% activation        │
│    Metric: 30-day activation rate  Target: 45% (from 27%)│
│    [View Ad Kit]  [Mark running]  [Log result]            │
│                                                           │
│ 2. LinkedIn retargeting - CFO ICP   ICE: 6.8  [Ready]   │
│ 3. Referral program A/B test        ICE: 6.1  [Backlog]  │
│    ...                                                    │
├──────────────────────────────────────────────────────────┤
│ This Week:                                                │
│ □ Launch onboarding sequence (ETA: 2h)                    │
│ □ Set up tracking in Mixpanel for activation event        │
│ □ Review sign-up page copy with new hook headline         │
└──────────────────────────────────────────────────────────┘
```

Real data integration: connects to `POST /api/analytics/events` (existing endpoint). When experiment results are logged, the next weekly cadence updates automatically.

---

## Part 5: Deploy & Operate Command Center

### 5.1 What It Builds

After AgentBox builds and deploys an app, the Operate module generates the complete operational handoff package. The founder gets actionable documentation for keeping the app running, responding to incidents, and measuring health — plus a one-click redeploy from the command panel.

### 5.2 Orchestrator Flow

```
Environment Scan (read built app's architecture: endpoints, dependencies, env vars)
  → Runbook Generator (runbook_ready SSE)
  → Deployment Checklist Generator (deploy_plan_ready SSE)
  → Incident Playbook Generator (5 scenarios) (ops_checks_ready SSE)
  → SLO Definition Agent (availability, latency, error rate targets)
  → Alert Route Planner (incident_simulation_ready SSE)
  → Artifacts uploaded to R2 (Markdown bundle + PDF)
```

### 5.3 Output Artifacts

**Runbook (Markdown):**
- Environment overview (services, dependencies, env vars, secrets)
- Deploy steps (numbered, with verification step for each)
- Rollback procedure (step-by-step, with decision tree for rollback triggers)
- Service dependency map

**Deployment Checklist:**
- Pre-deploy: env vars set, migrations pending, secrets rotated
- Deploy: build command, health check URL, smoke test steps
- Post-deploy: verify metrics, confirm alerts firing, update status page

**Incident Playbooks (5 scenarios):**
1. Database unavailable
2. API timeout / slow responses
3. Authentication failure (Clerk outage or misconfiguration)
4. Storage full (R2 bucket)
5. Build/deploy failure

Per playbook: Detect → Diagnose → Mitigate → Escalate → Post-incident review

**SLOs:**
- Availability: 99.5% monthly (default for preview apps), 99.9% (production with custom domain)
- Latency: p95 < 500ms for API responses
- Error rate: < 0.1% 5xx per hour

**Alert Routes:**
- Email: owner's Clerk email by default
- Slack webhook: optional, configured in Operate panel
- PagerDuty: optional, v1.5

### 5.4 Environment Status Panel (OperateWorkspace)

```
┌─────────────────────────────────────────────────────────┐
│ Deploy & Operate · Helio API (v3)            [Redeploy] │
├─────────────────────────────────────────────────────────┤
│ Status                                                   │
│ ● API Worker        Healthy    p95: 120ms   0.0% errors │
│ ● D1 Database       Healthy    99.98% uptime            │
│ ● R2 Storage        Healthy    2.1 GB / 10 GB           │
│ ● Preview Worker    Healthy    47 active previews        │
├─────────────────────────────────────────────────────────┤
│ Recent Incidents    [0 open]                             │
│ No incidents in the past 30 days                         │
├─────────────────────────────────────────────────────────┤
│ Runbook   Deployment Checklist   Incident Playbooks      │
│ [Download All]  [Share Link]                            │
├─────────────────────────────────────────────────────────┤
│ Alert Routes:  Email ✓  Slack (configure)  PagerDuty -- │
└─────────────────────────────────────────────────────────┘
```

**Redeploy button:** Triggers the existing `execute()` flow for the task using the same canonical PRD and design tokens. No new intake. Post-deploy, the deployment checklist runs automatically and the status panel refreshes.

### 5.5 Live Health Checks

A lightweight `HealthCheckWorker` pings the deployed app's endpoints every 5 minutes via a Cloudflare Cron Trigger. Results written to D1:

```sql
CREATE TABLE IF NOT EXISTS health_checks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  status_code INTEGER,
  latency_ms INTEGER,
  checked_at TEXT NOT NULL
);
```

Status panel reads the last 24h of health checks to compute uptime %.

---

## Shared New D1 Migrations

Migration 017 (platform v2 shared infrastructure):
- `share_links`
- `share_views`
- `share_section_events`
- `collaboration_sessions`
- `health_checks`

Migration 018 (module-specific tables):
- `pitch_decks` (deck versions + `deck_spec_json` + `brand_kit_json`)
- `pitch_deck_exports`
- `prd_documents` (PRD content + evaluator scores)
- `growth_experiments` (10 experiments per task)
- `operate_runbooks` (runbook content + last generated timestamp)

---

## New SSE Events

| Event | Module | Payload |
|---|---|---|
| `deck_outline_ready` | Pitch Deck | `{outline: SlideSpec[]}` |
| `deck_research_ready` | Pitch Deck | `{citations: Citation[], slideIndex: number}` |
| `deck_slide_draft` | Pitch Deck | `{slide: SlideSpec, slideIndex: number}` |
| `deck_design_lint` | Pitch Deck | `{warnings: string[], fixesApplied: string[], requiresInput: boolean}` |
| `export_progress` | All | `{exportId, format, percent, warnings}` |
| `share_published` | All | `{shareUrl, settings, module}` |
| `share_telemetry_update` | All | `{views, completionPct, dropOffSection, forwardedViewerCount}` |
| `prd_outline_ready` | PRD Studio | `{sections: string[]}` |
| `prd_draft_ready` | PRD Studio | `{prdMarkdown: string}` |
| `scope_risks_ready` | PRD Studio | `{risks: Risk[], scopeWarnings: string[]}` |
| `pricing_ready` | PRD Studio | `{estimatedCostCents: number, breakdown: CostBreakdown}` |
| `funnel_diagnosis_ready` | Growth Lab | `{funnelStages: FunnelStage[], biggestDropOff: string}` |
| `experiment_plan_ready` | Growth Lab | `{experiments: Experiment[]}` |
| `instrumentation_tasks_ready` | Growth Lab | `{tasks: InstrumentationTask[]}` |
| `runbook_ready` | Operate | `{runbookUrl: string, sections: string[]}` |
| `deploy_plan_ready` | Operate | `{checklist: ChecklistItem[]}` |
| `ops_checks_ready` | Operate | `{playbooks: IncidentPlaybook[], slos: SLO[]}` |

---

## Out of Scope (This Design)

- Google Slides export — v1.5 follow-on (Google OAuth complexity deferred)
- A/B test platform integrations (Statsig, LaunchDarkly) — future Growth Lab v2
- Ad platform API launch buttons (Meta Ads, Google Ads) — future ad creative v2
- PagerDuty integration — future Operate v1.5
- 3D Shopify product images — separate repo, separate design
- Custom domain management — separate design
- Subscription billing — separate design (current: per-build Stripe charge)
