# M1: Working Build Loop — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** A non-technical user can submit a business problem, approve a proposal, and receive a working app at a real URL they can share — within one hour.

**Architecture:** Two bugs block M1 completely — the preview URL is relative (browser requests `box.j--a.net/preview/xyz/` which doesn't exist) and the preview-worker has no custom domain configured. Fix the URL, deploy the worker, verify the iterate loop, and add a version indicator so users know what version is live. Zero backend schema changes. Zero new API endpoints.

**Tech Stack:** Cloudflare Workers (preview-worker), Cloudflare Workers (backend TaskOrchestrator), Next.js 14 (frontend), Wrangler CLI, D1 + R2 (already provisioned)

---

## Context: What Already Works

The multi-file build is functional. `build_frontend` in TaskOrchestrator:
- Prompts Claude to return `{"framework":"vanilla","files":[{"path":"index.html",...},{"path":"styles.css",...},{"path":"app.js",...}]}`
- Parses the JSON and uploads each file to R2 at `previews/${userId}/${previewId}/${filename}`
- Writes an index mapping at `previews/_index/${previewId}.json` → `{ prefix: "previews/userId/previewId" }`
- The preview-worker reads that index and serves files — SPA fallback (no extension → `index.html`) already implemented

What's broken: the URL it constructs and stores is `/preview/${previewId}/` (relative). The preview-worker isn't reachable because it has no route attached to `preview.box.j--a.net`.

Iterate loop: `backend/src/index.ts:933` already detects `completed + hasPreview` tasks and routes `createGoalComment` calls to `/iterate` POST → `handleIterativeUpdate(comment)` in TaskOrchestrator. `useStreamToChat` has `onPreviewUpdated` handler that cache-busts the iframe URL. This works once the URL bug is fixed.

---

## Task 1: Deploy preview-worker to `preview.box.j--a.net`

**Files:**
- Modify: `preview-worker/wrangler.toml`

**Step 1: Add route to wrangler.toml**

Edit `preview-worker/wrangler.toml` — replace the entire `[env.production]` block:

```toml
[env.production]
name = "agentbox-preview"

[[env.production.routes]]
pattern = "preview.box.j--a.net/*"
zone_name = "j--a.net"

[[env.production.r2_buckets]]
binding = "BUCKET"
bucket_name = "agentbox-workspaces"
```

**Step 2: Verify wrangler is authenticated**

```bash
cd preview-worker && npx wrangler whoami
```

Expected: shows `spencer@prettygood.work` account.

**Step 3: Dry-run to check for TypeScript errors**

```bash
npx wrangler deploy --env production --dry-run 2>&1 | tail -10
```

Expected: exits 0, no TypeScript errors. If errors appear, read and fix before continuing.

**Step 4: Deploy to production**

```bash
npx wrangler deploy --env production 2>&1
```

Expected output includes:
```
Published agentbox-preview (X.XXs)
  preview.box.j--a.net/*
```

**Step 5: Verify DNS resolves**

```bash
cd .. && curl -s -o /dev/null -w "%{http_code}" "https://preview.box.j--a.net/"
```

Expected: `404` — correct, there's no preview at the root path. Any 4xx confirms the worker is live. A connection error means DNS hasn't propagated yet (wait 30–60 seconds and retry).

**Step 6: Commit**

```bash
git add preview-worker/wrangler.toml
git commit -m "feat: add preview.box.j--a.net route to preview-worker wrangler.toml"
```

---

## Task 2: Fix Preview URL — Relative → Absolute (3 Locations)

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (lines 4710, 5173, 5422)

**Step 1: Read the three locations**

Read `backend/src/orchestrator/TaskOrchestrator.ts` around lines 4705–4715, 5168–5178, and 5418–5428 to confirm the exact text before editing.

**Step 2: Fix line 5173 (build_frontend — main app build)**

Find and replace:
```typescript
        const previewUrl = `/preview/${previewId}/`;
        const now = new Date().toISOString();
        await this.appEnv.DB.prepare(
          `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, created_at, updated_at) VALUES (?, ?, ?, ?, 'live', ?, 'index.html', ?, ?, '[]', ?, ?, ?)`
```

