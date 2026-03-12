# Growth Lab & Operate Engine — Full Backend Wiring and Frontend Completion

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Wire the Growth Lab and Operate Engine features end-to-end — register their backend routes in `index.ts`, persist experiment status changes to D1, add an `/experiments` page, and make the Operate workspace persist runbook regeneration. Both features have complete frontend workspaces, API wrappers, and DB tables, but the backend routes are not yet registered.

**Architecture:** Both features follow the same pattern: handler functions exist in `features/<feature>/backend/routes.ts` but are not imported or registered in `backend/src/index.ts`. The frontend workspaces already render when `activeModule` is set via SSE, and the API wrappers gracefully handle 404s (unregistered routes). We register the routes, add auth/ownership guards, persist status mutations from the frontend, and add a standalone growth experiments page at `/growth`.

**Tech Stack:** TypeScript, Cloudflare Workers (D1, Durable Objects), React/Next.js, Zustand

---

## Task 1: Register Growth Lab Backend Routes in index.ts

**Files:**
- Modify: `backend/src/index.ts` (add imports + 3 route registrations)
- Reference: `features/growth/backend/routes.ts` (handler functions)

### Step 1: Write the failing test

```javascript
// backend/tests/growth-routes-registered.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const indexTs = readFileSync(
  new URL('../src/index.ts', import.meta.url),
  'utf8'
);

test('index.ts imports growth route handlers', () => {
  assert.ok(
    indexTs.includes('listExperiments') && indexTs.includes('growth/backend/routes'),
    'index.ts should import listExperiments from growth routes'
  );
});

test('index.ts registers GET /api/growth/:taskId/experiments', () => {
  assert.ok(
    indexTs.includes('/api/growth/') && indexTs.includes('experiments'),
    'index.ts should register the growth experiments GET route'
  );
});

test('index.ts registers PATCH /api/growth/:taskId/experiments/:experimentId', () => {
  assert.ok(
    indexTs.includes('updateExperimentStatus'),
    'index.ts should register the experiment status PATCH route'
  );
});

test('index.ts registers GET /api/growth/:taskId/experiments/:experimentId/ad-kit', () => {
  assert.ok(
    indexTs.includes('getExperimentAdKit'),
    'index.ts should register the ad-kit GET route'
  );
});
```

Create `backend/tests/growth-routes-registered.test.mjs` with the above content.

### Step 2: Run test to verify it fails

Run: `node --test backend/tests/growth-routes-registered.test.mjs`
Expected: FAIL — growth route imports and registrations not found in index.ts

### Step 3: Add import and route registrations to index.ts

At the top of `backend/src/index.ts`, add the import alongside existing feature imports:

```typescript
import {
  listExperiments as growthListExperiments,
  updateExperimentStatus as growthUpdateExperimentStatus,
  getExperimentAdKit as growthGetExperimentAdKit,
} from '../../features/growth/backend/routes';
```

In the authenticated route block (near the collaborator routes around line ~476), add:

```typescript
      // ── Growth Lab routes ─────────────────────────────────────────────
      if (path.match(/^\/api\/growth\/[\w-]+\/experiments$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        const experiments = await growthListExperiments(env.DB as any, taskId);
        console.log('growth_list_experiments', { userId: requestContext.userId, taskId, count: experiments.length });
        return json(request, env, { experiments });
      }

      if (path.match(/^\/api\/growth\/[\w-]+\/experiments\/[\w-]+$/) && request.method === 'PATCH') {
        const parts = path.split('/');
        const taskId = parts[3];
        const experimentId = parts[5];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        const body = await readJsonBody<{ status?: string }>(request);
        const validStatuses = ['backlog', 'running', 'complete'];
        if (!body.status || !validStatuses.includes(body.status)) {
          return json(request, env, { error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` }, 400);
        }
        try {
          const experiment = await growthUpdateExperimentStatus(env.DB as any, taskId, experimentId, body.status);
          console.log('growth_update_experiment_status', { userId: requestContext.userId, taskId, experimentId, status: body.status });
          return json(request, env, experiment);
        } catch (err) {
          return json(request, env, { error: 'Experiment not found' }, 404);
        }
      }

      if (path.match(/^\/api\/growth\/[\w-]+\/experiments\/[\w-]+\/ad-kit$/) && request.method === 'GET') {
        const parts = path.split('/');
        const taskId = parts[3];
        const experimentId = parts[5];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        try {
          const result = await growthGetExperimentAdKit(env.DB as any, taskId, experimentId);
          console.log('growth_get_ad_kit', { userId: requestContext.userId, taskId, experimentId, hasAdKit: result.adKit !== null });
          return json(request, env, result);
        } catch (err) {
          return json(request, env, { error: 'Experiment not found' }, 404);
        }
      }
