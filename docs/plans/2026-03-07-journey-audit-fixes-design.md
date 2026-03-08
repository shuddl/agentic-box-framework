# Journey Audit Fixes — Design Document

**Goal:** Fix every unfixed or partially-fixed gap from the 2026-03-07 journey audit (GAP-001, 003, 004, 005, 006) so the platform experience matches the vision. GAP-002 is already done. GAP-007 (presentations) is being handled separately.

**Architecture:** All fixes are frontend-only except GAP-004 which needs a small backend endpoint. Each gap is independent and can be committed separately.

---

## GAP-001: Mode labels are ambiguous

**Problem:** The home screen buttons say "Get Users" and "Run It" — both are vague. Users don't know what these modes actually produce.

**What each mode actually does:**

### Grow (buildType: growth_lab)
- **Capability:** Asks 4 intake questions (product description, ICP, current channels, goals), then generates a full growth experiment plan.
- **Output:** Funnel diagnosis (stages + biggest drop-off), ICE-scored experiment list (categorized: run this week / ready / backlog), and ad creative kits for the top 3 experiments.
- **Workspace:** `GrowthWorkspace` — shows funnel visualization, experiment cards with ICE scores, analytics dashboard (page views, unique visitors, avg session), experiment status tracking.
- **Use case:** Solo founder has a working app but zero users. They select Grow, describe their product and ICP, and get a prioritized experiment plan with ad copy ready to paste into Facebook/Google ads. "I built a booking tool for dog groomers — how do I get my first 50 users?"
- **Who it's for:** Anyone with a live app who needs a structured acquisition plan. Non-technical founders who don't know where to start with marketing.
- **Monetization:** Currently free (priceCents: 0). Future: gate behind Pro tier or charge per growth plan. The real revenue comes from the apps they build after validating experiments.

### Operate (buildType: deploy_operate)
- **Capability:** Asks 4 intake questions (app description, tech stack, environments, team size), then generates a complete operational package.
- **Output:** Markdown runbook (uploaded to R2), deployment checklist, incident playbooks (scenario + detect + mitigate), SLOs with alert routes.
- **Workspace:** `OperateWorkspace` — 6-tab dashboard: Status (health checks, uptime %), Errors (live error feed), Fixes (auto-fix history), Runbook (rendered markdown, downloadable), Checklist (interactive, persists to localStorage), Playbooks (incident response cards). Plus a Redeploy button.
- **Use case:** Founder deployed their app and needs to keep it running. They select Operate, describe what they built and what stack it runs on, and get a runbook they can follow for deployments, rollbacks, and incident response. "My booking app is live on Cloudflare. How do I keep it from going down?"
- **Who it's for:** Anyone with a deployed app who needs operational discipline without hiring DevOps. Non-technical founders managing production for the first time.
- **Monetization:** Currently free (priceCents: 0). Future: gate health monitoring and auto-fix behind Pro tier. The runbook generation itself stays free as a hook.

### How they differ

| | Grow | Operate |
|---|---|---|
| **Phase** | Post-build: get users | Post-deploy: keep running |
| **Input** | Product + ICP + channels | App + stack + environments |
| **Output** | Experiment plan + ad creative | Runbook + checklist + playbooks + SLOs |
| **Workspace** | Funnel + experiments + analytics | Health + errors + fixes + runbook |
| **When to use** | "I have an app, need users" | "I have users, need uptime" |

### Fix

Change `ChatInput.tsx` GOAL_TYPES:

```typescript
{ key: 'build', label: 'Build App', description: 'Turn your idea into a working web app' },
{ key: 'grow', label: 'Grow Users', description: 'Growth experiments, ad creative, and funnel analysis' },
{ key: 'operate', label: 'Stay Live', description: 'Runbooks, monitoring, and incident playbooks' },
```

"Grow Users" is clear — it's about user acquisition. "Stay Live" is clear — it's about keeping your app running. Both are outcome-oriented and match what the mode actually produces.

