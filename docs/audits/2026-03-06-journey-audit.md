# AgentBox UX Journey Audit
**Date:** 2026-03-06
**Auditor:** AI Senior UX Auditor
**Scope:** All six user-reachable journeys, mode confusion, post-build experience, admin capability

---

## Executive Summary

1. **CATASTROPHIC mode confusion.** Build / Grow / Operate buttons have no labels, no descriptions, no icons, and no tooltips. A non-technical solo founder has no idea what "Grow" or "Operate" mean. This is the single highest-priority fix in the product.

2. **Plan Mode is a footgun.** The Plan toggle creates a brand-new project (plan_only goalType) rather than staging a plan for the current project. Approving a plan creates yet another new project. The user ends up with ghost projects and no clear recovery path.

3. **Post-build experience is nearly empty.** After a build completes, the UI says "Your build is complete." with no suggested next action, no prominent call-to-action, and no onboarding into Grow or Operate modes.

4. **GrowthWorkspace and OperateWorkspace are invisible until SSE fires.** There is no manual way for the user to navigate to these workspaces on an existing project without triggering a new Grow/Operate goal. The workspaces are not discoverable post-build.

5. **Admin is read-only.** The admin dashboard can view user builds and errors but cannot trigger re-builds, impersonate users, fix broken tasks, or delete stale projects. It has zero action capability.

---

## Phase 1: Entry Points

### HomeView

**What the user sees:**
- Headline: *"What problem does your business need to solve?"*
- Subheadline: *"Tell AgentBox the problem. It builds the tool, deploys it, and keeps it running — without contractors or code."*
- ChatInput with Build / Grow / Operate segmented buttons + a "Plan" toggle
- Three starter prompt chips: "Track client projects", "Automate follow-ups", "Team dashboard"
- Comparison table: AgentBox vs Upwork (shown only to users with no projects)
- Recent projects grid (logged-in users)
- Vertical edge text: *"Build / Grow / Operate"*

**What the user does NOT see:**
- Any explanation of what Build, Grow, or Operate do
- Any explanation of the Plan toggle
- Any explanation of what "AgentBox" actually produces (apps? docs? reports?)
- Any onboarding flow or guided first-run experience

**GoalType routing:**
```
HomeView.handleCreate(message, goalType)
  → createGoal(message, undefined, goalType || 'build')   [api.ts]
  → POST /api/tasks  { instruction: message, goal_type: goalType }
  → TaskOrchestrator.execute()
    → intake flow (classifyRequest → consultation questions → proposal)
    → plan(goalType)
    → if goalType === 'plan_only': emit plan_review, stop
    → else: build_approval_required, then runExecutionCycle()
```

---

## Phase 2: Journey Maps

### Journey 1 — Build a Web App (goalType=build)

**Step 1: User types "build me an invoice management app" and hits Send**
- ChatInput detects goalType='build' (default)
- `handleCreate` fires, `createGoal` called
- New project created in store, user sees it in BuilderView immediately
- SSE opens via `useStreamToChat`

**Step 2: Intake Phase — what the user sees**
- Chat shows their message on the right
- SSE fires `status` events → project.status = 'planning'
- The orchestrator runs `classifyRequest()` and `generateConsultationQuestions()`
- Round 1: 2-3 discovery questions about the problem/workflow appear as intake chips in ChatPane
- `IntakeChips` component renders quick-response buttons above the chat input
- User can click a chip or type a free-form answer
- Round 2: 2-3 more questions about data/tools/constraints
- User can get confused here: no progress indicator, no "you're being asked N questions" context, no visible step count

**Where users get stuck:**
- Chips auto-fire `onSend` without explanation of why questions are being asked
- No indication of how many rounds of questions remain
- User may type a long answer when a quick chip would suffice — no preference shown
- If intake times out or errors, there's no recovery message

