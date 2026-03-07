# Build Loop — Tier 1 Pre-Launch Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the 6 Tier 1 bugs in the build loop that cause silent failures or permanently broken UI states on first real use.

**Architecture:** All fixes are isolated changes — no new feature flags, no new migrations, no new routes. Frontend fixes are in existing component files. Backend fixes are in `TaskOrchestrator.ts` only. One new React component (`ErrorBoundary`) is created. All changes are covered by tests before implementation.

**Tech Stack:** React 18 (function components + one class component for ErrorBoundary), Zustand, Vitest + @testing-library/react (frontend tests via `cd frontend && npm run test`), TypeScript. Backend: Cloudflare Durable Object (`TaskOrchestrator`), no backend test runner — backend changes are verified by TypeScript compile (`cd backend && npx tsc --noEmit`).

---

## Issue Map (what we're fixing)

| # | Issue | File | Symptom |
|---|-------|------|---------|
| T1 | Uncommitted `projectStatus` SSE guard | `useStreamToChat.ts` | Navigating to finished project opens duplicate SSE subscription, adding duplicate messages |
| T2 | `handleApprove` stuck in "Approving..." | `ChatMessage.tsx:50-60` | If API call succeeds but store update throws, `setApproving` is never reset to false |
| T3 | No React error boundary | `BuilderView.tsx` | Any component throw unmounts the entire app; SSE cleanup skipped |
| T4 | Cascade exhaustion ships broken preview | `TaskOrchestrator.ts:5743` | After 3 failed repair passes, broken files are written to R2 and user sees blank preview |
| T5 | Logo silently missing from generated app | `TaskOrchestrator.ts:5667-5674` | R2 logo fetch failure swallowed; no log, no warning to user |
| T6 | `activeModule` persists across project switch | `BuilderView.tsx:30`, `store.ts` | Switching from Pitch Deck to Build project still shows DeckWorkspace |

---

## Task 1: Commit the SSE guard (already written, just commit it)

**Problem:** `useStreamToChat.ts` has an uncommitted change that adds `projectStatus` to the hook's guard condition. Without it, navigating back to a completed/failed project opens a new SSE subscription and replays duplicate messages.

**Files:**
- Stage: `frontend/src/hooks/useStreamToChat.ts` (already modified in working tree)

**Step 1: Verify the diff is what we expect**

```bash
git diff frontend/src/hooks/useStreamToChat.ts
```

Expected output: shows the addition of `projectStatus` state and the guard `if (projectStatus === 'completed' || projectStatus === 'failed') return;`

**Step 2: Commit it**

```bash
git add frontend/src/hooks/useStreamToChat.ts
git commit -m "fix(ux): skip SSE reconnect for completed/failed projects to prevent duplicate messages"
```

---

## Task 2: Fix `handleApprove` stuck in "Approving..." state

**Problem:** `handleApprove` in `ChatMessage.tsx` only resets `setApproving(false)` inside the `catch` block. If the API call succeeds but a synchronous call after it throws, `approving` is stuck at `true` and the button is permanently disabled.

**Files:**
- Modify: `frontend/src/components/builder/ChatMessage.tsx:50-60`
- Test: `frontend/src/components/builder/ChatMessage.test.tsx`

**Step 1: Write the failing test**

In `frontend/src/components/builder/ChatMessage.test.tsx`, add a new `describe` block after the existing ones:

