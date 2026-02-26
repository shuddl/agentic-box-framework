# AgentBox Fix-and-Ship Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the 7 race conditions causing 299 console errors, verify the core task execution loop works end-to-end, clean up dead code, and ship.

**Architecture:** The build engine already supports multi-file output (Claude generates JSON with files array, each uploaded to R2, preview-worker serves them). The intake state machine is complete. The 299 errors come from 7 frontend race conditions where state changes outpace component lifecycles. Fix those, verify the loop, ship.

**Tech Stack:** Cloudflare Workers + Durable Objects + D1 + R2, Next.js 14 (App Router), Zustand, Clerk, SSE streaming, TypeScript.

**Key Files:**
- `backend/src/orchestrator/TaskOrchestrator.ts` (5556 lines)
- `backend/src/index.ts` (4598 lines)
- `frontend/src/lib/api.ts` (1313 lines)
- `frontend/src/hooks/useStreamToChat.ts` (248 lines)
- `frontend/src/store.ts` (113 lines)
- `frontend/src/components/builder/BuilderView.tsx`
- `frontend/src/components/builder/PreviewPane.tsx`
- `frontend/src/components/builder/ChatPane.tsx`
- `frontend/src/components/home/HomeView.tsx`
- `frontend/src/app/page.tsx`

---

## Phase 1: Kill the 299 Errors (7 Race Conditions)

### Task 1: Fix page.tsx — Add Key Prop to Force Clean Unmount

**Files:**
- Modify: `frontend/src/app/page.tsx`

**Step 1: Read the file**

Read `frontend/src/app/page.tsx` to see current state.

**Step 2: Add key prop to BuilderView**

Find the conditional render (around line 16):
```tsx
{selectedProjectId ? (
  <BuilderView clerkEnabled={clerkEnabled} />
) : (
```

Replace with:
```tsx
{selectedProjectId ? (
  <BuilderView key={selectedProjectId} clerkEnabled={clerkEnabled} />
) : (
```

The `key` prop forces React to fully unmount/remount BuilderView when the project changes. This prevents stale SSE connections, stale store reads, and stale effects from the previous project leaking into the new one.

**Step 3: Verify build**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/app/page.tsx
git commit -m "fix: add key prop to BuilderView to prevent stale state on project switch"
```

---

### Task 2: Fix BuilderView.tsx — Guard Non-null Assertions

**Files:**
- Modify: `frontend/src/components/builder/BuilderView.tsx`

**Step 1: Read the file**

Read `frontend/src/components/builder/BuilderView.tsx` to find the `renderWorkspace()` function.

**Step 2: Replace non-null assertions with runtime guards**

Find the `renderWorkspace` function body (around lines 66-80). Every `selectedProjectId!` (non-null assertion) must be replaced with a guard:

Replace:
```tsx
if (activeModule === 'prd_studio') {
  return <PrdWorkspace prdMarkdown="" taskId={selectedProjectId!} evaluatorScores={{}} />;
}
if (activeModule === 'deploy_operate') {
  return <OperateWorkspace taskId={selectedProjectId!} slos={[]} checklist={[]} playbooks={[]} />;
}
```

With:
```tsx
if (activeModule === 'prd_studio' && selectedProjectId) {
  return <PrdWorkspace prdMarkdown="" taskId={selectedProjectId} evaluatorScores={{}} />;
}
if (activeModule === 'deploy_operate' && selectedProjectId) {
  return <OperateWorkspace taskId={selectedProjectId} slos={[]} checklist={[]} playbooks={[]} />;
}
```

Also check for any other `selectedProjectId!` usage in this file and add the same guard pattern.

**Step 3: Verify build**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/components/builder/BuilderView.tsx
git commit -m "fix: guard non-null assertions on selectedProjectId in BuilderView"
```

---

### Task 3: Fix PreviewPane.tsx — Guard URL Construction

