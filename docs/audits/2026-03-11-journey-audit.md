# AgentBox User Journey Audit — 2026-03-11

## Executive Summary

1. **The core Build journey works end-to-end** — intake → classification → consultative discovery → proposal review → payment → build → preview → post-build upsells. This is the strongest path in the product.
2. **Grow and Operate modes are fully wired but nearly invisible** — the TopBar buttons exist but are tiny, unlabeled to non-technical users, and only appear inside the builder view. A first-time user selecting "Grow Users" from HomeView will see a standard build chat with no indication that anything different is happening until (if) experiments eventually appear.
3. **Post-build is the biggest revenue leak** — after build completion, the user sees add-on cards but all three add-ons (custom domain $19, save data $29, payments $49) show "Available soon" when clicked. Stripe checkout sessions are attempted but likely fail without configured price IDs, and the fallback message says "complete a paid build to unlock" which is confusing since they just did.
4. **Mode confusion is SEVERE** — the goal type buttons ("Build App", "Pitch Deck", "Grow Users", "Stay Live") exist on HomeView but there is zero onboarding, no tooltip content on hover (only `title` attributes), and no visual hierarchy indicating that "Build App" is the primary action while the others are secondary capabilities.
5. **Iterative update flow is broken in practice** — after a build completes, typing a follow-up message sends it as a `createGoalComment` with `note` intent, with an immediate "Got it — updating your app..." acknowledgment, but the actual update mechanism depends on the TaskOrchestrator's comment processing at the next checkpoint, which may never fire for completed projects.

---

## Journey Maps

### Journey 1 — Build a Web App (goalType=build)

**Entry:** HomeView → headline "What problem does your business need to solve?" → ChatInput with `showGoalTypes` enabled.

**Step-by-step:**

1. **User types request** in the centered textarea. Ghost text suggestions appear (Tab to accept). Starter prompt chips ("Track client projects", "Automate follow-ups", "Team dashboard") appear below when input is empty.

2. **Goal type selection** — four buttons at bottom of input: `Build App | Pitch Deck | Grow Users | Stay Live`. "Build App" is default-selected (filled). User hits Send.

3. **Auth gate** — if not signed in, a green-bordered auth gate appears: "Sign in to get started" with a Clerk modal sign-in button. If signed in, `createGoal(message, undefined, 'build')` fires.

4. **Redirect to BuilderView** — `setSelectedProject(newProject.id)` triggers the split-pane layout. SSE connection opens via `useStreamToChat`. ChatPane shows on the left, PreviewPane ("Your app will appear here") on the right.

5. **Intake / Classification** — TaskOrchestrator runs `classifyRequest()` which sends the user's description to Claude to determine appType, complexity, ambiguityScore, estimatedTokens, etc. Based on ambiguityScore, it enters consultative discovery (2-3 rounds of questions).

6. **Consultative discovery** — SSE fires `onOutput` events with Claude's discovery questions as assistant messages. User responds via ChatInput (inline mode). Messages route through `sendIntakeAction` during the planning phase. IntakeChips may appear for quick responses.

7. **Proposal review** — SSE fires `onIntakePrdReview` with a `UserFacingProposal`. IntakePrdReview component renders: product name, "The Idea", "Who It's For", "What It Does" checklist, workflow before/after, core features, data sources, "Not Included" list, "How We'll Build It" steps, integrations, success criteria, risks, MVP scope, assumptions, next steps. Price shown as `$XX.XX` with token breakdown (`~60,000 tokens × $0.0012/token`). Plus "$23/mo hosting after deploy".

8. **Payment** — When proposal appears, `createPaymentIntent` fires to get a Stripe client secret. User clicks "Approve & Build" (no checkbox required in consultative flow, unlike legacy flow). Payment intent is submitted. If Stripe not configured, approval proceeds without payment.

9. **Build execution** — SSE fires `onPlan` (creates progress checklist), then `onStep` events (updates step status). User sees a real-time build progress checklist in the chat. `onStepProgress` events show decomposition/batch progress for large builds.

10. **Preview appears** — SSE fires `onPreview` with `previewUrl`. PreviewPane loads the iframe. URL bar shows the hostname. Version badge `v1` appears in TopBar with rollback button.