```typescript
describe('ChatMessage approval — handleApprove loading state', () => {
  it('resets approving state when completeHumanTask store action throws after API success', async () => {
    const { completeHumanTask: mockCompleteHumanTask } = await import('@/lib/api');
    // API call succeeds
    vi.mocked(mockCompleteHumanTask).mockResolvedValueOnce(undefined);

    // Store action throws (simulate Zustand state update error)
    const useStoreMock = await import('@/store');
    vi.spyOn(useStoreMock, 'useStore').mockImplementation((selector) => {
      const fakeStore = {
        completeHumanTask: vi.fn().mockImplementationOnce(() => { throw new Error('store error'); }),
        updateMessage: vi.fn(),
        addMessage: vi.fn(),
        removeProject: vi.fn(),
        projects: [],
        selectedProjectId: null,
        activeModule: 'default',
        deckSlides: [],
        messages: {},
        previewUrl: null,
        previewLoading: false,
        connected: false,
        activeTheme: null,
        buildVersion: 0,
        mobilePane: 'chat',
        humanTasks: [],
        hydrated: true,
      };
      return selector(fakeStore as Parameters<typeof selector>[0]);
    });

    const humanTaskMessage = {
      id: 'msg-approval',
      projectId: 'proj-1',
      type: 'approval' as const,
      content: 'Please approve this',
      timestamp: new Date().toISOString(),
      humanTask: { id: 'ht-1', title: 'Approve', description: 'Desc', priority: 'high' as const },
    };

    render(<ChatMessage message={humanTaskMessage} />);
    const btn = screen.getByText('Approve');
    expect(btn).not.toBeDisabled();

    fireEvent.click(btn);
    await waitFor(() => expect(btn).not.toBeDisabled());
    // Button must recover — not stuck in "Approving..." forever
    expect(screen.queryByText('Approving...')).toBeNull();
  });
});
```

**Step 2: Run the test to confirm it fails**

```bash
cd frontend && npm run test -- --run ChatMessage
```

Expected: FAIL — button stays in "Approving..." state

**Step 3: Fix `handleApprove` in `ChatMessage.tsx`**

The current code at lines 50–60:

```typescript
const handleApprove = async () => {
  if (!message.humanTask || approving) return;
  setApproving(true);
  try {
    await completeHumanTaskApi(message.humanTask.id);
    completeHumanTask(message.humanTask.id);
    updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
  } catch {
    setApproving(false);
  }
};
```

Replace with:

```typescript
const handleApprove = async () => {
  if (!message.humanTask || approving) return;
  setApproving(true);
  try {
    await completeHumanTaskApi(message.humanTask.id);
    completeHumanTask(message.humanTask.id);
    updateMessage(message.projectId, message.id, { approvalStatus: 'approved' });
  } catch {
    // Error: allow retry
  } finally {
    // Always reset — if approval succeeded, the button stays disabled
    // via approvalStatus === 'approved', not the approving flag.
    setApproving(false);
  }
};
```

**Step 4: Run the tests to confirm they pass**

```bash
cd frontend && npm run test -- --run ChatMessage
```

Expected: all ChatMessage tests PASS

**Step 5: Commit**

```bash
git add frontend/src/components/builder/ChatMessage.tsx \
        frontend/src/components/builder/ChatMessage.test.tsx
git commit -m "fix(ux): use finally to always reset approving state in handleApprove — prevents permanent stuck button"
```

---

## Task 3: Add React Error Boundary to BuilderView

**Problem:** BuilderView has no error boundary. If any child component (ChatMessage, PreviewPane, a workspace) throws during render, React unmounts the entire page without cleanup. The SSE subscription in `useStreamToChat` doesn't get cleaned up, leaving a dangling connection.

**Files:**
- Create: `frontend/src/components/ErrorBoundary.tsx`
- Modify: `frontend/src/components/builder/BuilderView.tsx` (wrap `renderWorkspace()` return)
- Test: `frontend/src/components/ErrorBoundary.test.tsx`

**Step 1: Write the failing test**

Create `frontend/src/components/ErrorBoundary.test.tsx`:

```typescript
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import ErrorBoundary from './ErrorBoundary';

afterEach(cleanup);

// Suppress expected React error output in test console
const originalError = console.error;
beforeEach(() => { console.error = vi.fn(); });
afterEach(() => { console.error = originalError; });

function Bomb() {
  throw new Error('Test explosion');
}

describe('ErrorBoundary', () => {
  it('renders children when there is no error', () => {
    render(
      <ErrorBoundary>
        <div>Safe content</div>
      </ErrorBoundary>
    );
    expect(screen.getByText('Safe content')).toBeTruthy();
  });

  it('renders fallback UI when a child throws', () => {
    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );
    expect(screen.getByText(/something went wrong/i)).toBeTruthy();
    expect(screen.getByText(/reload/i)).toBeTruthy();
  });

  it('shows Reload button that reloads the page', () => {
    const reloadMock = vi.fn();
    Object.defineProperty(window, 'location', {
      value: { reload: reloadMock },
      writable: true,
    });

    render(
      <ErrorBoundary>
        <Bomb />
      </ErrorBoundary>
    );

    screen.getByText(/reload/i).click();
    expect(reloadMock).toHaveBeenCalled();
  });
});
```