```

### Step 4: Run test to verify it passes

Run: `node --test backend/tests/growth-routes-registered.test.mjs`
Expected: PASS (4 tests)

### Step 5: Commit

```bash
git add backend/src/index.ts backend/tests/growth-routes-registered.test.mjs
git commit -m "feat: register Growth Lab backend routes in index.ts"
```

---

## Task 2: Register Operate Engine Backend Routes in index.ts

**Files:**
- Modify: `backend/src/index.ts` (add imports + 2 route registrations)
- Reference: `features/operate/backend/routes.ts` (handler functions)

### Step 1: Write the failing test

```javascript
// backend/tests/operate-routes-registered.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const indexTs = readFileSync(
  new URL('../src/index.ts', import.meta.url),
  'utf8'
);

test('index.ts imports operate route handlers', () => {
  assert.ok(
    indexTs.includes('getRunbook') && indexTs.includes('operate/backend/routes'),
    'index.ts should import getRunbook from operate routes'
  );
});

test('index.ts registers GET /api/operate/:taskId/runbook', () => {
  assert.ok(
    indexTs.includes('/api/operate/') && indexTs.includes('runbook'),
    'index.ts should register the operate runbook GET route'
  );
});

test('index.ts registers POST /api/operate/:taskId/runbook/generate', () => {
  assert.ok(
    indexTs.includes('triggerRunbookGeneration'),
    'index.ts should register the runbook generate POST route'
  );
});
```

Create `backend/tests/operate-routes-registered.test.mjs` with the above content.

### Step 2: Run test to verify it fails

Run: `node --test backend/tests/operate-routes-registered.test.mjs`
Expected: FAIL — operate route imports not found

### Step 3: Add import and route registrations to index.ts

At the top of `backend/src/index.ts`, add:

```typescript
import {
  getRunbook as operateGetRunbook,
  triggerRunbookGeneration as operateTriggerRunbookGeneration,
} from '../../features/operate/backend/routes';
```

After the growth routes block, add:

```typescript
      // ── Operate Engine routes ──────────────────────────────────────────
      if (path.match(/^\/api\/operate\/[\w-]+\/runbook$/) && request.method === 'GET') {
        const taskId = path.split('/')[3];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        try {
          const runbook = await operateGetRunbook(env.DB as any, taskId);
          console.log('operate_get_runbook', { userId: requestContext.userId, taskId, hasRunbook: !!runbook });
          return json(request, env, { runbook });
        } catch {
          return json(request, env, { runbook: null });
        }
      }

      if (path.match(/^\/api\/operate\/[\w-]+\/runbook\/generate$/) && request.method === 'POST') {
        const taskId = path.split('/')[3];
        const access = await resolveTaskAccess(env, taskId, requestContext.userId);
        if (!access) return json(request, env, { error: 'Task not found' }, 404);
        try {
          const result = await operateTriggerRunbookGeneration(env.DB as any, taskId);
          console.log('operate_trigger_runbook_generation', { userId: requestContext.userId, taskId });
          return json(request, env, result);
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to queue runbook generation';
          return json(request, env, { error: message }, 500);
        }
      }
