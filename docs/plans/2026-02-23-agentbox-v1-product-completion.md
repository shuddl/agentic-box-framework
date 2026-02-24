# AgentBox v1.0 — Product Completion PRD

**Date:** 2026-02-23
**Status:** Draft — awaiting approval
**Author:** Claude (AI) + Spencer (Founder)

---

## 1. Product Vision

AgentBox is an AI-powered builder that turns natural language into deployed web applications. Users describe what they want in a chat interface, watch it get built in real-time, and interact with a live preview — all without writing code.

The product has three modes:
- **Build** — generate and deploy web applications from conversation
- **Grow** — create growth experiments, landing page variants, and marketing assets
- **Operate** — generate runbooks, monitor deployed apps, manage maintenance

## 2. Current State

### What Works Today

| Capability | Status | Location |
|------------|--------|----------|
| Chat-based UI with live preview pane | Done | frontend/src/components/builder/ |
| Claude-powered task planning (5-12 step DAGs) | Done | TaskOrchestrator.execute() |
| 15 action types (research, analysis, content, HTML apps, presentations) | Done | TaskOrchestrator.executeStep() |
| Real-time SSE streaming to frontend | Done | TaskOrchestrator.stream() + useStreamToChat |
| R2 artifact storage with proper paths | Done | TaskOrchestrator + R2 binding |
| Quality gating with retry (0-1 scoring) | Done | TaskOrchestrator.evaluateStepQuality() |
| Objective tracking with multi-cycle loops | Done | TaskOrchestrator.evaluateObjectiveProgress() |
| Checkpoint/replan system (founder input) | Done | TaskOrchestrator.checkpoint/replan() |
| Human task creation and approval | Done | TaskOrchestrator + ChatMessage approval type |
| Cost tracking per step | Done | task_cost_events table |
| Clerk authentication (JWT + JWKS) | Done | ClerkTokenBridge + middleware |
| Split-pane builder UI (35% chat / 65% preview) | Done | BuilderView + useSplitPane |
| Conversational project creation | Done | HomeView + ChatInput |
| Project cards with status/progress | Done | ProjectCard |

### What Does NOT Work

| Capability | Current State | What's Needed |
|------------|---------------|---------------|
| Multi-file app generation | Single HTML file only | Enhanced build_frontend with file manifest |
| Preview serving | URL stored but no serving Worker | Thin R2-serving Worker |
| Backend code generation | Not implemented | New build_backend action |
| FE/BE parity validation | Not implemented | New validate_parity action |
| Iterative refinement via chat | Comment API exists, no re-execution | Wire comments → replan cycle |
| Growth experiments | Claude brainstorms only | Variant generation + preview |
| Operate automation | Human task creation only | Runbook generation, monitoring |
| Deployment to production | Preview only | Production deploy pipeline |

## 3. Architecture

### System Diagram

```
┌──────────────────────────────────────────────────────────┐
│                      User Browser                         │
│  ┌──────────────┐  iframe  ┌────────────────────────┐    │
│  │   Chat Pane   │◄───────►│     Preview Pane        │    │
│  │  (Next.js)    │         │  (preview.domain/id/)   │    │
│  └──────┬───────┘         └────────────┬───────────┘    │
│         │ SSE + REST                    │ HTTP           │
└─────────┼───────────────────────────────┼────────────────┘
          │                               │
┌─────────▼───────────┐    ┌─────────────▼─────────────┐
│   AgentBox Engine    │    │   Preview Serving Worker   │
│  (Cloudflare Worker) │    │   (Cloudflare Worker)      │
│                      │    │                            │
│  TaskOrchestrator    │    │   Reads files from R2      │
│  (Durable Object)    │    │   Serves with MIME types   │
│         │            │    │   Handles routing (SPA)    │
│         ▼            │    └────────────┬──────────────┘
│  Claude API ──────►  │                 │
│  Plan → Execute ──►  │                 │
│  Store artifacts ──► │    ┌────────────▼──────────────┐
│         │            │    │         R2 Bucket           │
│         ▼            │    │                            │
│  Broadcast SSE       │    │  previews/{user}/{id}/     │
│  to all clients      │    │    index.html              │
└──────────┬───────────┘    │    styles.css              │
           │                │    app.js                   │
┌──────────▼───────────┐    │    api/worker.js           │
│      D1 Database     │    └────────────────────────────┘
│                      │
│  tasks, artifacts,   │
│  previews, agents,   │
│  cost_events, etc.   │
└──────────────────────┘
```