**Step 2: Run the test to confirm it fails**

```bash
cd frontend && npm run test -- --run ErrorBoundary
```

Expected: FAIL — `ErrorBoundary` module not found

**Step 3: Create `ErrorBoundary.tsx`**

Create `frontend/src/components/ErrorBoundary.tsx`:

```typescript
'use client';

import React, { Component, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[ErrorBoundary] Caught render error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-4 bg-[var(--bg-primary)]">
          <div className="border-l-2 border-[var(--error)] bg-[var(--error-soft)] px-6 py-4 max-w-sm">
            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--error)] mb-2">Something went wrong</p>
            <p className="text-sm text-[var(--text-secondary)] mb-4">
              A display error occurred. Your build is safe — reload to continue.
            </p>
            <button
              onClick={() => window.location.reload()}
              className="font-mono text-[10px] uppercase tracking-[0.15em] border border-[var(--border)] px-3 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
```

**Step 4: Run the test to confirm it passes**

```bash
cd frontend && npm run test -- --run ErrorBoundary
```

Expected: 3 tests PASS

**Step 5: Wrap the workspace render in `BuilderView.tsx`**

In `frontend/src/components/builder/BuilderView.tsx`, add the import at the top (after existing imports):

```typescript
import ErrorBoundary from '@/components/ErrorBoundary';
```

Then find `renderWorkspace()` (around line 126) and wherever it's called in the JSX (look for `{renderWorkspace()}`), wrap the call:

```tsx
{/* Before: */}
{renderWorkspace()}

{/* After: */}
<ErrorBoundary>
  {renderWorkspace()}
</ErrorBoundary>
```

**Step 6: Run all frontend tests**

```bash
cd frontend && npm run test -- --run
```

Expected: all existing tests still pass + 3 new ErrorBoundary tests pass

**Step 7: Commit**

```bash
git add frontend/src/components/ErrorBoundary.tsx \
        frontend/src/components/ErrorBoundary.test.tsx \
        frontend/src/components/builder/BuilderView.tsx
git commit -m "feat(ux): add ErrorBoundary to BuilderView workspace — prevents full app unmount on render error"
```

---

## Task 4: Surface cascade exhaustion as a user-visible error

**Problem:** After 3 failed build pipeline repair passes, the code ships whatever broken files exist (`TaskOrchestrator.ts:5743–5805`). The user gets a blank white preview. There's no error message, no retry prompt, and the broken files are stored in R2 as the new baseline for future iterations.

**Fix:** After the cascade loop, if `remainingIssues.length > 0`, broadcast an `output` error message to the user and return early without writing broken files to R2 or D1.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:5741-5806`

**Step 1: Read the exact cascade block before touching it**

Read `backend/src/orchestrator/TaskOrchestrator.ts` lines 5741–5810 to confirm the exact current content. The cascade result check starts right after the `for` loop ends.

**Step 2: Add the exhaustion guard**

After line 5743 (`if (!buildResult) throw new Error('Build pipeline returned no result');`), add:

```typescript
// If all cascade attempts failed to resolve issues, surface the error to the user
// rather than writing broken files to R2 and showing a blank preview.
if (buildResult.remainingIssues.length > 0) {
  const issueCount = buildResult.remainingIssues.length;
  console.error('build_frontend_cascade_exhausted', {
    taskId: this.state!.taskId,
    remainingIssues: issueCount,
    issues: buildResult.remainingIssues.slice(0, 3).map(i => i.detail),
  });
  this.broadcast('output', {
    content: `Build could not complete after 3 attempts (${issueCount} structural issue${issueCount !== 1 ? 's' : ''} remain). Try describing your app differently or simplifying the requirements, then use the chat to ask me to rebuild.`,
  });
  return { success: false, tokensUsed: 0, message: `Build cascade exhausted: ${issueCount} issues remain` };
}
```

**Step 3: Verify TypeScript compiles**

```bash
cd backend && npx tsc --noEmit
```

Expected: no new errors (warnings are OK)

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "fix(build): surface cascade exhaustion as user error instead of shipping broken preview files"
```

