# AgentBox Journey Audit - 2026-03-07

## 1. Executive Summary

This audit systematically reviewed every major user journey in AgentBox. The core build-preview-iterate loop is functional and powerful. However, significant user confusion exists around the different modes (Build/Grow/Operate), the post-build experience lacks clear next steps, and several gaps in the UI prevent users from discovering the full power of the platform.

*   **P0: Critical Mode Confusion:** The "Build", "Grow", and "Operate" labels are abstract and do not clearly communicate their function to non-technical users. This is the single largest source of potential user confusion and must be addressed.
*   **P1: Ambiguous Post-Build Experience:** After a successful build, the user is not clearly guided on what to do next. Key actions like publishing, sharing, and iterating are present but not highlighted, leaving the user at a "now what?" dead end.
*   **P1: Hidden Iteration Power:** The UI doesn't clearly show what files are being changed during an iterative update. Exposing this would dramatically increase user trust and understanding of the agent's work.
*   **P2: Incomplete Feature Discovery:** Powerful features like the Agent Panel and Control Panel are hidden behind generic icons in the `BuilderView` and are not easily discoverable.

## 2. Journey Maps

### Journey 1: Build a Web App (goalType=build)

1.  **Entry:** User visits `HomeView`, sees the main prompt "What problem does your business need to solve?".
2.  **Action:** User types a request (e.g., "build a CRM") into `ChatInput` and clicks "Send".
3.  **Intake:** The system creates a new project and navigates to `BuilderView`. The `TaskOrchestrator` backend starts the intake process. It asks clarifying questions via `intake_prd_review` events, rendered as an `IntakePrdReview` card in the chat. The user can approve or revise the proposal.
4.  **Build:** Upon approval, the backend sends `plan` and `step` events. The UI displays a `BuildProgress` checklist.
5.  **Preview:** An `iframe` in `PreviewPane` shows the live app. A `version` chat message appears with a link.
6.  **Post-Build:** The user is left in `BuilderView` with the completed app preview. The "Share" and "Publish" buttons are visible in the `TopBar`. Iteration is possible via the chat input.

*   **Confusion Point:** It's not immediately obvious what to do after the build is complete.

### Journey 2: Iterative Update

1.  **Entry:** User is in `BuilderView` with a completed app.
2.  **Action:** User types a change request (e.g., "add dark mode") into `ChatInput`.
3.  **Execution:** The request is sent as a comment. The backend replans and executes the changes.
4.  **Feedback:** The UI shows an acknowledgment "Got it — updating your app...". The preview reloads upon `preview_updated` event.
5.  **Rollback:** The user can click the "Undo" button in the `TopBar` to roll back to the previous version.

*   **Gap:** The user cannot see which files were changed. The `preview_updated` event contains this info, but the UI doesn't display it.

### Journey 3: Grow Mode (goalType=grow)

1.  **Entry:** User selects "Get Users" (`grow`) in `ChatInput` on the home screen.
2.  **Execution:** The backend generates a plan focused on growth (experiments, analytics).
3.  **Workspace:** `BuilderView` renders `GrowthWorkspace`.
4.  **Deliverable:** The user sees a list of ICE-ranked growth experiments.

*   **Confusion Point:** It is unclear what "Mark as Running" does. Does it automate the experiment, or is it just for the user's tracking? The next step is ambiguous.

### Journey 4: Operate Mode (goalType=operate)

1.  **Entry:** User selects "Run It" (`operate`) in `ChatInput`.
2.  **Execution:** The backend generates a runbook, SLOs, and checklists.
3.  **Workspace:** `BuilderView` renders `OperateWorkspace`.
4.  **Deliverable:** A comprehensive dashboard with tabs for status, errors, fixes, runbook, checklist, and playbooks. The runbook is downloadable. This journey is clear and provides high value.

### Journey 5: Plan Mode (goalType=plan_only)

1.  **Entry:** User toggles "See Plan First" in `ChatInput`.
2.  **Execution:** The backend generates a plan and stops.
3.  **UI:** A `plan_review` card appears in the chat.
4.  **Action:** The user can click "Approve and Build".
5.  **Result:** A *new* project is created with `goalType='build'` and the user is navigated to it.

*   **Confusion Point:** Creating a new project is unexpected. The user likely expects the current project to continue.

### Journey 6: Presentation / Pitch Deck (buildType=presentation)