**Step 3: Intake PRD Review / Proposal**
- `intake_prd_review` SSE event fires with a proposal
- `IntakePrdReview` component renders a detailed card: productName, theIdea, whatItDoes[], notIncluded[], howWeWillBuildIt[], pricing
- User can Approve or Revise with feedback
- If price > 0 and Stripe is configured, a payment flow loads inline
- **If Stripe is NOT configured (common in dev):** payment intent silently fails, user can still approve free. No error shown. This is actually fine but not documented.

**Step 4: Build Approval Checkpoint**
- After intake approve, `plan()` runs → `build_approval_required` SSE fires
- A `build_approval` card appears: "Plan ready with N steps. Approve to start building, or revise."
- Shows: N steps planned, "Start Building" button
- **Does NOT show:** what the steps actually are — user must trust a black box
- User clicks "Start Building"

**Step 5: Build Execution**
- `progress` card appears with a checklist of steps (pending → running → completed)
- Typing indicator (3 dots) shows in ChatPane while streaming
- Project status updates: planning → building → deploying → completed
- No ETA, no estimated time, no percentage bar beyond the step checklist
- TopBar shows version badge: `v1`

**Step 6: Preview Appears**
- `preview` SSE fires → `previewUrl` set in store → iframe loads in PreviewPane
- `version` message in chat: "Preview ready" with "Open" link
- Rollback button appears in TopBar (only if buildVersion > 1)
- "Your build is complete." message appears with "↓ Download your plan" link

**What the user can do next:**
- Preview / Code toggle in TopBar
- Share button → CollaborationModal (collaboration/sharing invite, NOT the ShareModal which is for decks/growth)
- Publish button → `POST /api/tasks/:id/publish` → marks as published, button flips to "Published" pill
- Image button → ImageGenerator workspace
- Agents button → SpecialistAgentsPanel (6 one-click agents: Researcher, Copywriter, etc.)
- Panel button → ControlPanel (Users, Domain, Redeploy/Rollback tabs)
- Custom Domain settings at bottom of PreviewPane

**What is NOT discoverable:**
- GrowthWorkspace — no button to navigate there after a build
- OperateWorkspace — no button to navigate there after a build
- Export for agency delivery — buried in ShareModal which is not linked from TopBar for 'build' goalType
- No "What do I do next?" guidance whatsoever

---

### Journey 2 — Iterative Update

**Step 1: User has an existing app, types "add a dark mode toggle"**
- ChatPane's ChatInput has no goalType selector
- `handleSend` checks project.status
  - If status is 'planning' or 'queued' → `sendIntakeAction` (intake endpoint)
  - Otherwise → `createGoalComment(projectId, message, 'note')`
- For a completed project → comment is stored, SSE picks it up → may trigger auto-fix or re-execution

**What the user sees:**
- Their message on the right side of chat
- The assistant may or may not respond immediately (depends on orchestrator state)
- If a new build cycle starts: progress card with steps
- When done: `preview_updated` SSE fires → `version` card shows "v2" with explanation
- Rollback button appears (v > 1)

**What the user does NOT see:**
- No confirmation that the change request was received
- No "processing your request..." indicator while waiting
- No list of files being changed
- No diff of what changed
- If the change breaks something, the only signal is a failed status and an error message in chat

**Potential failures:**
- If `createGoalComment` fails silently (catch block swallows error), user's message appears to send but nothing happens
- No way to cancel an in-progress update
- If rollback fails, the error is "handled via SSE broadcast" — may or may not surface to user

---

### Journey 3 — Grow Mode (goalType=grow)

**Step 1: User selects "Grow" button, submits "help me get more users"**
- `createGoal(message, ..., 'grow')` called
- Orchestrator runs intake flow (same as build — problem discovery questions)
- `plan()` with goalType='grow' generates steps including: `growth_experiment`, `generate_variants`, `generate_landing_page`

**Step 2: Execution**
- `onFunnelDiagnosisReady` → `setActiveModule('growth_lab')` → GrowthWorkspace appears
- `onExperimentPlanReady` → `setGrowthData({ experiments, ... })` → GrowthWorkspace fills with ICE-ranked experiments
- `onGrowthLabComplete` → GrowthWorkspace gets full data (funnel stages, biggestDropOff)
- Chat messages: "Funnel analysis complete. Biggest drop-off: X", "Generated N growth experiments"