With:
```typescript
        const previewUrl = `https://preview.box.j--a.net/${previewId}/`;
        const now = new Date().toISOString();
        await this.appEnv.DB.prepare(
          `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, created_at, updated_at) VALUES (?, ?, ?, ?, 'live', ?, 'index.html', ?, ?, '[]', ?, ?, ?)`
```

**Step 3: Fix line 4710 (build_presentation — pitch deck)**

Find and replace:
```typescript
        const previewUrl = `/preview/${previewId}/`;
        const now = new Date().toISOString();
        await this.appEnv.DB.prepare(
          `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'live', ?, 'index.html', ?, ?, '[]', ?, ?, ?)`
```

With:
```typescript
        const previewUrl = `https://preview.box.j--a.net/${previewId}/`;
        const now = new Date().toISOString();
        await this.appEnv.DB.prepare(
          `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'live', ?, 'index.html', ?, ?, '[]', ?, ?, ?)`
```

**Step 4: Fix line 5422 (build_variants — growth variants)**

Find and replace:
```typescript
          const previewUrl = `/preview/${vpId}/`;
```

With:
```typescript
          const previewUrl = `https://preview.box.j--a.net/${vpId}/`;
```

**Step 5: Verify no other relative preview URLs remain**

```bash
grep -n "'/preview/\${" backend/src/orchestrator/TaskOrchestrator.ts
```

Expected: no output (all three fixed).

**Step 6: TypeScript check**

```bash
cd backend && npx tsc --noEmit 2>&1 | tail -10
```

Expected: exits 0, no errors.

**Step 7: Deploy backend**

```bash
npx wrangler deploy --env production 2>&1 | tail -5
```

Expected: `Published agentbox-engine` with no errors.

**Step 8: Commit**

```bash
cd ..
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "fix: preview URL now absolute (preview.box.j--a.net) — was relative, broke iframe"
```

---

## Task 3: Add Version Indicator to TopBar

**Context:** When `onPreview` fires (build complete) the store has `previewUrl` but no version number. When `onPreviewUpdated` fires (after iterate) the URL gets cache-busted. Users need to see "v1 live" or "v2 building..." — not a rollback button (no rollback API exists), just awareness of which version is live.

**Files:**
- Modify: `frontend/src/store.ts`
- Modify: `frontend/src/hooks/useStreamToChat.ts`
- Modify: `frontend/src/components/builder/TopBar.tsx`

**Step 1: Add version state to store**

In `frontend/src/store.ts`, add to the `BuilderState` interface (after the `previewLoading` line):

```typescript
  // Version tracking
  buildVersion: number | null;
  setBuildVersion: (v: number | null) => void;
```

In the `create<BuilderState>` initializer, add after `previewLoading: false`:

```typescript
  buildVersion: null,
  setBuildVersion: (v) => set({ buildVersion: v }),
```

**Step 2: Set version in useStreamToChat**

In `frontend/src/hooks/useStreamToChat.ts`, add to the hook's destructuring at the top:

```typescript
  const setBuildVersion = useStore((s) => s.setBuildVersion);
  const buildVersion = useStore((s) => s.buildVersion);
```

In the `onPreview` handler (where `setPreviewUrl` is called), add version tracking:

```typescript
      onPreview: (data) => {
        if (!mounted) return;
        setPreviewLoading(false);
        setPreviewUrl(data.previewUrl);
        setBuildVersion(1);  // ← add this line
        // ... rest of handler
```

In the `onPreviewUpdated` handler, increment:

```typescript
      onPreviewUpdated: (data) => {
        if (!mounted) return;
        const ts = Date.now();
        setPreviewUrl(`${data.previewUrl}?_t=${ts}`);
        setPreviewLoading(false);
        setBuildVersion((buildVersion ?? 1) + 1);  // ← add this line
```

Also reset version when project changes — in `useEffect` cleanup or in `setSelectedProject` action in store, add:

```typescript
  setSelectedProject: (id) => set({ selectedProjectId: id, previewUrl: null, previewLoading: false, buildVersion: null }),
```

**Step 3: Show version badge in TopBar**

In `frontend/src/components/builder/TopBar.tsx`, add `buildVersion` to the store reads at the top of the component:

```typescript
  const buildVersion = useStore((s) => s.buildVersion);
```

In the project title section (after the `<span>` that shows `projectTitle || 'Untitled'`), add the version badge:

```tsx
            <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-primary)] truncate max-w-[180px] md:max-w-[300px]">
              {projectTitle || 'Untitled'}
            </span>
            {buildVersion !== null && (
              <span className="font-mono text-[9px] uppercase tracking-[0.1em] px-1.5 py-0.5 bg-[var(--accent)] text-[var(--bg-primary)] shrink-0">
                v{buildVersion}
              </span>
            )}
```

**Step 4: Verify it renders**

```bash
cd frontend && npm run lint 2>&1 | tail -10
```

Expected: no new errors.

```bash
npx tsc --noEmit 2>&1 | tail -10
```

Expected: exits 0.

**Step 5: Commit**

```bash
cd ..
git add frontend/src/store.ts frontend/src/hooks/useStreamToChat.ts frontend/src/components/builder/TopBar.tsx
git commit -m "feat: add build version indicator to TopBar (v1, v2… on iterate)"
```

---

## Task 4: Verify Iterative Refinement Wiring

**Context:** When a task is `completed` and has a preview in D1, `backend/src/index.ts:933` routes `createGoalComment` calls to the `/iterate` POST endpoint on the Durable Object, which calls `handleIterativeUpdate(comment)`. This reads the `_manifest.json` from R2, asks Claude to patch the files, re-uploads changed files, and broadcasts `preview_updated` SSE event. `useStreamToChat.onPreviewUpdated` handles this by cache-busting the iframe URL. This should work once Task 2 is complete (URLs are absolute). This task just verifies it.

**Files:**
- Read only (no changes expected): `backend/src/index.ts` (line ~933), `backend/src/orchestrator/TaskOrchestrator.ts` (`handleIterativeUpdate`), `frontend/src/components/builder/BuilderView.tsx` (`handleSend`)

**Step 1: Read the routing logic in index.ts**

Read `backend/src/index.ts` lines 925–945. Confirm:
- `const useIterate = taskRow?.status === 'completed' && hasPreview;`
- Routed to `stub.fetch(new Request('/iterate', { method: 'POST', body: comment }))` when true

**Step 2: Read handleIterativeUpdate in TaskOrchestrator**

Search for `handleIterativeUpdate` in `backend/src/orchestrator/TaskOrchestrator.ts`. Read the full function (~line 3758). Confirm it:
1. Reads `_manifest.json` from R2
2. Sends the comment + file contents to Claude
3. Gets back a diff/patch
4. Re-uploads changed files
5. Broadcasts `preview_updated` SSE event with the (same) previewUrl

**Step 3: Read handleSend in BuilderView**

Read `frontend/src/components/builder/BuilderView.tsx`. Find `handleSend`. Confirm it calls `createGoalComment(selectedProjectId, message, 'note')` for messages sent after the build completes.

Note: intent `'note'` is fine — the backend routes to iterate based on task status (`completed` + `hasPreview`), not on the intent field. No change needed.

**Step 4: Check onPreviewUpdated in useStreamToChat**

Confirm `useStreamToChat.ts` has:

```typescript
      onPreviewUpdated: (data) => {
        if (!mounted) return;
        const ts = Date.now();
        setPreviewUrl(`${data.previewUrl}?_t=${ts}`);
        setPreviewLoading(false);
```

If `onPreviewUpdated` is missing, add it. If it exists, no change needed.

**Step 5: If all wiring is confirmed correct, commit a no-change confirmation comment**

If no code changes are needed, skip commit. If any wiring issues are found, fix them and commit:

```bash
git commit -m "fix: wire iterate loop correctly for completed tasks with preview"
```

---

## Task 5: End-to-End Smoke Test

**Goal:** Run a complete build from prompt to working URL. This is verification, not implementation.

**Step 1: Open the app in a browser**

Navigate to `https://box.j--a.net`. Sign in with the Spencer account.

**Step 2: Submit a minimal test prompt**

In the chat input, type:
```
Build a simple task tracker — a to-do list app where I can add tasks, mark them complete, and delete them. Keep it simple.
```

Click Send.

**Step 3: Observe the build flow**

Watch for:
- [ ] A plan appears in the chat as a checklist (steps with pending → running → completed states)
- [ ] Steps animate as they complete
- [ ] After `build_frontend` step completes: `onPreview` fires, iframe loads in right pane
- [ ] "v1" badge appears in TopBar next to project title
- [ ] The app at `https://preview.box.j--a.net/prev_XXXXXX/` is a working to-do list

**Step 4: Test the share URL**

Open `https://preview.box.j--a.net/prev_XXXXXX/` in an incognito window.

Expected: loads without auth, shows the to-do app.

**Step 5: Test iterative refinement**

With the task marked `completed`, type in chat:
```
Add a due date field to each task
```

Expected:
- AI responds with a message describing the change
- `onPreviewUpdated` fires
- "v2" badge appears in TopBar
- iframe refreshes with the updated app

**Step 6: Verify build time**

The entire flow (prompt to working URL) should complete in under 60 minutes. If it takes longer, note the slow step and open a follow-up task.

**Step 7: If any step fails, create a targeted bug-fix task**

Do not treat test failures as "close enough." If the iframe doesn't load, or the version badge doesn't appear, or iterate doesn't fire — create a separate task with the specific failure and fix it before declaring M1 done.

---

## What This Does NOT Cover (M2 and beyond)

- **Custom domain purchase** — user buys a domain through AgentBox and it points to their preview. This is M2.
- **Rollback button** — no rollback API exists in backend. Will be added in M2 alongside checkpoint-aware UI.
- **Conversational intake** — the consultative onboarding flow replacing the current goal form. M2.
- **Zero-friction onboarding** — Stripe payment gate, self-serve signup. M2.
- **Grow/Operate engines** — M3/M4.
- **Human-in-loop marketplace** — M5.
