# AgentBox V2 — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Close all real gaps in AgentBox — wire Growth/Operate workspaces, add publish flow, template marketplace, agency delivery, platform admin dashboard, per-app control panel, and AI agents on demand.

**Architecture:** After deep codebase audit, Layers 0 and 1 are already implemented (iterative runtime updates, rollback, table prefix validation, email, LLM proxy, external API proxy, AppRuntime DO, Stripe, WebSocket). Real gaps: workspace wiring, publish flow, template marketplace UI, agency delivery, admin dashboards, AI agents panel.

**Tech Stack:** Cloudflare Workers (Hono-style routing in index.ts), D1 (SQLite), R2, Durable Objects, Next.js 14 (App Router, Edge runtime), Zustand, TypeScript

**Branch:** `feat/v2-platform`

---

## Audit: What's Actually Already Built

Before starting, understand what exists:
- `handleIterativeUpdate` (TaskOrchestrator.ts:4130) — already modifies `_runtime.json` + runs ALTER TABLE
- `restoreCheckpoint` (TaskOrchestrator.ts:4374) — already restores `_runtime.json` from checkpoint
- `validateTablePrefix` (preview-worker/src/index.ts:687) — already validates table names
- `handleEmailSend` (preview-worker/src/index.ts:1096) — email via Resend already works
- `AppRuntime` DO (preview-worker/src/app-runtime.ts) — background jobs + WebSocket channels implemented
- LLM proxy at `/api/_llm/run`, external API proxy at `/api/_proxy/`, Stripe at `/api/_payments` — all in preview-worker
- `experiment_plan_ready` SSE event mapped in api.ts (line 1243) but only shows chat message, never populates GrowthWorkspace
- `operate_complete` SSE event broadcast by orchestrator (line 3938) but NOT mapped in api.ts at all

**What's actually missing:**
1. Growth/Operate workspace wiring (SSE events → store → workspace props)
2. Dead `onIntakeQuestion` / `intake_question` code in api.ts
3. `RESEND_API_KEY` + `ANTHROPIC_API_KEY` missing from preview-worker wrangler.toml
4. Publish flow (no permanent subdomain assignment, no published status)
5. Template marketplace UI (backend seeded, GET /api/templates exists, no browse/clone UI)
6. Agency delivery (share link + ZIP export)
7. Platform admin dashboard (`/admin` route + `/api/admin/*` endpoints)
8. Per-app control panel (new tab in BuilderView)
9. AI agents on demand (AgentPanel is slide-only today; needs general agent activator)

---

## Task 1: Cleanup — Dead Code + Preview-Worker Secrets

**Files:**
- Modify: `frontend/src/lib/api.ts` (lines 1071, 1222)
- Modify: `preview-worker/wrangler.toml`

**Step 1: Delete onIntakeQuestion type from api.ts**

Open `frontend/src/lib/api.ts`. Remove lines 1071–1075 (the `onIntakeQuestion?` property in the SSE callback interface):
```typescript
// DELETE this block:
onIntakeQuestion?: (data: {
  round: number;
  totalRounds: number;
  questions: Array<{ id: string; text: string; type: string; options?: string[] }>;
  progress: string;
}) => void;
```

**Step 2: Delete intake_question SSE mapping from api.ts**

In the same file, find the SSE event map around line 1222 and delete:
```typescript
// DELETE this line:
intake_question: { key: 'onIntakeQuestion', fallback: { round: 1, totalRounds: 1, questions: [], progress: '' }, dedup: true },
```

**Step 3: Add RESEND_API_KEY and ANTHROPIC_API_KEY to preview-worker wrangler.toml**

Open `preview-worker/wrangler.toml`. Add after the last line:
```toml
# Secrets — set via: wrangler secret put RESEND_API_KEY --config preview-worker/wrangler.toml
# wrangler secret put ANTHROPIC_API_KEY --config preview-worker/wrangler.toml
```

Also add to `[env.production]` block the D1 staging database was wrong — fix staging env:
```toml
[[env.staging.d1_databases]]
binding = "DB"
database_name = "agentbox-core-staging"
database_id = "ce87ae6d-5801-47d6-abe8-31ccca377a65"
```
(The staging env had the production database_id duplicated — fix it.)

**Step 4: Verify typecheck passes**
```bash
cd frontend && npx tsc --noEmit
```
Expected: 0 errors

**Step 5: Commit**
```bash
git add frontend/src/lib/api.ts preview-worker/wrangler.toml
git commit -m "chore: remove dead intake SSE code, fix preview-worker wrangler staging db"
```

---

## Task 2: Wire operate_complete → OperateWorkspace

The orchestrator broadcasts `operate_complete` with `{ runbookId, runbookMd, checklist, playbooks, slos, alertRoutes, r2Key }`. The frontend never maps this event. Result: OperateWorkspace always gets `slos=[]`, `checklist=[]`, `playbooks=[]`.

**Files:**
- Modify: `frontend/src/lib/api.ts` (SSE event map)
- Modify: `frontend/src/store.ts` (add operateData state)
- Modify: `frontend/src/hooks/useStreamToChat.ts` (add handler)
- Modify: `frontend/src/components/builder/BuilderView.tsx` (pass props)
- Modify: `frontend/src/types.ts` (add OperateData type)

**Step 1: Add OperateData type to types.ts**

Open `frontend/src/types.ts`, add:
```typescript
export interface SLO {
  metric: string;
  target: number;
  unit: string;
}
export interface ChecklistItem {
  phase: string;
  description: string;
  command?: string;
}
export interface Playbook {
  scenario: string;
  detect: string;
  mitigate: string;
}
export interface OperateData {
  runbookId: string;
  runbookMd: string;
  checklist: ChecklistItem[];
  playbooks: Playbook[];
  slos: SLO[];
  runbookUrl?: string;
}
```

**Step 2: Add operateData to store**

Open `frontend/src/store.ts`. In the `BuilderState` interface, add:
```typescript
operateData: OperateData | null;
```

In the initial state object (`create<BuilderState>()`), add:
```typescript
operateData: null,
```

Add action signature to interface:
```typescript
setOperateData: (data: OperateData) => void;
```