**What the user sees in GrowthWorkspace:**
- Page views sparkline (if analytics data exists — likely empty on a new project)
- Funnel visualization with drop-off bars
- ICE-ranked experiments as clickable cards: title, hypothesis, metric, target vs baseline, status chip
- **No action buttons** — experiments are read-only cards. No "run this experiment", no "create landing page"

**Critical gaps:**
- GrowthWorkspace empty state message: "Growth data will appear once your app is live" — but Grow mode is SUPPOSED to be independent of having a live app. Confusing.
- No download/export of experiments
- Experiments show status like "run_this_week" but no action to act on that status
- The `generate_landing_page` action creates content but there's no dedicated UI to see/preview it
- No explicit "what do I do next?" after seeing the experiments

**What the user needs:** A clear deliverable — "Here are 3 experiments to run this week, here's your new landing page preview, here's your marketing copy." None of this is surfaced clearly.

---

### Journey 4 — Operate Mode (goalType=operate)

**Step 1: User selects "Operate", submits "set up monitoring for my app"**
- `createGoal(message, ..., 'operate')` called
- Orchestrator runs intake, then plan with `generate_runbook`, `analyze`, `human_task`

**Step 2: Execution**
- `onRunbookReady` → `setActiveModule('deploy_operate')` → OperateWorkspace appears
- `onOperateComplete` → `setOperateData({ runbookId, runbookMd, checklist, playbooks, slos })` → OperateWorkspace populates
- Chat: "Operations runbook generated — N SLOs, N playbooks"

**What the user sees in OperateWorkspace:**
- Status tab: SLO table, health checks (live data from `getHealthChecks`)
- Errors tab: real-time API errors with badge count
- Fixes tab: auto-fix history
- Runbook tab: raw markdown rendered in a `<pre>` tag — **not formatted, hard to read**
- Checklist tab: pre-deploy/deploy/post-deploy items — **checkboxes are purely visual, state is never saved**
- Playbooks tab: incident scenarios in `<details>` accordions

**Critical gaps:**
- Runbook rendered as raw `<pre>` text — should be proper markdown rendering
- Checklist items have checkboxes that do nothing (no persistence, no completion state)
- No download/export of the runbook (only available via agency export JSON)
- No "share runbook" button
- Health checks: "Operational tools will appear once your app is deployed" — but user may not have a deployed app to operate

**Is the runbook actionable?**
Partially. SLOs and playbooks are readable. Checklist items have commands but no copy button. Runbook is a markdown wall of text. Better than nothing but not polished.

---

### Journey 5 — Plan Mode (goalType=plan_only)

**Step 1: User enables "Plan" toggle, types a request, hits Send**

**Critical bug: Plan mode creates a new project, not a mode on the current one.**

In `HomeView.handleCreate`:
- `goalType` passed to `createGoal` is `'plan_only'` when Plan toggle is on
- This creates a new project just like any other goal
- User is navigated to `BuilderView` for this new project

In `BuilderView.handleSend`:
```typescript
if (goalType === 'plan_only') {
  await createGoal(message, 'Plan: ' + message.slice(0, 60), 'plan_only');
  return;  // ← creates ANOTHER separate project, then returns
}
```

So a user with an existing project who hits Plan + Send gets: a new plan_only project created, disconnected from their current project.

**Step 2: Plan review card appears**
- SSE fires `plan_review` → `ChatMessage` renders the `plan_review` type
- Shows: steps list (index + description), "Approve and Build" button
- **Inconsistent design:** rounded corners (`rounded-xl`), `bg-[#111]` background — does NOT match the app's design system (no rounded corners elsewhere, different background convention)
- `reviewMsg` text: "Here's your plan. Review and approve to start building."

