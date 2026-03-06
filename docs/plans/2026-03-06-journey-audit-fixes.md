# Journey Audit P0 + P1 Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix all P0 and P1 UX gaps identified in the 2026-03-06 journey audit, making AgentBox legible and actionable for non-technical solo founders.

**Architecture:** All changes are frontend-only except Task 7 (public share link) which needs a backend endpoint, and Task 9 (admin actions) which adds admin API routes. No database migrations required. Changes are isolated to existing component files plus two new small components.

**Tech Stack:** Next.js 14 (App Router), React, Zustand (store.ts), Tailwind CSS, Cloudflare Workers (backend), D1 (database), TypeScript. Design system: dark theme (#0a0a0a background, #22c55e accent), no rounded corners, border-2 border style, font-mono labels.

---

## Reading List (understand before touching code)

- [frontend/src/components/builder/ChatInput.tsx](frontend/src/components/builder/ChatInput.tsx) — mode selector + Plan toggle
- [frontend/src/components/home/HomeView.tsx](frontend/src/components/home/HomeView.tsx) — how handleCreate routes goalType
- [frontend/src/components/builder/ChatMessage.tsx](frontend/src/components/builder/ChatMessage.tsx) — plan_review and build_approval cards
- [frontend/src/components/builder/TopBar.tsx](frontend/src/components/builder/TopBar.tsx) — where to add Grow/Operate/Admin nav
- [frontend/src/components/builder/BuilderView.tsx](frontend/src/components/builder/BuilderView.tsx) — renderWorkspace(), handleSend plan_only logic
- [frontend/src/components/builder/workspaces/GrowthWorkspace.tsx](frontend/src/components/builder/workspaces/GrowthWorkspace.tsx) — experiment cards
- [frontend/src/components/builder/workspaces/OperateWorkspace.tsx](frontend/src/components/builder/workspaces/OperateWorkspace.tsx) — runbook + checklist
- [frontend/src/store.ts](frontend/src/store.ts) — state shape, actions
- [frontend/src/types.ts](frontend/src/types.ts) — GoalType, ChatMessageType, etc.
- [backend/src/orchestrator/TaskOrchestrator.ts](backend/src/orchestrator/TaskOrchestrator.ts) — plan_only logic (line 813), plan() prompt

---

## Task 1: Fix Mode Labels — Build/Grow/Operate Descriptions

**Addresses:** GAP-001 (P0)

**Files:**
- Modify: `frontend/src/components/builder/ChatInput.tsx:21-25`

The `GOAL_TYPES` array currently has only `key` and `label`. We add a `description` field and render it as a tooltip on hover and as subtitle text when the mode is active.

**Step 1: Update GOAL_TYPES to include descriptions**

In `ChatInput.tsx`, replace the GOAL_TYPES constant:

```typescript
const GOAL_TYPES: { key: GoalType; label: string; description: string }[] = [
  { key: 'build', label: 'Create App', description: 'Turn your idea into a working web app' },
  { key: 'grow', label: 'Get Users', description: 'Landing pages, A/B tests, marketing copy' },
  { key: 'operate', label: 'Run It', description: 'Monitoring, runbooks, maintenance automation' },
];
```

**Step 2: Update the Plan toggle label**

In the Plan toggle button (line ~170), change the label text:

```tsx
// Before:
Plan

// After:
See Plan First
```

And add a `title` attribute:
```tsx
title="Review the build plan before anything starts"
```

**Step 3: Update the mode button rendering to show description on active**

Replace the mode button map (line ~186-202):

```tsx
{GOAL_TYPES.map((t) => (
  <button
    key={t.key}
    onClick={() => setGoalType(t.key)}
    title={t.description}
    className={`
      relative px-2 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r first:border-l transition-all
      ${goalType === t.key
        ? 'border-[var(--border-strong)] bg-[var(--text-primary)] text-[var(--bg-primary)]'
        : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
      }
    `}
  >
    {t.label}
  </button>
))}
```

**Step 4: Add a description line below the mode selector that updates on selection**

After the mode selector `</div>`, add:
```tsx
{showGoalTypes && (
  <p className="font-mono text-[9px] text-[var(--text-tertiary)] tracking-[0.08em] pl-1 mt-0.5">
    {GOAL_TYPES.find(t => t.key === goalType)?.description}
  </p>
)}
```

**Step 5: Run the app and verify**

```bash
cd frontend && npm run dev
```

Open HomeView. Confirm:
- Mode buttons now say "Create App", "Get Users", "Run It"
- Active mode shows its description below the button group
- Hovering shows tooltip

**Step 6: Commit**

```bash
git add frontend/src/components/builder/ChatInput.tsx
git commit -m "feat(ux): rename Build/Grow/Operate to Create App/Get Users/Run It with descriptions"
```

---

## Task 2: Fix Plan Mode — Stop Creating Orphaned Projects

**Addresses:** GAP-002 (P0)

**Problem:** When Plan toggle is active, `handleSend` in BuilderView creates a NEW project via `createGoal(message, ..., 'plan_only')`. This disconnects the plan from the user's current project. When Plan is used from HomeView, it creates a new plan_only project then navigates to it.

**The right behavior:** Plan mode should send the request through the normal intake/build flow but pause at the build_approval checkpoint for review before executing. The `build_approval` card already exists for this. The `plan_only` goalType becomes a preview that creates the real build goal inline.

**Short-term fix (S effort):** Change Plan toggle behavior to NOT create a new project. Instead:
- In HomeView: Plan toggle + Send → still creates a `plan_only` project, but we show a clear banner explaining it's a preview
- In BuilderView: Plan toggle is removed from ChatInput (it doesn't make sense on an existing project — the build_approval checkpoint already serves this purpose)
- The `plan_review` card's "Approve and Build" button navigates the user to the new build project instead of silently creating it

**Files:**
- Modify: `frontend/src/components/builder/BuilderView.tsx:78-83`
- Modify: `frontend/src/components/builder/ChatMessage.tsx:316-347`
- Modify: `frontend/src/components/builder/ChatPane.tsx:81` (pass showGoalTypes=false to hide Plan toggle in builder)

**Step 1: Remove Plan toggle from inline ChatInput in BuilderView**

In `ChatPane.tsx`, the ChatInput is rendered without `showGoalTypes`. Plan toggle only appears when `showGoalTypes` is true (line 183 in ChatInput), so the Plan toggle is already hidden in BuilderView's ChatPane. ✓ No change needed here.

In `BuilderView.handleSend` (line 78-83), the plan_only branch creates a new project:
```typescript
// BEFORE:
if (goalType === 'plan_only') {
  try {
    await createGoal(message, 'Plan: ' + message.slice(0, 60), 'plan_only');
  } catch { /* ignore */ }
  return;
}
```

This code path is only reachable if `goalType === 'plan_only'` is passed to `handleSend`, which only happens via ChatInput. Since ChatPane doesn't pass `showGoalTypes`, the plan_only path in BuilderView is dead code. **Confirm this is safe and remove it:**

```typescript
// AFTER — remove plan_only branch entirely from BuilderView.handleSend:
const handleSend = useCallback(
  async (message: string) => {  // remove goalType param — not needed in builder
    if (!selectedProjectId) return;

    addMessage(selectedProjectId, {
      id: `user_${Date.now()}`,
      projectId: selectedProjectId,
      type: 'user',
      content: message,
      timestamp: new Date().toISOString(),
    });

    const isIntakePhase = project?.status === 'planning' || project?.status === 'queued';

    if (isIntakePhase) {
      try {
        await sendIntakeAction(selectedProjectId, { type: 'message', text: message });
      } catch {
        await createGoalComment(selectedProjectId, message, 'note').catch(() => {});
      }
    } else {
      try {
        await createGoalComment(selectedProjectId, message, 'note');
      } catch {}
    }
  },
  [selectedProjectId, addMessage, project?.status],
);
```

**Step 2: Update ChatPane to pass correct type to onSend**

In `ChatPane.tsx`, `onSend` prop type is `(message: string) => void` — already correct. ✓

**Step 3: Fix plan_review "Approve and Build" to navigate user to the new project**

In `ChatMessage.tsx` (line ~319), the `handleApprovePlan` creates a new goal but the user stays on the plan_only project page. Fix:

```typescript
// BEFORE:
const handleApprovePlan = async () => {
  if (message.approvalStatus === 'approved') return;
  try {
    await createGoal(message.content, message.content.slice(0, 60), 'build');
    updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
  } catch { /* ignore */ }
};
```

```typescript
// AFTER — also navigate to the new project:
const setSelectedProject = useStore((s) => s.setSelectedProject);
const addProject = useStore((s) => s.addProject);

const handleApprovePlan = async () => {
  if (message.approvalStatus === 'approved') return;
  try {
    const res = await createGoal(message.content, message.content.slice(0, 60), 'build');
    updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
    // Navigate to the new build project
    addProject({
      id: res.id,
      title: message.content.slice(0, 80),
      description: message.content,
      type: 'build',
      status: 'queued',
      progress: 0,
      currentStep: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    setSelectedProject(res.id);
  } catch { /* ignore */ }
};
```

**Step 4: Add explanation text above plan_review card**

In the `plan_review` render block in `ChatMessage.tsx`, add a header explaining what this is:

```tsx
// At top of plan_review card, before the steps list:
<p className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)] mb-3">
  Preview — no changes made yet
</p>
```

**Step 5: Run the app and verify**

1. Enable Plan toggle on HomeView, submit a request
2. See plan_review card with "Preview — no changes made yet" label
3. Click "Approve and Build" → navigates to the new build project
4. Confirm plan_only project shows as completed in Recent Projects

**Step 6: Commit**

```bash
git add frontend/src/components/builder/BuilderView.tsx \
        frontend/src/components/builder/ChatMessage.tsx
git commit -m "fix(plan-mode): navigate to build project on plan approval, remove orphaned plan_only branches"
```

---

## Task 3: Post-Build "What Do I Do Next?" Callout Card

**Addresses:** GAP-003 (P0)

**Files:**
- Create: `frontend/src/components/builder/PostBuildCallout.tsx`
- Modify: `frontend/src/hooks/useStreamToChat.ts:206-226` (onComplete handler)

The callout replaces the plain "Your build is complete." message with a structured next-step card.

**Step 1: Create PostBuildCallout component**

```tsx
// frontend/src/components/builder/PostBuildCallout.tsx
'use client';

import { useStore } from '@/store';

interface PostBuildCalloutProps {
  taskId: string;
  previewUrl?: string | null;
}

export default function PostBuildCallout({ taskId, previewUrl }: PostBuildCalloutProps) {
  const setActiveModule = useStore((s) => s.setActiveModule);

  return (
    <div className="animate-message-enter flex justify-start w-full">
      <div className="w-full max-w-[520px] border-2 border-[var(--accent)] bg-[var(--accent-soft)] overflow-hidden">
        <div className="flex items-center gap-2 border-b-2 border-[var(--accent)]/40 px-4 py-3">
          <div className="h-2 w-2 bg-[var(--accent)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--accent)]">
            Build complete
          </span>
        </div>
        <div className="p-4 space-y-3">
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            Your app is live in the preview. What would you like to do next?
          </p>
          <div className="flex flex-col gap-2">
            {previewUrl && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] active:scale-[0.98]"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M3 7L7 3M7 3H4M7 3v3" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                </svg>
                Open your app
              </a>
            )}
            <button
              onClick={() => setActiveModule('growth_lab')}
              className="flex items-center gap-2 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] active:scale-[0.98] text-left"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M3 17L10 3l7 14H3z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" />
              </svg>
              Get users — run growth experiments
            </button>
            <button
              onClick={() => setActiveModule('deploy_operate')}
              className="flex items-center gap-2 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] transition-all hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] active:scale-[0.98] text-left"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <rect x="0.5" y="0.5" width="9" height="9" rx="0.5" stroke="currentColor" strokeWidth="1" />
                <path d="M0.5 3.5h9M3.5 3.5v6" stroke="currentColor" strokeWidth="1" />
              </svg>
              Set up monitoring and runbooks
            </button>
            <button
              onClick={() => navigator.clipboard.writeText(previewUrl ?? window.location.href).catch(() => {})}
              className="flex items-center gap-2 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-[0.98] text-left"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <rect x="1" y="2" width="6" height="7" stroke="currentColor" strokeWidth="1" />
                <path d="M3 2V1h6v7H8" stroke="currentColor" strokeWidth="1" />
              </svg>
              Copy app link
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
```

**Step 2: Update useStreamToChat onComplete to emit a structured completion message**

In `useStreamToChat.ts` (line 206), replace the `onComplete` handler's assistant message with a `completion` type:

First, add `'completion'` to `ChatMessageType` in `frontend/src/types.ts`:
```typescript
// In ChatMessageType union (line 212):
export type ChatMessageType =
  | 'user'
  | 'assistant'
  | 'progress'
  | 'approval'
  | 'version'
  | 'error'
  | 'variants'
  | 'intake_prd_review'
  | 'build_approval'
  | 'phase_checkpoint'
  | 'plan_review'
  | 'completion';  // ← add this
```

In `useStreamToChat.ts` `onComplete` handler:
```typescript
onComplete: () => {
  if (!mounted) return;
  const msgId = progressMsgIdRef.current;
  if (msgId && stepsRef.current.length > 0) {
    const allDone = stepsRef.current.map((s) => ({ ...s, status: 'completed' as const }));
    stepsRef.current = allDone;
    updateMessage(projectId, msgId, { steps: allDone });
  }
  updateProject(projectId, { status: 'completed', progress: 100 });

  addMessage(projectId, {
    id: makeId(),
    projectId,
    type: 'completion',  // ← was 'assistant'
    content: 'Your build is complete.',
    hasPdf: true,
    taskIdForPdf: projectId,
    timestamp: new Date().toISOString(),
  });
},
```

**Step 3: Render PostBuildCallout in ChatMessage**

In `ChatMessage.tsx`, add a new render branch for `completion` type. Add it before the final default `assistant` render (around line 362):

```typescript
import PostBuildCallout from './PostBuildCallout';

// ...

// Build completion callout
if (message.type === 'completion') {
  const previewUrl = useStore.getState().previewUrl;
  return (
    <div className="animate-message-enter">
      <PostBuildCallout taskId={message.projectId} previewUrl={previewUrl} />
      {message.hasPdf && message.taskIdForPdf && (
        <div className="flex justify-start mt-2">
          <a
            href={`${process.env.NEXT_PUBLIC_API_URL}/api/tasks/${message.taskIdForPdf}/proposal-pdf`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 border border-[var(--border)] bg-[var(--surface)] px-4 py-2 font-mono text-xs uppercase tracking-[0.1em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
          >
            <span>↓</span>
            Download plan PDF
          </a>
        </div>
      )}
    </div>
  );
}
```

**Note:** `useStore.getState()` is safe in a non-hook render function. Alternatively, pass `previewUrl` via message field if you prefer pure props.

**Step 4: Test manually**

Build any app. When it completes, confirm:
- "Build complete" card appears with 4 action buttons
- "Open your app" opens preview in new tab
- "Get users" button switches to growth_lab module
- "Set up monitoring" button switches to deploy_operate module
- "Copy app link" copies preview URL

**Step 5: Commit**

```bash
git add frontend/src/components/builder/PostBuildCallout.tsx \
        frontend/src/hooks/useStreamToChat.ts \
        frontend/src/components/builder/ChatMessage.tsx \
        frontend/src/types.ts
git commit -m "feat(ux): post-build callout card with Open/Get Users/Monitoring/Copy actions"
```

---

## Task 4: Add Grow + Operate Nav to TopBar

**Addresses:** GAP-004, GAP-018 (P0)

**Files:**
- Modify: `frontend/src/components/builder/TopBar.tsx:195-283`

Add "Grow" and "Operate" toggle buttons to the TopBar center nav, matching the existing Image/Agents/Panel button style.

**Step 1: Add Grow and Operate buttons to the desktop view toggle row**

In `TopBar.tsx`, after the Panel button (around line 283, before `</div>`), add:

```tsx
{/* Grow workspace toggle */}
<button
  onClick={() => setActiveModule(activeModule === 'growth_lab' ? 'default' : 'growth_lab')}
  className={`
    flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
    ${activeModule === 'growth_lab'
      ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
      : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
    }
  `}
  title="Get Users — Growth experiments and landing pages"
>
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
    <path d="M1 9L5 2l4 7H1z" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
  </svg>
  Grow
</button>

{/* Operate workspace toggle */}
<button
  onClick={() => setActiveModule(activeModule === 'deploy_operate' ? 'default' : 'deploy_operate')}
  className={`
    flex items-center gap-1.5 px-3 py-1 font-mono text-[10px] uppercase tracking-[0.15em] border-y border-r transition-all
    ${activeModule === 'deploy_operate'
      ? 'border-[var(--border-strong)] bg-[var(--accent)] text-white'
      : 'border-[var(--border)] text-[var(--text-tertiary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
    }
  `}
  title="Run It — Monitoring, runbooks, and maintenance"
>
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
    <rect x="0.5" y="0.5" width="9" height="9" stroke="currentColor" strokeWidth="1" />
    <path d="M0.5 3.5h9M3.5 3.5v6" stroke="currentColor" strokeWidth="1" />
  </svg>
  Operate
</button>
```

**Step 2: Verify the buttons work**

- Click "Grow" → GrowthWorkspace appears (may show empty state "Growth data will appear..." — that's fine for now, addressed in Task 8)
- Click "Operate" → OperateWorkspace appears (may show empty state)
- Click again → returns to default preview

**Step 3: Commit**

```bash
git add frontend/src/components/builder/TopBar.tsx
git commit -m "feat(ux): add Grow and Operate workspace toggles to TopBar nav"
```

---

## Task 5: Fix plan_review Card Design Consistency

**Addresses:** GAP-005 (P1)

**Files:**
- Modify: `frontend/src/components/builder/ChatMessage.tsx:324-347`

The plan_review card currently uses `rounded-xl`, `bg-[#111]`, and `text-[#aaa]` — inconsistent with the rest of the design system.

**Step 1: Replace plan_review card JSX**

Find the `plan_review` render block (line ~324) and replace:

```tsx
// BEFORE:
<div className="bg-[#111] border border-[#333] rounded-xl p-4 my-2 max-w-[85%]">
  <p className="text-[#aaa] text-sm mb-3">{reviewMsg ?? 'Review your plan below.'}</p>
  <ol className="space-y-1 mb-4">
    {plan.steps.map((step, i) => (
      <li key={i} className="text-[#888] text-xs font-mono flex gap-2">
        <span className="text-[#555]">{i + 1}.</span>
        <span>{step.description}</span>
      </li>
    ))}
  </ol>
  {message.approvalStatus !== 'approved' ? (
    <button onClick={handleApprovePlan}
      className="bg-[#22c55e] hover:bg-[#16a34a] text-black font-mono text-sm font-semibold py-2 px-4 rounded-lg transition-colors">
      Approve and Build
    </button>
  ) : (
    <span className="font-mono text-xs text-[#22c55e]">Build started</span>
  )}
</div>

// AFTER:
<div className="w-full max-w-[520px] border-2 border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
  <div className="flex items-center gap-2 border-b-2 border-[var(--border)] px-4 py-3">
    <div className="h-2 w-2 bg-[var(--accent)]" />
    <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
      Plan preview
    </span>
    <span className="ml-auto font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
      No changes made yet
    </span>
  </div>
  <div className="p-4 space-y-3">
    <p className="font-mono text-[11px] text-[var(--text-secondary)]">
      {reviewMsg ?? 'Review your plan below.'}
    </p>
    <ol className="space-y-1.5">
      {plan.steps.map((step, i) => (
        <li key={i} className="flex gap-3 font-mono text-[11px] text-[var(--text-secondary)]">
          <span className="text-[var(--text-tertiary)] shrink-0">{i + 1}.</span>
          <span>{step.description}</span>
        </li>
      ))}
    </ol>
    {message.approvalStatus !== 'approved' ? (
      <button
        onClick={handleApprovePlan}
        className="w-full border-2 border-[var(--border-strong)] bg-[var(--accent)] py-2.5 font-mono text-xs uppercase tracking-[0.15em] text-white transition-all hover:bg-[var(--accent-hover)]"
      >
        Approve and Build
      </button>
    ) : (
      <div className="flex items-center gap-2">
        <div className="h-2 w-2 bg-[var(--success)]" />
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--success)]">
          Build started
        </span>
      </div>
    )}
  </div>
</div>
```

**Step 2: Verify visually**

Trigger a plan_only request from HomeView. Confirm the plan_review card matches the app's design system (no rounded corners, border-2, bg-[var(--bg-secondary)]).

**Step 3: Commit**

```bash
git add frontend/src/components/builder/ChatMessage.tsx
git commit -m "fix(ux): plan_review card design consistency — match app design system"
```

---

## Task 6: Show Steps Preview in build_approval Card

**Addresses:** GAP-006 (P1)

**Files:**
- Modify: `frontend/src/components/builder/ChatMessage.tsx:269-297`
- Modify: `frontend/src/types.ts:258-261` — add `steps` field to `buildApproval`

**Step 1: Add steps to buildApproval type**

In `types.ts`, update the `buildApproval` interface on ChatMessage:

```typescript
buildApproval?: {
  message: string;
  totalSteps: number;
  steps?: Array<{ description: string; action: string }>;  // ← add this
};
```

**Step 2: Update useStreamToChat to pass plan steps**

In `useStreamToChat.ts`, `onBuildApprovalRequired` handler:

```typescript
onBuildApprovalRequired: (data) => {
  if (!mounted) return;
  addMessage(projectId, {
    id: makeId(),
    projectId,
    type: 'build_approval',
    content: data.message,
    buildApproval: {
      message: data.message,
      totalSteps: data.totalSteps,
      steps: data.plan?.steps ?? [],  // ← pass steps from plan
    },
    approvalStatus: 'pending',
    timestamp: new Date().toISOString(),
  });
},
```

**Step 3: Render steps in the build_approval card**

In `ChatMessage.tsx`, inside the `build_approval` render block, add a steps preview between the message and the button:

```tsx
// After the step count paragraph, before the button:
{message.buildApproval.steps && message.buildApproval.steps.length > 0 && (
  <ol className="space-y-1 border-t border-[var(--border)] pt-3">
    {message.buildApproval.steps.slice(0, 6).map((step, i) => (
      <li key={i} className="flex gap-3 font-mono text-[10px] text-[var(--text-secondary)]">
        <span className="text-[var(--text-tertiary)] shrink-0">{i + 1}.</span>
        <span>{step.description}</span>
      </li>
    ))}
    {message.buildApproval.steps.length > 6 && (
      <li className="font-mono text-[9px] text-[var(--text-tertiary)]">
        +{message.buildApproval.steps.length - 6} more steps...
      </li>
    )}
  </ol>
)}
```

**Step 4: Verify**

Trigger a build. At the build_approval checkpoint, confirm:
- Step list is visible (up to 6 steps)
- "N more steps..." shown if > 6
- "Start Building" button still works

**Step 5: Commit**

```bash
git add frontend/src/components/builder/ChatMessage.tsx \
        frontend/src/hooks/useStreamToChat.ts \
        frontend/src/types.ts
git commit -m "feat(ux): show step list preview in build approval checkpoint card"
```

---

## Task 7: Fix Share Button — Public App Share Link

**Addresses:** GAP-007 (P1)

**Problem:** The Share button in TopBar opens `CollaborationModal` (team invites). There is no "copy public link" for the web app itself. The `ShareModal.tsx` only handles pitch_deck/prd/growth/operate modules.

**Approach:** Change the TopBar Share button to directly copy the preview/published URL to clipboard for 'build' goalType projects. Show a toast confirmation. For non-build projects (if ever applicable), keep the CollaborationModal.

**Files:**
- Modify: `frontend/src/components/builder/TopBar.tsx:291-303`

**Step 1: Replace the Share button logic in TopBar**

Find the Share button (line ~291):

```tsx
// BEFORE:
<button
  onClick={() => setShowCollab(true)}
  ...
>
  Share
</button>

// AFTER:
```

We need to know the project's goalType. Add:
```typescript
// Already have: const project = selectedProjectId ? projects.find(...) : null;
const [shareCopied, setShareCopied] = useState(false);

const handleShare = () => {
  const url = liveUrl ?? previewUrl;
  if (url) {
    navigator.clipboard.writeText(url).then(() => {
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    }).catch(() => {});
  } else {
    // No URL yet — open collaboration modal as fallback
    setShowCollab(true);
  }
};
```

Replace the Share button:
```tsx
<button
  onClick={handleShare}
  className="flex items-center gap-1.5 border border-[var(--border)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95"
  aria-label="Copy app link"
  title={liveUrl || previewUrl ? "Copy app link to clipboard" : "Share project"}
>
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
    <circle cx="8" cy="2" r="1.5" stroke="currentColor" strokeWidth="1" />
    <circle cx="2" cy="5" r="1.5" stroke="currentColor" strokeWidth="1" />
    <circle cx="8" cy="8" r="1.5" stroke="currentColor" strokeWidth="1" />
    <path d="M3.4 4.3L6.6 2.7M3.4 5.7L6.6 7.3" stroke="currentColor" strokeWidth="0.9" />
  </svg>
  {shareCopied ? 'Copied!' : 'Share'}
</button>
```

**Step 2: Verify**

After a build completes (previewUrl exists):
- Click Share → URL is copied, button shows "Copied!" for 2s
- Before a build (no previewUrl) → CollaborationModal opens as fallback

**Step 3: Commit**

```bash
git add frontend/src/components/builder/TopBar.tsx
git commit -m "feat(ux): Share button copies app URL to clipboard instead of opening team modal"
```

---

## Task 8: Growth Experiments — Add Action Items

**Addresses:** GAP-008 (P1)

**Files:**
- Modify: `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx:171-219`

Add "Mark as Running" and "Copy experiment brief" actions to each experiment card. Status transitions to 'running' are stored locally in component state (not persisted — a full persistence layer is a larger feature, but the UX illusion is immediate).

**Step 1: Add local status override state**

In `GrowthWorkspace.tsx`, add state for overridden statuses:

```typescript
const [statusOverrides, setStatusOverrides] = useState<Record<number, string>>({});
const [copiedExp, setCopiedExp] = useState<number | null>(null);
```

**Step 2: Add action buttons to experiment cards**

In the experiment card render (inside the `resolvedExperiments.map` loop), add after the status badge row:

```tsx
{/* Action row */}
<div className="mt-2 flex gap-2 border-t border-[var(--border)] pt-2">
  {(statusOverrides[i] ?? exp.status) !== 'running' ? (
    <button
      onClick={(e) => { e.stopPropagation(); setStatusOverrides(s => ({ ...s, [i]: 'running' })); }}
      className="font-mono text-[9px] uppercase tracking-[0.1em] px-2 py-1 border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors"
    >
      Mark as Running
    </button>
  ) : (
    <button
      onClick={(e) => { e.stopPropagation(); setStatusOverrides(s => ({ ...s, [i]: 'run_this_week' })); }}
      className="font-mono text-[9px] uppercase tracking-[0.1em] px-2 py-1 border border-[var(--success)] text-[var(--success)] hover:bg-[var(--success)]/10 transition-colors"
    >
      ✓ Running — Mark done
    </button>
  )}
  <button
    onClick={(e) => {
      e.stopPropagation();
      const brief = `Experiment: ${exp.title}\nHypothesis: ${exp.hypothesis}\nMetric: ${exp.primaryMetric}\nTarget: ${exp.targetValue} (from ${exp.baselineValue})`;
      navigator.clipboard.writeText(brief).catch(() => {});
      setCopiedExp(i);
      setTimeout(() => setCopiedExp(null), 1500);
    }}
    className="font-mono text-[9px] uppercase tracking-[0.1em] px-2 py-1 border border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-secondary)] transition-colors"
  >
    {copiedExp === i ? 'Copied!' : 'Copy brief'}
  </button>
</div>
```

**Step 3: Fix empty state copy**

Change the empty state message (line ~88):
```tsx
// BEFORE:
Growth data will appear once your app is live

// AFTER:
Your growth experiments and funnel analysis will appear here
```

**Step 4: Verify**

Navigate to GrowthWorkspace on a completed grow task. Confirm:
- "Mark as Running" button appears on each card
- Clicking it changes the card border to accent color and shows "Running — Mark done"
- "Copy brief" copies experiment details to clipboard

**Step 5: Commit**

```bash
git add frontend/src/components/builder/workspaces/GrowthWorkspace.tsx
git commit -m "feat(ux): growth experiments — add Mark Running + Copy Brief actions, fix empty state copy"
```

---

## Task 9: Fix OperateWorkspace — Markdown Runbook + Checklist Persistence

**Addresses:** GAP-009, GAP-010 (P1)

**Files:**
- Modify: `frontend/src/components/builder/workspaces/OperateWorkspace.tsx:234-238`
- Modify: `frontend/src/components/builder/workspaces/OperateWorkspace.tsx:200-216`

**Step 1: Add a markdown renderer for the runbook**

Install `react-markdown` if not already present:

```bash
cd frontend && npm install react-markdown
```

Check if already in package.json first:
```bash
grep "react-markdown" frontend/package.json
```

If not present, install it. If already present, skip.

**Step 2: Import and use react-markdown in runbook tab**

In `OperateWorkspace.tsx`, add import at top:
```typescript
import ReactMarkdown from 'react-markdown';
```

Replace the runbook tab render (line ~234):
```tsx
// BEFORE:
{activeTab === 'runbook' && (
  <pre className="whitespace-pre-wrap font-mono text-xs text-[var(--text-secondary)]">
    {runbookMd ?? (runbookUrl ? 'Fetching runbook...' : 'No runbook generated yet')}
  </pre>
)}

// AFTER:
{activeTab === 'runbook' && (
  <div className="flex flex-col gap-3">
    {runbookMd && (
      <button
        onClick={() => {
          const blob = new Blob([runbookMd], { type: 'text/markdown' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `runbook-${taskId.slice(0, 8)}.md`;
          a.click();
          URL.revokeObjectURL(url);
        }}
        className="self-start border border-[var(--border)] px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-all"
      >
        ↓ Download Runbook
      </button>
    )}
    {runbookMd ? (
      <div className="prose prose-invert prose-sm max-w-none font-mono text-[11px]
        [&_h1]:text-[var(--text-primary)] [&_h1]:text-sm [&_h1]:font-mono [&_h1]:uppercase [&_h1]:tracking-[0.15em] [&_h1]:mb-2
        [&_h2]:text-[var(--text-primary)] [&_h2]:text-xs [&_h2]:font-mono [&_h2]:uppercase [&_h2]:tracking-[0.1em] [&_h2]:mb-1.5
        [&_h3]:text-[var(--text-secondary)] [&_h3]:text-[11px] [&_h3]:font-mono [&_h3]:mb-1
        [&_p]:text-[var(--text-secondary)] [&_p]:text-[11px] [&_p]:leading-relaxed
        [&_li]:text-[var(--text-secondary)] [&_li]:text-[11px]
        [&_code]:text-[var(--accent)] [&_code]:bg-[var(--surface)] [&_code]:px-1
        [&_pre]:bg-[var(--bg-secondary)] [&_pre]:border [&_pre]:border-[var(--border)] [&_pre]:p-3 [&_pre]:overflow-x-auto">
        <ReactMarkdown>{runbookMd}</ReactMarkdown>
      </div>
    ) : (
      <p className="font-mono text-[10px] text-[var(--text-tertiary)]">
        {runbookUrl ? 'Fetching runbook...' : 'No runbook generated yet'}
      </p>
    )}
  </div>
)}
```

**Step 3: Add localStorage persistence to checklist**

In `OperateWorkspace.tsx`, add checklist state:

```typescript
const [checkedItems, setCheckedItems] = useState<Set<string>>(() => {
  try {
    const saved = localStorage.getItem(`checklist-${taskId}`);
    return saved ? new Set(JSON.parse(saved)) : new Set();
  } catch { return new Set(); }
});

const toggleCheck = (key: string) => {
  setCheckedItems(prev => {
    const next = new Set(prev);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    try { localStorage.setItem(`checklist-${taskId}`, JSON.stringify([...next])); } catch {}
    return next;
  });
};
```

Replace the checklist item render (line ~208):
```tsx
// BEFORE:
<span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center border-2 border-[var(--border-strong)] bg-transparent cursor-pointer" />

// AFTER:
{(() => {
  const key = `${item.phase}-${i}`;
  const checked = checkedItems.has(key);
  return (
    <button
      onClick={() => toggleCheck(key)}
      className={`mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center border-2 transition-colors cursor-pointer
        ${checked ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-[var(--border-strong)] bg-transparent hover:border-[var(--accent)]'}`}
      aria-label={checked ? 'Mark incomplete' : 'Mark complete'}
    >
      {checked && (
        <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
          <path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="square" />
        </svg>
      )}
    </button>
  );
})()}
```

**Step 4: Verify**

In OperateWorkspace:
- Runbook tab: shows formatted markdown with Download button
- Checklist tab: checkboxes are clickable, state persists on refresh (localStorage)

**Step 5: Commit**

```bash
git add frontend/src/components/builder/workspaces/OperateWorkspace.tsx
git commit -m "feat(ux): operate workspace — markdown runbook with download, persistent checklist checkboxes"
```

---

## Task 10: Iterative Update — Optimistic Acknowledgment

**Addresses:** GAP-011 (P1)

**Files:**
- Modify: `frontend/src/components/builder/BuilderView.tsx:96-103`

When a user sends a message to a completed project, add an immediate optimistic assistant response.

**Step 1: Update handleSend to add acknowledgment**

In `BuilderView.handleSend`, in the `else` branch (non-intake phase):

```typescript
} else {
  // Add immediate acknowledgment so user knows the request was received
  addMessage(selectedProjectId, {
    id: `ack_${Date.now()}`,
    projectId: selectedProjectId,
    type: 'assistant',
    content: 'Got it — updating your app...',
    timestamp: new Date().toISOString(),
  });

  try {
    await createGoalComment(selectedProjectId, message, 'note');
  } catch {
    // Comment failed but user message still shows
  }
}
```

**Step 2: Verify**

On a completed project, type "add a dark mode toggle" and hit Send. Confirm:
- User message appears on right
- "Got it — updating your app..." appears immediately on left
- When SSE fires with actual updates, new messages appear after it

**Step 3: Commit**

```bash
git add frontend/src/components/builder/BuilderView.tsx
git commit -m "feat(ux): optimistic 'Got it — updating...' acknowledgment for iterative updates"
```

---

## Task 11: Admin — Action Buttons + Navigation Link

**Addresses:** GAP-012, GAP-014 (P1)

### Part A: Admin Navigation Link

**Files:**
- Modify: `frontend/src/components/builder/TopBar.tsx:146-162`

**Step 1: Expose admin link in TopBar for admin users**

The frontend can't easily know if the current user is an admin without a separate API call. Simplest approach: check `process.env.NEXT_PUBLIC_ADMIN_ENABLED` flag, and conditionally show the admin link. A more correct approach fetches `/api/admin/stats` and shows the link if it returns 200.

Add to TopBar's home state nav links (line ~155):
```tsx
{/* Admin link — shown if NEXT_PUBLIC_ADMIN_ENABLED is set */}
{process.env.NEXT_PUBLIC_ADMIN_ENABLED === 'true' && (
  <a href="/admin" className="font-mono text-[11px] uppercase tracking-[0.2em] text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors">
    Admin
  </a>
)}
```

Add `NEXT_PUBLIC_ADMIN_ENABLED=true` to `.env.local` for admin users.

### Part B: Admin — Retry Build Action

**Files:**
- Modify: `features/admin/frontend/AdminDashboard.tsx:337-391`
- Modify: `backend/src/admin/admin.ts` (or wherever admin routes are registered)

**Step 1: Add retry build API route**

Find the admin routes file:
```bash
grep -rn "admin/stats\|admin/apps\|admin/users" backend/src/ | head -10
```

In the admin routes handler, add:
```typescript
// POST /api/admin/apps/:id/retry
if (request.method === 'POST' && url.pathname.match(/^\/api\/admin\/apps\/([^/]+)\/retry$/)) {
  const taskId = url.pathname.split('/')[4];
  // Reset task status to queued so orchestrator can pick it up
  await env.DB.prepare(
    "UPDATE tasks SET status = 'queued', updated_at = ? WHERE id = ?"
  ).bind(new Date().toISOString(), taskId).run();
  return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
}
```

**Step 2: Add Retry button to Admin apps table**

In `AdminDashboard.tsx`, update the apps table to add a Retry column:

```tsx
// Add to table headers:
<th className="text-left text-gray-500 font-mono text-xs p-3">Actions</th>