**Files:**
- Modify: `frontend/src/components/builder/PreviewPane.tsx`

**Step 1: Read the file**

Read `frontend/src/components/builder/PreviewPane.tsx`.

**Step 2: Fix the URL construction**

Find the URL construction (around lines 62-68):

```tsx
let displayUrl = '';
try {
  const u = new URL(previewUrl);
  displayUrl = u.hostname;
} catch {
  displayUrl = previewUrl;
}
```

Replace with:
```tsx
let displayUrl = '';
if (previewUrl) {
  try {
    const u = new URL(previewUrl);
    displayUrl = u.hostname;
  } catch {
    displayUrl = previewUrl;
  }
}
```

This prevents `new URL(null)` from throwing when previewUrl is set to null between the early return check and the URL construction.

**Step 3: Verify build**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/components/builder/PreviewPane.tsx
git commit -m "fix: guard URL construction in PreviewPane against null previewUrl"
```

---

### Task 4: Fix useStreamToChat.ts — Prevent Stale SSE Connections

**Files:**
- Modify: `frontend/src/hooks/useStreamToChat.ts`

**Step 1: Read the file**

Read `frontend/src/hooks/useStreamToChat.ts` to understand the full effect structure.

**Step 2: Add cleanup guard and projectId validation**

The key issue: when `projectId` changes from a valid string to null, the previous SSE EventSource may still be firing events. The cleanup function needs to properly close the connection and the effect needs to validate before connecting.

Find the useEffect that calls `streamGoal` (around line 34-35). Ensure:

1. The early return `if (!projectId) return;` is the FIRST line in the effect
2. The cleanup function returned by `streamGoal` is always called on unmount
3. Add a `mounted` flag to prevent state updates after unmount:

```tsx
useEffect(() => {
  if (!projectId) return;

  let mounted = true;

  const cleanup = streamGoal(projectId, {
    onStatus: (data) => {
      if (!mounted) return;
      // ... existing handler
    },
    onPlan: (data) => {
      if (!mounted) return;
      // ... existing handler
    },
    // ... same pattern for ALL handlers
    onError: (data) => {
      if (!mounted) return;
      // ... existing handler
    },
  });

  return () => {
    mounted = false;
    cleanup();
  };
}, [projectId]);
```

Add `if (!mounted) return;` as the first line of every callback inside the handlers object.

**Step 3: Verify build**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/hooks/useStreamToChat.ts
git commit -m "fix: add mounted guard to useStreamToChat to prevent stale SSE updates"
```

---

### Task 5: Fix api.ts streamGoal — Harden Error Handling

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Step 1: Read the streamGoal function**

Read `frontend/src/lib/api.ts` starting from the `streamGoal` function (around line 1142).

**Step 2: Fix error handling**

Find the `error` event listener (around lines 1452-1468). Wrap the handler body in try-catch and add onerror handler:

```tsx
eventSource.addEventListener('error', (e: Event) => {
  if (closed) return;

  try {
    const messageEvent = e as MessageEvent;
    if (messageEvent.data) {
      const errorData = JSON.parse(messageEvent.data);
      handlers.onError?.(errorData);
    }
  } catch {
    // Error event without parseable data — network error
  }

  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }

  if (!closed) {
    reconnectAttempt += 1;
    const baseDelay = Math.min(5000, 300 * Math.pow(2, reconnectAttempt));
    const jitter = Math.floor(Math.random() * 250);
    reconnectTimer = setTimeout(connect, baseDelay + jitter);
  }
});

// Add implicit onerror handler
eventSource.onerror = () => {
  if (!closed && eventSource) {
    // Let the addEventListener('error') handle reconnection
    // This just prevents the unhandled error
  }
};
```

Also check: every other `addEventListener` handler should wrap `JSON.parse(e.data)` in try-catch:

```tsx
eventSource.addEventListener('someEvent', (e) => {
  if (closed) return;
  try {
    const data = JSON.parse(e.data);
    handlers.onSomeEvent?.(data);
  } catch {
    // Malformed SSE data — skip
  }
});
```

**Step 3: Verify build**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/lib/api.ts
git commit -m "fix: harden streamGoal error handling with try-catch on all SSE parsers"
```

---

### Task 6: Fix ChatPane.tsx — Stabilize Scroll Effect

**Files:**
- Modify: `frontend/src/components/builder/ChatPane.tsx`

**Step 1: Read the file**

Read `frontend/src/components/builder/ChatPane.tsx`.

**Step 2: Fix the useEffect dependency**

Find the scroll effect (around lines 18-22):

```tsx
useEffect(() => {
  bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
}, [messages.length]);
```

Replace with:
```tsx
const messageCount = messages.length;
useEffect(() => {
  bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
}, [messageCount]);
```

This extracts `messages.length` into a stable primitive before the dependency array, preventing re-render spam from array reference changes.

**Step 3: Verify build**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/components/builder/ChatPane.tsx
git commit -m "fix: stabilize ChatPane scroll effect dependency"
```

---

### Task 7: Fix HomeView.tsx — Prevent Unmounted State Updates

**Files:**
- Modify: `frontend/src/components/home/HomeView.tsx`

**Step 1: Read the file**

Read `frontend/src/components/home/HomeView.tsx`.

**Step 2: Add cancellation guard to async effect**

Find the useEffect that calls `listGoals` (around lines 42-72). Ensure the `cancelled` flag is checked:

1. After the `listGoals()` call resolves
2. After the `map()` call completes
3. Before `setIsLoading(false)` in the finally block

The pattern should be:

```tsx
useEffect(() => {
  let cancelled = false;
  setIsLoading(true);

  (async () => {
    try {
      const { tasks: list } = await listGoals(50);
      if (cancelled) return;

      const mapped: Goal[] = list.map(/* ... existing mapping ... */);
      if (cancelled) return;

      setProjects(mapped);
    } catch {
      // Hydration failed
    } finally {
      if (!cancelled) {
        setIsLoading(false);
      }
    }
  })();

  return () => {
    cancelled = true;
  };
}, [setProjects]);
```

Make sure every `set*` call is guarded by `if (cancelled) return;`.

**Step 3: Verify build**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/components/home/HomeView.tsx
git commit -m "fix: guard HomeView async effect against unmounted state updates"
```

---

## Phase 2: Verify Core Loop End-to-End

### Task 8: Build Frontend and Run Locally

**Files:**
- None modified — this is a verification task

**Step 1: Build the frontend**

Run: `cd frontend && npm run build`
Expected: Build succeeds with 0 errors.

If build fails, fix the errors before proceeding. Common issues:
- Type errors from the changes above
- Import path issues
- Missing dependencies

**Step 2: Check for remaining TypeScript errors**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 3: Start the dev server**

Run: `cd frontend && npm run dev`
Expected: Dev server starts on localhost:3000 (or configured port).

Open the browser. Verify:
1. HomeView loads without console errors
2. The "What do you want to build?" prompt appears
3. No red error boundaries visible
4. Console shows 0 errors (or minimal framework warnings, not 299)

---

### Task 9: Verify Backend TypeScript Compilation

**Files:**
- None modified — verification task

**Step 1: Check backend types**

Run: `cd backend && npx tsc --noEmit`
Expected: 0 errors

If there are errors, they're pre-existing and should be documented but not fixed in this plan (unless they block deployment).

**Step 2: Check preview-worker types**

Run: `cd preview-worker && npx tsc --noEmit`
Expected: 0 errors

---

### Task 10: Deploy and Smoke Test

**Files:**
- None modified — deployment task

**Step 1: Deploy backend**

Run: `cd backend && npm run deploy`

Verify: `curl https://api.box.j--a.net/api/health` returns 200.