---

## GAP-003: Show changed files after iterative update

**Problem:** When a user sends a follow-up message like "add dark mode", the app updates but only shows "Updated 3 file(s)" without listing which files changed. Users can't see what the agent did.

**Fix:**

1. Add `changedFiles?: string[]` to the `ChatMessage` interface in `frontend/src/types.ts`.
2. In `useStreamToChat.ts`, pass `changedFiles: data.changedFiles` when creating the version message on line 300.
3. In `ChatMessage.tsx`, render the file list below the version stamp when `changedFiles` exists — small monospace list showing each filename.

Files: `frontend/src/types.ts`, `frontend/src/hooks/useStreamToChat.ts`, `frontend/src/components/builder/ChatMessage.tsx`

---

## GAP-004: Plan approval creates a new project

**Problem:** When a user enables "See Plan First", approves the plan, the system creates a brand new project and removes the old one. The user expects the same project to continue.

**Fix:**

Backend: Add `POST /api/tasks/:id/approve-plan` in `backend/src/index.ts`. This endpoint updates the existing task's `goal_type` from `plan_only` to `build` in D1, then kicks off the Durable Object orchestrator to start building.

Frontend: In `ChatMessage.tsx`, replace the `handleApprovePlan` function. Instead of calling `createGoal()` + `addProject()` + `removeProject()`, call the new `approvePlan(projectId)` API, then update the existing project's status in the store.

Frontend API: Add `approvePlan(taskId: string)` function to `frontend/src/lib/api.ts`.

Files: `backend/src/index.ts`, `frontend/src/lib/api.ts`, `frontend/src/components/builder/ChatMessage.tsx`

---

## GAP-005: Workspace labels are terse

**Problem:** TopBar workspace toggles say "Panel", "Grow", "Operate" — too brief to convey meaning.

**Fix:** Update labels in `TopBar.tsx`:

- "Panel" → "Controls" (clearer than "Panel" for the app control dashboard)
- "Grow" → "Growth" (matches "GrowthWorkspace" and is more descriptive)
- "Operate" → "Monitor" (clearer action verb — what you actually do in that workspace)

Also update the title tooltips to match GAP-001's new terminology:
- Growth: "Grow Users — Growth experiments and funnel analysis"
- Monitor: "Stay Live — Monitoring, runbooks, and incident playbooks"

Files: `frontend/src/components/builder/TopBar.tsx`

---

## GAP-006: Download source files is buried and unreachable

**Problem:** The "Download Source Files" feature is inside ShareModal under "Agency Delivery", but the Share button in TopBar copies the URL to clipboard — it doesn't even open the ShareModal. The download feature is completely unreachable.

**Fix:** Add a dedicated "Export" button to the TopBar, next to the Share button. On click, call `exportProjectZip(taskId)` directly and trigger a browser download. No modal needed.

```tsx
<button onClick={handleExport} disabled={exporting}>
  {exporting ? 'Exporting...' : 'Export'}
</button>
```

Files: `frontend/src/components/builder/TopBar.tsx`

---

## Priority Order

1. GAP-001 (mode labels) — XS effort, P0 impact, unblocks user understanding
2. GAP-005 (workspace labels) — XS effort, P2 but can ship together with GAP-001
3. GAP-003 (changed files) — S effort, P1 impact, builds trust
4. GAP-006 (export button) — S effort, P2 but high user value
5. GAP-004 (plan continuity) — M effort, P2, needs backend + frontend

---

*Assumptions:*
- The `data.changedFiles` array in the `preview_updated` SSE event already contains file paths (confirmed in `useStreamToChat.ts:300`).
- The `exportProjectZip` function from `api.ts` works correctly and returns `{ downloadUrl }`.
- The plan approval endpoint can reuse the existing DO start mechanism since the task row already has all the context from the plan phase.