11. **Build completion** — SSE fires `onComplete`. PostBuildCallout appears: "Build complete — Your app is live. Here's how to make it real." Shows three add-on upsell cards (custom domain, save data, payments) plus navigation buttons: "Open your app", "Get users — run growth experiments", "Set up monitoring and runbooks", "Copy app link".

**Confusion points:**
- During intake, the user doesn't know how many questions will be asked or what phase they're in
- The price appears suddenly at proposal review with no prior indication that payment would be required
- After "Approve & Build", there's no clear "building started" confirmation until the first step event arrives (could be seconds)
- The progress checklist shows step descriptions that are technical ("build_frontend", "validate_parity") not user-friendly

### Journey 2 — Iterative Update

**Entry:** User has completed build, types "add dark mode" in ChatInput.

**Step-by-step:**

1. **Message routing** — `BuilderView.handleSend` checks `project.status`. Since status is 'completed', it does NOT route through `sendIntakeAction`. Instead:
   - Adds immediate ack message: "Got it — updating your app..."
   - Calls `createGoalComment(selectedProjectId, message, 'note')`

2. **Backend processing** — The comment is stored in `task_comments` table. However, the TaskOrchestrator for a completed project is NOT actively processing. The comment will only be applied if:
   - A checkpoint is active (not for completed projects)
   - The orchestrator is manually restarted
   - A new build cycle is triggered

3. **SSE events** — Since the project is completed, `useStreamToChat` SKIPS SSE connection entirely: `if (projectStatus === 'completed' || projectStatus === 'failed') return;`

**CRITICAL GAP:** The user sees "Got it — updating your app..." but nothing actually happens. No preview update, no SSE events, no error. The user is left waiting indefinitely. This is the most broken journey in the product.

### Journey 3 — Grow Mode (goalType=grow)

**Entry:** HomeView → user selects "Grow Users" button → types request → Send.

**Step-by-step:**

1. `createGoal(message, undefined, 'grow')` fires. User enters BuilderView.

2. **TaskOrchestrator classification** — `classifyRequest()` detects `buildType: 'growth_lab'` or the goalType routes to growth-specific planner steps.

3. **Growth execution** — Planner generates steps with `growth_experiment` and `analyze` actions. SSE fires:
   - `onFunnelDiagnosisReady` → sets `activeModule='growth_lab'`, shows funnel analysis message
   - `onExperimentPlanReady` → stores experiments in Zustand, shows "Generated X growth experiments" message
   - `onGrowthLabComplete` → stores final experiments + funnel data

4. **GrowthWorkspace appears** — TopBar auto-switches to growth_lab module. Shows:
   - Page views sparkline (14 days) with total views and top referrers (from Plausible analytics)
   - Funnel visualization with drop-off percentages
   - ICE-ranked experiments: title, hypothesis, metric, target/baseline, ICE score, status
   - Action buttons: "Mark as Running" / "Mark done" / "Copy brief"

5. **Persistence** — Status changes call `updateExperimentStatus` API (wired to `/api/growth/:taskId/experiments/:experimentId`).

**Confusion points:**
- If no experiments are generated (failure or edge case), the empty state says "Select 'Get Users' mode" — but the user already did that
- The experiments are AI-generated hypotheses, not real A/B tests — the user may not understand they need to manually execute them
- Analytics sparkline requires Plausible to be configured; without it, the workspace shows only experiments with no context
- There is no way to ADD a custom experiment — only view AI-generated ones

### Journey 4 — Operate Mode (goalType=operate)

**Entry:** HomeView → user selects "Stay Live" → types request → Send.

**Step-by-step:**

1. `createGoal(message, undefined, 'operate')` fires.

2. **TaskOrchestrator** generates steps with `generate_runbook` and ops-related actions. SSE fires:
   - `onRunbookReady` → sets `activeModule='deploy_operate'`
   - `onOperateComplete` → stores runbook data (markdown, checklist, playbooks, SLOs)
   - `onDeployPlanReady` → deployment checklist message
   - `onOpsChecksReady` → playbooks + SLOs message