// Add to each app row:
<td className="p-3">
  {(['failed', 'cancelled'].includes(a.status.toLowerCase())) && (
    <button
      onClick={async () => {
        const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() };
        await fetch(`/api/admin/apps/${a.id}/retry`, { method: 'POST', headers });
        // Refresh apps list
        void fetchApps();
      }}
      className="text-xs px-2 py-1 border border-[var(--accent)] text-[var(--accent)] font-mono hover:bg-[var(--accent)]/10 transition-colors"
    >
      Retry
    </button>
  )}
</td>
```

**Step 3: Verify**

1. Set `NEXT_PUBLIC_ADMIN_ENABLED=true` in `.env.local`
2. Confirm "Admin" link appears in TopBar nav
3. In Admin → Apps tab, confirm failed apps show a Retry button
4. Click Retry → app status resets to queued

**Step 4: Commit**

```bash
git add frontend/src/components/builder/TopBar.tsx \
        features/admin/frontend/AdminDashboard.tsx \
        backend/src/admin/admin.ts  # (adjust path as needed)
git commit -m "feat(admin): add Admin nav link + retry-build action for failed apps"
```

---

## Task 12: Fix GrowthWorkspace Empty State Copy

**Addresses:** GAP-013 (P1)

**Files:**
- Modify: `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx:79-93`

**Step 1: Update both empty state messages**

```tsx
// BEFORE:
<p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
  Growth data will appear once your app is live