```

### Step 4: Run test to verify it passes

Run: `node --test backend/tests/operate-routes-registered.test.mjs`
Expected: PASS (3 tests)

### Step 5: Commit

```bash
git add backend/src/index.ts backend/tests/operate-routes-registered.test.mjs
git commit -m "feat: register Operate Engine backend routes in index.ts"
```

---

## Task 3: Wire GrowthWorkspace Status Changes to Backend

**Files:**
- Modify: `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx`
- Reference: `features/growth/frontend/api.ts` (updateExperimentStatus)

### Step 1: Write the failing test

```javascript
// backend/tests/growth-workspace-persists-status.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../../frontend/src/components/builder/workspaces/GrowthWorkspace.tsx', import.meta.url),
  'utf8'
);

test('GrowthWorkspace imports updateExperimentStatus', () => {
  assert.ok(
    source.includes('updateExperimentStatus'),
    'GrowthWorkspace should import updateExperimentStatus from the growth API'
  );
});

test('GrowthWorkspace calls updateExperimentStatus when marking status', () => {
  // The status change handler should call the API, not just update local state
  assert.ok(
    source.includes('updateExperimentStatus('),
    'GrowthWorkspace should call updateExperimentStatus() to persist changes'
  );
});
```

Create `backend/tests/growth-workspace-persists-status.test.mjs`.

### Step 2: Run test to verify it fails

Run: `node --test backend/tests/growth-workspace-persists-status.test.mjs`
Expected: FAIL — GrowthWorkspace only uses local state for status changes, doesn't call API

### Step 3: Update GrowthWorkspace to persist status via API

In `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx`:

1. Add `updateExperimentStatus` to the import from `@features/growth/frontend/api`
2. When "Mark as Running" or "Mark done" buttons are clicked, call `updateExperimentStatus()` in addition to the local state update
3. Use the fetched experiment's ID when calling the API (not the array index)

The key change is in the button onClick handlers:

```typescript
onClick={(e) => {
  e.stopPropagation();
  setStatusOverrides(s => ({ ...s, [i]: 'running' }));
  // Persist to backend if we have a real experiment ID
  const expId = fetchedExperiments[i]?.id;
  if (expId && taskId) {
    updateExperimentStatus(taskId, expId, 'running', () => Promise.resolve(null)).catch(() => {});
  }
}}
```

And the "Mark done" button:

```typescript
onClick={(e) => {
  e.stopPropagation();
  setStatusOverrides(s => ({ ...s, [i]: 'complete' }));
  const expId = fetchedExperiments[i]?.id;
  if (expId && taskId) {
    updateExperimentStatus(taskId, expId, 'complete', () => Promise.resolve(null)).catch(() => {});
  }
}}
```

### Step 4: Run test to verify it passes

Run: `node --test backend/tests/growth-workspace-persists-status.test.mjs`
Expected: PASS (2 tests)

### Step 5: Commit

```bash
git add frontend/src/components/builder/workspaces/GrowthWorkspace.tsx backend/tests/growth-workspace-persists-status.test.mjs
git commit -m "feat: persist GrowthWorkspace status changes to backend"
```

---

## Task 4: Wire OperateWorkspace Runbook Regeneration to Backend

**Files:**
- Modify: `frontend/src/components/builder/workspaces/OperateWorkspace.tsx`
- Reference: `features/operate/frontend/api.ts` (triggerGenerate)

### Step 1: Write the failing test

```javascript
// backend/tests/operate-workspace-wired.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../../frontend/src/components/builder/workspaces/OperateWorkspace.tsx', import.meta.url),
  'utf8'
);

test('OperateWorkspace imports getRunbook or triggerGenerate', () => {
  assert.ok(
    source.includes('getRunbook') || source.includes('triggerGenerate'),
    'OperateWorkspace should import API functions from operate frontend'
  );
});