1.  **Entry:** User describes a pitch deck or presentation need in `ChatInput`. The classifier routes it as `goalType='build'` + `buildType='presentation'`.
2.  **Outline:** The `outline-agent` generates a 10-12 slide outline with narrative arc. A `deck_outline_ready` SSE event fires and the UI switches to `DeckWorkspace`.
3.  **Research:** The `research-agent` finds citations for each slide's claims. `deck_research_ready` fires.
4.  **Composition:** The `slide-composer` generates full `SlideSpec` objects per slide. `deck_slide_draft` fires per slide.
5.  **Linting:** The `design-linter` checks readability, narrative coverage, citations, and investor scan score. `deck_design_lint` fires.
6.  **Export:** A `.pptx` file is generated via `pptxgenjs`. `pdf_ready` fires with a download URL.
7.  **Workspace:** `DeckWorkspace` renders a three-panel layout: slide list (`SlidePanel`), canvas (`SlideCanvas`), and agent actions (`AgentPanel`).

*   **Status:** Actively being worked on. Known issues include: slide accumulation bug in `onDeckSlideDraft` (only 1 slide renders live), AgentPanel actions not handled by backend, no standalone PPTX export endpoint, duplicated `DeckSlideSpec` type on frontend, non-functional `+ Add slide` button, no dedicated download button in workspace, and code not yet moved to `features/presentations/`.

### Journey 7: Admin

1.  **Entry:** Admin navigates to `/admin`.
2.  **UI:** `AdminDashboard.tsx` is rendered.
3.  **Capabilities:** Admins can view platform stats, a list of all users and apps, and recent errors. They can also retry failed builds. This journey is functional and provides good visibility.

## 3. Mode Confusion Catalogue

This is the highest-priority issue.

*   **❌ Current: "Create App"** (maps to `build`)
    *   **What it does:** Generates a web application from a description.
    *   **User Expectation:** This is fairly clear.
    *   **Gap:** MINOR.
    *   **✅ Proposed: "Create App — Turn your idea into a working web app in minutes"**

*   **❌ Current: "Get Users"** (maps to `grow`)
    *   **What it does:** Generates a list of growth experiments.
    *   **User Expectation:** Users likely expect it to *implement* growth features (e.g., build a landing page, set up an A/B test), not just suggest them.
    *   **Gap:** SEVERE.
    *   **✅ Proposed: "Get More Users — Generate landing pages, A/B tests, and marketing copy"**

*   **❌ Current: "Run It"** (maps to `operate`)
    *   **What it does:** Generates operational runbooks, SLOs, and monitoring dashboards.
    *   **User Expectation:** "Run It" is very ambiguous. Users might think it means "deploy" or "start".
    *   **Gap:** CATASTROPHIC.
    *   **✅ Proposed: "Run It Smoothly — Set up monitoring, runbooks, and maintenance plans"**

*   **❌ Current: "See Plan First" toggle** (maps to `plan_only`)
    *   **What it does:** Generates a plan and waits for approval before creating a *new* project to build.
    *   **User Expectation:** Users expect to review the plan and then have the *current* project proceed.
    *   **Gap:** MODERATE.
    *   **✅ Proposed: "See Plan First — Review what I'll build before anything starts"** (The behavior should also be changed to not create a new project).

## 4. Post-Build Experience Map

1.  **R2/D1 State:** After a build, the `TaskOrchestrator` writes the generated files to an R2 bucket. It updates the `tasks` table in D1 with the `completed` status and the preview URL.
2.  **Preview URL:** The preview URL is served from the R2 bucket via Cloudflare Pages. It seems to live indefinitely.
3.  **Download Source:** Yes, via the "Share" modal -> "Agency Delivery" -> "Download Source Files". This is not obvious.
4.  **Share App:** Yes, the "Share" button is in the top bar. It generates a shareable link.
5.  **Publish:** Yes, a "Publish" button appears in the top bar. It's not clear what the difference is between a "share link" and a "published" app.
6.  **Add-ons:** The concept of add-ons exists (`custom-domain`, `real-database`, `payments`), but there is no clear UI to purchase or enable them from the post-build screen.
7.  **Natural Next Question:** "Okay, it's built... now what do I do with it?" This is not answered. The UI should guide the user to share, publish, or iterate.

## 5. Admin Capability Inventory