**Step 3: User clicks "Approve and Build"**
```typescript
await createGoal(message.content, message.content.slice(0, 60), 'build');
```
- Creates yet ANOTHER new project with goalType='build'
- Original plan_only project stays as "completed" forever
- User now has: original project + plan_only ghost + new build project

**Step 4: What if user ignores the card?**
- They can type in ChatInput — goes to `createGoalComment` for the plan_only project
- Plan_only project is marked 'completed' — comments don't trigger anything
- User is effectively stuck

---

### Journey 6 — Admin

**Access route:** `/admin` (need to verify this route exists in Next.js app)

**API endpoints available:**
- `GET /api/admin/stats` → totalApps, publishedApps, totalUsers, activeLastWeek
- `GET /api/admin/users` → list of { user_id, app_count, last_active }
- `GET /api/admin/apps` → list of { id, user_id, status, goal_type, created_at, preview_url }
- `GET /api/admin/errors` → list of { task_id, message, stack, created_at }

**What admin can see:**
- Platform metrics (4 KPIs)
- All users (truncated user_id, app count, last active)
- All apps (truncated ID, status, type, preview URL link, updated timestamp)
- Recent errors (last 50, with stack traces)

**What admin CANNOT do:**
- Trigger a re-build for any app
- Fix or retry a failed task
- View a user's chat history
- Impersonate a user to debug their experience
- Delete stale/broken projects
- See what GoalType generated each error
- Filter apps by status or goal_type
- See build execution logs

**Auth:** Admin access gated by `ADMIN_USER_IDS` env var (comma-separated Clerk user IDs). Falls back to `ADMIN_USER_ID` (deprecated). Auth headers sent via `x-user-id` + `Bearer token`.

**Navigation:** Admin page requires knowing the `/admin` URL directly. No link from TopBar or anywhere in the main UI for admin users.

---

## Phase 3: Mode Confusion Deep Audit

### Current State

The ChatInput renders this in HomeView:
```typescript
const GOAL_TYPES = [
  { key: 'build', label: 'Build' },
  { key: 'grow', label: 'Grow' },
  { key: 'operate', label: 'Operate' },
];
```

Styled as a segmented button group. No icons. No tooltips. No descriptions. No hover states that reveal meaning.

The Plan toggle is a separate button next to the mode selector. No tooltip. No description. Turns green when active.

The vertical edge text "Build / Grow / Operate" on the right side of the HomeView is decorative only — clicking it does nothing.

### What Each Mode ACTUALLY Does

| Mode | Backend routing | Actions generated | Output |
|------|----------------|-------------------|--------|
| **Build** | goalType='build' → intake → plan() with FE/BE parity rules | build_backend, build_frontend, validate_parity | Live web app preview in iframe |
| **Grow** | goalType='grow' → intake → plan() with grow rules | growth_experiment, generate_variants, generate_landing_page | ICE-ranked experiment cards in GrowthWorkspace |
| **Operate** | goalType='operate' → intake → plan() with operate rules | generate_runbook, analyze, human_task | Runbook + SLOs + playbooks in OperateWorkspace |
| **Plan** toggle | goalType='plan_only' → plan() only, stops | (none — just planning) | plan_review card with step list, "Approve and Build" |

### What Non-Technical Users Think Each Mode Does

- **Build** → "Build something" (closest to correct, but "what?" is unclear)
- **Grow** → "Make something grow? A plant? My business? SEO?" — **no idea**
- **Operate** → "Operate... a machine? What does this mean in software?" — **completely opaque**
- **Plan** → "Plan before building? Or plan separately? Is this a new project?" — **confusing**

### Gap Rating

| Mode | Confusion Level |
|------|----------------|
| Build | MODERATE — users understand something is being built, but don't know it outputs a live web app |
| Grow | CATASTROPHIC — completely opaque label with no context |
| Operate | CATASTROPHIC — technical jargon with zero consumer-facing context |
| Plan | SEVERE — behavior doesn't match mental model (creates new projects) |

### Proposed Labels