---

## Task 5: Log + broadcast warning on logo fetch failure

**Problem:** If R2 fails to list the brand kit directory (network timeout, permissions issue), the `catch` block is `/* non-critical */`. The generated app silently has no logo even though the user uploaded one.

**Fix:** Log the error and broadcast a non-blocking warning message so the user knows the logo wasn't included.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:5667-5674`

**Step 1: Read the exact block**

Read lines 5667–5675 of `backend/src/orchestrator/TaskOrchestrator.ts` to confirm the exact current content.

**Step 2: Replace the silent catch**

Current code:
```typescript
let brandKitBlock = '';
try {
  const brandKitList = await this.appEnv.WORKSPACES.list({ prefix: `brand-kits/${this.state!.taskId}/` });
  const logoObj = brandKitList.objects.find(o => o.key.match(/logo-\d+\.\w+$/));
  if (logoObj) {
    brandKitBlock = `\nBRAND KIT (user-provided logo — MUST integrate):\n- Logo URL: /${logoObj.key}\n- Add <img src="/${logoObj.key}" alt="Logo" class="app-logo"> in the header/nav\n`;
  }
} catch { /* non-critical */ }
```

Replace with:
```typescript
let brandKitBlock = '';
try {
  const brandKitList = await this.appEnv.WORKSPACES.list({ prefix: `brand-kits/${this.state!.taskId}/` });
  const logoObj = brandKitList.objects.find(o => o.key.match(/logo-\d+\.\w+$/));
  if (logoObj) {
    brandKitBlock = `\nBRAND KIT (user-provided logo — MUST integrate):\n- Logo URL: /${logoObj.key}\n- Add <img src="/${logoObj.key}" alt="Logo" class="app-logo"> in the header/nav\n`;
    console.log('brand_kit_loaded', { taskId: this.state!.taskId, logoKey: logoObj.key });
  }
} catch (err) {
  console.error('brand_kit_fetch_failed', {
    taskId: this.state!.taskId,
    error: err instanceof Error ? err.message : 'unknown',
  });
  this.broadcast('output', { content: 'Note: your uploaded logo could not be loaded — continuing without it.' });
}
```

**Step 3: Verify TypeScript compiles**

```bash
cd backend && npx tsc --noEmit
```

Expected: no new errors

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "fix(build): log and broadcast user warning when brand kit logo fetch fails — no more silent missing logos"
```

---

## Task 6: Fix `activeModule` persisting across project switches

**Problem:** When a user switches projects (e.g., from a Pitch Deck project to a Build project), `activeModule` in the Zustand store is not reset. The workspace from the previous project (e.g., `DeckWorkspace`) continues to render for the new project.

**Files:**
- Modify: `frontend/src/store.ts` — find `setSelectedProject` or wherever `selectedProjectId` is updated
- Modify: `frontend/src/components/home/HomeView.tsx` — where `setSelectedProject` is called

**Step 1: Find where `selectedProjectId` is set in the store**

```bash
grep -n "selectedProjectId\|setSelectedProject\|setActiveModule" frontend/src/store.ts | head -20
```

Note the exact action name and line numbers.

**Step 2: Write the failing test**

In `frontend/src/store.ts`, the `setSelectedProject` action (or equivalent) should also reset `activeModule` to `'default'`. Add a test to `frontend/src/store.test.ts` (create if it doesn't exist):

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from './store';

describe('store — project switching resets activeModule', () => {
  beforeEach(() => {
    // Reset store to initial state between tests
    useStore.setState({
      selectedProjectId: null,
      activeModule: 'default',
    });
  });

  it('resets activeModule to default when selected project changes', () => {
    // Simulate user being on the pitch_deck workspace
    useStore.setState({ activeModule: 'pitch_deck', selectedProjectId: 'proj-a' });
    expect(useStore.getState().activeModule).toBe('pitch_deck');

    // Switch to a different project
    useStore.getState().setSelectedProject('proj-b');

    // activeModule must reset
    expect(useStore.getState().activeModule).toBe('default');
    expect(useStore.getState().selectedProjectId).toBe('proj-b');
  });

  it('does not reset activeModule when the same project is re-selected', () => {
    useStore.setState({ activeModule: 'pitch_deck', selectedProjectId: 'proj-a' });
    useStore.getState().setSelectedProject('proj-a');
    // Same project — preserve activeModule (user may have intentionally changed workspace)
    expect(useStore.getState().activeModule).toBe('pitch_deck');
  });
});
```