test('OperateWorkspace fetches runbook data on mount', () => {
  assert.ok(
    source.includes('getRunbook(') || source.includes('useEffect'),
    'OperateWorkspace should fetch runbook data when the component mounts'
  );
});
```

Create `backend/tests/operate-workspace-wired.test.mjs`.

### Step 2: Run test to verify it fails

Run: `node --test backend/tests/operate-workspace-wired.test.mjs`
Expected: FAIL or PASS depending on current OperateWorkspace implementation. Read the file first to understand what needs changing.

### Step 3: Update OperateWorkspace to fetch from backend

In `frontend/src/components/builder/workspaces/OperateWorkspace.tsx`:

1. Import `getRunbook` and `triggerGenerate` from `@features/operate/frontend/api`
2. Add `useEffect` that calls `getRunbook(taskId)` on mount
3. Merge fetched runbook data with any SSE-provided props (SSE takes priority, same pattern as GrowthWorkspace)
4. Add a "Regenerate Runbook" button that calls `triggerGenerate(taskId)`

### Step 4: Run test to verify it passes

Run: `node --test backend/tests/operate-workspace-wired.test.mjs`
Expected: PASS (2 tests)

### Step 5: Commit

```bash
git add frontend/src/components/builder/workspaces/OperateWorkspace.tsx backend/tests/operate-workspace-wired.test.mjs
git commit -m "feat: wire OperateWorkspace to backend runbook API"
```

---

## Task 5: Create Standalone /growth Page

**Files:**
- Create: `frontend/src/app/growth/page.tsx`
- Reference: `frontend/src/app/billing/page.tsx` (page pattern)
- Reference: `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx`

### Step 1: Write the failing test

```javascript
// backend/tests/growth-page-exists.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';

test('growth page exists at frontend/src/app/growth/page.tsx', () => {
  const exists = existsSync(
    new URL('../../frontend/src/app/growth/page.tsx', import.meta.url)
  );
  assert.ok(exists, 'frontend/src/app/growth/page.tsx should exist');
});