### Design Decisions

1. **No external sandbox** — Claude generates complete apps, R2 stores them, a Worker serves them. No containers, no VMs, no E2B.

2. **FE/BE parity via prompt engineering** — Claude's planning prompt requires both frontend and backend steps for every feature. A validation step checks that all API calls in frontend have corresponding endpoints in backend.

3. **Iterative refinement via replan** — When user sends a follow-up message, it triggers the existing checkpoint/replan system. Claude receives current files + instruction, generates only the changes needed.

4. **Growth = variant generation** — Claude creates multiple versions of landing pages/components, each stored as a separate preview. User compares and picks winners.

5. **Operate = runbooks + monitoring** — Claude generates operational documentation and maintenance plans. Automated monitoring is v2.

## 4. Build Engine — Detailed Spec

### 4.1 Multi-File App Generation

**Current:** `build_frontend` action (TaskOrchestrator lines 2097-2186) generates a single HTML file with inline CSS/JS.

**Target:** Generate 3-15 files per app with proper structure:

```
previews/{userId}/{previewId}/
├── index.html          (entry point)
├── styles.css          (global styles)
├── app.js              (main application logic)
├── components/
│   ├── header.js       (reusable components)
│   └── footer.js
├── pages/
│   ├── home.html       (multi-page support)
│   └── about.html
└── api/
    └── worker.js       (backend Worker, if applicable)
```

**Implementation:**

Modify `build_frontend` action to use structured output:

```typescript
// Claude system prompt for multi-file generation
const prompt = `Generate a complete web application. Return JSON:
{
  "files": [
    {"path": "index.html", "content": "<!DOCTYPE html>..."},
    {"path": "styles.css", "content": "body {...}"},
    {"path": "app.js", "content": "// Application logic..."}
  ],
  "entryFile": "index.html",
  "framework": "vanilla" | "react-cdn" | "vue-cdn"
}

Rules:
- Use CDN imports for frameworks (React via unpkg, Vue via CDN)
- All paths relative to root
- index.html must link all CSS/JS files
- No build step required — everything runs in browser
- For backend needs, include api/worker.js with fetch handler`;
```

**Token budget:** 12,000 tokens (up from 8,000) to accommodate multiple files.

### 4.2 Preview Serving Worker

**New Cloudflare Worker** (~80 lines):

```
Route: preview.{domain}/{previewId}/*
         ↓
Read R2: previews/{userId}/{previewId}/{path}
         ↓
Return with Content-Type based on extension
         ↓
Fallback: index.html (SPA support)
```

Key behaviors:
- Serves files from R2 with correct MIME types
- Falls back to index.html for SPA routing
- Sets security headers (CSP, X-Frame-Options: SAMEORIGIN)
- Caches aggressively (files are immutable per preview version)
- Returns 404 page for missing previews
- Auth: none required (previews are public by default)

**Deployment:** Separate wrangler.toml in `preview-worker/` directory, shares the same R2 bucket binding.

### 4.3 Backend Code Generation (FE/BE Parity)

**New action: `build_backend`**

Claude generates a Cloudflare Worker script that:
- Handles API routes (REST endpoints)
- Uses D1 for data persistence (SQL schema included)
- Returns JSON responses
- Includes CORS headers for the preview frontend