```
❌ "Build"   → ✅ "Create App"    — Turn your idea into a working web app
❌ "Grow"    → ✅ "Get Users"     — Landing pages, A/B tests, and marketing copy
❌ "Operate" → ✅ "Run It"        — Monitoring, runbooks, and maintenance automation
❌ "Plan"    → ✅ "See Plan First" — Review what I'll build before anything starts
```

Additional fix needed: the Plan toggle should NOT create a new project. It should attach a plan_review checkpoint to the user's current request, and "Approve" should execute that exact request in the same project.

---

## Phase 4: Post-Build Experience Map

### What happens after a build completes

**R2 storage:**
- Files written under key prefix: `tasks/{taskId}/preview/` (inferred from build_frontend handler)
- Multi-file: `index.html`, `styles.css`, `app.js`, additional pages
- Backend config: `tasks/{taskId}/_runtime.json`

**D1 records:**
- `tasks` table: status='completed', preview_url set, published_at if published
- `build_versions` table: version number tracked
- `task_comments` table: user messages stored

**Preview URL:**
- Format: `https://{preview-worker-domain}/preview/{taskId}/` (served from Cloudflare R2 via preview worker)
- Lives as long as the R2 objects exist (no TTL enforced in UI)

**Can the user download source code?**
- No direct "download source" button in the UI
- Agency export via `exportProject(taskId)` downloads a JSON file (`export-{id}.json`) — not actual HTML/CSS/JS source
- The export JSON is machine-readable but not human-friendly for self-hosting

**Can the user share the app?**
- Share button → CollaborationModal (team invite/collaboration feature, NOT a public share link)
- ShareModal (in `ShareModal.tsx`) handles `createShareLink` — but this component is only used for `pitch_deck | prd | growth | operate` modules, not for the main app
- Result: **there is no "create public share link for my web app" flow** — only team collaboration

**Can the user publish?**
- Yes: Publish button → `POST /api/tasks/:id/publish` → `publishedAt` set → button flips to "Published"
- Published URL = same as preview URL (no custom domain by default)
- Published means: the preview URL is treated as permanent/live
- Custom domain: available via `CustomDomainSettings` component at bottom of PreviewPane — DNS instructions shown

**Agency export:**
- Available via ShareModal (for `growth`/`operate`/`pitch_deck`/`prd` modules)
- For the main web app: no visible export path (ShareModal is not opened for default preview module)

**What the admin sees about this build:**
- App appears in `/api/admin/apps` with status, preview URL, goal_type
- Errors logged to `/api/admin/errors`
- No build logs, no step-by-step execution trace

**What add-ons could exist right now:**
- Custom domain setup (exists but buried)
- Hosting subscription (implied by preview worker serving forever)
- Agent subscriptions: STRIPE_PRICE_AGENT_LITE/STANDARD/POWER env vars exist, AgentPricingModal component exists
- Collaboration/team invites (exists)
- Email notifications (exists via EmailSettings)
- Growth experiments suite (exists as GrowthWorkspace)
- Operations runbook (exists as OperateWorkspace)
- White-label export (implied by agency delivery)

**"What do I do next?" question:**
The user's natural question after seeing their app is: *"How do I share this? How do I get real users? Is this production-ready?"* None of these are answered. The completion message is: "Your build is complete." with a "Download your plan" PDF link that is extremely low-visibility (no icon, no button styling, just a text link).

---

## Phase 5: Gap Inventory

```
GAP-001
Location: HomeView / ChatInput — Build/Grow/Operate buttons
What happens today: Three unlabeled segmented buttons with single-word labels (Build, Grow, Operate) — no descriptions, no icons, no tooltips
What the user needs: Each mode clearly explained with a one-line description of what they'll get
Severity: P0 (blocking — users don't know what they're choosing)
Fix type: Copy change + UX change (add descriptions or tooltip popovers)
Estimated effort: S
```