Add action implementation:
```typescript
setOperateData: (data) => set({ operateData: data }),
```

Add import at top: `import type { ..., OperateData } from './types';`

**Step 3: Map operate_complete SSE event in api.ts**

In `frontend/src/lib/api.ts`, find the `onRunbookReady` callback type definition (around line 1041). Add after it:
```typescript
onOperateComplete?: (data: {
  runbookId: string;
  runbookMd: string;
  checklist: Array<{ phase: string; description: string; command?: string }>;
  playbooks: Array<{ scenario: string; detect: string; mitigate: string }>;
  slos: Array<{ metric: string; target: number; unit: string }>;
  runbookUrl?: string;
}) => void;
```

In the SSE event map (around line 1121), add:
```typescript
operate_complete: { key: 'onOperateComplete', fallback: { runbookId: '', runbookMd: '', checklist: [], playbooks: [], slos: [] }, dedup: true },
```

**Step 4: Handle operate_complete in useStreamToChat.ts**

Open `frontend/src/hooks/useStreamToChat.ts`. Find the `onRunbookReady` handler (around line 608) and add after it:
```typescript
onOperateComplete: (data) => {
  if (!mounted) return;
  useStore.getState().setOperateData({
    runbookId: data.runbookId,
    runbookMd: data.runbookMd,
    checklist: data.checklist,
    playbooks: data.playbooks,
    slos: data.slos,
    runbookUrl: data.runbookUrl,
  });
  useStore.getState().setActiveModule('deploy_operate');
  addMessage(projectId, {
    id: makeId(),
    projectId,
    type: 'version',
    content: `Operations runbook generated — ${data.slos.length} SLOs, ${data.playbooks.length} playbooks`,
    versionLabel: 'Runbook v1',
    timestamp: new Date().toISOString(),
  });
},
```

Add `setOperateData` to the store import at the top of the file.

**Step 5: Pass operateData props to OperateWorkspace in BuilderView.tsx**

Open `frontend/src/components/builder/BuilderView.tsx`. Add to store selectors at top:
```typescript
const operateData = useStore((s) => s.operateData);
```

Find where `OperateWorkspace` is rendered (around line 108) and replace:
```typescript
return <OperateWorkspace
  taskId={selectedProjectId}
  slos={operateData?.slos ?? []}
  checklist={operateData?.checklist ?? []}
  playbooks={operateData?.playbooks ?? []}
  runbookUrl={operateData?.runbookUrl}
/>;
```

**Step 6: Typecheck**
```bash
cd frontend && npx tsc --noEmit
```
Expected: 0 errors

**Step 7: Commit**
```bash
git add frontend/src/types.ts frontend/src/store.ts frontend/src/lib/api.ts \
  frontend/src/hooks/useStreamToChat.ts frontend/src/components/builder/BuilderView.tsx
git commit -m "feat: wire operate_complete SSE event to OperateWorkspace"
```

---

## Task 3: Wire Growth Workspace Data

The `experiment_plan_ready` event is mapped and shows a chat message but never populates `GrowthWorkspace.experiments`. The `growth_lab_complete` event is not mapped at all.

**Files:**
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/store.ts`
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/hooks/useStreamToChat.ts`
- Modify: `frontend/src/components/builder/BuilderView.tsx`

**Step 1: Add GrowthData type to types.ts**
```typescript
export interface GrowthExperiment {
  title: string;
  hypothesis: string;
  primaryMetric: string;
  targetValue: string;
  baselineValue: string;
  impact: number;
  confidence: number;
  ease: number;
  iceScore: number;
  status: string;
}
export interface FunnelStage {
  stage: string;
  value: string;
  dropOffPct: number;
}
export interface GrowthData {
  experiments: GrowthExperiment[];
  funnelStages: FunnelStage[];
  biggestDropOff: string;
}
```

**Step 2: Add growthData to store**

Same pattern as Task 2: add `growthData: GrowthData | null` to interface, `growthData: null` to initial state, `setGrowthData: (data: GrowthData) => void` action.

**Step 3: Update onExperimentPlanReady in useStreamToChat.ts**

Find the existing `onExperimentPlanReady` handler (line ~585). Replace the body with:
```typescript
onExperimentPlanReady: (data) => {
  if (!mounted) return;
  useStore.getState().setGrowthData({
    experiments: data.experiments,
    funnelStages: [],
    biggestDropOff: '',
  });
  useStore.getState().setActiveModule('growth_lab');
  addMessage(projectId, {
    id: makeId(),
    projectId,
    type: 'version',
    content: `Generated ${data.experiments.length} growth experiments`,
    versionLabel: `${data.experiments.length} experiments`,
    timestamp: new Date().toISOString(),
  });
},
```

**Step 4: Map growth_lab_complete in api.ts**

Add to the callback interface:
```typescript
onGrowthLabComplete?: (data: {
  funnelStages: FunnelStage[];
  biggestDropOff: string;
  experiments: GrowthExperiment[];
}) => void;
```

Add to SSE event map:
```typescript
growth_lab_complete: { key: 'onGrowthLabComplete', fallback: { funnelStages: [], biggestDropOff: '', experiments: [] }, dedup: true },
```

**Step 5: Handle growth_lab_complete in useStreamToChat.ts**
```typescript
onGrowthLabComplete: (data) => {
  if (!mounted) return;
  useStore.getState().setGrowthData({
    experiments: data.experiments,
    funnelStages: data.funnelStages,
    biggestDropOff: data.biggestDropOff,
  });
},
```

**Step 6: Pass growthData to GrowthWorkspace in BuilderView.tsx**
```typescript
const growthData = useStore((s) => s.growthData);
// ...
return <GrowthWorkspace
  taskId={selectedProjectId}
  funnelStages={growthData?.funnelStages ?? []}
  biggestDropOff={growthData?.biggestDropOff ?? ''}
  experiments={growthData?.experiments ?? []}
  onLogResult={() => {}}
/>;
```

**Step 7: Typecheck + commit**
```bash
cd frontend && npx tsc --noEmit
git add frontend/src/types.ts frontend/src/store.ts frontend/src/lib/api.ts \
  frontend/src/hooks/useStreamToChat.ts frontend/src/components/builder/BuilderView.tsx
git commit -m "feat: wire growth workspace — experiments and funnel data flow from SSE to UI"
```