```typescript
// Claude prompt for backend generation
const prompt = `Generate a Cloudflare Worker backend. Return JSON:
{
  "worker": "export default { async fetch(request, env) { ... } }",
  "schema": "CREATE TABLE IF NOT EXISTS ...",
  "endpoints": [
    {"method": "GET", "path": "/api/bookings", "description": "List all bookings"}
  ]
}

Rules:
- Use env.DB for D1 database access
- Return proper JSON with status codes
- Include CORS headers for cross-origin requests
- Handle errors gracefully`;
```

**For v1:** The generated backend Worker is stored in R2 alongside frontend files but NOT auto-deployed as a separate Worker. Instead, the frontend uses localStorage or in-memory data as a fallback. Backend deployment is a v1.1 feature.

**For v1.1:** Deploy the generated Worker script using the Cloudflare API (`PUT /workers/scripts/{name}`) with the R2 bucket and a per-preview D1 database binding.

### 4.4 FE/BE Parity Validation

**New action: `validate_parity`**

After both frontend and backend are generated:

1. Extract all `fetch()` / `XMLHttpRequest` calls from frontend files
2. Extract all route handlers from backend Worker
3. Claude compares the two lists and reports:
   - Matched: frontend call has corresponding backend endpoint
   - Missing backend: frontend calls an endpoint that doesn't exist
   - Unused backend: backend endpoint not called by frontend
4. If mismatches found, triggers a fix step that updates the mismatched side

### 4.5 Iterative Refinement

**Flow:**

1. User sends message in chat while viewing a built app
2. Frontend calls `POST /api/tasks/{taskId}/comments` (exists)
3. Backend triggers replan (checkpoint/replan system exists)
4. Claude receives:
   - Original goal
   - Current file manifest (all files in R2)
   - File contents (retrieved from R2)
   - User's new instruction
5. Claude generates only the changed files (diff-like approach)
6. Changed files uploaded to R2 (overwrite)
7. Preview URL unchanged — iframe refreshes to show updates
8. SSE broadcasts `preview_updated` event

**Key enhancement:** The existing replan system works at the step level. For iterative refinement, we add a lighter-weight "file update" path that skips full re-planning and directly modifies files.

### 4.6 Build Lifecycle

```
User types "Build X"
    ↓
[planning] Claude creates 5-12 step plan
    ↓
[building] Steps execute in dependency order:
    Step 1: Research (web_search) — 30s
    Step 2: Design (analyze) — 20s
    Step 3: Build backend (build_backend) — 45s
    Step 4: Build frontend (build_frontend_v2) — 60s
    Step 5: Validate parity (validate_parity) — 15s
    Step 6: Deploy preview (deploy_preview) — 5s
    ↓
[completed] Preview URL live, user sees app
    ↓
User sends follow-up → iterate_files → preview updates
```

**Expected total build time:** 2-4 minutes for a typical app.

## 5. Growth Engine — Detailed Spec

### 5.1 Goal Type: "Grow"

When user selects "Grow" and describes a growth objective:

**Planning produces steps like:**
1. Analyze current app/landing page (analyze)
2. Research competitor growth strategies (web_search)
3. Design 3 landing page variants (generate_variants) ← **NEW**
4. Generate SEO meta tags (content_generation)
5. Create email campaign templates (content_generation)
6. Generate social media copy pack (content_generation)

### 5.2 Variant Generation

**New action: `generate_variants`**

Claude generates 2-4 variants of a landing page or component, each as a separate preview:

```
previews/{userId}/{variantId_a}/index.html  → Variant A (headline focused)
previews/{userId}/{variantId_b}/index.html  → Variant B (social proof focused)
previews/{userId}/{variantId_c}/index.html  → Variant C (urgency focused)
```

Each variant gets its own preview URL. Frontend displays them in a comparison view (new chat message type: `variants`).

### 5.3 Growth Outputs