```
GAP-002
Location: ChatInput — Plan toggle
What happens today: "Plan" toggle creates a brand-new separate project with goalType='plan_only' — disconnected from any current project
What the user needs: Plan mode should stage a plan for the current request without creating a ghost project; "Approve" should execute in the same context
Severity: P0 (blocking — creates orphaned projects, confusing behavior)
Fix type: Logic change (plan_only should be a checkpoint mode, not a new goalType-as-project)
Estimated effort: L
```

```
GAP-003
Location: BuilderView — post-build completion state
What happens today: "Your build is complete." message with a low-visibility "Download your plan" PDF link; no suggested next actions
What the user needs: A clear post-build onboarding panel with 3 CTAs: "Share your app", "Get more users (Grow)", "Set up monitoring (Operate)"
Severity: P0 (blocking — users have no idea what to do after a build)
Fix type: UX change + New feature (post-build callout card)
Estimated effort: M
```

```
GAP-004
Location: BuilderView — GrowthWorkspace / OperateWorkspace navigation
What happens today: GrowthWorkspace and OperateWorkspace are only activated when SSE events fire (onFunnelDiagnosisReady, onRunbookReady). No manual navigation exists after a build.
What the user needs: TopBar or ControlPanel buttons to switch to Grow/Operate workspaces for the current project
Severity: P0 (blocking — these workspaces are invisible after a build completes)
Fix type: UX change (add Grow/Operate nav buttons to TopBar or workspace switcher)
Estimated effort: S
```

```
GAP-005
Location: ChatMessage — plan_review card
What happens today: plan_review card uses rounded corners and bg-[#111] — inconsistent with the rest of the design system (no rounded corners elsewhere; other cards use border-2 border-[var(--border)])
What the user needs: Consistent design that matches the app's swiss/brutalist aesthetic
Severity: P1 (significantly degrading — signals something unfinished)
Fix type: Copy change (style fix)
Estimated effort: XS
```

```
GAP-006
Location: ChatMessage — build_approval card
What happens today: "Plan ready with N steps. Approve to start building." Shows step count only, no step preview
What the user needs: A brief preview of the planned steps (like the plan_review card shows) so the user can meaningfully review before approving
Severity: P1 (significantly degrading — user is approving a black box)
Fix type: UX change (show top 3-5 steps in the build_approval card)
Estimated effort: S
```

```
GAP-007
Location: HomeView / ShareModal — no public share link for web app builds
What happens today: Share button in TopBar opens CollaborationModal (team invites). ShareModal handles share links only for pitch_deck/prd/growth/operate modules.
What the user needs: A "Copy share link" button that generates a public link to their live web app
Severity: P1 (significantly degrading — "Share" button doesn't share the app)
Fix type: UX change + Logic change (extend share link creation to 'build' goalType, surface in TopBar)
Estimated effort: M
```

```
GAP-008
Location: GrowthWorkspace — experiment action items
What happens today: ICE-ranked experiments displayed as read-only cards. Status is shown but no actions exist.
What the user needs: "Mark as running", "Log result", "Generate copy for this experiment" buttons; clear path from experiment card to action
Severity: P1 (significantly degrading — Growth mode has no actionable output)
Fix type: UX change + New feature
Estimated effort: M
```

```
GAP-009
Location: OperateWorkspace — runbook rendering
What happens today: Runbook markdown displayed as raw text in a <pre> tag
What the user needs: Proper markdown rendering with headers, code blocks, lists; and a "Download Runbook" button
Severity: P1 (significantly degrading — unreadable wall of text)
Fix type: UX change (add markdown renderer; add download button)
Estimated effort: S
```

```
GAP-010
Location: OperateWorkspace — checklist state
What happens today: Checklist items show checkbox squares that are purely visual. No state is saved when checked.
What the user needs: Checkboxes that persist state (at minimum locally via localStorage)
Severity: P1 (significantly degrading — checklist is a lie)
Fix type: Logic change (add checkbox state persistence)
Estimated effort: S
```