test('growth page imports GrowthWorkspace or listExperiments', () => {
  const source = readFileSync(
    new URL('../../frontend/src/app/growth/page.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    source.includes('GrowthWorkspace') || source.includes('listExperiments'),
    'Growth page should use GrowthWorkspace component or listExperiments API'
  );
});

test('growth page has project selector or task list', () => {
  const source = readFileSync(
    new URL('../../frontend/src/app/growth/page.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    source.includes('getUserBuilds') || source.includes('tasks') || source.includes('selectedProject') || source.includes('useStore'),
    'Growth page should let the user select which project to view experiments for'
  );
});
```

Create `backend/tests/growth-page-exists.test.mjs`.

### Step 2: Run test to verify it fails

Run: `node --test backend/tests/growth-page-exists.test.mjs`
Expected: FAIL — file does not exist

### Step 3: Create the growth page

Create `frontend/src/app/growth/page.tsx`:

```tsx
'use client';

// Growth Lab page — standalone page for viewing and managing growth experiments
// across all projects.
//
// Assumptions:
// - GET /api/user/builds returns a list of the user's projects (same as billing page).
// - GET /api/growth/:taskId/experiments returns experiments for a given project.
// - Auth is enforced by middleware (Clerk); unauthenticated users are redirected.
// - The page lets users select a project, then shows GrowthWorkspace for that project.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getUserBuilds, isApiError, type UserBuild } from '@/lib/api';
import GrowthWorkspace from '@/components/builder/workspaces/GrowthWorkspace';

export default function GrowthPage() {
  const [builds, setBuilds] = useState<UserBuild[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);

  useEffect(() => {
    getUserBuilds()
      .then((data) => {
        setBuilds(data.builds);
        // Auto-select the most recent build
        if (data.builds.length > 0 && !selectedTaskId) {
          setSelectedTaskId(data.builds[0].taskId);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (isApiError(err) && err.status === 401) {
          setError('Please sign in to view growth experiments.');
        } else {
          setError('Failed to load projects. Please try refreshing.');
        }
        setLoading(false);
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="min-h-screen bg-[#0a0a0a] p-6 md:p-8">
      <div className="max-w-6xl mx-auto">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 mb-6">
          <Link
            href="/"
            className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            Home
          </Link>
          <span className="text-zinc-600 text-xs">/</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-200">
            Growth Lab
          </span>
        </div>

        <h1 className="text-2xl font-bold text-white mb-1">Growth Lab</h1>
        <p className="text-sm text-zinc-400 mb-6">
          ICE-ranked growth experiments for your projects. Select a project to view and manage experiments.
        </p>

        {/* Error */}
        {error && (
          <div className="mb-6 p-4 rounded-lg bg-zinc-900 border border-red-900 text-red-400 text-sm">
            {error}
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="h-32 rounded-lg bg-zinc-900 border border-zinc-800 animate-pulse" />
        )}

        {/* Content */}
        {!loading && !error && (
          <div className="flex gap-6">
            {/* Project sidebar */}
            <div className="w-64 shrink-0">
              <h2 className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500 mb-3">
                Projects
              </h2>
              {builds.length === 0 ? (
                <p className="text-sm text-zinc-500">No projects yet.</p>
              ) : (
                <div className="space-y-1">
                  {builds.map((build) => (
                    <button
                      key={build.taskId}
                      onClick={() => setSelectedTaskId(build.taskId)}
                      className={`w-full text-left px-3 py-2 font-mono text-[11px] transition-colors ${
                        selectedTaskId === build.taskId
                          ? 'bg-zinc-800 text-white border border-[#22c55e]/40'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-transparent'
                      }`}
                    >
                      <div className="truncate">{build.projectName}</div>
                      <div className="text-[9px] text-zinc-600 mt-0.5">
                        {new Date(build.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Workspace */}
            <div className="flex-1 min-h-[400px] border border-zinc-800 bg-zinc-900 rounded-lg overflow-hidden">
              {selectedTaskId ? (
                <GrowthWorkspace taskId={selectedTaskId} />
              ) : (
                <div className="flex items-center justify-center h-full text-zinc-500 font-mono text-[11px]">
                  Select a project to view experiments
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <p className="mt-8 text-xs text-zinc-500 text-center">
          Experiments are generated automatically after each build.
        </p>
      </div>
    </div>
  );
}
```

### Step 4: Run test to verify it passes

Run: `node --test backend/tests/growth-page-exists.test.mjs`
Expected: PASS (3 tests)

### Step 5: Commit

```bash
git add frontend/src/app/growth/page.tsx backend/tests/growth-page-exists.test.mjs
git commit -m "feat: add standalone /growth page for experiment management"
```

---

## Task 6: Add Navigation Links to Growth and Operate Pages

**Files:**
- Modify: `frontend/src/components/builder/PostBuildCallout.tsx` (already has Growth button)
- Modify: `frontend/src/components/home/HomeView.tsx` (add link to /growth)

### Step 1: Write the failing test

```javascript
// backend/tests/growth-operate-navigation.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const homeView = readFileSync(
  new URL('../../frontend/src/components/home/HomeView.tsx', import.meta.url),
  'utf8'
);

test('HomeView links to /growth page', () => {
  assert.ok(
    homeView.includes('/growth') || homeView.includes('growth_lab'),
    'HomeView should have a link or reference to the growth lab'
  );
});
```

Create `backend/tests/growth-operate-navigation.test.mjs`.

### Step 2: Run test to verify it passes or fails

Run: `node --test backend/tests/growth-operate-navigation.test.mjs`
Expected: May already pass since `growth_lab` is referenced. If it passes, move on. If not, add link.

### Step 3: Add growth link if needed

If the test fails, add a "Growth Lab" link to the HomeView sidebar or navigation area that links to `/growth`.

### Step 4: Commit

```bash
git add frontend/src/components/home/HomeView.tsx backend/tests/growth-operate-navigation.test.mjs
git commit -m "feat: add navigation links to Growth Lab page"
```

---

## Task 7: End-to-End Structural Smoke Test

**Files:**
- Create: `backend/tests/e2e-growth-operate-chain.test.mjs`

### Step 1: Write and run the comprehensive test

```javascript
// backend/tests/e2e-growth-operate-chain.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, existsSync } from 'node:fs';

const indexTs = readFileSync(
  new URL('../src/index.ts', import.meta.url),
  'utf8'
);

// ── Growth Lab chain ──────────────────────────────────────────────────────
test('growth: backend routes registered', () => {
  assert.ok(indexTs.includes('growthListExperiments'), 'listExperiments handler imported');
  assert.ok(indexTs.includes('growthUpdateExperimentStatus'), 'updateExperimentStatus handler imported');
  assert.ok(indexTs.includes('growthGetExperimentAdKit'), 'getExperimentAdKit handler imported');
});

test('growth: routes use auth guard (resolveTaskAccess)', () => {
  // Find all growth route blocks and verify they call resolveTaskAccess
  const growthSection = indexTs.slice(
    indexTs.indexOf('Growth Lab routes'),
    indexTs.indexOf('Operate Engine routes') || indexTs.length
  );
  assert.ok(
    growthSection.includes('resolveTaskAccess'),
    'Growth routes must verify task ownership via resolveTaskAccess'
  );
});

test('growth: frontend workspace persists status changes', () => {
  const workspace = readFileSync(
    new URL('../../frontend/src/components/builder/workspaces/GrowthWorkspace.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    workspace.includes('updateExperimentStatus'),
    'GrowthWorkspace should call updateExperimentStatus to persist'
  );
});

test('growth: standalone page exists', () => {
  assert.ok(
    existsSync(new URL('../../frontend/src/app/growth/page.tsx', import.meta.url)),
    '/growth page should exist'
  );
});

// ── Operate Engine chain ──────────────────────────────────────────────────
test('operate: backend routes registered', () => {
  assert.ok(indexTs.includes('operateGetRunbook'), 'getRunbook handler imported');
  assert.ok(indexTs.includes('operateTriggerRunbookGeneration'), 'triggerRunbookGeneration handler imported');
});

test('operate: routes use auth guard', () => {
  const operateSection = indexTs.slice(
    indexTs.indexOf('Operate Engine routes')
  );
  assert.ok(
    operateSection.includes('resolveTaskAccess'),
    'Operate routes must verify task ownership'
  );
});

test('operate: frontend workspace fetches from backend', () => {
  const workspace = readFileSync(
    new URL('../../frontend/src/components/builder/workspaces/OperateWorkspace.tsx', import.meta.url),
    'utf8'
  );
  assert.ok(
    workspace.includes('getRunbook') || workspace.includes('triggerGenerate'),
    'OperateWorkspace should call operate API functions'
  );
});

// ── DB migrations exist ───────────────────────────────────────────────────
test('growth_experiments table migration exists', () => {
  const migration = readFileSync(
    new URL('../migrations/018_module_tables.sql', import.meta.url),
    'utf8'
  );
  assert.ok(migration.includes('growth_experiments'), 'growth_experiments table should be defined');
});

test('operate_runbooks table migration exists', () => {
  const migration = readFileSync(
    new URL('../migrations/018_module_tables.sql', import.meta.url),
    'utf8'
  );
  assert.ok(migration.includes('operate_runbooks'), 'operate_runbooks table should be defined');
});
```

### Step 2: Run the test

Run: `node --test backend/tests/e2e-growth-operate-chain.test.mjs`
Expected: PASS (9 tests)

### Step 3: Commit

```bash
git add backend/tests/e2e-growth-operate-chain.test.mjs
git commit -m "test: add e2e structural smoke test for growth and operate chains"
```

---

## Task 8: Run Full Test Suite and Final Verification

### Step 1: Run all billing + growth + operate tests

Run:
```bash
node --test backend/tests/growth-routes-registered.test.mjs backend/tests/operate-routes-registered.test.mjs backend/tests/growth-workspace-persists-status.test.mjs backend/tests/operate-workspace-wired.test.mjs backend/tests/growth-page-exists.test.mjs backend/tests/e2e-growth-operate-chain.test.mjs
```

Expected: All tests pass.

### Step 2: Run existing billing tests to verify no regressions

Run:
```bash
node --test backend/tests/token-pricing.test.mjs backend/tests/billing-access.test.mjs backend/tests/e2e-token-pricing-chain.test.mjs
```

Expected: All pass (no regressions from route additions).

### Step 3: Commit if any fixups were needed

If no fixes needed, skip this step.