3. **OperateWorkspace appears** — Tabbed interface with 6 tabs: Status, Errors, Fixes, Runbook, Checklist, Playbooks. Features:
   - SLOs display (metric + target)
   - Health checks (status code + latency, 5-minute polling)
   - Error log (real-time from API)
   - Auto-fix history
   - Deployment checklist with checkable items (persisted to localStorage)
   - Incident playbooks (collapsible)
   - Runbook markdown (rendered with ReactMarkdown)
   - "Regenerate Runbook" button (calls backend API)
   - "Download Runbook" button (markdown file)
   - "Redeploy" button

**Confusion points:**
- "Stay Live" label is unclear — user doesn't know this generates operational documentation
- Health checks show "No checks recorded yet — runs every 5 min" but there's no actual health check cron running unless APP_RUNTIME DO is configured
- The Redeploy button calls `triggerRedeploy` but there's no confirmation dialog — one click and it fires
- Errors/Fixes tabs are useful but only populated if the app has actual traffic and the error monitoring pipeline is running
- If the user hasn't built an app first, the Operate workspace shows the empty state but the user has no way to connect it to an existing deployment

### Journey 5 — Plan Mode (goalType=plan_only)

**Entry:** User clicks "Plan First" toggle button in ChatInput toolbar → types request → Send.

**Step-by-step:**

1. `handleSend` sends with `goalType='plan_only'`. The toggle overrides the selected goal type.

2. **TaskOrchestrator** runs planning but stops before execution. SSE fires `onPlanReview` with a plan object containing steps.

3. **Plan review card** appears in chat: "Plan preview" header with "No changes made yet" indicator. Shows numbered step list. "Approve and Build" green button.

4. **User approves** — calls `approvePlanApi(projectId)` which tells the DO to transition from plan_review to building. The plan review card shows "Build started" green indicator. Build proceeds normally from Journey 1 step 9.

**Confusion points:**
- "Plan First" toggle is subtle — easy to miss at 10px monospaced text
- If user ignores the plan review card and types another message, the project is stuck in plan_review state with no way to proceed from the chat
- The plan steps show technical action names ("build_frontend", "validate_parity") not user-friendly descriptions
- There's no way to EDIT the plan — only approve or ignore. No revise option like the proposal review has.

### Journey 6 — Admin

**Routes:** `/api/admin/stats`, `/api/admin/users`, `/api/admin/apps`, `/api/admin/errors`

**AdminDashboard.tsx** — 4 tabs:
1. **Overview:** Total Apps, Published, Total Users, Active (7d) stat cards
2. **Users:** Table with User ID (truncated), app count, last active date
3. **Apps:** Table with ID, status chip, goal type, preview link, updated date, Retry button for failed/cancelled
4. **Errors:** Error cards with message, task ID, timestamp, stack trace (truncated to 400 chars)

**Capabilities:**
- Can see all user builds
- Can see all errors with stack traces
- Can retry failed builds (POST `/api/admin/apps/:id/retry`)
- Auto-refreshes every 60 seconds

**Missing:**
- Cannot trigger re-builds for completed projects (only failed/cancelled)
- Cannot view task details or orchestrator state
- Cannot impersonate users
- Cannot view financial data (revenue, payment status)
- No search/filter functionality
- No way to view or manage individual build artifacts

---

## Mode Confusion Catalogue

### Build App
- **Current label:** "Build App"
- **Current description (title attr):** "Turn your idea into a working web app"
- **What it actually does:** Full intake → discovery → proposal → payment → multi-file build → preview → deploy
- **What a non-technical user thinks:** "Make me an app" — reasonable match
- **Gap rating:** MINOR
- **Proposed:** "Build App — Describe your problem, get a working web app"

### Pitch Deck
- **Current label:** "Pitch Deck"
- **Current description:** "Generate an investor-ready presentation"
- **What it actually does:** Routes to deck pipeline → outline → research → slide drafts → design lint → PDF export
- **What a non-technical user thinks:** "Make me a pitch deck" — reasonable match
- **Gap rating:** MINOR
- **Proposed:** "Pitch Deck — Create a polished investor presentation"