```
GAP-011
Location: BuilderView — iterative update
What happens today: When user types in chat on a completed project, the message goes to `createGoalComment`. No confirmation that the request was received, no "working on it..." signal.
What the user needs: An immediate "Got it, updating your app..." acknowledgment message in chat
Severity: P1 (significantly degrading — feels like the message disappeared)
Fix type: UX change (add optimistic assistant response)
Estimated effort: XS
```

```
GAP-012
Location: Admin dashboard
What happens today: Admin can view stats, users, apps, and errors. No actions available.
What the user needs: Ability to trigger a re-build for a failed app; view user chat history; see execution logs per task
Severity: P1 (significantly degrading — admin is purely observational)
Fix type: New feature (add action buttons to admin apps/errors tables)
Estimated effort: L
```

```
GAP-013
Location: HomeView — GrowthWorkspace empty state copy
What happens today: Empty state says "Growth data will appear once your app is live"
What the user needs: "Generating your growth experiments..." or a specific description of what Grow mode produces
Severity: P1 (significantly degrading — tells user to wait for something that may already be done)
Fix type: Copy change
Estimated effort: XS
```

```
GAP-014
Location: TopBar — admin navigation
What happens today: No link to /admin anywhere in the UI
What the user needs: Admin users should see an "Admin" link in TopBar (next to Templates/Team)
Severity: P1 (significantly degrading — admin must know the URL)
Fix type: UX change (conditionally render admin link for ADMIN_USER_IDS users)
Estimated effort: S
```

```
GAP-015
Location: HomeView — starter prompts are all 'build' focused
What happens today: Three starter prompts all route to build mode. No starter prompts for Grow or Operate.
What the user needs: Starter prompts per mode, or mode-appropriate default prompts
Severity: P2 (polish)
Fix type: Copy change
Estimated effort: XS
```

```
GAP-016
Location: ShareModal — agency export format
What happens today: Export downloads `export-{id}.json` — machine-readable JSON of app config
What the user needs: A zip file containing the actual HTML/CSS/JS source files that can be self-hosted
Severity: P2 (polish — JSON is confusing for non-technical users)
Fix type: Logic change (backend: generate zip from R2 files; frontend: change download link)
Estimated effort: M
```

```
GAP-017
Location: TopBar — Settings cog
What happens today: Settings cog opens email notification settings only
What the user needs: Settings that are clearly labeled as "Email Notifications" — not generic "Settings"
Severity: P2 (polish — misleading label)
Fix type: Copy change (rename aria-label and tooltip to "Email Notifications")
Estimated effort: XS
```

```
GAP-018
Location: BuilderView — Grow/Operate workspace navigation
What happens today: No way to access GrowthWorkspace or OperateWorkspace from TopBar after a build
What the user needs: TopBar toggles for "Grow" and "Operate" workspaces (similar to Image, Agents, Panel buttons)
Severity: P1 (significantly degrading — core platform workspaces are undiscoverable post-build)
Fix type: UX change (add Grow/Operate toggles to TopBar center navigation)
Estimated effort: S
```

```
GAP-019
Location: ChatPane — intake phase UX
What happens today: Intake questions appear with no framing or progress indication
What the user needs: A header like "A few questions before we start — 2 of 4" to set expectations
Severity: P2 (polish)
Fix type: UX change
Estimated effort: S
```

```
GAP-020
Location: PreviewPane — empty state
What happens today: Empty state shows "Your app will appear here" with a browser icon
What the user needs: While building is in progress, show a skeleton/animation suggesting something is coming. After build completes, if preview didn't load, explain why and offer retry.
Severity: P2 (polish)
Fix type: UX change
Estimated effort: S
```

---

## Phase 6: Prioritized Fix List

### P0 — Blocking (must fix before any growth)