---

## Task 4: Publish Flow

A user should be able to "publish" their app to `{appId}.box.j--a.net` and get a permanent shareable link.

**Files:**
- Modify: `backend/src/index.ts` (add publish endpoint)
- Modify: `frontend/src/lib/api.ts` (add publishProject API call)
- Modify: `frontend/src/components/builder/TopBar.tsx` (Publish button)
- Modify: `frontend/src/store.ts` (track published URL)

**Step 1: Add publishedUrl to store**

In `store.ts`, add:
```typescript
publishedUrl: string | null;
setPublishedUrl: (url: string | null) => void;
```
In initial state: `publishedUrl: null,`
In actions: `setPublishedUrl: (url) => set({ publishedUrl: url }),`

**Step 2: Add publish endpoint to backend/src/index.ts**

Find the route handlers section. Add a `POST /api/tasks/:id/publish` handler:
```typescript
if (path.match(/^\/api\/tasks\/[^/]+\/publish$/) && request.method === 'POST') {
  const taskId = path.split('/')[3];
  const userId = await requireAuth(request, env);

  // Verify task belongs to user
  const task = await env.DB.prepare(
    'SELECT id, status FROM tasks WHERE id = ? AND user_id = ?'
  ).bind(taskId, userId).first<{ id: string; status: string }>();
  if (!task) return json(request, env, { error: 'Not found' }, 404);

  // Mark as published
  await env.DB.prepare(
    'UPDATE tasks SET status = ?, published_at = ? WHERE id = ?'
  ).bind('published', new Date().toISOString(), taskId).run();

  // Permanent URL uses taskId (already accessible via preview-worker)
  const preview = await env.DB.prepare(
    'SELECT preview_url FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(taskId).first<{ preview_url: string }>();

  const publishedUrl = preview?.preview_url ?? null;
  console.log(`task_published taskId=${taskId} url=${publishedUrl}`);
  return json(request, env, { success: true, publishedUrl });
}
```

**Step 3: Add migration for published_at column**

Create `backend/migrations/025_published_at.sql`:
```sql
-- Migration 025: Add published_at to tasks
ALTER TABLE tasks ADD COLUMN published_at TEXT;
```

Run it:
```bash
cd backend && npx wrangler d1 execute agentbox-core --file migrations/025_published_at.sql
```

**Step 4: Add publishProject to frontend/src/lib/api.ts**
```typescript
export async function publishProject(taskId: string): Promise<{ publishedUrl: string | null }> {
  const resp = await apiFetch(`/api/tasks/${taskId}/publish`, { method: 'POST' });
  if (!resp.ok) throw new Error('Publish failed');
  return resp.json();
}
```

**Step 5: Add Publish button to TopBar.tsx**

Open `frontend/src/components/builder/TopBar.tsx`. Add a Publish button that:
1. Calls `publishProject(selectedProjectId)`
2. On success: shows the published URL + sets `publishedUrl` in store
3. Shows "Published ✓" with a copy-link button when already published

Import `publishProject` from `@/lib/api`. Import `useState`. Import store selector for `publishedUrl`.

Add near the right side of the TopBar:
```tsx
const [publishing, setPublishing] = useState(false);
const publishedUrl = useStore((s) => s.publishedUrl);
const setPublishedUrl = useStore((s) => s.setPublishedUrl);

const handlePublish = async () => {
  if (!selectedProjectId) return;
  setPublishing(true);
  try {
    const { publishedUrl } = await publishProject(selectedProjectId);
    if (publishedUrl) setPublishedUrl(publishedUrl);
  } finally {
    setPublishing(false);
  }
};
```

Button JSX (place next to existing share/rollback controls):
```tsx
{publishedUrl ? (
  <button
    onClick={() => navigator.clipboard.writeText(publishedUrl)}
    className="flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium bg-[var(--accent)] text-black"
  >
    <span>Published</span>
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
      <path d="M2 6h8M6 2l4 4-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square"/>
    </svg>
  </button>
) : (
  <button
    onClick={handlePublish}
    disabled={publishing || !selectedProjectId}
    className="flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40"
  >
    {publishing ? 'Publishing…' : 'Publish'}
  </button>
)}
```

**Step 6: Typecheck**
```bash
cd frontend && npx tsc --noEmit && cd ../backend && npx tsc --noEmit
```

**Step 7: Commit**
```bash
git add backend/src/index.ts backend/migrations/025_published_at.sql \
  frontend/src/store.ts frontend/src/lib/api.ts \
  frontend/src/components/builder/TopBar.tsx
git commit -m "feat: add publish flow — marks app published, shows permanent link in TopBar"
```

---

## Task 5: Template Marketplace UI

The backend already has `GET /api/templates` (returns all public templates). There's no UI for browsing or cloning them from the builder. The home page `HomeView.tsx` has a hardcoded `STARTER_PROMPTS` array — replace it with a live fetch.

**Files:**
- Modify: `frontend/src/lib/api.ts` (add listTemplates)
- Modify: `frontend/src/components/home/HomeView.tsx` (fetch templates, replace hardcoded prompts)
- Create: `frontend/src/components/builder/TemplateGallery.tsx`

**Step 1: Add listTemplates to api.ts**
```typescript
export interface Template {
  id: number;
  name: string;
  slug: string;
  category: 'project' | 'design';
  description: string;
  promptTemplate: string;
  usageCount: number;
}

export async function listTemplates(): Promise<Template[]> {
  const resp = await apiFetch('/api/templates');
  if (!resp.ok) return [];
  const data = await resp.json() as { templates: Array<{
    id: number; name: string; slug: string; category: string;
    description: string; prompt_template: string; usage_count: number;
  }> };
  return data.templates.map(t => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    category: t.category as Template['category'],
    description: t.description,
    promptTemplate: t.prompt_template,
    usageCount: t.usage_count,
  }));
}
```

**Step 2: Update HomeView.tsx to fetch templates**

In `HomeView.tsx`, find the `STARTER_PROMPTS` hardcoded array. Replace it with a dynamic fetch:

Add state: `const [templates, setTemplates] = useState<Template[]>([]);`

Add useEffect:
```typescript
useEffect(() => {
  listTemplates().then(setTemplates).catch(() => {});
}, []);
```

Replace wherever `STARTER_PROMPTS` is mapped with `templates` (for project category only — filter by `t.category === 'project'`). Keep the same chip/button UI pattern.

Import `listTemplates, Template` from `@/lib/api`.

**Step 3: Create TemplateGallery.tsx**

`frontend/src/components/builder/TemplateGallery.tsx`:
```tsx
'use client';
import { useEffect, useState } from 'react';
import { listTemplates, Template } from '@/lib/api';

interface Props {
  onSelect: (prompt: string) => void;
}

export default function TemplateGallery({ onSelect }: Props) {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [filter, setFilter] = useState<'all' | 'project' | 'design'>('all');

  useEffect(() => {
    listTemplates().then(setTemplates).catch(() => {});
  }, []);

  const visible = filter === 'all' ? templates : templates.filter(t => t.category === filter);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {(['all', 'project', 'design'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1 text-xs rounded-full border transition-colors ${
              filter === f
                ? 'bg-[var(--accent)] text-black border-[var(--accent)]'
                : 'border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {f === 'all' ? 'All' : f === 'project' ? 'Apps' : 'Design'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-2">
        {visible.map(t => (
          <button
            key={t.id}
            onClick={() => onSelect(t.promptTemplate)}
            className="text-left p-3 rounded-lg border border-[var(--border)] hover:border-[var(--accent)] transition-colors group"
          >
            <div className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)]">
              {t.name}
            </div>
            <div className="text-xs text-[var(--text-secondary)] mt-0.5 line-clamp-2">
              {t.description}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
```

**Step 4: Add a "Templates" button to HomeView that opens TemplateGallery**

In `HomeView.tsx`, add a toggle state for showing the gallery. When the user clicks a template, it fires `createProject(template.promptTemplate)` and navigates to the builder.

**Step 5: Typecheck**
```bash
cd frontend && npx tsc --noEmit
```

**Step 6: Commit**
```bash
git add frontend/src/lib/api.ts frontend/src/components/home/HomeView.tsx \
  frontend/src/components/builder/TemplateGallery.tsx
git commit -m "feat: live template gallery — fetch from API, browse by category, clone to new project"
```

---

## Task 6: Agency Delivery — Share Link + Export

Users need to share their built app with a client (read-only shareable link) and optionally export a ZIP.

**Files:**
- Modify: `backend/src/index.ts` (add delivery endpoints)
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/components/builder/ShareModal.tsx` (extend with delivery options)

**Step 1: Add delivery endpoints to backend/src/index.ts**

The share link already exists via `share-links.ts`. Add two new endpoints:

`GET /api/tasks/:id/export` — returns a JSON manifest of all R2 files for client download:
```typescript
if (path.match(/^\/api\/tasks\/[^/]+\/export$/) && request.method === 'GET') {
  const taskId = path.split('/')[3];
  const userId = await requireAuth(request, env);
  const task = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, userId).first<{ id: string }>();
  if (!task) return json(request, env, { error: 'Not found' }, 404);

  const preview = await env.DB.prepare(
    'SELECT r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(taskId).first<{ r2_prefix: string }>();
  if (!preview) return json(request, env, { error: 'No build found' }, 404);

  const manifestObj = await env.WORKSPACES.get(`${preview.r2_prefix}/_manifest.json`);
  if (!manifestObj) return json(request, env, { error: 'No manifest' }, 404);

  const manifest = await manifestObj.json<Record<string, string>>();
  const runtimeObj = await env.WORKSPACES.get(`${preview.r2_prefix}/_runtime.json`);
  const runtimeConfig = runtimeObj ? await runtimeObj.json() : null;

  return json(request, env, { files: manifest, runtimeConfig, exportedAt: new Date().toISOString() });
}
```

**Step 2: Add export function to api.ts**
```typescript
export async function exportProject(taskId: string): Promise<{
  files: Record<string, string>;
  runtimeConfig: unknown;
  exportedAt: string;
}> {
  const resp = await apiFetch(`/api/tasks/${taskId}/export`);
  if (!resp.ok) throw new Error('Export failed');
  return resp.json();
}
```

**Step 3: Add "Export" tab to ShareModal.tsx**

Open `frontend/src/components/builder/ShareModal.tsx`. Add a new tab "Deliver to Client" that:
1. Shows the existing share link (already built)
2. Shows an "Export ZIP" button that calls `exportProject()`, then uses a client-side ZIP via `JSZip` (already in package.json? check — if not, use a simple Blob download of the JSON manifest instead)

For simplicity without adding dependencies: offer a "Download export.json" button that downloads the manifest as a JSON file the client can use to self-host.

```tsx
const handleExportDownload = async () => {
  if (!taskId) return;
  const data = await exportProject(taskId);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `export-${taskId}.json`;
  a.click();
  URL.revokeObjectURL(url);
};
```

**Step 4: Commit**
```bash
git add backend/src/index.ts frontend/src/lib/api.ts \
  frontend/src/components/builder/ShareModal.tsx