| Output | Format | Storage |
|--------|--------|---------|
| Landing page variants | HTML files | R2 previews |
| SEO meta tags | JSON/HTML snippets | Artifact |
| Email templates | HTML files | R2 + Artifact |
| Social media copy | Markdown text | Artifact |
| Growth experiment plan | Markdown document | Artifact |
| Analytics snippet | JavaScript code | Artifact |

### 5.4 v2 Growth Features (Not in v1)

- Automated A/B testing with traffic splitting
- PostHog/Plausible analytics integration
- Automated email sending via Resend
- Social media posting via X/LinkedIn APIs
- Conversion tracking and reporting

## 6. Operate Engine — Detailed Spec

### 6.1 Goal Type: "Operate"

When user selects "Operate":

**Planning produces steps like:**
1. Audit deployed app for issues (analyze)
2. Generate operational runbook (generate_runbook) ← **NEW**
3. Create monitoring checklist (content_generation)
4. Identify performance optimizations (analyze)
5. Generate maintenance schedule (content_generation)
6. Create incident response plan (content_generation)

### 6.2 Runbook Generation

**New action: `generate_runbook`**

Claude generates structured operational documentation:

```markdown
# Operational Runbook: Restaurant Booking App

## Health Checks
- [ ] Frontend loads at preview URL
- [ ] API endpoints respond (GET /api/bookings returns 200)
- [ ] Database queries execute under 100ms

## Common Issues
### Issue: App returns 500 error
1. Check Worker logs in Cloudflare dashboard
2. Verify D1 database is accessible
3. Check for schema migration issues

## Maintenance Tasks
- Weekly: Review error logs
- Monthly: Update dependencies in generated code
- Quarterly: Regenerate with latest Claude model for improvements

## Scaling
- Current: Cloudflare Workers (automatic scaling)
- If traffic exceeds free tier: Upgrade Cloudflare plan
```

### 6.3 v2 Operate Features (Not in v1)

- Automated health check pings
- Error log aggregation from Workers
- Automated rollback on failure
- Scheduled maintenance tasks
- Uptime monitoring with alerts

## 7. Implementation Phases

### Phase 1: Preview Serving (1-2 days)
- Create preview-serving Worker
- Deploy with R2 bucket binding
- Wire custom domain for previews
- Test with existing single-file previews

### Phase 2: Multi-File Build Engine (2-3 days)
- Enhance `build_frontend` to generate multi-file apps
- Increase token budget to 12K
- Update file upload loop for multiple files
- Update preview DB record with file manifest
- Test: "Build a todo app" produces index.html + styles.css + app.js

### Phase 3: Iterative Refinement (1-2 days)
- Wire goal comments → file update path
- Claude receives current files + instruction
- Generate only changed files
- Upload changes to R2
- Broadcast preview_updated event
- Test: "Make the header blue" modifies only styles.css

### Phase 4: FE/BE Parity (2-3 days)
- Implement `build_backend` action
- Implement `validate_parity` action
- Update planning prompts to include both FE and BE steps
- Store Worker script in R2 alongside frontend
- Test: "Build a booking app with API" produces frontend + Worker

### Phase 5: Growth Engine (1-2 days)
- Implement `generate_variants` action
- Add `variants` chat message type to frontend
- Comparison view for multiple previews
- Growth-specific planning prompts
- Test: "Grow my landing page" produces 3 variants

### Phase 6: Operate Engine (1 day)
- Implement `generate_runbook` action
- Operate-specific planning prompts
- Runbook artifact display in chat
- Test: "Operate my booking app" produces runbook

### Phase 7: Polish & Deploy (1-2 days)
- Deploy new frontend UI to Cloudflare Pages
- Deploy backend changes to Workers
- End-to-end testing all three engines
- Error handling and edge cases
- Mobile responsiveness verification

**Total estimated scope: 10-15 working days**

## 8. Database Changes

### New Tables

None required. Existing tables support all v1 features:
- `tasks` — stores goal with type (build/grow/operate)
- `previews` — stores preview URLs with file manifests
- `artifacts` — stores generated files metadata
- `task_steps` — tracks execution steps
- `task_cost_events` — tracks token usage