*   **Routes:** `/api/admin/stats`, `/api/admin/users`, `/api/admin/apps`, `/api/admin/errors`.
*   **Dashboard:** `AdminDashboard.tsx` provides a comprehensive view of the platform.
*   **Visibility:** Admins have full visibility into user builds, errors, and task states.
*   **Actions:** Admins can retry failed or cancelled builds.

The admin journey is well-implemented.

## 6. Full Gap Inventory

**GAP-001**
*   **Location:** `ChatInput.tsx` (Home and Builder views)
*   **What happens today:** "Grow" and "Operate" labels are ambiguous.
*   **What the user needs:** Clear, outcome-oriented labels that describe what each mode *does*.
*   **Severity:** P0 (blocking understanding)
*   **Fix type:** Copy change
*   **Estimated effort:** XS

**GAP-002**
*   **Location:** `BuilderView.tsx` (Post-build)
*   **What happens today:** After a build completes, the user is shown the preview but with no clear next actions.
*   **What the user needs:** A "What's Next?" callout that guides them to Share, Publish, or Iterate.
*   **Severity:** P1 (significantly degrading)
*   **Fix type:** UX change / New component
*   **Estimated effort:** M

**GAP-003**
*   **Location:** `ChatMessage.tsx` / `ChatPane.tsx`
*   **What happens today:** During an iterative update, the user is not shown which files were changed.
*   **What the user needs:** The `version` chat message should list the files that were modified.
*   **Severity:** P1 (significantly degrading)
*   **Fix type:** UX change
*   **Estimated effort:** S

**GAP-004**
*   **Location:** `ChatMessage.tsx` (`plan_review` card)
*   **What happens today:** Approving a plan creates a new project, which is unexpected.
*   **What the user needs:** Approving a plan should continue the build within the *same* project.
*   **Severity:** P2 (polish)
*   **Fix type:** Logic change (backend)
*   **Estimated effort:** M

**GAP-005**
*   **Location:** `BuilderView.tsx`, `TopBar.tsx`
*   **What happens today:** Powerful workspaces like Agents, Control Panel, Growth, and Operate are hidden behind small, unlabeled icons in the top bar.
*   **What the user needs:** A more prominent and clear navigation element for workspaces, perhaps a labeled sidebar or a more descriptive tab bar.
*   **Severity:** P2 (polish)
*   **Fix type:** UX change
*   **Estimated effort:** M

**GAP-006**
*   **Location:** `ShareModal.tsx`
*   **What happens today:** The "Download Source Files" feature is buried inside the "Share" modal under "Agency Delivery".
*   **What the user needs:** A dedicated, discoverable "Export" or "Download Code" button in the `TopBar`.
*   **Severity:** P2 (polish)
*   **Fix type:** UX change
*   **Estimated effort:** S

**GAP-007**
*   **Location:** `useStreamToChat.ts`, `backend/src/presentations/`, `DeckWorkspace.tsx`, `AgentPanel.tsx`
*   **What happens today:** The presentation pipeline has a working backend but the frontend has multiple bugs: slide accumulation fails (only 1 slide renders), agent actions aren't handled server-side, no re-download endpoint, no download button in workspace, and types are duplicated instead of shared.
*   **What the user needs:** A fully functional deck workspace where all slides render live, agent actions produce real edits, and the finished `.pptx` can be downloaded at any time.
*   **Severity:** P1 (significantly degrading — feature exists but is broken end-to-end)
*   **Fix type:** Bug fixes + new endpoint + UX additions
*   **Estimated effort:** L

## 7. Prioritized Fix List

1.  **P0 - GAP-001:** Rename "Grow" and "Operate" modes to be more descriptive.
2.  **P1 - GAP-002:** Add a "What's Next?" component to the post-build experience.
3.  **P1 - GAP-003:** Display the list of changed files after an iterative update.
4.  **P2 - GAP-004:** Change the "Plan Mode" approval flow to not create a new project.
5.  **P2 - GAP-005:** Improve the discoverability of the different workspaces (Agents, Control Panel, etc.).
6.  **P2 - GAP-006:** Make the "Download Source Files" feature more prominent.
7.  **P1 - GAP-007:** Fix the presentation/pitch deck pipeline — slide accumulation bug, agent actions, export endpoint, download button, shared types.

---
*This audit was generated by an AI assistant following the `agentbox-journey-auditor` skill.*