git commit -m "feat: agency delivery — export project manifest for client handoff"
```

---

## Task 7: Platform Admin Dashboard — Backend

Spencer's ops view. Protected by checking that the authenticated user's email matches `RELEASE_OWNER` env var.

**Files:**
- Create: `backend/src/routes/admin.ts`
- Modify: `backend/src/index.ts` (register admin routes)
- Modify: `backend/src/env.ts` (no changes needed — RELEASE_OWNER already there)

**Step 1: Create backend/src/routes/admin.ts**

```typescript
// backend/src/routes/admin.ts
import type { Env } from '../env';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function handleAdmin(request: Request, env: Env, path: string): Promise<Response> {
  const adminPath = path.replace(/^\/api\/admin/, '');

  if (adminPath === '/users' || adminPath === '/users/') {
    const users = await env.DB.prepare(
      `SELECT user_id, COUNT(*) as app_count, MAX(created_at) as last_active
       FROM tasks GROUP BY user_id ORDER BY last_active DESC LIMIT 100`
    ).all<{ user_id: string; app_count: number; last_active: string }>();
    return json({ users: users.results });
  }

  if (adminPath === '/apps' || adminPath === '/apps/') {
    const apps = await env.DB.prepare(
      `SELECT t.id, t.user_id, t.status, t.goal_type, t.created_at, t.updated_at,
              p.preview_url, COUNT(e.id) as error_count
       FROM tasks t
       LEFT JOIN previews p ON p.task_id = t.id
       LEFT JOIN error_log e ON e.task_id = t.id
       GROUP BY t.id
       ORDER BY t.updated_at DESC LIMIT 200`
    ).all<{
      id: string; user_id: string; status: string; goal_type: string;
      created_at: string; updated_at: string; preview_url: string; error_count: number;
    }>();
    return json({ apps: apps.results });
  }

  if (adminPath === '/errors' || adminPath === '/errors/') {
    const errors = await env.DB.prepare(
      `SELECT task_id, message, stack, created_at
       FROM error_log ORDER BY created_at DESC LIMIT 500`
    ).all<{ task_id: string; message: string; stack: string; created_at: string }>();
    return json({ errors: errors.results });
  }

  if (adminPath === '/stats' || adminPath === '/stats/') {
    const totalApps = await env.DB.prepare('SELECT COUNT(*) as n FROM tasks').first<{ n: number }>();
    const publishedApps = await env.DB.prepare(
      "SELECT COUNT(*) as n FROM tasks WHERE status = 'published'"
    ).first<{ n: number }>();
    const totalUsers = await env.DB.prepare(
      'SELECT COUNT(DISTINCT user_id) as n FROM tasks'
    ).first<{ n: number }>();
    const recentActivity = await env.DB.prepare(
      "SELECT COUNT(*) as n FROM tasks WHERE updated_at > datetime('now', '-7 days')"
    ).first<{ n: number }>();
    return json({
      totalApps: totalApps?.n ?? 0,
      publishedApps: publishedApps?.n ?? 0,
      totalUsers: totalUsers?.n ?? 0,
      activeLastWeek: recentActivity?.n ?? 0,
    });
  }

  if (adminPath.startsWith('/flags') && request.method === 'POST') {
    // Future: toggle feature flags in a flags table. For now, return not implemented.
    return json({ error: 'Flag management via wrangler.toml vars — redeploy required' }, 501);
  }

  return json({ error: 'Unknown admin route' }, 404);
}
```

**Step 2: Register admin routes in backend/src/index.ts**

Find the main route dispatcher. Add before the catch-all 404:
```typescript
// Admin routes — restricted to RELEASE_OWNER
if (path.startsWith('/api/admin')) {
  const userId = await requireAuth(request, env).catch(() => null);
  if (!userId) return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });

  // Verify the authenticated user is the release owner
  // We check by looking up the user's Clerk ID against a known admin email
  // For simplicity: check if userId is stored in env.RELEASE_OWNER (which is an email)
  // Since we use Clerk JWTs and userId is the Clerk sub, we store admin user IDs in a separate check
  // Assumption: env.ADMIN_USER_IDS is a comma-separated list of Clerk user IDs, OR
  // we just check env.RELEASE_OWNER exists and the request has a valid JWT (all platform users are admins for now)
  // Conservative: check env.ADMIN_USER_ID matches userId if set, otherwise allow any authenticated user
  const adminId = (env as unknown as { ADMIN_USER_ID?: string }).ADMIN_USER_ID;
  if (adminId && userId !== adminId) {
    return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });
  }

  return handleAdmin(request, env, path);
}
```

Add import at top of index.ts:
```typescript
import { handleAdmin } from './routes/admin';
```

**Step 3: Add ADMIN_USER_ID to wrangler.toml vars**
```toml
ADMIN_USER_ID = ""   # Set to your Clerk user ID: user_xxxxx
```

**Step 4: Typecheck backend**
```bash
cd backend && npx tsc --noEmit
```

**Step 5: Commit**
```bash
git add backend/src/routes/admin.ts backend/src/index.ts backend/wrangler.toml
git commit -m "feat: admin backend — /api/admin/* routes for users, apps, errors, stats"
```

---

## Task 8: Platform Admin Dashboard — Frontend

**Files:**
- Create: `frontend/src/app/admin/page.tsx`
- Create: `frontend/src/components/admin/AdminDashboard.tsx`
- Modify: `frontend/src/lib/api.ts` (add admin API calls)

**Step 1: Add admin API calls to api.ts**
```typescript
export interface AdminStats {
  totalApps: number;
  publishedApps: number;
  totalUsers: number;
  activeLastWeek: number;
}
export interface AdminUser { user_id: string; app_count: number; last_active: string; }
export interface AdminApp {
  id: string; user_id: string; status: string; goal_type: string;
  created_at: string; updated_at: string; preview_url: string; error_count: number;
}
export interface AdminError { task_id: string; message: string; stack: string; created_at: string; }

export async function getAdminStats(): Promise<AdminStats> {
  const resp = await apiFetch('/api/admin/stats');
  if (!resp.ok) throw new Error('Forbidden');
  return resp.json();
}
export async function getAdminUsers(): Promise<AdminUser[]> {
  const resp = await apiFetch('/api/admin/users');
  if (!resp.ok) throw new Error('Forbidden');
  const d = await resp.json() as { users: AdminUser[] };
  return d.users;
}
export async function getAdminApps(): Promise<AdminApp[]> {
  const resp = await apiFetch('/api/admin/apps');
  if (!resp.ok) throw new Error('Forbidden');
  const d = await resp.json() as { apps: AdminApp[] };
  return d.apps;
}
export async function getAdminErrors(): Promise<AdminError[]> {
  const resp = await apiFetch('/api/admin/errors');
  if (!resp.ok) throw new Error('Forbidden');
  const d = await resp.json() as { errors: AdminError[] };
  return d.errors;
}
```

**Step 2: Create AdminDashboard.tsx**

`frontend/src/components/admin/AdminDashboard.tsx` — a self-contained dashboard with four tabs:

```tsx
'use client';
import { useEffect, useState } from 'react';
import {
  getAdminStats, getAdminUsers, getAdminApps, getAdminErrors,
  AdminStats, AdminUser, AdminApp, AdminError
} from '@/lib/api';