</p>

// AFTER:
<p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">
  Your growth experiments will appear here
</p>
<p className="font-mono text-[9px] text-[var(--text-tertiary)] mt-1 normal-case tracking-normal">
  Select "Get Users" mode and describe your growth goal to generate ICE-ranked experiments
</p>
```

**Step 2: Commit**

```bash
git add frontend/src/components/builder/workspaces/GrowthWorkspace.tsx
git commit -m "fix(copy): growth workspace empty state — explain what Grow mode produces"
```

---

## Verification Checklist (run after all tasks)

After all tasks are complete, verify end-to-end:

```bash
cd frontend && npm run build  # must succeed with no errors
cd frontend && npm run lint   # must pass
```

Manual smoke test:
1. HomeView: mode buttons show "Create App / Get Users / Run It" with description text
2. HomeView: Plan toggle shows "See Plan First" with tooltip
3. Build a simple app → post-build callout appears with 4 action buttons
4. TopBar: Grow + Operate buttons visible, toggle their workspaces
5. Share button: copies preview URL, shows "Copied!" feedback
6. Growth experiments: "Mark as Running" + "Copy brief" actions work
7. Operate workspace runbook: rendered as markdown, Download button works
8. Operate checklist: checkboxes click and persist on refresh
9. Iterative update: "Got it — updating your app..." appears immediately
10. Admin: Admin link visible (with NEXT_PUBLIC_ADMIN_ENABLED=true), Retry button on failed apps
11. plan_review card: matches design system (no rounded corners, border-2 style)
12. build_approval card: shows step preview list

---

## Execution Sequence

Run tasks in this order (dependencies):
1. Task 1 (mode labels) — independent
2. Task 4 (Grow/Operate TopBar nav) — independent, needed before Task 3 CTAs make sense
3. Task 3 (post-build callout) — depends on Task 4 (uses setActiveModule for Grow/Operate)
4. Task 2 (Plan mode fix) — independent
5. Task 5 (plan_review design) — independent
6. Task 6 (build_approval steps) — independent
7. Task 7 (share button) — independent
8. Task 8 (growth experiments actions) — independent
9. Task 9 (operate runbook + checklist) — independent (install react-markdown first)
10. Task 10 (iterative update ack) — independent
11. Task 11 (admin actions + nav) — independent
12. Task 12 (empty state copy) — independent, fastest

Tasks 1, 4, 5, 7, 10, 12 can be parallelized — each touches a different file.