If the deploy command differs, check `backend/package.json` for the correct script name.

**Step 2: Deploy frontend**

Run: `cd frontend && npm run build`

Then deploy to Cloudflare Pages (check the deploy script in package.json or use wrangler pages).

Verify: Visit `https://box.j--a.net` — HomeView loads without 299 errors.

**Step 3: Smoke test core loop**

1. Sign in via Clerk
2. Type a simple task: "Create a landing page for a coffee shop"
3. Watch the intake flow (classification → questions → PRD review)
4. Approve the PRD
5. Watch execution (plan → steps → preview)
6. Verify the live preview loads in the iframe
7. Check console — should be clean (0 or near-0 errors)

If any step fails, document the failure. The fix is likely in the SSE handling or store hydration, which Tasks 1-7 should have addressed.

**Step 4: Commit evidence**

```bash
mkdir -p docs/release-evidence/2026-02-26/production
# Save screenshots or notes of smoke test results
git add docs/release-evidence/
git commit -m "docs: add release evidence for race condition fix deployment"
```

---

## Phase 3: Clean Up Dead Code

### Task 11: Audit and Remove Unused API Functions

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Step 1: Search for unused exports**

For each exported function in `api.ts`, grep the frontend codebase for usage:

```bash
# From frontend/src/lib/api.ts, check each export
cd frontend && grep -r "functionName" src/ --include="*.ts" --include="*.tsx" | grep -v "api.ts"
```

**Step 2: Comment out (don't delete) unused functions**

For any function that has 0 references outside `api.ts`, add a comment:

```typescript
// UNUSED — no frontend consumer. Keeping for API completeness.
// export async function someUnusedFunction(...) { ... }
```

Do NOT delete — the backend endpoints still exist and these functions document the API surface. Just comment them out to reduce bundle size and confusion.

**Step 3: Verify build**

Run: `cd frontend && npx tsc --noEmit && npm run build`
Expected: 0 errors, successful build.

**Step 4: Commit**

```bash
git add frontend/src/lib/api.ts
git commit -m "chore: comment out unused API client functions"
```

---

### Task 12: Remove or Fix GrowthWorkspace Empty Data

**Files:**
- Modify: `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx`

**Step 1: Read the file**

Read `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx`.

**Step 2: Add empty state handling**

If the component renders with empty data (no experiments, no funnel data), it should show a meaningful empty state instead of broken UI:

```tsx
if (!experiments.length && !funnelStages.length) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 text-secondary">
      <p className="text-lg font-medium">Growth experiments will appear here</p>
      <p className="text-sm">The Growth Lab is analyzing your funnel and generating experiments.</p>
    </div>
  );
}
```

**Step 3: Do the same for OperateWorkspace**

Read and fix `frontend/src/components/builder/workspaces/OperateWorkspace.tsx` with the same pattern — show a meaningful empty state when no runbooks/checklists exist.

**Step 4: Verify build**

Run: `cd frontend && npx tsc --noEmit`
Expected: 0 errors

**Step 5: Commit**

```bash
git add frontend/src/components/builder/workspaces/GrowthWorkspace.tsx frontend/src/components/builder/workspaces/OperateWorkspace.tsx
git commit -m "fix: add empty states to GrowthWorkspace and OperateWorkspace"
```

---

## Summary

| Phase | Tasks | What It Fixes |
|-------|-------|---------------|
| 1: Kill 299 Errors | Tasks 1-7 | 7 race conditions causing console error cascade |
| 2: Verify Core Loop | Tasks 8-10 | Confirm build, deploy, and end-to-end task execution |
| 3: Clean Up | Tasks 11-12 | Dead code, empty workspace states |

**Total: 12 tasks.** Phase 1 is the critical path. Phase 2 is verification. Phase 3 is polish.

After this plan, the core loop works: describe a task → intake → PRD → approve → execute → preview. That's the shippable product.