### Schema Updates

```sql
-- Add file_contents column to previews for quick retrieval
ALTER TABLE previews ADD COLUMN file_contents TEXT;
-- JSON: {"index.html": "content...", "styles.css": "content..."}

-- Add variant_group column for growth engine
ALTER TABLE previews ADD COLUMN variant_group TEXT;
-- Groups related variants: "variant_group_abc123"
```

## 9. API Changes

### Modified Endpoints

| Endpoint | Change |
|----------|--------|
| `POST /api/tasks` | No change — goal_type already supports 'build', 'grow', 'operate' |
| `POST /api/tasks/{id}/comments` | Wire to trigger file update (not full replan) for active builds |
| `GET /api/tasks/{id}/stream` | Add `preview_updated` and `variants_ready` event types |

### New Endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /preview/{previewId}/*` | Serve preview files from R2 (separate Worker) |
| `GET /api/tasks/{id}/files` | List files in a build's preview |
| `GET /api/tasks/{id}/files/{path}` | Get specific file content |

## 10. Frontend Changes

### New Chat Message Types

| Type | Purpose | Display |
|------|---------|---------|
| `variants` | Growth engine variant comparison | Side-by-side preview thumbnails with labels |
| `files` | Show generated file tree | Collapsible file tree with syntax highlighting |

### Code View

The TopBar already has a Preview/Code toggle. "Code" mode should:
- Fetch file list from `GET /api/tasks/{id}/files`
- Display file tree in left panel
- Show file contents with syntax highlighting in right panel (replacing iframe)
- Allow basic editing (v2: save edits back)

### Preview Auto-Refresh

When `preview_updated` SSE event received:
- Add cache-busting query param to iframe src
- Show brief "Updating..." shimmer overlay
- Iframe reloads with updated files

## 11. Success Criteria

### v1.0 Launch Requirements

1. User types "Build a restaurant booking app" → sees live app in 3 minutes
2. User types "Make the header red" → preview updates in 30 seconds
3. Built apps have 3+ files (HTML, CSS, JS minimum)
4. Growth mode generates 3 landing page variants with comparison view
5. Operate mode generates operational runbook
6. Preview URLs are shareable and load independently
7. Mobile UI stacks chat above preview
8. Clerk auth works for sign in/up/out
9. Build passes, deploys cleanly to Cloudflare
10. SSE streaming shows real-time build progress

### Metrics (Post-Launch)

- Time to first preview: < 3 minutes
- Iterative update time: < 45 seconds
- Build success rate: > 80%
- Token cost per build: < $0.50

## 12. Risks and Mitigations

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|------------|
| Claude generates broken HTML/JS | Medium | High | Quality gating with retry (already exists). Add browser-side error detection. |
| Token costs exceed budget | Medium | Medium | Track costs per build, set per-user daily limits |
| Preview serving latency | Low | Medium | R2 edge caching, proper Cache-Control headers |
| Large apps exceed token window | Medium | High | Split generation across multiple Claude calls per file |
| User expects real npm/build step | High | Medium | Clear messaging: "AI-generated apps, no build step needed" |

## 13. Out of Scope for v1

- Real code execution sandboxes (E2B, Docker, VMs)
- npm/yarn package installation
- TypeScript compilation
- GitHub integration (push/pull)
- Custom domain per preview
- Automated A/B testing
- Email sending (Resend)
- Social media posting
- Production deployment (beyond preview)
- Collaborative editing
- Version control for generated files
- Payment processing (Stripe)

## 14. Dependencies

| Dependency | Status | Owner |
|------------|--------|-------|
| Cloudflare Workers account | Active | Spencer |
| Cloudflare R2 bucket | Active | Spencer |
| Cloudflare D1 database | Active | Spencer |
| Anthropic API key | Set | Spencer |
| Custom domain for previews | Needed | Spencer |
| Clerk auth keys | Active | Spencer |