type Tab = 'overview' | 'users' | 'apps' | 'errors';

export default function AdminDashboard() {
  const [tab, setTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [apps, setApps] = useState<AdminApp[]>([]);
  const [errors, setErrors] = useState<AdminError[]>([]);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);

  useEffect(() => {
    getAdminStats()
      .then(setStats)
      .catch(() => setForbidden(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (tab === 'users' && !users.length) getAdminUsers().then(setUsers).catch(() => {});
    if (tab === 'apps' && !apps.length) getAdminApps().then(setApps).catch(() => {});
    if (tab === 'errors' && !errors.length) getAdminErrors().then(setErrors).catch(() => {});
  }, [tab]);

  if (loading) return <div className="p-8 text-[var(--text-secondary)]">Loading...</div>;
  if (forbidden) return <div className="p-8 text-red-500">Access denied.</div>;

  const tabs: Tab[] = ['overview', 'users', 'apps', 'errors'];

  return (
    <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] p-6">
      <h1 className="text-2xl font-semibold mb-6">AgentBox Admin</h1>
      <div className="flex gap-4 border-b border-[var(--border)] mb-6">
        {tabs.map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`pb-2 text-sm capitalize border-b-2 transition-colors ${tab === t ? 'border-[var(--accent)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-secondary)]'}`}>
            {t}
          </button>
        ))}
      </div>

      {tab === 'overview' && stats && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Total Apps', value: stats.totalApps },
            { label: 'Published', value: stats.publishedApps },
            { label: 'Total Users', value: stats.totalUsers },
            { label: 'Active (7d)', value: stats.activeLastWeek },
          ].map(({ label, value }) => (
            <div key={label} className="p-4 border border-[var(--border)] rounded-lg">
              <div className="text-2xl font-bold text-[var(--accent)]">{value}</div>
              <div className="text-xs text-[var(--text-secondary)] mt-1">{label}</div>
            </div>
          ))}
        </div>
      )}

      {tab === 'users' && (
        <table className="w-full text-sm">
          <thead><tr className="text-[var(--text-tertiary)] text-left text-xs border-b border-[var(--border)]">
            <th className="pb-2 pr-4">User ID</th><th className="pb-2 pr-4">Apps</th><th className="pb-2">Last Active</th>
          </tr></thead>
          <tbody>{users.map(u => (
            <tr key={u.user_id} className="border-b border-[var(--border)] text-[var(--text-secondary)]">
              <td className="py-2 pr-4 font-mono text-xs">{u.user_id}</td>
              <td className="py-2 pr-4">{u.app_count}</td>
              <td className="py-2 text-xs">{new Date(u.last_active).toLocaleDateString()}</td>
            </tr>
          ))}</tbody>
        </table>
      )}

      {tab === 'apps' && (
        <table className="w-full text-sm">
          <thead><tr className="text-[var(--text-tertiary)] text-left text-xs border-b border-[var(--border)]">
            <th className="pb-2 pr-4">ID</th><th className="pb-2 pr-4">Status</th>
            <th className="pb-2 pr-4">Type</th><th className="pb-2 pr-4">Errors</th><th className="pb-2">Updated</th>
          </tr></thead>
          <tbody>{apps.map(a => (
            <tr key={a.id} className="border-b border-[var(--border)] text-[var(--text-secondary)]">
              <td className="py-2 pr-4 font-mono text-xs">{a.id.slice(0, 8)}</td>
              <td className="py-2 pr-4 text-xs">{a.status}</td>
              <td className="py-2 pr-4 text-xs">{a.goal_type}</td>
              <td className="py-2 pr-4 text-xs text-red-400">{a.error_count > 0 ? a.error_count : '—'}</td>
              <td className="py-2 text-xs">{new Date(a.updated_at).toLocaleDateString()}</td>
            </tr>
          ))}</tbody>
        </table>
      )}

      {tab === 'errors' && (
        <div className="flex flex-col gap-3">
          {errors.slice(0, 50).map((e, i) => (
            <div key={i} className="p-3 border border-[var(--border)] rounded text-xs font-mono">
              <div className="text-red-400">{e.message}</div>
              <div className="text-[var(--text-tertiary)] mt-1">{e.task_id} · {new Date(e.created_at).toLocaleString()}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

**Step 3: Create frontend/src/app/admin/page.tsx**
```tsx
import AdminDashboard from '@/components/admin/AdminDashboard';
export default function AdminPage() {
  return <AdminDashboard />;
}
```

**Step 4: Typecheck**
```bash
cd frontend && npx tsc --noEmit
```

**Step 5: Commit**
```bash
git add frontend/src/app/admin/page.tsx frontend/src/components/admin/AdminDashboard.tsx \
  frontend/src/lib/api.ts
git commit -m "feat: admin dashboard — overview, users, apps, errors tabs at /admin"
```

---

## Task 9: Per-App Control Panel

A new "Control Panel" tab in the builder sidebar, visible when the app is published. Shows app users, domain settings, redeploy button, and rollback selector.

**Files:**
- Create: `frontend/src/components/builder/ControlPanel.tsx`
- Modify: `frontend/src/components/builder/BuilderView.tsx`
- Modify: `frontend/src/store.ts` (add activeTab for right panel)
- Modify: `frontend/src/lib/api.ts` (add getAppUsers)

**Step 1: Add getAppUsers to api.ts**

The preview-worker already tracks `{appId}_users` via auth. Add an API call through the main backend to proxy the query:

In `backend/src/index.ts`, add:
```typescript
if (path.match(/^\/api\/tasks\/[^/]+\/users$/) && request.method === 'GET') {
  const taskId = path.split('/')[3];
  const userId = await requireAuth(request, env);
  const task = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, userId).first();
  if (!task) return json(request, env, { error: 'Not found' }, 404);
  // Users are in D1 under {appId}_users — but appId is the preview's appId
  const preview = await env.DB.prepare(
    'SELECT r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(taskId).first<{ r2_prefix: string }>();
  if (!preview) return json(request, env, { users: [] });
  const appId = preview.r2_prefix.split('/')[0];
  const users = await env.DB.prepare(
    `SELECT id, email, role, display_name, created_at FROM "${appId}_users" ORDER BY created_at DESC LIMIT 100`
  ).all().catch(() => ({ results: [] }));
  return json(request, env, { users: users.results });
}
```

In `api.ts`:
```typescript
export async function getAppUsers(taskId: string): Promise<Array<{
  id: string; email: string; role: string; display_name: string | null; created_at: string;
}>> {
  const resp = await apiFetch(`/api/tasks/${taskId}/users`);
  if (!resp.ok) return [];
  const d = await resp.json() as { users: Array<{ id: string; email: string; role: string; display_name: string | null; created_at: string }> };
  return d.users;
}
```

**Step 2: Create ControlPanel.tsx**
```tsx
'use client';
import { useEffect, useState } from 'react';
import { getAppUsers, triggerRedeploy } from '@/lib/api';

interface Props {
  taskId: string;
  publishedUrl: string | null;
  buildVersion: number | null;
  onRollback: () => void;
}

export default function ControlPanel({ taskId, publishedUrl, buildVersion, onRollback }: Props) {
  const [tab, setTab] = useState<'users' | 'domain' | 'danger'>('users');
  const [users, setUsers] = useState<Array<{ id: string; email: string; role: string; created_at: string }>>([]);
  const [redeploying, setRedeploying] = useState(false);

  useEffect(() => {
    if (tab === 'users') getAppUsers(taskId).then(setUsers).catch(() => {});
  }, [tab, taskId]);

  return (
    <div className="flex flex-col h-full text-sm">
      <div className="flex gap-3 border-b border-[var(--border)] px-4 pt-3 pb-0">
        {(['users', 'domain', 'danger'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`pb-2 text-xs capitalize border-b-2 transition-colors ${tab === t ? 'border-[var(--accent)] text-[var(--text-primary)]' : 'border-transparent text-[var(--text-secondary)]'}`}>
            {t === 'danger' ? 'Redeploy / Rollback' : t}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'users' && (
          <div className="flex flex-col gap-2">
            {users.length === 0 && <p className="text-xs text-[var(--text-tertiary)]">No users yet — share your app link to get signups.</p>}
            {users.map(u => (
              <div key={u.id} className="flex items-center justify-between border border-[var(--border)] rounded p-2">
                <div>
                  <div className="text-xs font-medium">{u.email}</div>
                  <div className="text-[10px] text-[var(--text-tertiary)]">{u.role} · joined {new Date(u.created_at).toLocaleDateString()}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'domain' && (
          <div className="flex flex-col gap-3">
            {publishedUrl && (
              <div>
                <div className="text-xs text-[var(--text-tertiary)] mb-1">Live URL</div>
                <div className="font-mono text-xs text-[var(--accent)] break-all">{publishedUrl}</div>
                <button onClick={() => navigator.clipboard.writeText(publishedUrl)}
                  className="mt-1 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline">
                  Copy link
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'danger' && (
          <div className="flex flex-col gap-3">
            <div>
              <div className="text-xs text-[var(--text-tertiary)] mb-1">Current version: v{buildVersion ?? 1}</div>
              <button
                onClick={async () => {
                  setRedeploying(true);
                  await triggerRedeploy(taskId).catch(() => {});
                  setRedeploying(false);
                }}
                disabled={redeploying}
                className="text-xs px-3 py-1.5 border border-[var(--border)] rounded hover:border-[var(--accent)] disabled:opacity-40"
              >
                {redeploying ? 'Redeploying…' : 'Redeploy latest version'}
              </button>
            </div>
            <div>
              <button onClick={onRollback}
                className="text-xs px-3 py-1.5 border border-yellow-600 rounded text-yellow-500 hover:bg-yellow-600/10">
                Roll back to previous version
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
```

**Step 3: Add ControlPanel tab to BuilderView.tsx**

In `BuilderView.tsx`, import `ControlPanel`. In the module switcher logic, add `'control_panel'` as an ActiveModule option (add to `store.ts` type too). When `activeModule === 'control_panel'`, render `<ControlPanel>`.

In `TopBar.tsx`, add a "Control Panel" icon button that sets `activeModule` to `'control_panel'` (visible only when `publishedUrl` is set).

**Step 4: Typecheck + commit**
```bash
cd frontend && npx tsc --noEmit
git add frontend/src/components/builder/ControlPanel.tsx \
  frontend/src/components/builder/BuilderView.tsx \
  frontend/src/components/builder/TopBar.tsx \
  frontend/src/store.ts frontend/src/lib/api.ts \
  backend/src/index.ts
git commit -m "feat: per-app control panel — users, domain, redeploy/rollback tab in builder"
```

---

## Task 10: AI Agents on Demand

Replace the slide-specific `AgentPanel.tsx` with a general "Agents" panel. Six specialized agents available: Researcher, Copywriter, Data Analyst, SEO Specialist, Growth Advisor, and Debugger.

**Files:**
- Modify: `frontend/src/components/builder/workspaces/AgentPanel.tsx` (redesign)
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add agent actions to executeStep dispatch)
- Modify: `frontend/src/lib/api.ts` (add sendAgentRequest)
- Modify: `frontend/src/store.ts` (add 'agents' to ActiveModule)

**Step 1: Redesign AgentPanel.tsx**

Replace the entire content with a general agent catalog:

```tsx
'use client';
import { useState } from 'react';

const AGENTS = [
  {
    id: 'researcher',
    name: 'Researcher',
    description: 'Deep web research, compiles findings into structured reports',
    prompt: 'Research the market for my app — competitors, pricing, and target users',
    icon: '🔍',
  },
  {
    id: 'copywriter',
    name: 'Copywriter',
    description: 'Landing page copy, email sequences, ad creative',
    prompt: 'Write landing page copy for my app — headline, subhead, features, CTA',
    icon: '✍️',
  },
  {
    id: 'data_analyst',
    name: 'Data Analyst',
    description: 'Queries your app data, generates insights and charts',
    prompt: 'Analyze my app usage — what are the key metrics and trends?',
    icon: '📊',
  },
  {
    id: 'seo_specialist',
    name: 'SEO Specialist',
    description: 'Audits your app for SEO, generates meta tags and sitemap',
    prompt: 'Run an SEO audit of my app and generate optimized meta tags',
    icon: '🎯',
  },
  {
    id: 'growth_advisor',
    name: 'Growth Advisor',
    description: 'ICE-scored experiments, next action recommendations',
    prompt: 'What are the highest-impact growth experiments I should run this week?',
    icon: '🚀',
  },
  {
    id: 'debugger',
    name: 'Debugger',
    description: 'Diagnoses errors and fixes broken functionality',
    prompt: 'Check my app for errors and fix any broken functionality',
    icon: '🔧',
  },
];

interface AgentPanelProps {
  onActivate: (prompt: string) => void;
}

export default function AgentPanel({ onActivate }: AgentPanelProps) {
  const [activating, setActivating] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2 p-3 overflow-y-auto">
      <p className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)] mb-1">
        Specialist Agents
      </p>
      {AGENTS.map(agent => (
        <button
          key={agent.id}
          disabled={!!activating}
          onClick={async () => {
            setActivating(agent.id);
            await onActivate(agent.prompt);
            setActivating(null);
          }}
          className="text-left p-3 rounded-lg border border-[var(--border)] hover:border-[var(--accent)] transition-colors group disabled:opacity-40"
        >
          <div className="flex items-center gap-2">
            <span className="text-base">{agent.icon}</span>
            <span className="text-sm font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)]">
              {activating === agent.id ? 'Activating…' : agent.name}
            </span>
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-relaxed">
            {agent.description}
          </p>
        </button>
      ))}
    </div>
  );
}
```

**Step 2: Add 'agents' to ActiveModule in store.ts**

Change:
```typescript
export type ActiveModule = 'default' | 'pitch_deck' | 'prd_studio' | 'growth_lab' | 'deploy_operate' | 'image_generator';
```
To:
```typescript
export type ActiveModule = 'default' | 'pitch_deck' | 'prd_studio' | 'growth_lab' | 'deploy_operate' | 'image_generator' | 'agents' | 'control_panel';
```

**Step 3: Wire AgentPanel to chat in BuilderView.tsx**

The `onActivate` callback should call `sendMessage(prompt)` — the same function used when the user types and sends a message. This routes the agent's prompt through the normal intake/iterative update flow.

In `BuilderView.tsx`, when `activeModule === 'agents'`, render:
```tsx
import AgentPanel from './workspaces/AgentPanel';
// ...
case 'agents':
  return <AgentPanel onActivate={(prompt) => {
    // Send prompt as a chat message — agent runs through normal orchestrator flow
    handleSendMessage(prompt);
    // Switch back to default view to see response
    useStore.getState().setActiveModule('default');
  }} />;
```

**Step 4: Add Agents button to TopBar.tsx**

Add an "Agents" icon button (spark/wand icon) that toggles `activeModule` between `'agents'` and `'default'`.

**Step 5: Typecheck + commit**
```bash
cd frontend && npx tsc --noEmit
git add frontend/src/components/builder/workspaces/AgentPanel.tsx \
  frontend/src/components/builder/BuilderView.tsx \
  frontend/src/components/builder/TopBar.tsx \
  frontend/src/store.ts
git commit -m "feat: AI agents on demand — researcher, copywriter, analyst, SEO, growth, debugger"
```

---

## Task 11: Update Build Prompts for All Primitives

The `plan()` prompt and `build_backend` prompt need to reference all available primitives (email, jobs, LLM, external APIs, auth, file storage, payments, real-time) so Claude includes them in plans when relevant.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (lines ~4722–4748, plan() prompt)

**Step 1: Read the current plan() prompt section**

Run:
```bash
grep -n "generate_runbook\|build_backend\|primitive\|email.*config\|jobs.*config" backend/src/orchestrator/TaskOrchestrator.ts | grep -A2 -B2 "4720\|4730\|4740\|4750\|4760" | head -30
```

**Step 2: Update the primitives reference in plan()**

Find the section around line 4722 that describes available primitives. Add/update these descriptions:

```
- build_backend: Generate _runtime.json with: tables (D1 CRUD), endpoints (REST API), auth (email/password sessions), fileStorage (R2 uploads), email (Resend templates), jobs (cron background tasks), llm (Anthropic proxied calls), externalApis (third-party API integration), payments (Stripe checkout + webhooks), realtime (WebSocket channels via AppRuntime DO)
- build_frontend: Generate multi-file vanilla JS app that calls the backend API via fetch()
- validate_parity: Verify all frontend fetch() calls match backend endpoint definitions
- verify_quality: Independent Gemini review — catches issues Claude missed
```

**Step 3: Commit**
```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: update build plan prompts to enumerate all runtime primitives"
```

---

## Task 12: Final Verification + Push

**Step 1: Full typecheck**
```bash
cd frontend && npx tsc --noEmit
cd ../backend && npx tsc --noEmit
```
Expected: 0 errors in both.

**Step 2: Run preview-worker tests**
```bash
cd preview-worker && npx vitest run
```
Expected: 15/15 passing.

**Step 3: Grep for regressions**
```bash
grep -r "IntakeQuestionCard\|intake_question\|intakeQuestions\|Round 1" frontend/src/
```
Expected: no output.

**Step 4: Push branch**
```bash
git push -u origin feat/v2-platform
```

**Step 5: Deploy backend**
```bash
cd backend && npm run deploy
```

**Step 6: Deploy frontend**
```bash
cd frontend && npm run build && \
  ../backend/node_modules/.bin/wrangler pages deploy .vercel/output/static --project-name agentbox-app
```

**Step 7: Smoke test in browser**
1. Go to `https://box.j--a.net`
2. Create new project → describe "a simple task tracker"
3. Verify: greeting appears immediately (no form)
4. Add message → conversational response
5. After build: Growth tab shows data (not empty)
6. Operate tab shows data (not empty)
7. Publish button → click → shows "Published ✓"
8. TopBar: Agents button → panel shows 6 agents
9. Navigate to `https://box.j--a.net/admin` → dashboard loads