### Grow Users
- **Current label:** "Grow Users"
- **Current description:** "Growth experiments, ad creative, and funnel analysis"
- **What it actually does:** AI generates ICE-ranked growth experiment hypotheses + funnel diagnosis
- **What a non-technical user thinks:** "This will get me more users" — WRONG. It generates a list of experiment ideas. The user still has to execute them manually.
- **Gap rating:** SEVERE
- **Proposed:** "Growth Plan — AI-generated marketing experiments ranked by impact" + subtext: "You'll get a prioritized list of growth experiments to try. AgentBox doesn't run them for you yet."

### Stay Live
- **Current label:** "Stay Live"
- **Current description:** "Runbooks, monitoring, and incident playbooks"
- **What it actually does:** Generates operational documentation (runbooks, SLOs, checklists, playbooks)
- **What a non-technical user thinks:** "Keep my app running / uptime guarantee" — WRONG. It generates documents about how to keep it running, not actually monitoring it (unless APP_RUNTIME DO and health checks are configured).
- **Gap rating:** CATASTROPHIC
- **Proposed:** "Ops Handbook — Generate monitoring guides, runbooks, and deployment checklists" + subtext: "Documentation for running your app in production. Health monitoring requires separate setup."

### Plan First
- **Current label:** "Plan First"
- **Current description (title attr):** "Review the build plan before anything starts"
- **What it actually does:** Runs the planner, shows steps, waits for approval before building
- **What a non-technical user thinks:** "Let me see what it's going to do first" — reasonable match
- **Gap rating:** MODERATE (good concept, poor discoverability)
- **Proposed:** "Preview Plan — See exactly what will be built before you pay"

---

## Post-Build Experience Map

### R2 Storage
- Preview files stored at `previews/{userId}/{previewId}/` in the WORKSPACES R2 bucket
- Files: `index.html`, `styles.css`, `app.js`, plus any additional pages
- Checkpoint files during multi-batch builds: `tasks/{taskId}/checkpoint_{batchIndex}/{path}`

### D1 Records
- `tasks` row: status, goal_type, preview_url, hosting_active, hosting_stripe_sub_id, published_at
- `previews` row: id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, file_manifest
- `task_comments`: user messages during/after build
- `growth_experiments`: AI-generated experiments (if Grow mode)
- `operate_runbooks`: generated runbooks (if Operate mode)

