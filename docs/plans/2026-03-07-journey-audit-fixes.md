# Journey Audit Fixes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix all 5 remaining journey audit gaps (GAP-001, 003, 004, 005, 006) so the platform UX matches the product vision.

**Architecture:** GAP-001 and GAP-005 are copy-only changes in ChatInput and TopBar. GAP-003 threads `changedFiles` through the ChatMessage type and renders them. GAP-006 adds an Export button to the TopBar. GAP-004 adds a backend endpoint to transition a plan_only task to build without creating a new project.

**Tech Stack:** TypeScript, React, Next.js, Zustand, Cloudflare Workers (D1 + Durable Objects)

---

### Task 1: GAP-001 — Update mode labels in ChatInput

**Files:**
- Modify: `frontend/src/components/builder/ChatInput.tsx:25-29`

**Step 1: Update the GOAL_TYPES array**

Change lines 25-29 from:
```typescript
const GOAL_TYPES: { key: GoalType; label: string; description: string }[] = [
  { key: 'build', label: 'Create App', description: 'Turn your idea into a working web app' },
  { key: 'grow', label: 'Get Users', description: 'Landing pages, A/B tests, marketing copy' },
  { key: 'operate', label: 'Run It', description: 'Monitoring, runbooks, maintenance automation' },
];
```

To:
```typescript
const GOAL_TYPES: { key: GoalType; label: string; description: string }[] = [
  { key: 'build', label: 'Build App', description: 'Turn your idea into a working web app' },
  { key: 'grow', label: 'Grow Users', description: 'Growth experiments, ad creative, and funnel analysis' },
  { key: 'operate', label: 'Stay Live', description: 'Runbooks, monitoring, and incident playbooks' },
];
```

**Step 2: Verify the UI renders correctly**

Run: `cd frontend && npm run dev`
Open `http://localhost:3000`. On the home screen, the three mode buttons should read "Build App", "Grow Users", "Stay Live" with their updated descriptions.

**Step 3: Commit**

```bash
git add frontend/src/components/builder/ChatInput.tsx
git commit -m "fix(ux): update mode labels — 'Grow Users' and 'Stay Live' replace ambiguous names"
```

---

### Task 2: GAP-005 — Update workspace labels in TopBar

**Files:**
- Modify: `frontend/src/components/builder/TopBar.tsx:317,335,348-349,354`

**Step 1: Update "Panel" label to "Controls"**

In `TopBar.tsx`, find the control panel toggle button (around line 317). Change the text content:
```
Panel
```
to:
```
Controls
```

**Step 2: Update "Grow" label to "Growth"**

Find the growth workspace toggle button (around line 335). Change the text content:
```
Grow
```
to:
```
Growth
```

Also update the title attribute (line 330) from:
```
title="Get Users — Growth experiments and landing pages"
```
to:
```
title="Grow Users — Growth experiments and funnel analysis"
```

**Step 3: Update "Operate" label to "Monitor"**

Find the operate workspace toggle button (around line 354). Change the text content:
```
Operate
```
to:
```
Monitor
```

Also update the title attribute (line 348) from:
```
title="Run It — Monitoring, runbooks, and maintenance"
```
to:
```
title="Stay Live — Monitoring, runbooks, and incident playbooks"
```

**Step 4: Verify the TopBar renders correctly**

Run the dev server. Navigate to any project in BuilderView. The workspace toggles should now read: "Image", "Agents", "Controls", "Growth", "Monitor".

**Step 5: Commit**

```bash
git add frontend/src/components/builder/TopBar.tsx
git commit -m "fix(ux): update workspace labels — Controls, Growth, Monitor replace terse names"
```

---

### Task 3: GAP-003 — Show changed files after iterative update

**Files:**
- Modify: `frontend/src/types.ts:241-270` (ChatMessage interface)
- Modify: `frontend/src/hooks/useStreamToChat.ts:295-303`
- Modify: `frontend/src/components/builder/ChatMessage.tsx:143-165`

**Step 1: Add `changedFiles` to the ChatMessage interface**

In `frontend/src/types.ts`, find the `ChatMessage` interface (line 241). After the `previewUrl?: string;` field (line 250), add:

```typescript
  changedFiles?: string[];
```

**Step 2: Pass changedFiles through in useStreamToChat**

In `frontend/src/hooks/useStreamToChat.ts`, find the `preview_updated` handler (around line 295-303). The version message is created with `versionLabel`. Add the `changedFiles` field:

Change:
```typescript
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: data.explanation || 'Preview updated',
          versionLabel: version ? `v${version}` : `Updated ${data.changedFiles?.length || 0} file(s)`,
          previewUrl: data.previewUrl,
          timestamp: new Date().toISOString(),
        });
```

To:
```typescript
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'version',
          content: data.explanation || 'Preview updated',
          versionLabel: version ? `v${version}` : `Updated ${data.changedFiles?.length || 0} file(s)`,
          previewUrl: data.previewUrl,
          changedFiles: data.changedFiles,
          timestamp: new Date().toISOString(),
        });
```

**Step 3: Render the file list in ChatMessage**