**Step 3: Run to confirm failure**

```bash
cd frontend && npm run test -- --run store
```

Expected: FAIL — `activeModule` is still `'pitch_deck'` after switching projects

**Step 4: Find the exact `setSelectedProject` implementation in `store.ts`**

Read `frontend/src/store.ts` and find where `selectedProjectId` is set. It will look something like:

```typescript
setSelectedProject: (id) => set({ selectedProjectId: id }),
```

**Step 5: Update the action to also reset `activeModule`**

Change the action to:

```typescript
setSelectedProject: (id) =>
  set((state) => ({
    selectedProjectId: id,
    // Reset workspace when switching to a different project — prevents showing
    // the wrong workspace (e.g., DeckWorkspace) when navigating between projects.
    activeModule: id !== state.selectedProjectId ? 'default' : state.activeModule,
  })),
```

**Step 6: Run the tests**

```bash
cd frontend && npm run test -- --run store
```

Expected: both new tests PASS. Run all tests to check for regressions:

```bash
cd frontend && npm run test -- --run
```

Expected: all existing tests still pass

**Step 7: Commit**

```bash
git add frontend/src/store.ts frontend/src/store.test.ts
git commit -m "fix(ux): reset activeModule to default when switching projects — prevents wrong workspace rendering"
```

---

## Task 7: Final verification

**Step 1: Run full frontend test suite**

```bash
cd frontend && npm run test -- --run
```

Expected: all tests pass (number will be higher than before due to new tests)

**Step 2: TypeScript check on backend**

```bash
cd backend && npx tsc --noEmit
```

Expected: no errors

**Step 3: Verify git log shows all 6 commits**

```bash
git log --oneline -8
```

Expected — in order, most recent first:
```
fix(ux): reset activeModule to default when switching projects...
fix(build): log and broadcast user warning when brand kit logo fetch fails...
fix(build): surface cascade exhaustion as user error instead of shipping broken preview files...
feat(ux): add ErrorBoundary to BuilderView workspace...
fix(ux): use finally to always reset approving state in handleApprove...
fix(ux): skip SSE reconnect for completed/failed projects to prevent duplicate messages...
```

**Step 4: Commit this plan**

```bash
git add docs/plans/2026-03-07-build-loop-tier1-fixes.md
git commit -m "docs(plan): Tier 1 build loop fixes implementation plan — 6 tasks pre-launch"
```

---

## Summary

| Task | What | Files Changed | Type |
|------|------|---------------|------|
| 1 | Commit SSE guard | `useStreamToChat.ts` | Commit |
| 2 | Fix stuck approval button | `ChatMessage.tsx`, test | Frontend |
| 3 | Add Error Boundary | `ErrorBoundary.tsx`, `BuilderView.tsx`, test | Frontend |
| 4 | Surface cascade exhaustion | `TaskOrchestrator.ts` | Backend |
| 5 | Log + warn logo failure | `TaskOrchestrator.ts` | Backend |
| 6 | Reset activeModule on project switch | `store.ts`, test | Frontend |

After these 6 tasks, the build loop will no longer silently fail, permanently lock UI, or show the wrong workspace. Tier 2 and Tier 3 issues are tracked in the audit and can be addressed post-launch.