### Preview URL
- Format: `https://preview.box.j--a.net/{previewId}/`
- Lives indefinitely (R2 objects don't expire by default)
- No expiration mechanism exists

### Source Code Download
- **Yes** — Export button in TopBar downloads via `exportProjectZip(taskId)` → `/api/tasks/:id/export/zip`
- ShareModal also has "Download Source Files" for build projects, "Download export.json" for others

### Share
- TopBar Share button copies the preview URL to clipboard
- ShareModal (via PostBuildCallout) creates share links with options: require email, watermark, allow download, expiration (never/7d/30d)

### Publish
- TopBar "Publish" button calls `publishProject(taskId)` → sets `published_at` in D1
- After publish: shows "Published" pill with copy URL + open in new tab buttons
- "Published" means: the `published_at` timestamp is set. The preview URL IS the live URL. There's no separate production deployment.

### Add-ons Available
1. **Custom domain** — $19 (Stripe checkout attempted, falls back to "Available soon")
2. **Save your data** — $29 (same fallback)
3. **Accept payments** — $49 (same fallback)
4. **Track visitors** — $9/mo (only shown if `showAnalyticsCard` prop is true, which is never passed)

### "What do I do next?"
The PostBuildCallout provides four clear next actions: open app, run growth experiments, set up monitoring, copy link. This is good. **However**, the three paid add-ons all show "Available soon" which deflates the momentum and makes the platform feel unfinished.

---

## Admin Capability Inventory

| Capability | Status | Notes |
|---|---|---|
| View all builds | YES | Apps tab with status, type, preview link |
| View all users | YES | Users tab with app count, last active |
| View all errors | YES | Errors tab with message, stack, timestamp |
| Retry failed builds | YES | Retry button on failed/cancelled apps |
| View task details | NO | No drill-down into orchestrator state |
| View financial data | NO | No revenue, payment, or subscription data |
| Trigger re-build for completed | NO | Only failed/cancelled have retry |
| Search/filter | NO | No search on any tab |
| Impersonate user | NO | |
| Manage artifacts | NO | No way to view/delete R2 objects |
| View orchestrator logs | NO | No real-time task execution logs |
| Manage feature flags | NO | Flags are env vars only |

---

## Full Gap Inventory

### GAP-001
**Location:** BuilderView → iterative update flow
**What happens today:** User types follow-up after build completes → sees "Got it — updating your app..." → nothing happens. SSE is not connected for completed projects. Comment is stored but never processed.
**What the user needs:** Typing a follow-up should trigger a new build cycle that modifies the existing app.
**Severity:** P0 (blocking)
**Fix type:** Logic change — re-open SSE for completed projects on new message, or trigger a new orchestrator action
**Estimated effort:** L

### GAP-002
**Location:** PostBuildCallout → add-on cards
**What happens today:** All three add-ons show "Available soon — complete a paid build to unlock add-ons" when clicked, because `createAddonCheckout` fails without configured Stripe price IDs.
**What the user needs:** Either working Stripe checkout, or removal of add-on cards that can't be purchased.
**Severity:** P1 (significantly degrading — kills post-build revenue)
**Fix type:** Logic change — configure Stripe price IDs, or hide cards when prices aren't configured
**Estimated effort:** S (if hiding) / M (if wiring Stripe)

### GAP-003
**Location:** ChatInput → goal type selector
**What happens today:** "Grow Users" and "Stay Live" labels are misleading (see Mode Confusion Catalogue). Non-technical users will expect the platform to actually get them users or monitor their app.
**What the user needs:** Honest labels that set correct expectations about what each mode delivers.
**Severity:** P1 (significantly degrading — trust erosion)
**Fix type:** Copy change
**Estimated effort:** XS

### GAP-004
**Location:** ChatInput → Plan First toggle
**What happens today:** Plan review card has "Approve and Build" but no "Revise" option. User can only approve or ignore.
**What the user needs:** A "Request changes" button like IntakePrdReview has, allowing the user to refine the plan before committing.
**Severity:** P2 (polish)
**Fix type:** UX change — add revise button + sendIntakeAction('phase_revise')
**Estimated effort:** S

### GAP-005
**Location:** TopBar → "Plan" link (billing)
**What happens today:** The TopBar shows a "Plan" link next to the UserButton that goes to `/billing`. The word "Plan" is ambiguous — could mean "build plan", "pricing plan", or "plan mode".
**What the user needs:** "Billing" label instead of "Plan".
**Severity:** P2 (polish)
**Fix type:** Copy change
**Estimated effort:** XS

### GAP-006
**Location:** GrowthWorkspace → empty state
**What happens today:** Shows "Select 'Get Users' mode and describe your growth goal" — but the user may have already done that and the experiments just haven't been generated yet.
**What the user needs:** Context-aware empty state: "Generating experiments..." during build, "No experiments yet — describe a growth goal from the home screen" if accessed directly.
**Severity:** P2 (polish)
**Fix type:** UX change — check project status to determine which empty state to show
**Estimated effort:** XS

### GAP-007
**Location:** OperateWorkspace → health checks
**What happens today:** "No checks recorded yet — runs every 5 min" but health checks only run if APP_RUNTIME Durable Object is configured and active.
**What the user needs:** Honest messaging: "Health monitoring not configured" or working health checks.
**Severity:** P2 (polish — misleading but not blocking)
**Fix type:** Copy change / Logic change
**Estimated effort:** S

### GAP-008
**Location:** HomeView → comparison table
**What happens today:** Shows "Ongoing maintenance: Included" for AgentBox. This is misleading — there is no automated maintenance.
**What the user needs:** Accurate comparison. "Iterate via chat" or "Self-service updates" would be more honest.
**Severity:** P1 (significantly degrading — trust/legal risk)
**Fix type:** Copy change
**Estimated effort:** XS

### GAP-009
**Location:** TopBar → workspace buttons
**What happens today:** 8 buttons in the center toolbar (Preview, Code, Image, Agents, Controls, Growth, Deck, Monitor). All are 10px uppercase monospaced text. No visual hierarchy, no grouping.
**What the user needs:** Grouping (Build tools vs. Post-build tools), reduced count, or progressive disclosure.
**Severity:** P2 (polish — overwhelming but functional)
**Fix type:** UX change
**Estimated effort:** M

### GAP-010
**Location:** Build progress messages
**What happens today:** Step descriptions show technical action names like "build_frontend", "validate_parity", "generate_variants".
**What the user needs:** Human-readable descriptions: "Building your app's frontend", "Checking everything works together".
**Severity:** P2 (polish)
**Fix type:** Copy change — map action names to user-friendly strings
**Estimated effort:** XS

### GAP-011
**Location:** ProjectCard → type badge
**What happens today:** Shows raw goalType ("build", "grow", "operate") as the type badge.
**What the user needs:** User-friendly labels ("Web App", "Growth Plan", "Ops Handbook").
**Severity:** P2 (polish)
**Fix type:** Copy change
**Estimated effort:** XS

### GAP-012
**Location:** HomeView → no pricing visible before engagement
**What happens today:** User doesn't know the cost until after intake questions are answered and the proposal is presented. The comparison table says "$24–$180 per build" but that's vague.
**What the user needs:** Clearer upfront pricing signal, even if it's a range. "Builds typically cost $24–$180 based on complexity" near the input.
**Severity:** P2 (polish — but affects conversion)
**Fix type:** Copy change
**Estimated effort:** XS

### GAP-013
**Location:** IntakePrdReview → legacy flow
**What happens today:** Legacy PrdReview (used for pitch deck) requires an "I agree to pay" checkbox before Approve. The consultative flow does not. Inconsistent.
**What the user needs:** Consistent payment confirmation pattern across all flows.
**Severity:** P2 (polish)
**Fix type:** UX change
**Estimated effort:** S

### GAP-014
**Location:** HomeView → no onboarding
**What happens today:** New user lands on HomeView. There's a headline, input, starter prompts, and comparison table. No guided onboarding, no explainer of what the four modes do, no first-time user experience.
**What the user needs:** Brief onboarding tooltip or first-visit modal explaining: "AgentBox builds working web apps from your description. Just tell us the problem."
**Severity:** P2 (polish — but critical for conversion)
**Fix type:** New feature
**Estimated effort:** S

### GAP-015
**Location:** OperateWorkspace → Redeploy button
**What happens today:** One click triggers redeploy with no confirmation dialog.
**What the user needs:** "Are you sure?" confirmation before triggering redeploy.
**Severity:** P2 (polish — but risky action)
**Fix type:** UX change
**Estimated effort:** XS

---

## Prioritized Fix List

### P0 — Blocking
| ID | Fix | Effort |
|---|---|---|
| GAP-001 | Fix iterative update flow — re-trigger orchestrator for completed projects | L |

### P1 — Significantly Degrading
| ID | Fix | Effort |
|---|---|---|
| GAP-002 | Fix or hide non-functional add-on checkout buttons | S |
| GAP-003 | Rename "Grow Users" → "Growth Plan", "Stay Live" → "Ops Handbook" with accurate descriptions | XS |
| GAP-008 | Fix comparison table "Ongoing maintenance: Included" to honest copy | XS |

### P2 — Polish
| ID | Fix | Effort |
|---|---|---|
| GAP-005 | Rename TopBar "Plan" link to "Billing" | XS |
| GAP-010 | Map technical step names to user-friendly descriptions | XS |
| GAP-011 | Map goalType to user-friendly labels on ProjectCard | XS |
| GAP-012 | Add pricing signal near HomeView input | XS |
| GAP-006 | Context-aware GrowthWorkspace empty state | XS |
| GAP-015 | Add confirmation dialog to Redeploy button | XS |
| GAP-004 | Add "Request changes" to Plan review card | S |
| GAP-007 | Fix health check messaging when not configured | S |
| GAP-013 | Consistent payment confirmation across flows | S |
| GAP-014 | First-time user onboarding | S |
| GAP-009 | Group/reduce TopBar workspace buttons | M |