In `frontend/src/components/builder/ChatMessage.tsx`, find the version message renderer (lines 143-165). After the existing `<div>` that shows the version label and Open link, add a file list:

Replace the entire version block:
```tsx
  if (message.type === 'version') {
    return (
      <div className="animate-message-enter flex justify-center py-3">
        <div className="flex items-center gap-3 border border-[var(--border)] px-4 py-2">
          <div className="h-2 w-2 bg-[var(--success)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)]">
            {message.versionLabel || 'Preview ready'}
          </span>
          {message.previewUrl && (
            <a
              href={message.previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)] transition-colors hover:text-[var(--accent-hover)]"
            >
              Open
            </a>
          )}
        </div>
      </div>
    );
  }
```

With:
```tsx
  if (message.type === 'version') {
    return (
      <div className="animate-message-enter flex flex-col items-center py-3 gap-1">
        <div className="flex items-center gap-3 border border-[var(--border)] px-4 py-2">
          <div className="h-2 w-2 bg-[var(--success)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)]">
            {message.versionLabel || 'Preview ready'}
          </span>
          {message.previewUrl && (
            <a
              href={message.previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)] transition-colors hover:text-[var(--accent-hover)]"
            >
              Open
            </a>
          )}
        </div>
        {message.changedFiles && message.changedFiles.length > 0 && (
          <div className="flex flex-col items-center gap-0.5">
            {message.changedFiles.map((f) => (
              <span key={f} className="font-mono text-[9px] text-[var(--text-tertiary)]">{f}</span>
            ))}
          </div>
        )}
      </div>
    );
  }
```

**Step 4: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors.

**Step 5: Commit**

```bash
git add frontend/src/types.ts frontend/src/hooks/useStreamToChat.ts frontend/src/components/builder/ChatMessage.tsx
git commit -m "feat(ux): show changed file names after iterative updates"
```

---

### Task 4: GAP-006 — Add Export button to TopBar

**Files:**
- Modify: `frontend/src/components/builder/TopBar.tsx`

**Step 1: Add the export handler and state**

In `TopBar.tsx`, find the existing state declarations (around line 36-42). Add:

```typescript
const [exporting, setExporting] = useState(false);
```

Add the import for `exportProjectZip` at the top of the file. Find the existing imports from `@/lib/api` or add a new import:

```typescript
import { exportProjectZip } from '@/lib/api';
```

Add the handler function near the other handlers (around line 119):

```typescript
const handleExport = async () => {
  if (!selectedProjectId || exporting) return;
  setExporting(true);
  try {
    const { downloadUrl } = await exportProjectZip(selectedProjectId);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `source-${selectedProjectId.slice(0, 8)}.zip`;
    a.click();
  } catch (e) {
    console.error('export_zip_error', e);
  } finally {
    setExporting(false);
  }
};
```

**Step 2: Add the Export button to the UI**

Find the Share button in the TopBar (around line 380-395). Add the Export button immediately before it:

```tsx
{selectedProjectId && (
  <button
    onClick={handleExport}
    disabled={exporting}
    className="flex items-center gap-1.5 border border-[var(--border)] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] active:scale-95 disabled:opacity-50"
    aria-label="Export source files"
    title="Download your app's source files"
  >
    <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
      <path d="M5 1v6M3 5l2 2 2-2M1 8h8" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
    </svg>
    {exporting ? 'Exporting...' : 'Export'}
  </button>
)}
```

**Step 3: Verify the button appears**

Run the dev server. Navigate to a project in BuilderView. The TopBar should now show an "Export" button with a download icon next to the Share button.

**Step 4: Commit**

```bash
git add frontend/src/components/builder/TopBar.tsx
git commit -m "feat(ux): add Export button to TopBar for direct source file download"
```

---

### Task 5: GAP-004 — Plan approval continues same project (backend)

**Files:**
- Modify: `backend/src/index.ts` (add route)
- Modify: `frontend/src/lib/api.ts` (add API function)
- Modify: `frontend/src/components/builder/ChatMessage.tsx:340-362`

**Step 1: Add the backend endpoint**

In `backend/src/index.ts`, find the route handling section. Add a new route near the existing task routes (look for the pattern `if (path.match(/^\/api\/tasks\/[\w-]+\/...$/)`):

```typescript
// POST /api/tasks/:id/approve-plan — transition a plan_only task to build
if (path.match(/^\/api\/tasks\/[\w-]+\/approve-plan$/) && request.method === 'POST') {
  const taskId = path.split('/')[3];
  const requestContext = await requireAuth(request, env);

  // Verify the task exists and belongs to this user
  const task = await env.DB.prepare(
    'SELECT id, goal_type, user_id FROM tasks WHERE id = ?'
  ).bind(taskId).first() as { id: string; goal_type: string; user_id: string } | null;

  if (!task) return json(request, env, { error: 'Task not found' }, 404);
  if (task.user_id !== requestContext.userId) return json(request, env, { error: 'Forbidden' }, 403);
  if (task.goal_type !== 'plan_only') return json(request, env, { error: 'Task is not in plan_only state' }, 400);

  // Update the task to build
  await env.DB.prepare(
    'UPDATE tasks SET goal_type = ?, status = ?, updated_at = ? WHERE id = ?'
  ).bind('build', 'queued', new Date().toISOString(), taskId).run();

  // Kick off the orchestrator
  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
  ctx.waitUntil(orchestrator.fetch(new Request('https://internal/start', { method: 'POST' })));

  console.log(`plan_approved taskId=${taskId} userId=${requestContext.userId}`);
  return json(request, env, { id: taskId, status: 'queued', goalType: 'build' });
}
```