| # | Gap | Fix | Effort |
|---|-----|-----|--------|
| 1 | Mode labels have zero explanation (GAP-001) | Add one-line descriptions under Build/Grow/Operate; rename to "Create App / Get Users / Run It" | S |
| 2 | Plan mode creates orphaned projects (GAP-002) | Plan toggle should be a pre-build review step, not a new goalType-as-project | L |
| 3 | No "what do I do next?" after build (GAP-003) | Post-build callout card with 3 CTAs: Share, Grow, Operate | M |
| 4 | GrowthWorkspace/OperateWorkspace invisible post-build (GAP-004, GAP-018) | Add Grow/Operate buttons to TopBar center navigation | S |

### P1 — Significantly Degrading

| # | Gap | Fix | Effort |
|---|-----|-----|--------|
| 5 | plan_review card design inconsistency (GAP-005) | Match design system: border-2, no rounded corners, bg-[var(--bg-secondary)] | XS |
| 6 | build_approval shows no step preview (GAP-006) | Show top 3-5 steps in approval card | S |
| 7 | Share button doesn't share the web app (GAP-007) | Extend createShareLink to 'build' goalType; add "Copy link" to TopBar | M |
| 8 | Growth experiments are read-only (GAP-008) | Add "Mark running" + "Log result" actions to experiment cards | M |
| 9 | Runbook is raw text (GAP-009) | Add markdown renderer + "Download Runbook" button | S |
| 10 | Checklist state not persisted (GAP-010) | Add localStorage-backed checkbox state | S |
| 11 | Iterative update has no acknowledgment (GAP-011) | Add optimistic "Got it, updating your app..." message | XS |
| 12 | Admin is read-only (GAP-012) | Add "Retry build" and "View logs" actions in admin | L |
| 13 | GrowthWorkspace empty state copy is wrong (GAP-013) | Fix copy to reflect what Grow mode produces | XS |
| 14 | Admin has no navigation link (GAP-014) | Conditionally show "Admin" link in TopBar for admin users | S |

### P2 — Polish

| # | Gap | Fix | Effort |
|---|-----|-----|--------|
| 15 | Starter prompts are all build-focused (GAP-015) | Add grow/operate starter prompts | XS |
| 16 | Agency export is JSON not a zip (GAP-016) | Export as zip with HTML/CSS/JS files | M |
| 17 | Settings cog is mislabeled (GAP-017) | Rename to "Email Notifications" | XS |
| 18 | Intake questions have no progress indicator (GAP-019) | Add "Question 2 of 4" header | S |
| 19 | PreviewPane empty state while building (GAP-020) | Add building animation/skeleton | S |

---

## Appendix: SSE Event → UI Change Map

| SSE Event | UI Change |
|-----------|-----------|
| `status` | project.status updated; assistant message added if data.message |
| `plan` | progress card added with step list; totalSteps set |
| `build_approval_required` | build_approval card added; checkpointState='awaiting_input' |
| `plan_review` | plan_review card added (plan_only mode) |
| `step` | progress card steps updated (pending → running → completed) |
| `preview` | previewUrl set; iframe loads; version card added |
| `preview_updated` | previewUrl cache-busted; buildVersion incremented; version card added |
| `version_rollback` | buildVersion set; previewUrl updated; version card added |
| `complete` | all steps marked complete; "Your build is complete." message |
| `error` | project.status='failed'; error message added |
| `human_task` | approval card added; task queued in humanTasks |
| `checkpoint` | project.checkpointState updated |
| `intake_prd_review` | intake_prd_review card added (proposal or PRD) |
| `build_approval_required` | build_approval card added |
| `phase_checkpoint` | phase_checkpoint card added |
| `funnel_diagnosis_ready` | activeModule='growth_lab'; assistant message |
| `experiment_plan_ready` | growthData set; activeModule='growth_lab'; version card |
| `growth_lab_complete` | growthData updated |
| `runbook_ready` | activeModule='deploy_operate'; version card |
| `operate_complete` | operateData set; activeModule='deploy_operate'; version card |
| `theme_selected` | CSS theme applied to document root |
| `variants_ready` | variants message added with 3 clickable cards |
| `secrets_missing` | error message: "Missing API keys: X. Add them in settings." |