**Step 2: Add the frontend API function**

In `frontend/src/lib/api.ts`, add the `approvePlan` function near the other task-related functions:

```typescript
export async function approvePlan(taskId: string): Promise<{ id: string; status: string; goalType: string }> {
  const res = await authedFetch(`/api/tasks/${taskId}/approve-plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (!res.ok) throw new Error(`approvePlan failed: ${res.status}`);
  return res.json();
}
```

**Step 3: Update the plan approval handler in ChatMessage**

In `frontend/src/components/builder/ChatMessage.tsx`, find `handleApprovePlan` (lines 340-362). Replace it:

From:
```typescript
    const handleApprovePlan = async () => {
      if (message.approvalStatus === 'approved') return;
      try {
        const planProjectId = message.projectId;
        const res = await createGoal(message.content, message.content.slice(0, 60), 'build');
        updateMessage(planProjectId, message.id, { approvalStatus: 'approved' });
        // Add the new build project and navigate to it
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
        // Remove the plan_only project from the sidebar so it doesn't become a ghost entry.
        // The backend record is preserved; only the client-side list is cleaned up.
        removeProject(planProjectId);
        setSelectedProject(res.id);
      } catch { /* ignore */ }
    };
```

To:
```typescript
    const handleApprovePlan = async () => {
      if (message.approvalStatus === 'approved') return;
      try {
        const projectId = message.projectId;
        await approvePlan(projectId);
        updateMessage(projectId, message.id, { approvalStatus: 'approved' });
        // Update the existing project in-place — no new project, no removal
        const updateProject = useStore.getState().updateProject;
        updateProject(projectId, { type: 'build', status: 'queued' });
      } catch { /* ignore */ }
    };
```

**Step 4: Add the import for `approvePlan`**

In `ChatMessage.tsx`, find the import from `@/lib/api` (line 9):

```typescript
import { completeHumanTask as completeHumanTaskApi, createGoal, sendIntakeAction, createPaymentIntent } from '@/lib/api';
```

Add `approvePlan` and remove `createGoal` if it's no longer used elsewhere in this file:

```typescript
import { completeHumanTask as completeHumanTaskApi, createGoal, sendIntakeAction, createPaymentIntent, approvePlan } from '@/lib/api';
```

(Keep `createGoal` in the import — it may be used by other code in the same file. Only remove it if a search confirms no other usage.)

**Step 5: Verify the `updateProject` action exists in the store**

Check that `useStore` has an `updateProject` action. Search `frontend/src/store.ts` for `updateProject`. If it exists, use it. If not, you'll need to add it:

```typescript
updateProject: (id: string, partial: Partial<Goal>) =>
  set((s) => ({
    projects: s.projects.map((p) => p.id === id ? { ...p, ...partial, updatedAt: new Date().toISOString() } : p),
  })),
```

**Step 6: Verify TypeScript compiles**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors.

Run: `cd backend && npx tsc --noEmit` (or `npx wrangler deploy --dry-run`)
Expected: No errors.

**Step 7: Commit**

```bash
git add backend/src/index.ts frontend/src/lib/api.ts frontend/src/components/builder/ChatMessage.tsx frontend/src/store.ts
git commit -m "feat: plan approval continues same project instead of creating new one"
```

---

### Task 6: Update audit file and push

**Files:**
- Modify: `docs/audits/2026-03-07-journey-audit.md`

**Step 1: Update gap statuses**

In the prioritized fix list at the bottom of the audit file, mark the fixed gaps:

```
1.  **P0 - GAP-001:** ~~Rename "Grow" and "Operate" modes to be more descriptive.~~ FIXED
2.  **P1 - GAP-002:** ~~Add a "What's Next?" component to the post-build experience.~~ FIXED (previously)
3.  **P1 - GAP-003:** ~~Display the list of changed files after an iterative update.~~ FIXED
4.  **P2 - GAP-004:** ~~Change the "Plan Mode" approval flow to not create a new project.~~ FIXED
5.  **P2 - GAP-005:** ~~Improve the discoverability of the different workspaces.~~ FIXED
6.  **P2 - GAP-006:** ~~Make the "Download Source Files" feature more prominent.~~ FIXED
7.  **P1 - GAP-007:** Fix the presentation/pitch deck pipeline — DO NOT TOUCH, handled separately.
```

**Step 2: Commit**

```bash
git add docs/audits/2026-03-07-journey-audit.md
git commit -m "docs: mark journey audit gaps 001-006 as fixed"
```

**Step 3: Push to deploy**

```bash
git push origin main
```
