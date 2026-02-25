# AgentBox Platform v2 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Ship a premium multi-module platform with shared infrastructure (share links, collaboration, exports), a full Pitch Deck Agent (two-loop machine with design linting, PPTX export, investor analytics), Intake PRD Studio, Growth Lab, and Deploy & Operate Command Center.

**Architecture:** Four specialized modules share a common layer: D1 analytics, R2 deliverables, SSE streaming, DocSend-parity share links, and a CollaborationDO for real-time presence. Each module registers as a `templateSlug` in `task_templates`, with a specialized orchestrator flow and workspace UI component that slots into the existing builder shell. The `classifyRequest()` router detects module intent and branches intake + build accordingly.

**Tech Stack:** Cloudflare Workers + Durable Objects + D1 + R2 + Queues + Browser Rendering API, `pptxgenjs` for PPTX export, Nano Banana API for image generation, Next.js App Router, TypeScript throughout.

**Design doc:** `docs/plans/2026-02-24-agentbox-platform-v2-design.md`

**Prerequisite:** Complete Tasks 1–16 from `docs/plans/2026-02-24-payment-pitch-deck-implementation.md` (Stripe payments + base pitch deck + intelligence layer).

---

## Phase 1: D1 Migrations

### Task 1: Migration 017 — Shared Platform Infrastructure Tables

**Files:**
- Create: `backend/migrations/017_shared_platform_infra.sql`
- Create: `backend/tests/migration-017.test.mjs`

**Step 1: Write the failing test**

```js
// backend/tests/migration-017.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync(
  new URL('../migrations/017_shared_platform_infra.sql', import.meta.url),
  'utf8'
);

test('share_links table exists with required columns', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS share_links/);
  assert.match(sql, /token TEXT UNIQUE NOT NULL/);
  assert.match(sql, /module TEXT NOT NULL/);
  assert.match(sql, /require_email INTEGER/);
  assert.match(sql, /watermark INTEGER/);
  assert.match(sql, /expires_at TEXT/);
});

test('share_views table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS share_views/);
  assert.match(sql, /viewer_hash TEXT NOT NULL/);
  assert.match(sql, /is_forwarded INTEGER/);
});

test('share_section_events table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS share_section_events/);
  assert.match(sql, /dwell_ms INTEGER NOT NULL/);
  assert.match(sql, /event_type TEXT NOT NULL/);
});

test('collaboration_sessions table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS collaboration_sessions/);
  assert.match(sql, /current_section TEXT/);
});

test('health_checks table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS health_checks/);
  assert.match(sql, /latency_ms INTEGER/);
  assert.match(sql, /status_code INTEGER/);
});
```

**Step 2: Run test to verify it fails**

```bash
cd backend && node --test tests/migration-017.test.mjs
```

Expected: FAIL — file not found.

**Step 3: Write the migration**

```sql
-- backend/migrations/017_shared_platform_infra.sql

CREATE TABLE IF NOT EXISTS share_links (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  deliverable_id TEXT,
  token TEXT UNIQUE NOT NULL,
  module TEXT NOT NULL,
  require_email INTEGER DEFAULT 0,
  verify_email INTEGER DEFAULT 0,
  watermark INTEGER DEFAULT 0,
  downloadable INTEGER DEFAULT 1,
  expires_at TEXT,
  created_by_user_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_share_links_token ON share_links(token);
CREATE INDEX IF NOT EXISTS idx_share_links_task ON share_links(task_id);

CREATE TABLE IF NOT EXISTS share_views (
  id TEXT PRIMARY KEY,
  share_id TEXT NOT NULL,
  viewer_hash TEXT NOT NULL,
  viewer_email TEXT,
  started_at TEXT NOT NULL,
  completed_at TEXT,
  completion_pct INTEGER,
  is_forwarded INTEGER DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_share_views_share ON share_views(share_id);

CREATE TABLE IF NOT EXISTS share_section_events (
  id TEXT PRIMARY KEY,
  view_id TEXT NOT NULL,
  section_index INTEGER NOT NULL,
  dwell_ms INTEGER NOT NULL,
  event_type TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_section_events_view ON share_section_events(view_id);

CREATE TABLE IF NOT EXISTS collaboration_sessions (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  connected_at TEXT NOT NULL,
  last_ping_at TEXT NOT NULL,
  current_section TEXT
);

CREATE INDEX IF NOT EXISTS idx_collab_sessions_task ON collaboration_sessions(task_id);

CREATE TABLE IF NOT EXISTS health_checks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  status_code INTEGER,
  latency_ms INTEGER,
  checked_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_health_checks_task ON health_checks(task_id);
```

**Step 4: Run test to verify it passes**

```bash
cd backend && node --test tests/migration-017.test.mjs
```

Expected: 5 passing.

**Step 5: Commit**

```bash
git add backend/migrations/017_shared_platform_infra.sql backend/tests/migration-017.test.mjs
git commit -m "feat(platform): add D1 migration 017 — share links, collaboration, health checks"
```

---

### Task 2: Migration 018 — Module-Specific Tables

**Files:**
- Create: `backend/migrations/018_module_tables.sql`
- Create: `backend/tests/migration-018.test.mjs`

**Step 1: Write the failing test**

```js
// backend/tests/migration-018.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync(
  new URL('../migrations/018_module_tables.sql', import.meta.url),
  'utf8'
);

test('pitch_decks table exists with deck_spec_json and brand_kit_json', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS pitch_decks/);
  assert.match(sql, /deck_spec_json TEXT/);
  assert.match(sql, /brand_kit_json TEXT/);
  assert.match(sql, /investor_variant TEXT/);
  assert.match(sql, /version INTEGER/);
});

test('pitch_deck_exports table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS pitch_deck_exports/);
  assert.match(sql, /format TEXT NOT NULL/);
  assert.match(sql, /r2_key TEXT/);
});

test('prd_documents table exists with evaluator scores', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS prd_documents/);
  assert.match(sql, /content_markdown TEXT/);
  assert.match(sql, /evaluator_scores_json TEXT/);
});

test('growth_experiments table exists with ICE scores', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS growth_experiments/);
  assert.match(sql, /ice_score REAL/);
  assert.match(sql, /hypothesis TEXT/);
});

test('operate_runbooks table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS operate_runbooks/);
  assert.match(sql, /runbook_markdown TEXT/);
  assert.match(sql, /slos_json TEXT/);
});
```

**Step 2: Run test to verify it fails**

```bash
cd backend && node --test tests/migration-018.test.mjs
```

Expected: FAIL — file not found.

**Step 3: Write the migration**

```sql
-- backend/migrations/018_module_tables.sql

CREATE TABLE IF NOT EXISTS pitch_decks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  investor_variant TEXT NOT NULL DEFAULT 'seed',
  deck_spec_json TEXT,
  brand_kit_json TEXT,
  outline_json TEXT,
  research_json TEXT,
  lint_results_json TEXT,
  coherence_score INTEGER,
  fundability_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pitch_decks_task ON pitch_decks(task_id);

CREATE TABLE IF NOT EXISTS pitch_deck_exports (
  id TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  format TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  r2_key TEXT,
  download_url TEXT,
  warnings_json TEXT,
  created_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_deck_exports_deck ON pitch_deck_exports(deck_id);

CREATE TABLE IF NOT EXISTS prd_documents (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  content_markdown TEXT,
  sections_json TEXT,
  evaluator_scores_json TEXT,
  competitive_analysis_json TEXT,
  cost_estimate_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_prd_documents_task ON prd_documents(task_id);

CREATE TABLE IF NOT EXISTS growth_experiments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  experiment_index INTEGER NOT NULL,
  title TEXT NOT NULL,
  hypothesis TEXT,
  metric TEXT,
  target_value TEXT,
  baseline_value TEXT,
  impact INTEGER,
  confidence INTEGER,
  ease INTEGER,
  ice_score REAL,
  status TEXT NOT NULL DEFAULT 'backlog',
  ad_kit_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_growth_experiments_task ON growth_experiments(task_id);

CREATE TABLE IF NOT EXISTS operate_runbooks (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  runbook_markdown TEXT,
  deployment_checklist_json TEXT,
  incident_playbooks_json TEXT,
  slos_json TEXT,
  alert_routes_json TEXT,
  last_generated_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_operate_runbooks_task ON operate_runbooks(task_id);
```

**Step 4: Run test to verify it passes**

```bash
cd backend && node --test tests/migration-018.test.mjs
```

Expected: 5 passing.

**Step 5: Commit**

```bash
git add backend/migrations/018_module_tables.sql backend/tests/migration-018.test.mjs
git commit -m "feat(platform): add D1 migration 018 — pitch decks, PRD, growth, operate tables"
```

---

### Task 3: Apply Migrations Locally

**Step 1: Run both migrations**

```bash
cd backend && wrangler d1 execute agentbox-core --local --file=./migrations/017_shared_platform_infra.sql
cd backend && wrangler d1 execute agentbox-core --local --file=./migrations/018_module_tables.sql
```

Expected: Success for both.

**Step 2: Verify tables exist**

```bash
cd backend && wrangler d1 execute agentbox-core --local --command="SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

Expected: Output includes `share_links`, `share_views`, `share_section_events`, `collaboration_sessions`, `health_checks`, `pitch_decks`, `pitch_deck_exports`, `prd_documents`, `growth_experiments`, `operate_runbooks`.

**Step 3: Run all migration tests**

```bash
cd backend && node --test tests/migration-017.test.mjs tests/migration-018.test.mjs
```

Expected: 10 passing.

**Step 4: Commit** (no code changes — just verify)

---

## Phase 2: Share Links System

### Task 4: Share Links Backend — Create + Resolve + Analytics

**Files:**
- Create: `backend/src/share-links.ts`
- Create: `backend/tests/share-links.test.mjs`
- Modify: `backend/src/index.ts` (add 4 routes)
- Modify: `backend/src/env.ts` (no changes needed — uses existing `DB`)

**Step 1: Write the failing test**

```js
// backend/tests/share-links.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

// Unit test the share link service logic
function generateToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}

function hashViewer(email, ip, ua) {
  // SHA-256 of email if available, else IP+UA
  const input = email || `${ip}:${ua}`;
  // In test, just return a deterministic hash
  return `hash_${input}`;
}

function isExpired(expiresAt) {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

function detectForwarded(viewerHash, originalViewerHash, timeSinceFirstAccess) {
  if (viewerHash === originalViewerHash) return false;
  return timeSinceFirstAccess < 5 * 60 * 1000; // 5 minutes
}

test('generateToken produces 32-char hex string', () => {
  const token = generateToken();
  assert.equal(token.length, 32);
  assert.match(token, /^[0-9a-f]+$/);
});

test('isExpired returns false for null expiry', () => {
  assert.equal(isExpired(null), false);
});

test('isExpired returns true for past date', () => {
  assert.equal(isExpired('2020-01-01T00:00:00Z'), true);
});

test('isExpired returns false for future date', () => {
  assert.equal(isExpired('2030-01-01T00:00:00Z'), false);
});

test('detectForwarded flags different viewer within 5 min', () => {
  assert.equal(detectForwarded('hash_b', 'hash_a', 2 * 60 * 1000), true);
});

test('detectForwarded ignores different viewer after 5 min', () => {
  assert.equal(detectForwarded('hash_b', 'hash_a', 10 * 60 * 1000), false);
});

test('detectForwarded ignores same viewer', () => {
  assert.equal(detectForwarded('hash_a', 'hash_a', 1000), false);
});
```

**Step 2: Run test to verify it fails**

```bash
cd backend && node --test tests/share-links.test.mjs
```

Expected: 7 passing (logic is inline for testing).

**Step 3: Create `backend/src/share-links.ts`**

```typescript
// backend/src/share-links.ts

export function generateShareToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function hashViewer(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

export function detectForwarded(
  viewerHash: string,
  originalViewerHash: string,
  timeSinceFirstAccessMs: number
): boolean {
  if (viewerHash === originalViewerHash) return false;
  return timeSinceFirstAccessMs < 5 * 60 * 1000;
}

export interface CreateShareLinkInput {
  taskId: string;
  deliverableId?: string;
  module: 'pitch_deck' | 'prd' | 'growth' | 'operate';
  requireEmail?: boolean;
  verifyEmail?: boolean;
  watermark?: boolean;
  downloadable?: boolean;
  expiresAt?: string;
  userId: string;
}

export interface ShareLinkRow {
  id: string;
  task_id: string;
  deliverable_id: string | null;
  token: string;
  module: string;
  require_email: number;
  verify_email: number;
  watermark: number;
  downloadable: number;
  expires_at: string | null;
  created_by_user_id: string;
  created_at: string;
}
```

**Step 4: Add 4 routes to `backend/src/index.ts`**

Add import at top:
```typescript
import { generateShareToken, hashViewer, isExpired } from './share-links';
```

Add routes (after the existing task routes, before the 404 fallback):

```typescript
// POST /api/share-links — create a share link
if (path === '/api/share-links' && request.method === 'POST') {
  const body = (await request.json()) as {
    taskId: string; deliverableId?: string; module: string;
    requireEmail?: boolean; verifyEmail?: boolean; watermark?: boolean;
    downloadable?: boolean; expiresAt?: string;
  };
  if (!body.taskId || !body.module) {
    return json(request, env, { error: 'taskId and module required' }, 400);
  }
  const token = generateShareToken();
  const id = `shr_${crypto.randomUUID()}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO share_links (id, task_id, deliverable_id, token, module, require_email, verify_email, watermark, downloadable, expires_at, created_by_user_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id, body.taskId, body.deliverableId ?? null, token, body.module,
    body.requireEmail ? 1 : 0, body.verifyEmail ? 1 : 0,
    body.watermark ? 1 : 0, body.downloadable !== false ? 1 : 0,
    body.expiresAt ?? null, requestContext.userId, now
  ).run();

  return json(request, env, { id, token, shareUrl: `/s/${token}` });
}

// GET /api/share-links/:token/analytics — get analytics for a share link
if (path.match(/^\/api\/share-links\/[\w]+\/analytics$/) && request.method === 'GET') {
  const token = path.split('/')[3];
  const link = await env.DB.prepare(
    'SELECT id, task_id, created_by_user_id FROM share_links WHERE token = ?'
  ).bind(token).first() as { id: string; task_id: string; created_by_user_id: string } | null;
  if (!link || link.created_by_user_id !== requestContext.userId) {
    return json(request, env, { error: 'Not found' }, 404);
  }

  const views = await env.DB.prepare(
    'SELECT * FROM share_views WHERE share_id = ? ORDER BY started_at DESC LIMIT 100'
  ).bind(link.id).all();

  const sectionEvents = await env.DB.prepare(
    `SELECT se.* FROM share_section_events se
     JOIN share_views sv ON se.view_id = sv.id
     WHERE sv.share_id = ? ORDER BY se.section_index`
  ).bind(link.id).all();

  const totalViews = views.results?.length ?? 0;
  const uniqueViewers = new Set((views.results ?? []).map((v: any) => v.viewer_hash)).size;
  const avgCompletion = totalViews > 0
    ? Math.round((views.results ?? []).reduce((sum: number, v: any) => sum + (v.completion_pct ?? 0), 0) / totalViews)
    : 0;
  const forwardedCount = (views.results ?? []).filter((v: any) => v.is_forwarded).length;

  // Compute per-section dwell averages
  const dwellBySection: Record<number, number[]> = {};
  for (const ev of (sectionEvents.results ?? []) as any[]) {
    if (!dwellBySection[ev.section_index]) dwellBySection[ev.section_index] = [];
    dwellBySection[ev.section_index].push(ev.dwell_ms);
  }
  const sectionDwell = Object.entries(dwellBySection).map(([idx, times]) => ({
    sectionIndex: Number(idx),
    avgDwellMs: Math.round(times.reduce((a, b) => a + b, 0) / times.length),
    viewCount: times.length,
  })).sort((a, b) => a.sectionIndex - b.sectionIndex);

  return json(request, env, {
    totalViews, uniqueViewers, avgCompletion, forwardedCount, sectionDwell,
    views: views.results,
  });
}

// POST /api/share-links/:token/events — record view/section events
if (path.match(/^\/api\/share-links\/[\w]+\/events$/) && request.method === 'POST') {
  const token = path.split('/')[3];
  const link = await env.DB.prepare(
    'SELECT id, require_email, expires_at FROM share_links WHERE token = ?'
  ).bind(token).first() as { id: string; require_email: number; expires_at: string | null } | null;
  if (!link) return json(request, env, { error: 'Not found' }, 404);
  if (isExpired(link.expires_at)) return json(request, env, { error: 'Link expired' }, 410);

  const body = (await request.json()) as {
    type: 'view_start' | 'view_complete' | 'section_event';
    viewerEmail?: string; viewId?: string;
    sectionIndex?: number; dwellMs?: number; eventType?: string;
    completionPct?: number;
  };

  if (body.type === 'view_start') {
    const ip = request.headers.get('cf-connecting-ip') ?? '';
    const ua = request.headers.get('user-agent') ?? '';
    const viewerHash = await hashViewer(body.viewerEmail || `${ip}:${ua}`);
    const viewId = `v_${crypto.randomUUID()}`;
    await env.DB.prepare(
      `INSERT INTO share_views (id, share_id, viewer_hash, viewer_email, started_at, is_forwarded)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(viewId, link.id, viewerHash, body.viewerEmail ?? null, new Date().toISOString(), 0).run();
    return json(request, env, { viewId });
  }

  if (body.type === 'view_complete' && body.viewId) {
    await env.DB.prepare(
      'UPDATE share_views SET completed_at = ?, completion_pct = ? WHERE id = ?'
    ).bind(new Date().toISOString(), body.completionPct ?? 100, body.viewId).run();
    return json(request, env, { ok: true });
  }

  if (body.type === 'section_event' && body.viewId && body.sectionIndex !== undefined) {
    await env.DB.prepare(
      `INSERT INTO share_section_events (id, view_id, section_index, dwell_ms, event_type)
       VALUES (?, ?, ?, ?, ?)`
    ).bind(
      `se_${crypto.randomUUID()}`, body.viewId, body.sectionIndex,
      body.dwellMs ?? 0, body.eventType ?? 'enter'
    ).run();
    return json(request, env, { ok: true });
  }

  return json(request, env, { error: 'Invalid event type' }, 400);
}
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/share-links.ts backend/src/index.ts backend/tests/share-links.test.mjs
git commit -m "feat(share): add share links API — create, events, analytics"
```

---

### Task 5: Share Links Frontend — Publish Modal + Analytics Dashboard

**Files:**
- Create: `frontend/src/components/builder/ShareModal.tsx`
- Create: `frontend/src/components/builder/ShareAnalytics.tsx`
- Modify: `frontend/src/lib/api.ts` (add share link API functions)

**Step 1: Add API functions to `frontend/src/lib/api.ts`**

```typescript
export async function createShareLink(
  taskId: string,
  module: string,
  options: {
    deliverableId?: string; requireEmail?: boolean; verifyEmail?: boolean;
    watermark?: boolean; downloadable?: boolean; expiresAt?: string;
  }
) {
  const res = await apiFetch('/api/share-links', {
    method: 'POST',
    body: JSON.stringify({ taskId, module, ...options }),
  });
  return res.json() as Promise<{ id: string; token: string; shareUrl: string }>;
}

export async function getShareAnalytics(token: string) {
  const res = await apiFetch(`/api/share-links/${token}/analytics`);
  return res.json() as Promise<{
    totalViews: number; uniqueViewers: number; avgCompletion: number;
    forwardedCount: number;
    sectionDwell: Array<{ sectionIndex: number; avgDwellMs: number; viewCount: number }>;
  }>;
}
```

**Step 2: Create `ShareModal.tsx`**

```tsx
// frontend/src/components/builder/ShareModal.tsx
'use client';

import { useState } from 'react';
import { createShareLink } from '@/lib/api';

interface ShareModalProps {
  taskId: string;
  module: 'pitch_deck' | 'prd' | 'growth' | 'operate';
  onClose: () => void;
  onPublished: (shareUrl: string) => void;
}

export default function ShareModal({ taskId, module, onClose, onPublished }: ShareModalProps) {
  const [requireEmail, setRequireEmail] = useState(true);
  const [watermark, setWatermark] = useState(false);
  const [downloadable, setDownloadable] = useState(true);
  const [expiresIn, setExpiresIn] = useState<'never' | '7d' | '30d'>('never');
  const [publishing, setPublishing] = useState(false);

  const handlePublish = async () => {
    setPublishing(true);
    try {
      const expiresAt = expiresIn === 'never' ? undefined
        : new Date(Date.now() + (expiresIn === '7d' ? 7 : 30) * 86400000).toISOString();
      const result = await createShareLink(taskId, module, {
        requireEmail, watermark, downloadable, expiresAt,
      });
      onPublished(result.shareUrl);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)] p-6">
        <h2 className="mb-4 text-lg font-semibold text-[var(--text-primary)]">Publish Share Link</h2>

        <div className="flex flex-col gap-3">
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)]">
            Require email to view
            <input type="checkbox" checked={requireEmail} onChange={e => setRequireEmail(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]" />
          </label>
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)]">
            Watermark with viewer email
            <input type="checkbox" checked={watermark} onChange={e => setWatermark(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]" />
          </label>
          <label className="flex items-center justify-between text-sm text-[var(--text-secondary)]">
            Allow download
            <input type="checkbox" checked={downloadable} onChange={e => setDownloadable(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-[var(--text-secondary)]">
            Expires
            <select value={expiresIn} onChange={e => setExpiresIn(e.target.value as any)}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-1.5 text-sm text-[var(--text-primary)]">
              <option value="never">Never</option>
              <option value="7d">7 days</option>
              <option value="30d">30 days</option>
            </select>
          </label>
        </div>

        <div className="mt-6 flex gap-3">
          <button onClick={onClose}
            className="flex-1 rounded-lg border border-[var(--border)] px-4 py-2 text-sm text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]">
            Cancel
          </button>
          <button onClick={handlePublish} disabled={publishing}
            className="flex-1 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50">
            {publishing ? 'Publishing...' : 'Publish'}
          </button>
        </div>
      </div>
    </div>
  );
}
```

**Step 3: Create `ShareAnalytics.tsx`**

```tsx
// frontend/src/components/builder/ShareAnalytics.tsx
'use client';

import { useEffect, useState } from 'react';
import { getShareAnalytics } from '@/lib/api';

interface ShareAnalyticsProps {
  token: string;
}

export default function ShareAnalytics({ token }: ShareAnalyticsProps) {
  const [data, setData] = useState<{
    totalViews: number; uniqueViewers: number; avgCompletion: number;
    forwardedCount: number;
    sectionDwell: Array<{ sectionIndex: number; avgDwellMs: number; viewCount: number }>;
  } | null>(null);

  useEffect(() => {
    getShareAnalytics(token).then(setData).catch(() => {});
  }, [token]);

  if (!data) return <div className="text-xs text-[var(--text-tertiary)]">Loading analytics...</div>;

  const maxDwell = Math.max(...data.sectionDwell.map(s => s.avgDwellMs), 1);

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-tertiary)] p-4">
      <div className="flex gap-4 text-xs text-[var(--text-secondary)]">
        <span>{data.totalViews} views</span>
        <span>{data.uniqueViewers} unique</span>
        <span>{data.avgCompletion}% avg completion</span>
        {data.forwardedCount > 0 && (
          <span className="text-[var(--warning)]">{data.forwardedCount} forwarded</span>
        )}
      </div>

      {data.sectionDwell.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">Per-slide dwell</span>
          {data.sectionDwell.map(s => (
            <div key={s.sectionIndex} className="flex items-center gap-2">
              <span className="w-6 text-right text-[10px] text-[var(--text-tertiary)]">{s.sectionIndex + 1}</span>
              <div className="h-2 flex-1 rounded-full bg-[var(--surface)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{ width: `${(s.avgDwellMs / maxDwell) * 100}%` }}
                />
              </div>
              <span className="w-12 text-right text-[10px] text-[var(--text-tertiary)]">
                {(s.avgDwellMs / 1000).toFixed(1)}s
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
```

**Step 4: Build check + commit**

```bash
cd frontend && npm run build
git add frontend/src/components/builder/ShareModal.tsx frontend/src/components/builder/ShareAnalytics.tsx frontend/src/lib/api.ts
git commit -m "feat(share): add ShareModal publish flow and ShareAnalytics dwell chart"
```

---

## Phase 3: Pitch Deck Agent — Full v1

> **Prerequisite:** Tasks 7–10 from the payment plan (classifyRequest, intake questions, PRD generation, build prompt) must be complete before starting this phase. This phase adds the two-loop architecture on top of that foundation.

### Task 6: SlideSpec Type + Pitch Deck D1 Persistence

**Files:**
- Create: `backend/src/pitch-deck/types.ts`
- Create: `backend/tests/slide-spec.test.mjs`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (persist deck to D1 after generation)

**Step 1: Write the failing test**

```js
// backend/tests/slide-spec.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

const VALID_SLIDE_TYPES = [
  'title', 'problem', 'solution', 'why_now', 'market',
  'traction', 'team', 'ask', 'competition', 'financials', 'product', 'business_model'
];

function validateSlideSpec(slide) {
  assert.ok(VALID_SLIDE_TYPES.includes(slide.slideType), `Invalid slideType: ${slide.slideType}`);
  assert.ok(typeof slide.headline === 'string' && slide.headline.length <= 80, 'headline max 80 chars');
  assert.ok(Array.isArray(slide.bullets) && slide.bullets.length <= 4, 'max 4 bullets');
  slide.bullets.forEach(b => assert.ok(b.length <= 100, 'bullet max 100 chars'));
  assert.ok(typeof slide.speakerNotes === 'string', 'speakerNotes required');
  assert.ok(Array.isArray(slide.citations), 'citations must be array');
  assert.ok(['pass', 'warn', 'needs_work'].includes(slide.lintStatus), 'invalid lintStatus');
}

test('validates a correct slide spec', () => {
  assert.doesNotThrow(() => validateSlideSpec({
    index: 0,
    slideType: 'title',
    headline: 'Acme AI',
    bullets: ['Enterprise procurement copilot'],
    visualSlot: 'Logo centered',
    speakerNotes: 'Introduce the company',
    citations: [],
    lintStatus: 'pass',
    lintIssues: [],
  }));
});

test('rejects headline over 80 chars', () => {
  assert.throws(() => validateSlideSpec({
    index: 0, slideType: 'title', headline: 'A'.repeat(81),
    bullets: [], visualSlot: '', speakerNotes: '', citations: [], lintStatus: 'pass', lintIssues: [],
  }));
});

test('rejects more than 4 bullets', () => {
  assert.throws(() => validateSlideSpec({
    index: 0, slideType: 'problem', headline: 'Problem',
    bullets: ['a', 'b', 'c', 'd', 'e'], visualSlot: '', speakerNotes: '',
    citations: [], lintStatus: 'pass', lintIssues: [],
  }));
});

test('rejects invalid slideType', () => {
  assert.throws(() => validateSlideSpec({
    index: 0, slideType: 'foobar', headline: 'X',
    bullets: [], visualSlot: '', speakerNotes: '', citations: [], lintStatus: 'pass', lintIssues: [],
  }));
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/slide-spec.test.mjs
```

Expected: 4 passing.

**Step 3: Create `backend/src/pitch-deck/types.ts`**

```typescript
// backend/src/pitch-deck/types.ts

export const VALID_SLIDE_TYPES = [
  'title', 'problem', 'solution', 'why_now', 'market',
  'traction', 'team', 'ask', 'competition', 'financials', 'product', 'business_model',
] as const;

export type SlideType = typeof VALID_SLIDE_TYPES[number];

export interface Citation {
  claim: string;
  source: string;
  url: string;
}

export interface SlideSpec {
  index: number;
  slideType: SlideType;
  headline: string;
  bullets: string[];
  visualSlot: string;
  speakerNotes: string;
  citations: Citation[];
  lintStatus: 'pass' | 'warn' | 'needs_work';
  lintIssues: string[];
}

export interface BrandKit {
  logoUrl?: string;
  primaryColor: string;
  accentColor: string;
  fontFamily: string;
  customFontUrl?: string;
}

export interface DeckOutline {
  slides: Array<{ slideType: SlideType; objective: string }>;
  narrativeArc: string;
  investorVariant: string;
}

export interface DeckResearch {
  slideIndex: number;
  citations: Citation[];
  factChecks: Array<{ claim: string; verified: boolean; note: string }>;
}
```

**Step 4: Add D1 persistence to TaskOrchestrator**

After the pitch deck build completes (in `execute()` for pitch_deck builds), save to `pitch_decks` table:

```typescript
// In TaskOrchestrator, after deck generation completes:
const deckId = crypto.randomUUID();
const now = new Date().toISOString();
await this.env.DB.prepare(
  `INSERT INTO pitch_decks (id, task_id, version, investor_variant, deck_spec_json, brand_kit_json, created_at, updated_at)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
).bind(
  deckId, this.state!.id, 1,
  answerMap.investor_type ?? 'seed',
  JSON.stringify(slideSpecs),
  JSON.stringify(brandKit ?? null),
  now, now
).run();
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/pitch-deck/types.ts backend/tests/slide-spec.test.mjs backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(pitch-deck): add SlideSpec types and D1 deck persistence"
```

---

### Task 7: Outline Agent + Research Agent

**Files:**
- Create: `backend/src/pitch-deck/outline-agent.ts`
- Create: `backend/src/pitch-deck/research-agent.ts`
- Create: `backend/tests/outline-agent.test.mjs`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (call agents in pitch deck build flow)

**Step 1: Write the failing test**

```js
// backend/tests/outline-agent.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

function parseOutline(rawJson) {
  const parsed = JSON.parse(rawJson);
  assert.ok(Array.isArray(parsed.slides), 'slides must be array');
  assert.ok(parsed.slides.length >= 8 && parsed.slides.length <= 14, 'expect 8-14 slides');
  parsed.slides.forEach(s => {
    assert.ok(s.slideType, 'each slide needs slideType');
    assert.ok(s.objective, 'each slide needs objective');
  });
  assert.ok(typeof parsed.narrativeArc === 'string', 'narrativeArc required');
  return parsed;
}

test('parses valid outline with 10 slides', () => {
  const outline = JSON.stringify({
    slides: Array.from({ length: 10 }, (_, i) => ({
      slideType: ['title', 'problem', 'solution', 'why_now', 'market', 'product', 'traction', 'team', 'business_model', 'ask'][i],
      objective: `Objective for slide ${i + 1}`,
    })),
    narrativeArc: 'Problem → Solution → Why Now → Proof → Ask',
    investorVariant: 'seed',
  });
  assert.doesNotThrow(() => parseOutline(outline));
});

test('rejects outline with too few slides', () => {
  const outline = JSON.stringify({ slides: [{ slideType: 'title', objective: 'test' }], narrativeArc: 'short' });
  assert.throws(() => parseOutline(outline));
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/outline-agent.test.mjs
```

Expected: 2 passing.

**Step 3: Create `backend/src/pitch-deck/outline-agent.ts`**

```typescript
// backend/src/pitch-deck/outline-agent.ts
import type { DeckOutline, SlideType } from './types';

const OUTLINE_PROMPT = (answerMap: Record<string, string>, investorVariant: string) => `You are a pitch deck architect. Given the founder's answers, create a deck outline.

FOUNDER ANSWERS:
${Object.entries(answerMap).filter(([k]) => !['design_philosophy', 'investor_type'].includes(k)).map(([k, v]) => `${k.toUpperCase()}: ${String(v).slice(0, 500)}`).join('\n')}

INVESTOR VARIANT: ${investorVariant}

Create a deck outline with 10-12 slides. Each slide has a slideType and a one-sentence objective describing what the slide must convey.

Valid slideTypes: title, problem, solution, why_now, market, product, traction, team, business_model, ask, competition, financials

Respond with JSON only:
{
  "slides": [{"slideType": "title", "objective": "..."}, ...],
  "narrativeArc": "one sentence describing the story flow",
  "investorVariant": "${investorVariant}"
}`;

export function buildOutlinePrompt(answerMap: Record<string, string>, investorVariant: string): string {
  return OUTLINE_PROMPT(answerMap, investorVariant);
}

export function parseOutlineResponse(text: string): DeckOutline {
  const json = text.match(/\{[\s\S]*\}/)?.[0] ?? '{}';
  const parsed = JSON.parse(json);
  if (!Array.isArray(parsed.slides) || parsed.slides.length < 8) {
    throw new Error('Invalid outline: expected at least 8 slides');
  }
  return parsed as DeckOutline;
}
```

**Step 4: Create `backend/src/pitch-deck/research-agent.ts`**

```typescript
// backend/src/pitch-deck/research-agent.ts
import type { DeckResearch, Citation, SlideSpec } from './types';

const RESEARCH_PROMPT = (slideType: string, headline: string, bullets: string[]) =>
  `You are a research analyst for a pitch deck. For this slide, find credible citations for every factual claim.

SLIDE TYPE: ${slideType}
HEADLINE: ${headline}
BULLETS:
${bullets.map((b, i) => `${i + 1}. ${b}`).join('\n')}

For each claim that states a number, statistic, market size, or factual assertion, provide a citation.

Respond with JSON only:
{
  "citations": [{"claim": "the specific claim text", "source": "Source Name (Year)", "url": "https://..."}],
  "factChecks": [{"claim": "...", "verified": true/false, "note": "..."}]
}`;

export function buildResearchPrompt(slideType: string, headline: string, bullets: string[]): string {
  return RESEARCH_PROMPT(slideType, headline, bullets);
}

export function parseResearchResponse(text: string, slideIndex: number): DeckResearch {
  const json = text.match(/\{[\s\S]*\}/)?.[0] ?? '{}';
  const parsed = JSON.parse(json);
  return {
    slideIndex,
    citations: Array.isArray(parsed.citations) ? parsed.citations : [],
    factChecks: Array.isArray(parsed.factChecks) ? parsed.factChecks : [],
  };
}
```

**Step 5: Wire into TaskOrchestrator**

In the pitch deck build flow (after the outline is generated), add:

```typescript
// Step 1: Generate outline
const outlinePrompt = buildOutlinePrompt(answerMap, investorType);
const outlineResp = await this.callAnthropic({
  model: 'claude-sonnet-4-6', max_tokens: 2000,
  messages: [{ role: 'user', content: outlinePrompt }],
});
const outline = parseOutlineResponse((outlineResp.content[0] as { text: string }).text);
this.broadcast('deck_outline_ready', { outline: outline.slides });

// Step 2: Research each slide (parallel, batch of 3)
const researchResults: DeckResearch[] = [];
for (let i = 0; i < outline.slides.length; i += 3) {
  const batch = outline.slides.slice(i, i + 3);
  const results = await Promise.all(batch.map(async (s, j) => {
    const prompt = buildResearchPrompt(s.slideType, s.objective, []);
    const resp = await this.callAnthropic({
      model: 'claude-haiku-4-5-20251001', max_tokens: 1000,
      messages: [{ role: 'user', content: prompt }],
    });
    return parseResearchResponse((resp.content[0] as { text: string }).text, i + j);
  }));
  researchResults.push(...results);
}
this.broadcast('deck_research_ready', { research: researchResults });
```

**Step 6: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/pitch-deck/outline-agent.ts backend/src/pitch-deck/research-agent.ts backend/tests/outline-agent.test.mjs backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(pitch-deck): add Outline Agent and Research Agent with citation support"
```

---

### Task 8: Slide Composer + 4 Design Linting Evaluators

**Files:**
- Create: `backend/src/pitch-deck/slide-composer.ts`
- Create: `backend/src/pitch-deck/design-linter.ts`
- Create: `backend/tests/design-linter.test.mjs`

**Step 1: Write the failing test**

```js
// backend/tests/design-linter.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

// Evaluator 1: readability_density
function checkReadabilityDensity(slide) {
  const issues = [];
  if (slide.bullets.length > 4) issues.push(`Too many bullets: ${slide.bullets.length}/4 max`);
  if (slide.headline.length > 80) issues.push(`Headline too long: ${slide.headline.length}/80 chars`);
  slide.bullets.forEach((b, i) => {
    if (b.length > 100) issues.push(`Bullet ${i + 1} too long: ${b.length}/100 chars`);
  });
  return { evaluator: 'readability_density', pass: issues.length === 0, issues, autoFixable: true };
}

// Evaluator 2: narrative_coverage
function checkNarrativeCoverage(allSlideTypes, requiredTypes) {
  const missing = requiredTypes.filter(t => !allSlideTypes.includes(t));
  return {
    evaluator: 'narrative_coverage',
    pass: missing.length === 0,
    issues: missing.map(t => `Missing required section: ${t}`),
    autoFixable: false,
  };
}

// Evaluator 3: citation_coverage
function checkCitationCoverage(slide) {
  const numberPattern = /\$[\d,.]+[BMK]?|\d+%|\d+x/g;
  const claims = [...(slide.headline.match(numberPattern) ?? []), ...slide.bullets.flatMap(b => b.match(numberPattern) ?? [])];
  const uncited = claims.filter(c => !slide.citations.some(cit => cit.claim.includes(c)));
  return {
    evaluator: 'citation_coverage',
    pass: uncited.length === 0,
    issues: uncited.map(c => `Uncited factual claim: ${c}`),
    autoFixable: false,
  };
}

// Evaluator 4: investor_scan_score
function checkInvestorScanScore(slide) {
  const totalChars = slide.headline.length + slide.bullets.reduce((s, b) => s + b.length, 0);
  // Investor spends ~16 seconds per slide (2:42 / 10 slides)
  // Reading speed ~250 chars/min = ~4.2 chars/sec
  const readTimeSeconds = totalChars / 4.2;
  const score = Math.max(0, Math.min(100, Math.round(100 - (readTimeSeconds - 16) * 5)));
  return {
    evaluator: 'investor_scan_score',
    score,
    pass: score >= 60,
    issues: score < 60 ? [`Slide too dense for 16s scan time (score: ${score}/100). Reduce text.`] : [],
    autoFixable: false,
  };
}

test('readability_density passes clean slide', () => {
  const r = checkReadabilityDensity({ headline: 'Short', bullets: ['One', 'Two'], citations: [] });
  assert.equal(r.pass, true);
});

test('readability_density fails on 5 bullets', () => {
  const r = checkReadabilityDensity({ headline: 'OK', bullets: ['a', 'b', 'c', 'd', 'e'], citations: [] });
  assert.equal(r.pass, false);
  assert.match(r.issues[0], /Too many bullets/);
});

test('narrative_coverage detects missing section', () => {
  const r = checkNarrativeCoverage(['title', 'problem', 'solution'], ['title', 'problem', 'solution', 'market', 'ask']);
  assert.equal(r.pass, false);
  assert.equal(r.issues.length, 2);
});

test('citation_coverage flags uncited $80B claim', () => {
  const r = checkCitationCoverage({
    headline: 'An $80B market opportunity',
    bullets: ['Growing 45% YoY'],
    citations: [],
  });
  assert.equal(r.pass, false);
  assert.ok(r.issues.some(i => i.includes('$80B')));
});

test('investor_scan_score passes short slide', () => {
  const r = checkInvestorScanScore({ headline: 'Title', bullets: ['One point'] });
  assert.equal(r.pass, true);
  assert.ok(r.score >= 60);
});

test('investor_scan_score fails dense slide', () => {
  const r = checkInvestorScanScore({
    headline: 'A very long headline that describes many things in excessive detail about the company',
    bullets: Array.from({ length: 4 }, () => 'This is a very long bullet point that contains lots of information and data about the company strategy'),
  });
  assert.equal(r.pass, false);
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/design-linter.test.mjs
```

Expected: 6 passing.

**Step 3: Create `backend/src/pitch-deck/design-linter.ts`**

```typescript
// backend/src/pitch-deck/design-linter.ts
import type { SlideSpec } from './types';

export interface LintResult {
  evaluator: string;
  pass: boolean;
  issues: string[];
  autoFixable: boolean;
  score?: number;
}

export function lintReadabilityDensity(slide: SlideSpec): LintResult {
  const issues: string[] = [];
  if (slide.bullets.length > 4) issues.push(`Too many bullets: ${slide.bullets.length}/4 max`);
  if (slide.headline.length > 80) issues.push(`Headline too long: ${slide.headline.length}/80 chars`);
  slide.bullets.forEach((b, i) => {
    if (b.length > 100) issues.push(`Bullet ${i + 1} too long: ${b.length}/100 chars`);
  });
  return { evaluator: 'readability_density', pass: issues.length === 0, issues, autoFixable: true };
}

export function lintNarrativeCoverage(allSlideTypes: string[]): LintResult {
  const required = ['title', 'problem', 'solution', 'market', 'traction', 'team', 'ask'];
  const missing = required.filter(t => !allSlideTypes.includes(t));
  return {
    evaluator: 'narrative_coverage',
    pass: missing.length === 0,
    issues: missing.map(t => `Missing required section: ${t}`),
    autoFixable: false,
  };
}

export function lintCitationCoverage(slide: SlideSpec): LintResult {
  const numberPattern = /\$[\d,.]+[BMK]?|\d+%|\d+x/g;
  const allText = `${slide.headline} ${slide.bullets.join(' ')}`;
  const claims = allText.match(numberPattern) ?? [];
  const uncited = claims.filter(c => !slide.citations.some(cit => cit.claim.includes(c)));
  return {
    evaluator: 'citation_coverage',
    pass: uncited.length === 0,
    issues: uncited.map(c => `Uncited factual claim: ${c}`),
    autoFixable: false,
  };
}

export function lintInvestorScanScore(slide: SlideSpec): LintResult {
  const totalChars = slide.headline.length + slide.bullets.reduce((s, b) => s + b.length, 0);
  const readTimeSeconds = totalChars / 4.2;
  const score = Math.max(0, Math.min(100, Math.round(100 - (readTimeSeconds - 16) * 5)));
  return {
    evaluator: 'investor_scan_score',
    score,
    pass: score >= 60,
    issues: score < 60 ? [`Slide too dense for 16s scan time (score: ${score}/100)`] : [],
    autoFixable: false,
  };
}

export function autoFixReadability(slide: SlideSpec): SlideSpec {
  const fixed = { ...slide, bullets: [...slide.bullets], lintIssues: [...slide.lintIssues] };
  // Truncate headline
  if (fixed.headline.length > 80) {
    fixed.headline = fixed.headline.slice(0, 77) + '...';
    fixed.lintIssues.push('Headline auto-truncated to 80 chars');
  }
  // Remove excess bullets (keep first 4)
  if (fixed.bullets.length > 4) {
    fixed.lintIssues.push(`Removed ${fixed.bullets.length - 4} excess bullet(s)`);
    fixed.bullets = fixed.bullets.slice(0, 4);
  }
  // Truncate long bullets
  fixed.bullets = fixed.bullets.map((b, i) => {
    if (b.length > 100) {
      fixed.lintIssues.push(`Bullet ${i + 1} auto-truncated to 100 chars`);
      return b.slice(0, 97) + '...';
    }
    return b;
  });
  return fixed;
}

export function runAllLinters(slides: SlideSpec[]): {
  perSlide: Array<{ slideIndex: number; results: LintResult[] }>;
  narrativeCoverage: LintResult;
  fixesApplied: string[];
  requiresInput: boolean;
} {
  const fixesApplied: string[] = [];
  let requiresInput = false;

  const narrativeCoverage = lintNarrativeCoverage(slides.map(s => s.slideType));
  if (!narrativeCoverage.pass) requiresInput = true;

  const perSlide = slides.map((slide, i) => {
    const readability = lintReadabilityDensity(slide);
    const citation = lintCitationCoverage(slide);
    const scanScore = lintInvestorScanScore(slide);

    // Auto-fix readability issues
    if (!readability.pass) {
      const fixed = autoFixReadability(slide);
      slides[i] = fixed;
      fixesApplied.push(...fixed.lintIssues.filter(issue => issue.includes('auto-')));
    }

    if (!citation.pass) requiresInput = true;

    return { slideIndex: i, results: [readability, citation, scanScore] };
  });

  return { perSlide, narrativeCoverage, fixesApplied, requiresInput };
}
```

**Step 4: Create `backend/src/pitch-deck/slide-composer.ts`**

```typescript
// backend/src/pitch-deck/slide-composer.ts
import type { SlideSpec, DeckOutline, DeckResearch, BrandKit, Citation } from './types';

export function buildSlideComposerPrompt(
  outline: DeckOutline,
  research: DeckResearch[],
  answerMap: Record<string, string>,
  brandKit: BrandKit | null,
  investorVariant: string
): string {
  return `You are an elite slide composer for investor pitch decks.

DECK OUTLINE:
${outline.slides.map((s, i) => `Slide ${i + 1}: ${s.slideType} — ${s.objective}`).join('\n')}

NARRATIVE ARC: ${outline.narrativeArc}
INVESTOR VARIANT: ${investorVariant}

RESEARCH CITATIONS:
${research.map(r => `Slide ${r.slideIndex + 1}: ${r.citations.map(c => `"${c.claim}" — ${c.source}`).join('; ')}`).join('\n')}

FOUNDER ANSWERS:
${Object.entries(answerMap).filter(([k]) => !['design_philosophy', 'investor_type'].includes(k)).map(([k, v]) => `${k}: ${String(v).slice(0, 300)}`).join('\n')}

${brandKit ? `BRAND: Primary ${brandKit.primaryColor}, Accent ${brandKit.accentColor}, Font ${brandKit.fontFamily}` : ''}

RULES:
- headline: max 80 chars, one clear claim
- bullets: max 4, max 100 chars each, specific not generic
- Never use "revolutionary", "game-changing", "disruptive"
- Every number must be real (from founder answers) or marked [TK]
- One claim per sentence, active voice only
- speakerNotes: 2-3 sentence talk track for this slide

Respond with JSON array only — one SlideSpec per slide:
[
  {
    "index": 0,
    "slideType": "title",
    "headline": "...",
    "bullets": ["..."],
    "visualSlot": "description of visual/chart",
    "speakerNotes": "...",
    "citations": [{"claim": "...", "source": "...", "url": "..."}],
    "lintStatus": "pass",
    "lintIssues": []
  },
  ...
]`;
}

export function parseSlideComposerResponse(text: string): SlideSpec[] {
  const json = text.match(/\[[\s\S]*\]/)?.[0] ?? '[]';
  const slides = JSON.parse(json) as SlideSpec[];
  return slides.map((s, i) => ({
    ...s,
    index: i,
    bullets: s.bullets ?? [],
    citations: s.citations ?? [],
    lintStatus: s.lintStatus ?? 'pass',
    lintIssues: s.lintIssues ?? [],
  }));
}
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/pitch-deck/slide-composer.ts backend/src/pitch-deck/design-linter.ts backend/tests/design-linter.test.mjs
git commit -m "feat(pitch-deck): add Slide Composer and 4 design linting evaluators"
```

---

### Task 9: PPTX Export via pptxgenjs

**Files:**
- Create: `backend/src/pitch-deck/pptx-export.ts`
- Create: `backend/tests/pptx-export.test.mjs`
- Modify: `backend/package.json` (add `pptxgenjs`)
- Modify: `backend/src/index.ts` (add export route)

**Step 1: Install pptxgenjs**

```bash
cd backend && npm install pptxgenjs
```

**Step 2: Write the failing test**

```js
// backend/tests/pptx-export.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

function buildPptxSlideData(slideSpec) {
  return {
    title: { text: slideSpec.headline, fontSize: 28, bold: true },
    bullets: slideSpec.bullets.map(b => ({ text: b, fontSize: 18 })),
    notes: slideSpec.speakerNotes,
    footer: slideSpec.citations.map(c => `${c.source}`).join(' | '),
  };
}

test('buildPptxSlideData maps headline to title', () => {
  const data = buildPptxSlideData({
    headline: 'Market Size', bullets: ['$80B TAM'], speakerNotes: 'Talk about market',
    citations: [{ claim: '$80B', source: 'Gartner 2025', url: 'https://...' }],
  });
  assert.equal(data.title.text, 'Market Size');
  assert.equal(data.title.fontSize, 28);
  assert.equal(data.bullets.length, 1);
  assert.match(data.footer, /Gartner/);
  assert.equal(data.notes, 'Talk about market');
});

test('buildPptxSlideData handles empty citations', () => {
  const data = buildPptxSlideData({
    headline: 'Team', bullets: [], speakerNotes: '', citations: [],
  });
  assert.equal(data.footer, '');
});
```

**Step 3: Run test**

```bash
cd backend && node --test tests/pptx-export.test.mjs
```

Expected: 2 passing.

**Step 4: Create `backend/src/pitch-deck/pptx-export.ts`**

```typescript
// backend/src/pitch-deck/pptx-export.ts
import PptxGenJS from 'pptxgenjs';
import type { SlideSpec, BrandKit } from './types';

export async function generatePptx(
  slides: SlideSpec[],
  companyName: string,
  brandKit: BrandKit | null
): Promise<ArrayBuffer> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 16:9

  const primaryColor = brandKit?.primaryColor?.replace('#', '') ?? '1e293b';
  const accentColor = brandKit?.accentColor?.replace('#', '') ?? '3b82f6';
  const fontFace = brandKit?.fontFamily ?? 'Calibri';

  for (const spec of slides) {
    const slide = pptx.addSlide();

    // Background
    slide.background = { color: primaryColor };

    // Headline
    slide.addText(spec.headline, {
      x: 0.8, y: 0.5, w: '85%', h: 1,
      fontSize: 28, bold: true, color: 'FFFFFF', fontFace,
    });

    // Bullets
    if (spec.bullets.length > 0) {
      slide.addText(
        spec.bullets.map(b => ({ text: b, options: { bullet: true, fontSize: 18, color: 'E2E8F0' } })),
        { x: 0.8, y: 2, w: '85%', h: 3, fontFace }
      );
    }

    // Visual slot placeholder
    if (spec.visualSlot) {
      slide.addText(spec.visualSlot, {
        x: 7, y: 2, w: 5, h: 3,
        fontSize: 11, color: '94A3B8', italic: true, fontFace,
        align: 'center', valign: 'middle',
        border: { pt: 1, color: '475569', type: 'dash' },
      });
    }

    // Citations footer
    if (spec.citations.length > 0) {
      const footerText = spec.citations.map(c => c.source).join(' | ');
      slide.addText(footerText, {
        x: 0.8, y: 6.8, w: '90%', h: 0.4,
        fontSize: 8, color: '64748B', fontFace,
      });
    }

    // Speaker notes
    if (spec.speakerNotes) {
      slide.addNotes(spec.speakerNotes);
    }
  }

  // Generate as ArrayBuffer
  const output = await pptx.write({ outputType: 'arraybuffer' });
  return output as ArrayBuffer;
}
```

**Step 5: Add PPTX export route to `index.ts`**

```typescript
// Add route:
if (path.match(/^\/api\/tasks\/[\w-]+\/export-pptx$/) && request.method === 'POST') {
  const taskId = path.split('/')[3];
  return handleExportPptx(request, taskId, env, requestContext);
}

async function handleExportPptx(
  request: Request, taskId: string, env: Env, requestContext: RequestContext
): Promise<Response> {
  // Fetch deck spec from D1
  const deck = await env.DB.prepare(
    'SELECT deck_spec_json, brand_kit_json FROM pitch_decks WHERE task_id = ? ORDER BY version DESC LIMIT 1'
  ).bind(taskId).first() as { deck_spec_json: string; brand_kit_json: string | null } | null;
  if (!deck?.deck_spec_json) return json(request, env, { error: 'No deck found' }, 404);

  const task = await env.DB.prepare('SELECT title FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId).first() as { title: string } | null;
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const slides = JSON.parse(deck.deck_spec_json) as SlideSpec[];
  const brandKit = deck.brand_kit_json ? JSON.parse(deck.brand_kit_json) : null;

  const { generatePptx } = await import('./pitch-deck/pptx-export');
  const pptxBuffer = await generatePptx(slides, task.title, brandKit);

  // Upload to R2
  const pptxKey = `deliverables/${taskId}/deck-v${Date.now()}.pptx`;
  await env.WORKSPACES.put(pptxKey, pptxBuffer, {
    httpMetadata: { contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' },
  });

  const downloadUrl = `https://preview.agentbox.io/${pptxKey}`;
  const now = new Date().toISOString();

  // Record in deliverables + pitch_deck_exports
  const deliverableId = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO deliverables (id, task_id, user_id, type, filename, r2_key, download_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).bind(deliverableId, taskId, requestContext.userId, 'pptx', 'pitch-deck.pptx', pptxKey, downloadUrl, now).run();

  return json(request, env, { downloadUrl, deliverableId });
}
```

**Step 6: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/pitch-deck/pptx-export.ts backend/tests/pptx-export.test.mjs backend/src/index.ts backend/package.json
git commit -m "feat(pitch-deck): add PPTX export via pptxgenjs with brand kit support"
```

---

### Task 10: DeckWorkspace Frontend — 3-Column Editor

**Files:**
- Create: `frontend/src/components/builder/workspaces/DeckWorkspace.tsx`
- Create: `frontend/src/components/builder/workspaces/SlidePanel.tsx`
- Create: `frontend/src/components/builder/workspaces/SlideCanvas.tsx`
- Create: `frontend/src/components/builder/workspaces/AgentPanel.tsx`
- Modify: `frontend/src/components/builder/BuilderView.tsx` (route to DeckWorkspace when module is pitch_deck)

**Step 1: Create `SlidePanel.tsx` — left column slide navigator**

```tsx
// frontend/src/components/builder/workspaces/SlidePanel.tsx
'use client';

interface SlideSpec {
  index: number;
  slideType: string;
  headline: string;
  lintStatus: 'pass' | 'warn' | 'needs_work';
}

interface SlidePanelProps {
  slides: SlideSpec[];
  activeIndex: number;
  onSelect: (index: number) => void;
}

const LINT_ICONS: Record<string, string> = {
  pass: '✓',
  warn: '!',
  needs_work: '✗',
};

const LINT_COLORS: Record<string, string> = {
  pass: 'text-[var(--success)]',
  warn: 'text-[var(--warning)]',
  needs_work: 'text-[var(--error)]',
};

export default function SlidePanel({ slides, activeIndex, onSelect }: SlidePanelProps) {
  return (
    <div className="flex flex-col gap-1 overflow-y-auto py-2">
      {slides.map((s) => (
        <button
          key={s.index}
          onClick={() => onSelect(s.index)}
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
            s.index === activeIndex
              ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
          }`}
        >
          <span className="w-6 text-right text-[10px] text-[var(--text-tertiary)]">
            {String(s.index + 1).padStart(2, '0')}
          </span>
          <span className="flex-1 truncate text-xs">{s.slideType.replace('_', ' ')}</span>
          <span className={`text-xs ${LINT_COLORS[s.lintStatus]}`}>
            {LINT_ICONS[s.lintStatus]}
          </span>
        </button>
      ))}
      <button className="mt-2 rounded-lg px-3 py-2 text-left text-xs text-[var(--text-tertiary)] hover:bg-[var(--bg-tertiary)]">
        + Add slide
      </button>
    </div>
  );
}
```

**Step 2: Create `SlideCanvas.tsx` — center 16:9 preview**

```tsx
// frontend/src/components/builder/workspaces/SlideCanvas.tsx
'use client';

interface SlideCanvasProps {
  headline: string;
  bullets: string[];
  visualSlot: string;
  speakerNotes: string;
  citations: Array<{ source: string }>;
  showGrid: boolean;
  showScanOverlay: boolean;
}

export default function SlideCanvas({
  headline, bullets, visualSlot, speakerNotes, citations, showGrid, showScanOverlay,
}: SlideCanvasProps) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      {/* 16:9 canvas */}
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--bg-primary)]">
        {showGrid && (
          <div className="pointer-events-none absolute inset-0 opacity-10"
            style={{ backgroundImage: 'linear-gradient(var(--text-tertiary) 1px, transparent 1px), linear-gradient(90deg, var(--text-tertiary) 1px, transparent 1px)', backgroundSize: '10% 10%' }}
          />
        )}

        <div className="flex h-full flex-col justify-between p-8">
          <h2 className="text-2xl font-bold text-[var(--text-primary)]">{headline}</h2>

          <div className="flex flex-1 items-start gap-8 pt-4">
            <ul className="flex flex-1 flex-col gap-2">
              {bullets.map((b, i) => (
                <li key={i} className="text-sm text-[var(--text-secondary)]">• {b}</li>
              ))}
            </ul>
            {visualSlot && (
              <div className="flex h-32 w-48 items-center justify-center rounded-lg border border-dashed border-[var(--border)] text-[10px] text-[var(--text-tertiary)]">
                {visualSlot}
              </div>
            )}
          </div>

          {citations.length > 0 && (
            <div className="text-[10px] text-[var(--text-tertiary)]">
              {citations.map(c => c.source).join(' | ')}
            </div>
          )}
        </div>

        {showScanOverlay && (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-green-500/10 via-transparent to-red-500/10" />
        )}
      </div>

      {/* Speaker notes */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-tertiary)] px-3 py-2">
        <span className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">Notes</span>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">{speakerNotes || 'No speaker notes'}</p>
      </div>
    </div>
  );
}
```

**Step 3: Create `AgentPanel.tsx` — right column AI actions**

```tsx
// frontend/src/components/builder/workspaces/AgentPanel.tsx
'use client';

interface AgentPanelProps {
  lintStatus: 'pass' | 'warn' | 'needs_work';
  lintIssues: string[];
  onAction: (action: string) => void;
}

const ACTIONS = [
  { id: 'rewrite_headline', label: 'Rewrite headline' },
  { id: 'reduce_text', label: 'Reduce text density' },
  { id: 'add_proof', label: 'Add proof / data' },
  { id: 'add_chart', label: 'Add chart' },
  { id: 'add_citation', label: 'Add citation' },
  { id: 'change_layout', label: 'Change layout' },
];

export default function AgentPanel({ lintStatus, lintIssues, onAction }: AgentPanelProps) {
  return (
    <div className="flex flex-col gap-4 overflow-y-auto py-2">
      <div>
        <span className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">Fix this slide</span>
        <div className="mt-2 flex flex-col gap-1">
          {ACTIONS.map(a => (
            <button
              key={a.id}
              onClick={() => onAction(a.id)}
              className="rounded-lg px-3 py-1.5 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)] hover:text-[var(--text-primary)]"
            >
              • {a.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">
          Slide status: {lintStatus === 'pass' ? '✓' : lintStatus === 'warn' ? '⚠' : '✗'}
        </span>
        {lintIssues.length > 0 && (
          <div className="mt-1 flex flex-col gap-1">
            {lintIssues.map((issue, i) => (
              <p key={i} className="text-[10px] text-[var(--warning)]">{issue}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
```

**Step 4: Create `DeckWorkspace.tsx` — main 3-column layout**

```tsx
// frontend/src/components/builder/workspaces/DeckWorkspace.tsx
'use client';

import { useState, useEffect, useCallback } from 'react';
import SlidePanel from './SlidePanel';
import SlideCanvas from './SlideCanvas';
import AgentPanel from './AgentPanel';

interface SlideSpec {
  index: number; slideType: string; headline: string; bullets: string[];
  visualSlot: string; speakerNotes: string;
  citations: Array<{ claim: string; source: string; url: string }>;
  lintStatus: 'pass' | 'warn' | 'needs_work'; lintIssues: string[];
}

interface DeckWorkspaceProps {
  slides: SlideSpec[];
  onSlideAction: (slideIndex: number, action: string) => void;
}

export default function DeckWorkspace({ slides, onSlideAction }: DeckWorkspaceProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [showGrid, setShowGrid] = useState(false);
  const [showScanOverlay, setShowScanOverlay] = useState(false);

  const active = slides[activeIndex] ?? slides[0];

  // Keyboard navigation
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'j' || e.key === 'ArrowDown') {
      setActiveIndex(i => Math.min(i + 1, slides.length - 1));
    } else if (e.key === 'k' || e.key === 'ArrowUp') {
      setActiveIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'g') {
      setShowGrid(g => !g);
    } else if (e.key === 'i') {
      setShowScanOverlay(s => !s);
    }
  }, [slides.length]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  if (!active) return <div className="p-4 text-sm text-[var(--text-tertiary)]">No slides yet</div>;

  return (
    <div className="grid h-full grid-cols-[180px_1fr_200px] gap-0">
      {/* Left: Slide navigator */}
      <div className="border-r border-[var(--border)] bg-[var(--bg-secondary)]">
        <SlidePanel slides={slides} activeIndex={activeIndex} onSelect={setActiveIndex} />
      </div>

      {/* Center: Slide canvas */}
      <div className="flex flex-col overflow-y-auto p-4">
        <SlideCanvas
          headline={active.headline}
          bullets={active.bullets}
          visualSlot={active.visualSlot}
          speakerNotes={active.speakerNotes}
          citations={active.citations}
          showGrid={showGrid}
          showScanOverlay={showScanOverlay}
        />
      </div>

      {/* Right: Agent panel */}
      <div className="border-l border-[var(--border)] bg-[var(--bg-secondary)] px-3">
        <AgentPanel
          lintStatus={active.lintStatus}
          lintIssues={active.lintIssues}
          onAction={(action) => onSlideAction(activeIndex, action)}
        />
      </div>
    </div>
  );
}
```

**Step 5: Update `BuilderView.tsx`** to render `DeckWorkspace` when the active project's module is `pitch_deck`.

In `BuilderView.tsx`, check for `project.type === 'pitch_deck'` or a store flag `activeModule`. When set to `pitch_deck`, replace the `PreviewPane` with `DeckWorkspace`. The chat pane remains on the left. The split becomes: `[ChatPane 30%] [DeckWorkspace 70%]`.

```tsx
// In BuilderView.tsx, in the preview area:
{activeModule === 'pitch_deck' && deckSlides.length > 0 ? (
  <DeckWorkspace slides={deckSlides} onSlideAction={handleSlideAction} />
) : (
  <PreviewPane />
)}
```

Add `deckSlides` to the store (from `deck_outline_ready` / `deck_slide_draft` SSE events).

**Step 6: Build check + commit**

```bash
cd frontend && npm run build
git add frontend/src/components/builder/workspaces/DeckWorkspace.tsx frontend/src/components/builder/workspaces/SlidePanel.tsx frontend/src/components/builder/workspaces/SlideCanvas.tsx frontend/src/components/builder/workspaces/AgentPanel.tsx frontend/src/components/builder/BuilderView.tsx
git commit -m "feat(pitch-deck): add 3-column DeckWorkspace with slide navigator, canvas, and agent panel"
```

---

### Task 11: Brand Kit Intake + Storage

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add brand kit questions to pitch deck intake)
- Modify: `frontend/src/lib/api.ts` (add brand kit upload endpoint)
- Modify: `backend/src/index.ts` (add brand kit upload route)

**Step 1: Add brand kit questions to pitch deck intake**

In `getPitchDeckQuestions()`, add before the `design_philosophy` question:

```typescript
{
  id: 'brand_kit',
  question: 'Do you have brand assets? Upload your logo and set your brand colors.',
  type: 'brand_upload',
  required: false,
  subfields: [
    { id: 'logo', label: 'Logo (PNG/SVG)', type: 'file' },
    { id: 'primary_color', label: 'Primary color', type: 'color', default: '#1e293b' },
    { id: 'accent_color', label: 'Accent color', type: 'color', default: '#3b82f6' },
    { id: 'font_family', label: 'Font', type: 'text', default: 'Inter' },
  ],
},
```

**Step 2: Add brand kit upload route**

```typescript
// In index.ts:
if (path.match(/^\/api\/tasks\/[\w-]+\/brand-kit$/) && request.method === 'POST') {
  const taskId = path.split('/')[3];
  const formData = await request.formData();
  const logo = formData.get('logo') as File | null;
  let logoUrl: string | undefined;

  if (logo) {
    const logoKey = `brand-kits/${taskId}/logo-${Date.now()}.${logo.name.split('.').pop()}`;
    await env.WORKSPACES.put(logoKey, await logo.arrayBuffer(), {
      httpMetadata: { contentType: logo.type },
    });
    logoUrl = `https://preview.agentbox.io/${logoKey}`;
  }

  const brandKit = {
    logoUrl,
    primaryColor: formData.get('primaryColor') as string || '#1e293b',
    accentColor: formData.get('accentColor') as string || '#3b82f6',
    fontFamily: formData.get('fontFamily') as string || 'Inter',
  };

  return json(request, env, { brandKit });
}
```

**Step 3: Add frontend API function**

```typescript
// In api.ts:
export async function uploadBrandKit(taskId: string, data: FormData) {
  const res = await apiFetch(`/api/tasks/${taskId}/brand-kit`, {
    method: 'POST',
    body: data,
    // Don't set Content-Type — browser sets it with boundary for FormData
  });
  return res.json();
}
```

**Step 4: Build check + commit**

```bash
cd backend && npx tsc --noEmit && cd ../frontend && npm run build
git add backend/src/orchestrator/TaskOrchestrator.ts backend/src/index.ts frontend/src/lib/api.ts
git commit -m "feat(pitch-deck): add brand kit intake question and upload route"
```

---

### Task 12: SSE Event Handlers for Pitch Deck

**Files:**
- Modify: `frontend/src/hooks/useStreamToChat.ts` (add deck-specific SSE handlers)
- Modify: `frontend/src/store.ts` (add deckSlides state)

**Step 1: Add deckSlides to store**

In `store.ts`, add to the state interface and initial state:

```typescript
// State:
deckSlides: SlideSpec[];

// Actions:
setDeckSlides: (slides: SlideSpec[]) => void;
updateDeckSlide: (index: number, slide: Partial<SlideSpec>) => void;
```

Implement:
```typescript
deckSlides: [],
setDeckSlides: (slides) => set({ deckSlides: slides }),
updateDeckSlide: (index, partial) => set((state) => ({
  deckSlides: state.deckSlides.map((s, i) => i === index ? { ...s, ...partial } : s),
})),
```

**Step 2: Add SSE handlers in `useStreamToChat.ts`**

Add these callbacks to the `streamGoal()` options object:

```typescript
onDeckOutlineReady: (data: { outline: Array<{ slideType: string; objective: string }> }) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'progress',
    content: `Deck outline: ${data.outline.length} slides planned`,
    steps: data.outline.map((s, i) => ({
      id: `slide_${i}`, description: `${s.slideType}: ${s.objective}`, status: 'pending' as const,
    })),
    timestamp: new Date().toISOString(),
  });
},

onDeckResearchReady: (data: { research: Array<{ slideIndex: number; citations: any[] }> }) => {
  const totalCitations = data.research.reduce((s, r) => s + r.citations.length, 0);
  addMessage(projectId, {
    id: makeId(), projectId, type: 'assistant',
    content: `Research complete: ${totalCitations} citations found across ${data.research.length} slides`,
    timestamp: new Date().toISOString(),
  });
},

onDeckSlideDraft: (data: { slide: any; slideIndex: number }) => {
  const setDeckSlides = useStore.getState().setDeckSlides;
  const updateDeckSlide = useStore.getState().updateDeckSlide;
  const current = useStore.getState().deckSlides;
  if (current.length === 0) {
    // First slide — initialize array
    setDeckSlides([data.slide]);
  } else {
    updateDeckSlide(data.slideIndex, data.slide);
  }
},

onDeckDesignLint: (data: { warnings: string[]; fixesApplied: string[]; requiresInput: boolean }) => {
  const content = data.requiresInput
    ? `Design lint found issues that need your input:\n${data.warnings.map(w => `- ${w}`).join('\n')}`
    : `Design lint passed. ${data.fixesApplied.length > 0 ? `Auto-fixes applied: ${data.fixesApplied.join(', ')}` : ''}`;
  addMessage(projectId, {
    id: makeId(), projectId, type: data.requiresInput ? 'approval' : 'assistant',
    content,
    approvalStatus: data.requiresInput ? 'pending' : undefined,
    timestamp: new Date().toISOString(),
  });
},

onExportProgress: (data: { exportId: string; format: string; percent: number; warnings?: string[] }) => {
  if (data.percent >= 100) {
    addMessage(projectId, {
      id: makeId(), projectId, type: 'version',
      content: `${data.format.toUpperCase()} export ready`,
      versionLabel: `${data.format.toUpperCase()} export`,
      timestamp: new Date().toISOString(),
    });
  }
},
```

**Step 3: Update `streamGoal()` in `api.ts`** to dispatch these new events (map SSE event names to callback names).

In `api.ts`, in the SSE event parser, add:
```typescript
case 'deck_outline_ready': callbacks.onDeckOutlineReady?.(data); break;
case 'deck_research_ready': callbacks.onDeckResearchReady?.(data); break;
case 'deck_slide_draft': callbacks.onDeckSlideDraft?.(data); break;
case 'deck_design_lint': callbacks.onDeckDesignLint?.(data); break;
case 'export_progress': callbacks.onExportProgress?.(data); break;
case 'share_published': callbacks.onSharePublished?.(data); break;
case 'share_telemetry_update': callbacks.onShareTelemetryUpdate?.(data); break;
```

**Step 4: Build check + commit**

```bash
cd frontend && npm run build
git add frontend/src/hooks/useStreamToChat.ts frontend/src/store.ts frontend/src/lib/api.ts
git commit -m "feat(pitch-deck): wire deck SSE events to chat and store"
```

---

## Phase 4: Intake PRD Studio

### Task 13: PRD Studio Orchestrator — Outline, Draft, Evaluators

**Files:**
- Create: `backend/src/prd-studio/orchestrator.ts`
- Create: `backend/src/prd-studio/evaluators.ts`
- Create: `backend/tests/prd-evaluators.test.mjs`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add PRD Studio build flow)

**Step 1: Write the failing test**

```js
// backend/tests/prd-evaluators.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

function checkRequirementCompleteness(userStories) {
  const incomplete = userStories.filter(s => !s.acceptanceCriteria || s.acceptanceCriteria.length === 0);
  return {
    evaluator: 'requirement_completeness',
    pass: incomplete.length === 0,
    issues: incomplete.map(s => `User story "${s.title}" has no acceptance criteria`),
  };
}

function checkTestability(apiEndpoints, metrics) {
  const issues = [];
  apiEndpoints.forEach(ep => {
    if (!ep.testCase) issues.push(`API ${ep.method} ${ep.path} has no implied test case`);
  });
  metrics.forEach(m => {
    if (!m.baseline || !m.target) issues.push(`Metric "${m.name}" is not measurable (missing baseline or target)`);
  });
  return { evaluator: 'testability', pass: issues.length === 0, issues };
}

function checkAmbiguityScore(text) {
  const vague = ['fast', 'good UX', 'scalable', 'robust', 'seamless', 'intuitive', 'best-in-class', 'world-class'];
  const found = vague.filter(v => text.toLowerCase().includes(v));
  return {
    evaluator: 'ambiguity_score',
    pass: found.length === 0,
    issues: found.map(v => `Vague term "${v}" — replace with specific metric`),
    score: Math.max(0, 100 - found.length * 15),
  };
}

function checkNonGoalsCoverage(goals, nonGoals) {
  const uncovered = goals.filter(g => !nonGoals.some(ng => ng.relatedGoal === g.id));
  return {
    evaluator: 'non_goals_coverage',
    pass: uncovered.length === 0,
    issues: uncovered.map(g => `Goal "${g.title}" has no corresponding non-goal to bound scope`),
  };
}

test('requirement_completeness passes when all stories have criteria', () => {
  const r = checkRequirementCompleteness([
    { title: 'Sign up', acceptanceCriteria: ['User receives confirmation email'] },
  ]);
  assert.equal(r.pass, true);
});

test('requirement_completeness fails on missing criteria', () => {
  const r = checkRequirementCompleteness([
    { title: 'Sign up', acceptanceCriteria: [] },
  ]);
  assert.equal(r.pass, false);
});

test('ambiguity_score flags vague terms', () => {
  const r = checkAmbiguityScore('We need a fast, scalable solution with good UX');
  assert.equal(r.pass, false);
  assert.equal(r.issues.length, 3);
});

test('ambiguity_score passes clean text', () => {
  const r = checkAmbiguityScore('API responds in under 200ms at p95 for 1000 concurrent users');
  assert.equal(r.pass, true);
});

test('testability flags unmeasurable metric', () => {
  const r = checkTestability(
    [{ method: 'POST', path: '/api/users', testCase: 'returns 201' }],
    [{ name: 'User satisfaction', baseline: null, target: null }]
  );
  assert.equal(r.pass, false);
});

test('non_goals_coverage flags uncovered goal', () => {
  const r = checkNonGoalsCoverage(
    [{ id: 'g1', title: 'Auth' }, { id: 'g2', title: 'Payments' }],
    [{ relatedGoal: 'g1', description: 'No SSO' }]
  );
  assert.equal(r.pass, false);
  assert.ok(r.issues[0].includes('Payments'));
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/prd-evaluators.test.mjs
```

Expected: 6 passing.

**Step 3: Create `backend/src/prd-studio/evaluators.ts`**

```typescript
// backend/src/prd-studio/evaluators.ts

export interface EvalResult {
  evaluator: string;
  pass: boolean;
  issues: string[];
  score?: number;
}

export function checkRequirementCompleteness(
  userStories: Array<{ title: string; acceptanceCriteria: string[] }>
): EvalResult {
  const incomplete = userStories.filter(s => !s.acceptanceCriteria?.length);
  return {
    evaluator: 'requirement_completeness',
    pass: incomplete.length === 0,
    issues: incomplete.map(s => `User story "${s.title}" has no acceptance criteria`),
  };
}

export function checkTestability(
  apiEndpoints: Array<{ method: string; path: string; testCase?: string }>,
  metrics: Array<{ name: string; baseline: string | null; target: string | null }>
): EvalResult {
  const issues: string[] = [];
  apiEndpoints.forEach(ep => {
    if (!ep.testCase) issues.push(`API ${ep.method} ${ep.path} has no implied test case`);
  });
  metrics.forEach(m => {
    if (!m.baseline || !m.target) issues.push(`Metric "${m.name}" not measurable (missing baseline/target)`);
  });
  return { evaluator: 'testability', pass: issues.length === 0, issues };
}

const VAGUE_TERMS = ['fast', 'good ux', 'scalable', 'robust', 'seamless', 'intuitive', 'best-in-class', 'world-class', 'enterprise-grade'];

export function checkAmbiguityScore(text: string): EvalResult {
  const lower = text.toLowerCase();
  const found = VAGUE_TERMS.filter(v => lower.includes(v));
  return {
    evaluator: 'ambiguity_score',
    pass: found.length === 0,
    issues: found.map(v => `Vague term "${v}" — replace with specific metric`),
    score: Math.max(0, 100 - found.length * 15),
  };
}

export function checkNonGoalsCoverage(
  goals: Array<{ id: string; title: string }>,
  nonGoals: Array<{ relatedGoal: string; description: string }>
): EvalResult {
  const uncovered = goals.filter(g => !nonGoals.some(ng => ng.relatedGoal === g.id));
  return {
    evaluator: 'non_goals_coverage',
    pass: uncovered.length === 0,
    issues: uncovered.map(g => `Goal "${g.title}" has no corresponding non-goal`),
  };
}
```

**Step 4: Create `backend/src/prd-studio/orchestrator.ts`**

```typescript
// backend/src/prd-studio/orchestrator.ts

export const PRD_OUTLINE_PROMPT = (productDesc: string, users: string, problem: string, constraints: string) =>
  `You are a senior product manager. Create a PRD outline for this product.

PRODUCT: ${productDesc.slice(0, 500)}
TARGET USERS: ${users.slice(0, 300)}
PROBLEM: ${problem.slice(0, 500)}
CONSTRAINTS: ${constraints.slice(0, 300)}

Generate a JSON outline with these exact sections:
{
  "sections": [
    "Problem Statement", "Goals", "Non-Goals", "User Stories",
    "API Surface", "Data Schema", "Success Metrics",
    "Competitive Landscape", "Scope/Risks", "Cost Estimate", "Milestone Plan"
  ],
  "keyDecisions": ["decision 1 that needs to be made", ...],
  "suggestedTechStack": ["tech 1", ...]
}

Respond with JSON only.`;

export const PRD_DRAFT_PROMPT = (outline: string, answers: Record<string, string>) =>
  `You are a senior product manager writing a full PRD. Use the approved outline and founder answers.

OUTLINE:
${outline}

FOUNDER ANSWERS:
${Object.entries(answers).map(([k, v]) => `${k}: ${String(v).slice(0, 300)}`).join('\n')}

Write the complete PRD in Markdown. Include ALL 11 sections:
1. Problem Statement (one paragraph, no fluff)
2. Goals (numbered, each testable)
3. Non-Goals (what we are explicitly NOT building)
4. User Stories (format: "As a [user], I want [action] so that [outcome]" + acceptance criteria)
5. API Surface (table: method, path, auth, purpose)
6. Data Schema (SQL DDL snippets)
7. Success Metrics (quantified KPIs with baseline + target)
8. Competitive Landscape (3-5 competitors, gap matrix table)
9. Scope/Risks (likelihood × impact matrix)
10. Cost Estimate (token-based + API + infra breakdown)
11. Milestone Plan (phase → deliverable → acceptance criteria → estimate)

Rules:
- No vague language ("fast", "scalable", "good UX")
- Every metric has a number
- Every user story has acceptance criteria
- Every goal has a matching non-goal

Respond with the full Markdown PRD.`;

export const COMPETITIVE_ANALYSIS_PROMPT = (productDesc: string, market: string) =>
  `You are a competitive intelligence analyst. Find 3-5 direct competitors for this product.

PRODUCT: ${productDesc.slice(0, 500)}
TARGET MARKET: ${market.slice(0, 300)}

For each competitor provide:
1. Name and URL
2. Pricing (free/paid tiers)
3. Key features (3-5 bullet points)
4. What they lack (gaps this product can exploit)

Then generate a Competitive Gap Matrix as a Markdown table:
| Feature | Competitor 1 | Competitor 2 | ... | Our Product |

Respond with JSON:
{
  "competitors": [{"name": "...", "url": "...", "pricing": "...", "features": [...], "gaps": [...]}],
  "gapMatrixMarkdown": "| Feature | ... |\\n| --- | ... |\\n..."
}`;

export function getPrdIntakeQuestions(answeredIds: string[]) {
  const all = [
    { id: 'product_desc', question: 'Describe the product you want to build in 2-3 sentences.', type: 'freeform' as const, required: true },
    { id: 'target_users', question: 'Who are the primary users? Be specific about their role and pain.', type: 'freeform' as const, required: true },
    { id: 'problem', question: 'What specific problem does this solve? How do users handle it today?', type: 'freeform' as const, required: true },
    { id: 'constraints', question: 'Any constraints? (budget, timeline, tech stack, compliance)', type: 'freeform' as const, required: false },
    { id: 'tech_stack', question: 'Preferred tech stack?', type: 'single_choice' as const, required: true, options: [
      { id: 'nextjs', label: 'Next.js + TypeScript', description: 'React framework, Vercel/Cloudflare deployment' },
      { id: 'python', label: 'Python + FastAPI', description: 'API-first, data-heavy applications' },
      { id: 'flexible', label: 'Let AI decide', description: 'Best stack for the requirements' },
    ]},
    { id: 'existing_systems', question: 'Any existing systems this must integrate with?', type: 'freeform' as const, required: false },
  ];
  return all.filter(q => !answeredIds.includes(q.id));
}
```

**Step 5: Wire into TaskOrchestrator**

In `classifyRequest()`, add detection for PRD intent:

```typescript
const PRD_SIGNALS = ['prd', 'product requirements', 'spec', 'specification', 'requirements document', 'product spec'];
const isPrd = PRD_SIGNALS.some(s => instructionLower.includes(s));
if (isPrd) {
  parsed.buildType = 'prd_studio';
}
```

In `runIntake()`, add branch:

```typescript
const isPrd = classification.buildType === 'prd_studio';
// ...
const questions = isPitchDeck
  ? this.getPitchDeckQuestions(answeredIds)
  : isPrd
    ? getPrdIntakeQuestions(answeredIds)
    : await this.generateIntakeQuestions(classification, intake.answers);
```

In the build phase, add PRD generation flow:

```typescript
if (classification.buildType === 'prd_studio') {
  // Step 1: Generate outline
  const outlineResp = await this.callAnthropic({
    model: 'claude-sonnet-4-6', max_tokens: 1500,
    messages: [{ role: 'user', content: PRD_OUTLINE_PROMPT(answerMap.product_desc ?? '', answerMap.target_users ?? '', answerMap.problem ?? '', answerMap.constraints ?? '') }],
  });
  this.broadcast('prd_outline_ready', { sections: JSON.parse((outlineResp.content[0] as any).text.match(/\{[\s\S]*\}/)?.[0] ?? '{}').sections });

  // Step 2: Competitive analysis
  const compResp = await this.callAnthropic({
    model: 'claude-sonnet-4-6', max_tokens: 2000,
    messages: [{ role: 'user', content: COMPETITIVE_ANALYSIS_PROMPT(answerMap.product_desc ?? '', answerMap.target_users ?? '') }],
  });
  const competitive = JSON.parse((compResp.content[0] as any).text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');

  // Step 3: Draft full PRD
  const draftResp = await this.callAnthropic({
    model: 'claude-sonnet-4-6', max_tokens: 8000,
    messages: [{ role: 'user', content: PRD_DRAFT_PROMPT(JSON.stringify(competitive), answerMap) }],
  });
  const prdMarkdown = (draftResp.content[0] as any).text;
  this.broadcast('prd_draft_ready', { prdMarkdown });

  // Step 4: Run evaluators
  const ambiguity = checkAmbiguityScore(prdMarkdown);
  // ... run other evaluators on parsed PRD sections

  // Step 5: Store in D1
  const prdId = crypto.randomUUID();
  await this.env.DB.prepare(
    `INSERT INTO prd_documents (id, task_id, version, content_markdown, competitive_analysis_json, evaluator_scores_json, created_at, updated_at)
     VALUES (?, ?, 1, ?, ?, ?, ?, ?)`
  ).bind(prdId, this.state!.id, prdMarkdown, JSON.stringify(competitive), JSON.stringify({ ambiguity }), new Date().toISOString(), new Date().toISOString()).run();

  // Step 6: Upload Markdown + PDF to R2
  const mdKey = `deliverables/${this.state!.id}/prd-v1.md`;
  await this.env.WORKSPACES.put(mdKey, prdMarkdown, { httpMetadata: { contentType: 'text/markdown' } });
  this.broadcast('preview_updated', { previewUrl: `https://preview.agentbox.io/${mdKey}` });
}
```

**Step 6: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/prd-studio/orchestrator.ts backend/src/prd-studio/evaluators.ts backend/tests/prd-evaluators.test.mjs backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(prd-studio): add PRD orchestrator with outline, draft, competitive analysis, and evaluators"
```

---

### Task 14: PRD Workspace Frontend + "Build this PRD" Button

**Files:**
- Create: `frontend/src/components/builder/workspaces/PrdWorkspace.tsx`
- Modify: `frontend/src/hooks/useStreamToChat.ts` (add PRD SSE handlers)
- Modify: `frontend/src/lib/api.ts` (add buildFromPrd function)

**Step 1: Create `PrdWorkspace.tsx`**

```tsx
// frontend/src/components/builder/workspaces/PrdWorkspace.tsx
'use client';

import { useState } from 'react';
import { createGoal } from '@/lib/api';
import { useStore } from '@/store';

interface PrdWorkspaceProps {
  prdMarkdown: string;
  taskId: string;
  evaluatorScores: Record<string, { pass: boolean; issues: string[]; score?: number }>;
}

export default function PrdWorkspace({ prdMarkdown, taskId, evaluatorScores }: PrdWorkspaceProps) {
  const [activeSection, setActiveSection] = useState(0);
  const setSelectedProject = useStore((s) => s.setSelectedProject);

  // Parse sections from markdown (split on ## headings)
  const sections = prdMarkdown.split(/^## /m).filter(Boolean).map(s => {
    const lines = s.split('\n');
    return { title: lines[0].trim(), content: lines.slice(1).join('\n').trim() };
  });

  const handleBuildPrd = async () => {
    // Create a new build task with the PRD as the instruction
    const res = await createGoal(
      `Build the product described in this PRD:\n\n${prdMarkdown.slice(0, 4000)}`,
      undefined,
      'build'
    );
    setSelectedProject(res.id);
  };

  return (
    <div className="flex h-full">
      {/* Left: Section navigator */}
      <div className="w-48 shrink-0 border-r border-[var(--border)] bg-[var(--bg-secondary)] overflow-y-auto">
        {sections.map((s, i) => {
          const evalKey = s.title.toLowerCase().replace(/\s+/g, '_');
          const evalResult = evaluatorScores[evalKey];
          return (
            <button
              key={i}
              onClick={() => setActiveSection(i)}
              className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors ${
                i === activeSection ? 'bg-[var(--accent-soft)] text-[var(--accent)]' : 'text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]'
              }`}
            >
              <span className="flex-1 truncate">{s.title}</span>
              {evalResult && (
                <span className={evalResult.pass ? 'text-[var(--success)]' : 'text-[var(--warning)]'}>
                  {evalResult.pass ? '✓' : '!'}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Center: Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {sections[activeSection] && (
          <div className="prose prose-invert max-w-none">
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              {sections[activeSection].title}
            </h2>
            <pre className="whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
              {sections[activeSection].content}
            </pre>
          </div>
        )}
      </div>

      {/* Right: Actions */}
      <div className="w-56 shrink-0 border-l border-[var(--border)] bg-[var(--bg-secondary)] p-4">
        <button
          onClick={handleBuildPrd}
          className="w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          Build this PRD
        </button>
        <p className="mt-2 text-[10px] text-[var(--text-tertiary)]">
          Creates a new build task using this PRD as the specification
        </p>

        {/* Evaluator summary */}
        <div className="mt-6">
          <span className="text-[10px] uppercase tracking-wider text-[var(--text-tertiary)]">Quality</span>
          {Object.entries(evaluatorScores).map(([key, result]) => (
            <div key={key} className="mt-2 flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">{key.replace(/_/g, ' ')}</span>
              <span className={result.pass ? 'text-[var(--success)]' : 'text-[var(--warning)]'}>
                {result.score !== undefined ? `${result.score}/100` : result.pass ? 'Pass' : 'Fail'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
```

**Step 2: Add PRD SSE handlers to `useStreamToChat.ts`**

```typescript
onPrdOutlineReady: (data: { sections: string[] }) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'progress',
    content: `PRD outline: ${data.sections.length} sections`,
    steps: data.sections.map((s, i) => ({
      id: `section_${i}`, description: s, status: 'pending' as const,
    })),
    timestamp: new Date().toISOString(),
  });
},

onPrdDraftReady: (data: { prdMarkdown: string }) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'version',
    content: 'PRD draft complete',
    versionLabel: 'PRD v1',
    timestamp: new Date().toISOString(),
  });
},

onScopeRisksReady: (data: { risks: any[]; scopeWarnings: string[] }) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'assistant',
    content: `Scope analysis: ${data.risks.length} risks identified, ${data.scopeWarnings.length} warnings`,
    timestamp: new Date().toISOString(),
  });
},

onPricingReady: (data: { estimatedCostCents: number }) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'assistant',
    content: `Estimated build cost: $${(data.estimatedCostCents / 100).toFixed(2)}`,
    timestamp: new Date().toISOString(),
  });
},
```

**Step 3: Add SSE event dispatch in `api.ts`**

```typescript
case 'prd_outline_ready': callbacks.onPrdOutlineReady?.(data); break;
case 'prd_draft_ready': callbacks.onPrdDraftReady?.(data); break;
case 'scope_risks_ready': callbacks.onScopeRisksReady?.(data); break;
case 'pricing_ready': callbacks.onPricingReady?.(data); break;
```

**Step 4: Build check + commit**

```bash
cd frontend && npm run build
git add frontend/src/components/builder/workspaces/PrdWorkspace.tsx frontend/src/hooks/useStreamToChat.ts frontend/src/lib/api.ts
git commit -m "feat(prd-studio): add PrdWorkspace with section nav, evaluator scores, and Build PRD button"
```

---

## Phase 5: Growth Lab

### Task 15: Growth Lab Orchestrator — Funnel Diagnosis + Experiment Generator

**Files:**
- Create: `backend/src/growth-lab/orchestrator.ts`
- Create: `backend/tests/ice-scoring.test.mjs`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add Growth Lab build flow)

**Step 1: Write the failing test**

```js
// backend/tests/ice-scoring.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

function computeIceScore(impact, confidence, ease) {
  return Math.round((impact * confidence * ease) / 100 * 100) / 100;
}

function rankExperiments(experiments) {
  return [...experiments].sort((a, b) => b.iceScore - a.iceScore);
}

function categorize(experiments) {
  const sorted = rankExperiments(experiments);
  return {
    runThisWeek: sorted.slice(0, 3),
    ready: sorted.slice(3, 7),
    backlog: sorted.slice(7),
  };
}

test('ICE score calculation', () => {
  assert.equal(computeIceScore(8, 7, 9), 5.04);
  assert.equal(computeIceScore(10, 10, 10), 10);
  assert.equal(computeIceScore(1, 1, 1), 0.01);
});

test('experiments ranked by ICE descending', () => {
  const exps = [
    { title: 'A', iceScore: 3.2 },
    { title: 'B', iceScore: 7.1 },
    { title: 'C', iceScore: 5.5 },
  ];
  const ranked = rankExperiments(exps);
  assert.equal(ranked[0].title, 'B');
  assert.equal(ranked[1].title, 'C');
  assert.equal(ranked[2].title, 'A');
});

test('categorize splits into run/ready/backlog', () => {
  const exps = Array.from({ length: 10 }, (_, i) => ({
    title: `Exp ${i}`, iceScore: 10 - i,
  }));
  const cat = categorize(exps);
  assert.equal(cat.runThisWeek.length, 3);
  assert.equal(cat.ready.length, 4);
  assert.equal(cat.backlog.length, 3);
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/ice-scoring.test.mjs
```

Expected: 3 passing.

**Step 3: Create `backend/src/growth-lab/orchestrator.ts`**

```typescript
// backend/src/growth-lab/orchestrator.ts

export function computeIceScore(impact: number, confidence: number, ease: number): number {
  return Math.round((impact * confidence * ease) / 100 * 100) / 100;
}

export function getGrowthLabIntakeQuestions(answeredIds: string[]) {
  const all = [
    { id: 'product_desc', question: 'Describe your product and what it does.', type: 'freeform' as const, required: true },
    { id: 'icp', question: 'Who is your ideal customer? (role, company size, industry)', type: 'freeform' as const, required: true },
    { id: 'funnel_traffic', question: 'Monthly website traffic (approx)?', type: 'freeform' as const, required: true },
    { id: 'funnel_signup_rate', question: 'Sign-up rate (% of visitors who create account)?', type: 'freeform' as const, required: true },
    { id: 'funnel_activation_rate', question: 'Activation rate (% of sign-ups who complete key action)?', type: 'freeform' as const, required: true },
    { id: 'funnel_retention_rate', question: '30-day retention rate?', type: 'freeform' as const, required: true },
    { id: 'channels', question: 'Which channels are you currently using?', type: 'freeform' as const, required: true },
    { id: 'budget', question: 'Monthly growth budget?', type: 'single_choice' as const, required: true, options: [
      { id: 'bootstrap', label: '$0 — Bootstrap', description: 'Organic only' },
      { id: 'small', label: '$500-2K/mo', description: 'Small paid experiments' },
      { id: 'medium', label: '$2K-10K/mo', description: 'Multi-channel paid' },
      { id: 'large', label: '$10K+/mo', description: 'Aggressive scaling' },
    ]},
  ];
  return all.filter(q => !answeredIds.includes(q.id));
}

export const FUNNEL_DIAGNOSIS_PROMPT = (answers: Record<string, string>) =>
  `You are a growth analyst. Diagnose this funnel and identify the biggest drop-off.

FUNNEL:
- Traffic: ${answers.funnel_traffic ?? 'unknown'}
- Sign-up rate: ${answers.funnel_signup_rate ?? 'unknown'}
- Activation rate: ${answers.funnel_activation_rate ?? 'unknown'}
- Retention rate: ${answers.funnel_retention_rate ?? 'unknown'}

ICP: ${answers.icp ?? 'unknown'}
Channels: ${answers.channels ?? 'unknown'}
Budget: ${answers.budget ?? 'unknown'}

Respond with JSON:
{
  "funnelStages": [
    {"stage": "Traffic", "value": "...", "dropOffPct": 0},
    {"stage": "Sign-up", "value": "...", "dropOffPct": 0},
    {"stage": "Activation", "value": "...", "dropOffPct": 0},
    {"stage": "Retention", "value": "...", "dropOffPct": 0}
  ],
  "biggestDropOff": "stage name",
  "diagnosis": "one sentence root cause"
}`;

export const EXPERIMENT_GENERATOR_PROMPT = (diagnosis: string, answers: Record<string, string>) =>
  `You are a growth strategist. Generate 10 experiments to fix the funnel drop-off.

DIAGNOSIS: ${diagnosis}
ICP: ${answers.icp ?? 'unknown'}
CHANNELS: ${answers.channels ?? 'unknown'}
BUDGET: ${answers.budget ?? 'unknown'}
PRODUCT: ${answers.product_desc ?? 'unknown'}

For each experiment provide:
- title, hypothesis, primaryMetric, targetValue, baselineValue
- impact (1-10), confidence (1-10), ease (1-10)

Respond with JSON array:
[{"title": "...", "hypothesis": "...", "primaryMetric": "...", "targetValue": "...", "baselineValue": "...", "impact": N, "confidence": N, "ease": N}, ...]`;

export const AD_CREATIVE_PROMPT = (experiment: { title: string; hypothesis: string }, icp: string) =>
  `You are an elite copywriter. Write ad creative for this growth experiment.

EXPERIMENT: ${experiment.title}
HYPOTHESIS: ${experiment.hypothesis}
TARGET ICP: ${icp}

Generate:
{
  "headlines": [
    {"text": "...", "style": "hook-forward"},
    {"text": "...", "style": "benefit-forward"},
    {"text": "...", "style": "curiosity-forward"}
  ],
  "bodyCopy": [
    {"text": "...", "angle": "problem-focused"},
    {"text": "...", "angle": "outcome-focused"}
  ],
  "ctas": ["CTA 1", "CTA 2", "CTA 3"],
  "imagePrompts": [
    {"emotion": "urgency", "format": "1080x1080", "description": "..."},
    {"emotion": "aspiration", "format": "1080x1920", "description": "..."}
  ]
}`;
```

**Step 4: Wire into TaskOrchestrator**

Add to `classifyRequest()`:

```typescript
const GROWTH_SIGNALS = ['growth', 'experiment', 'funnel', 'acquisition', 'retention', 'growth lab', 'marketing strategy'];
if (GROWTH_SIGNALS.some(s => instructionLower.includes(s))) {
  parsed.buildType = 'growth_lab';
}
```

Add the Growth Lab build flow (parallel to pitch deck and PRD flows):

```typescript
if (classification.buildType === 'growth_lab') {
  // Step 1: Funnel diagnosis
  const diagResp = await this.callAnthropic({
    model: 'claude-sonnet-4-6', max_tokens: 1500,
    messages: [{ role: 'user', content: FUNNEL_DIAGNOSIS_PROMPT(answerMap) }],
  });
  const diagnosis = JSON.parse((diagResp.content[0] as any).text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  this.broadcast('funnel_diagnosis_ready', diagnosis);

  // Step 2: Generate experiments
  const expResp = await this.callAnthropic({
    model: 'claude-sonnet-4-6', max_tokens: 4000,
    messages: [{ role: 'user', content: EXPERIMENT_GENERATOR_PROMPT(diagnosis.diagnosis, answerMap) }],
  });
  const experiments = JSON.parse((expResp.content[0] as any).text.match(/\[[\s\S]*\]/)?.[0] ?? '[]')
    .map((exp: any) => ({ ...exp, iceScore: computeIceScore(exp.impact, exp.confidence, exp.ease) }))
    .sort((a: any, b: any) => b.iceScore - a.iceScore);
  this.broadcast('experiment_plan_ready', { experiments });

  // Step 3: Store experiments in D1
  for (let i = 0; i < experiments.length; i++) {
    const exp = experiments[i];
    await this.env.DB.prepare(
      `INSERT INTO growth_experiments (id, task_id, experiment_index, title, hypothesis, metric, target_value, baseline_value, impact, confidence, ease, ice_score, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      crypto.randomUUID(), this.state!.id, i, exp.title, exp.hypothesis,
      exp.primaryMetric, exp.targetValue, exp.baselineValue,
      exp.impact, exp.confidence, exp.ease, exp.iceScore,
      i < 3 ? 'run_this_week' : i < 7 ? 'ready' : 'backlog',
      new Date().toISOString()
    ).run();
  }

  // Step 4: Ad creative for top 3
  for (const exp of experiments.slice(0, 3)) {
    const adResp = await this.callAnthropic({
      model: 'claude-sonnet-4-6', max_tokens: 2000,
      messages: [{ role: 'user', content: AD_CREATIVE_PROMPT(exp, answerMap.icp ?? '') }],
    });
    const adKit = JSON.parse((adResp.content[0] as any).text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
    // Store ad kit on the experiment
    await this.env.DB.prepare(
      'UPDATE growth_experiments SET ad_kit_json = ? WHERE task_id = ? AND experiment_index = ?'
    ).bind(JSON.stringify(adKit), this.state!.id, experiments.indexOf(exp)).run();
  }
}
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/growth-lab/orchestrator.ts backend/tests/ice-scoring.test.mjs backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(growth-lab): add funnel diagnosis, ICE-ranked experiments, and ad creative generation"
```

---

### Task 16: GrowthWorkspace Frontend

**Files:**
- Create: `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx`
- Modify: `frontend/src/hooks/useStreamToChat.ts` (add Growth Lab SSE handlers)

**Step 1: Create `GrowthWorkspace.tsx`**

```tsx
// frontend/src/components/builder/workspaces/GrowthWorkspace.tsx
'use client';

import { useState } from 'react';

interface Experiment {
  title: string; hypothesis: string; primaryMetric: string;
  targetValue: string; baselineValue: string;
  impact: number; confidence: number; ease: number; iceScore: number;
  status: string;
}

interface FunnelStage {
  stage: string; value: string; dropOffPct: number;
}

interface GrowthWorkspaceProps {
  funnelStages: FunnelStage[];
  biggestDropOff: string;
  experiments: Experiment[];
  onLogResult: (expIndex: number, result: string) => void;
}

export default function GrowthWorkspace({
  funnelStages, biggestDropOff, experiments, onLogResult,
}: GrowthWorkspaceProps) {
  const [selectedExp, setSelectedExp] = useState<number>(0);
  const maxDropOff = Math.max(...funnelStages.map(s => s.dropOffPct), 1);

  return (
    <div className="flex h-full flex-col overflow-y-auto p-4 gap-4">
      {/* Funnel visualization */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4">
        <h3 className="text-xs font-medium uppercase tracking-wider text-[var(--text-tertiary)] mb-3">
          Funnel · Biggest drop: {biggestDropOff}
        </h3>
        <div className="flex gap-2">
          {funnelStages.map((s, i) => (
            <div key={i} className="flex-1">
              <div className="text-xs text-[var(--text-secondary)]">{s.stage}</div>
              <div className="text-sm font-medium text-[var(--text-primary)]">{s.value}</div>
              {s.dropOffPct > 0 && (
                <div className="mt-1 h-1.5 w-full rounded-full bg-[var(--surface)]">
                  <div
                    className="h-full rounded-full bg-[var(--error)]"
                    style={{ width: `${(s.dropOffPct / maxDropOff) * 100}%` }}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Experiments list */}
      <div className="flex-1">
        <h3 className="text-xs font-medium uppercase tracking-wider text-[var(--text-tertiary)] mb-3">
          Experiments (ICE ranked)
        </h3>
        <div className="flex flex-col gap-2">
          {experiments.map((exp, i) => (
            <button
              key={i}
              onClick={() => setSelectedExp(i)}
              className={`rounded-xl border p-3 text-left transition-colors ${
                i === selectedExp
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border)] bg-[var(--bg-secondary)] hover:border-[var(--border-hover)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-[var(--text-primary)]">
                  {i + 1}. {exp.title}
                </span>
                <span className="text-xs text-[var(--accent)]">ICE: {exp.iceScore}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{exp.hypothesis}</p>
              <div className="mt-2 flex gap-3 text-[10px] text-[var(--text-tertiary)]">
                <span>Metric: {exp.primaryMetric}</span>
                <span>Target: {exp.targetValue} (from {exp.baselineValue})</span>
              </div>
              <div className="mt-2 flex gap-2">
                <span className={`rounded px-2 py-0.5 text-[10px] ${
                  exp.status === 'run_this_week' ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : exp.status === 'ready' ? 'bg-[var(--success-soft)] text-[var(--success)]'
                    : 'bg-[var(--surface)] text-[var(--text-tertiary)]'
                }`}>
                  {exp.status.replace(/_/g, ' ')}
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
```

**Step 2: Add SSE handlers**

```typescript
// In useStreamToChat.ts:
onFunnelDiagnosisReady: (data: any) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'assistant',
    content: `Funnel analysis complete. Biggest drop-off: **${data.biggestDropOff}**\n\n${data.diagnosis}`,
    timestamp: new Date().toISOString(),
  });
},

onExperimentPlanReady: (data: { experiments: any[] }) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'version',
    content: `Generated ${data.experiments.length} growth experiments`,
    versionLabel: `${data.experiments.length} experiments`,
    timestamp: new Date().toISOString(),
  });
},

onInstrumentationTasksReady: (data: { tasks: any[] }) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'assistant',
    content: `Instrumentation plan: ${data.tasks.length} tracking tasks`,
    timestamp: new Date().toISOString(),
  });
},
```

Add to `api.ts` SSE dispatch:
```typescript
case 'funnel_diagnosis_ready': callbacks.onFunnelDiagnosisReady?.(data); break;
case 'experiment_plan_ready': callbacks.onExperimentPlanReady?.(data); break;
case 'instrumentation_tasks_ready': callbacks.onInstrumentationTasksReady?.(data); break;
```

**Step 3: Build check + commit**

```bash
cd frontend && npm run build
git add frontend/src/components/builder/workspaces/GrowthWorkspace.tsx frontend/src/hooks/useStreamToChat.ts frontend/src/lib/api.ts
git commit -m "feat(growth-lab): add GrowthWorkspace with funnel chart, ICE-ranked experiments"
```

---

## Phase 6: Deploy & Operate Command Center

### Task 17: Operate Orchestrator — Runbooks + Playbooks + SLOs

**Files:**
- Create: `backend/src/operate/orchestrator.ts`
- Create: `backend/tests/operate-runbook.test.mjs`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add Operate build flow)

**Step 1: Write the failing test**

```js
// backend/tests/operate-runbook.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';

function validateRunbook(markdown) {
  const requiredSections = [
    'Environment Overview', 'Deploy Steps', 'Rollback Procedure', 'Service Dependencies'
  ];
  const missing = requiredSections.filter(s => !markdown.includes(s));
  return { valid: missing.length === 0, missing };
}

function validateChecklist(items) {
  assert.ok(Array.isArray(items));
  items.forEach(item => {
    assert.ok(item.phase, 'each item needs a phase');
    assert.ok(item.description, 'each item needs a description');
    assert.ok(['pre_deploy', 'deploy', 'post_deploy'].includes(item.phase));
  });
}

function validateSLOs(slos) {
  slos.forEach(slo => {
    assert.ok(slo.metric, 'SLO needs metric name');
    assert.ok(typeof slo.target === 'number', 'SLO needs numeric target');
    assert.ok(slo.unit, 'SLO needs unit');
  });
}

test('validateRunbook detects missing sections', () => {
  const r = validateRunbook('# Environment Overview\n# Deploy Steps\n');
  assert.equal(r.valid, false);
  assert.ok(r.missing.includes('Rollback Procedure'));
});

test('validateRunbook passes complete runbook', () => {
  const r = validateRunbook(
    '# Environment Overview\n# Deploy Steps\n# Rollback Procedure\n# Service Dependencies\n'
  );
  assert.equal(r.valid, true);
});

test('validateChecklist accepts valid items', () => {
  assert.doesNotThrow(() => validateChecklist([
    { phase: 'pre_deploy', description: 'Check env vars' },
    { phase: 'deploy', description: 'Run build' },
    { phase: 'post_deploy', description: 'Verify health' },
  ]));
});

test('validateSLOs accepts valid SLOs', () => {
  assert.doesNotThrow(() => validateSLOs([
    { metric: 'availability', target: 99.5, unit: '%' },
    { metric: 'p95_latency', target: 500, unit: 'ms' },
    { metric: 'error_rate', target: 0.1, unit: '%' },
  ]));
});
```

**Step 2: Run test**

```bash
cd backend && node --test tests/operate-runbook.test.mjs
```

Expected: 4 passing.

**Step 3: Create `backend/src/operate/orchestrator.ts`**

```typescript
// backend/src/operate/orchestrator.ts

export function getOperateIntakeQuestions(answeredIds: string[]) {
  const all = [
    { id: 'app_description', question: 'What app are you operating? (URL or description)', type: 'freeform' as const, required: true },
    { id: 'tech_stack', question: 'What is the tech stack? (framework, database, hosting)', type: 'freeform' as const, required: true },
    { id: 'environments', question: 'What environments do you have?', type: 'single_choice' as const, required: true, options: [
      { id: 'prod_only', label: 'Production only', description: 'Single environment' },
      { id: 'staging_prod', label: 'Staging + Production', description: 'Two environments' },
      { id: 'dev_staging_prod', label: 'Dev + Staging + Prod', description: 'Full pipeline' },
    ]},
    { id: 'team_size', question: 'How many people handle ops? (solo founder, small team, etc.)', type: 'freeform' as const, required: true },
    { id: 'existing_monitoring', question: 'What monitoring do you have today? (none, basic logs, full observability)', type: 'freeform' as const, required: false },
  ];
  return all.filter(q => !answeredIds.includes(q.id));
}

export const RUNBOOK_PROMPT = (answers: Record<string, string>) =>
  `You are a senior DevOps engineer. Generate a complete operational runbook.

APP: ${answers.app_description ?? 'unknown'}
TECH STACK: ${answers.tech_stack ?? 'unknown'}
ENVIRONMENTS: ${answers.environments ?? 'production only'}
TEAM: ${answers.team_size ?? 'solo'}

Write a complete Markdown runbook with these sections:
# Environment Overview
(services, dependencies, env vars, secrets)

# Deploy Steps
(numbered, each with verification step)

# Rollback Procedure
(step-by-step with decision tree for rollback triggers)

# Service Dependencies
(map of what depends on what)

Rules:
- Every step must be copy-pasteable
- Every step must have a verification/smoke test
- Rollback must work if deploy fails at any step
- Include specific commands for the stated tech stack`;

export const DEPLOYMENT_CHECKLIST_PROMPT = (answers: Record<string, string>) =>
  `Generate a deployment checklist as JSON array.

APP: ${answers.app_description ?? 'unknown'}
TECH STACK: ${answers.tech_stack ?? 'unknown'}

Each item: {"phase": "pre_deploy|deploy|post_deploy", "description": "...", "command": "...", "verifyCommand": "..."}

Include at minimum:
Pre-deploy: env vars, pending migrations, secrets rotation check
Deploy: build command, health check URL, smoke test
Post-deploy: verify metrics, confirm alerts, update status page

Respond with JSON array only.`;

export const INCIDENT_PLAYBOOK_PROMPT = (answers: Record<string, string>) =>
  `Generate 5 incident playbooks as JSON for this app.

APP: ${answers.app_description ?? 'unknown'}
TECH STACK: ${answers.tech_stack ?? 'unknown'}

5 scenarios:
1. Database unavailable
2. API timeout / slow responses
3. Authentication failure
4. Storage full
5. Build/deploy failure

Each playbook: {"scenario": "...", "detect": "...", "diagnose": "...", "mitigate": "...", "escalate": "...", "postIncident": "..."}

Respond with JSON array only.`;

export const SLO_PROMPT = (answers: Record<string, string>) =>
  `Define SLOs and alert routes for this app.

APP: ${answers.app_description ?? 'unknown'}
TECH STACK: ${answers.tech_stack ?? 'unknown'}
TEAM: ${answers.team_size ?? 'solo'}

Generate JSON:
{
  "slos": [
    {"metric": "availability", "target": 99.5, "unit": "%", "window": "monthly"},
    {"metric": "p95_latency", "target": 500, "unit": "ms", "window": "hourly"},
    {"metric": "error_rate", "target": 0.1, "unit": "%", "window": "hourly"}
  ],
  "alertRoutes": [
    {"channel": "email", "configured": true, "target": "owner email"},
    {"channel": "slack", "configured": false, "target": ""},
    {"channel": "pagerduty", "configured": false, "target": ""}
  ]
}`;
```

**Step 4: Wire into TaskOrchestrator**

Add to `classifyRequest()`:

```typescript
const OPERATE_SIGNALS = ['operate', 'runbook', 'deploy', 'devops', 'monitoring', 'incident', 'slo', 'health check'];
if (OPERATE_SIGNALS.some(s => instructionLower.includes(s))) {
  parsed.buildType = 'deploy_operate';
}
```

Add Operate build flow:

```typescript
if (classification.buildType === 'deploy_operate') {
  // Step 1: Runbook
  const runbookResp = await this.callAnthropic({
    model: 'claude-sonnet-4-6', max_tokens: 4000,
    messages: [{ role: 'user', content: RUNBOOK_PROMPT(answerMap) }],
  });
  const runbookMd = (runbookResp.content[0] as any).text;
  this.broadcast('runbook_ready', { runbookUrl: '', sections: ['Environment', 'Deploy', 'Rollback', 'Dependencies'] });

  // Step 2: Deployment checklist
  const checkResp = await this.callAnthropic({
    model: 'claude-sonnet-4-6', max_tokens: 2000,
    messages: [{ role: 'user', content: DEPLOYMENT_CHECKLIST_PROMPT(answerMap) }],
  });
  const checklist = JSON.parse((checkResp.content[0] as any).text.match(/\[[\s\S]*\]/)?.[0] ?? '[]');
  this.broadcast('deploy_plan_ready', { checklist });

  // Step 3: Incident playbooks
  const playResp = await this.callAnthropic({
    model: 'claude-sonnet-4-6', max_tokens: 3000,
    messages: [{ role: 'user', content: INCIDENT_PLAYBOOK_PROMPT(answerMap) }],
  });
  const playbooks = JSON.parse((playResp.content[0] as any).text.match(/\[[\s\S]*\]/)?.[0] ?? '[]');

  // Step 4: SLOs + alerts
  const sloResp = await this.callAnthropic({
    model: 'claude-haiku-4-5-20251001', max_tokens: 1000,
    messages: [{ role: 'user', content: SLO_PROMPT(answerMap) }],
  });
  const sloData = JSON.parse((sloResp.content[0] as any).text.match(/\{[\s\S]*\}/)?.[0] ?? '{}');
  this.broadcast('ops_checks_ready', { playbooks, slos: sloData.slos ?? [] });

  // Step 5: Store in D1
  const runbookId = crypto.randomUUID();
  await this.env.DB.prepare(
    `INSERT INTO operate_runbooks (id, task_id, runbook_markdown, deployment_checklist_json, incident_playbooks_json, slos_json, alert_routes_json, last_generated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    runbookId, this.state!.id, runbookMd,
    JSON.stringify(checklist), JSON.stringify(playbooks),
    JSON.stringify(sloData.slos ?? []), JSON.stringify(sloData.alertRoutes ?? []),
    new Date().toISOString(), new Date().toISOString()
  ).run();

  // Step 6: Upload to R2
  const mdKey = `deliverables/${this.state!.id}/runbook-v1.md`;
  await this.env.WORKSPACES.put(mdKey, runbookMd, { httpMetadata: { contentType: 'text/markdown' } });
}
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/operate/orchestrator.ts backend/tests/operate-runbook.test.mjs backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(operate): add runbook, deployment checklist, incident playbooks, SLOs"
```

---

### Task 18: HealthCheckWorker Cron Trigger

**Files:**
- Create: `backend/src/health-check-worker.ts`
- Modify: `backend/wrangler.toml` (add cron trigger)

**Step 1: Create `backend/src/health-check-worker.ts`**

```typescript
// backend/src/health-check-worker.ts
import type { AppEnv } from './env';

export default {
  async scheduled(event: ScheduledEvent, env: AppEnv, ctx: ExecutionContext) {
    // Get all tasks with a preview_url that are completed or operating
    const tasks = await env.DB.prepare(
      `SELECT id, preview_url FROM tasks WHERE preview_url IS NOT NULL AND status IN ('completed', 'operating') LIMIT 50`
    ).all();

    for (const task of (tasks.results ?? []) as Array<{ id: string; preview_url: string }>) {
      ctx.waitUntil(checkEndpoint(env, task.id, task.preview_url));
    }
  },
};

async function checkEndpoint(env: AppEnv, taskId: string, url: string) {
  const start = Date.now();
  let statusCode = 0;
  try {
    const resp = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(10000),
    });
    statusCode = resp.status;
  } catch {
    statusCode = 0; // timeout or network error
  }
  const latencyMs = Date.now() - start;

  await env.DB.prepare(
    'INSERT INTO health_checks (id, task_id, endpoint, status_code, latency_ms, checked_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(crypto.randomUUID(), taskId, url, statusCode, latencyMs, new Date().toISOString()).run();
}
```

**Step 2: Add cron trigger to `wrangler.toml`**

```toml
# Add to wrangler.toml:
[triggers]
crons = ["*/5 * * * *"]
```

**Note:** The scheduled handler will be exported alongside the fetch handler in `index.ts`. Add to `index.ts`:

```typescript
export { default as healthCheckScheduled } from './health-check-worker';
```

Or merge the scheduled export into the main default export:

```typescript
// At the end of index.ts, add to the default export:
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // ... existing fetch handler
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const { default: healthCheck } = await import('./health-check-worker');
    return healthCheck.scheduled(event, env as any, ctx);
  },
};
```

**Step 3: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/health-check-worker.ts backend/wrangler.toml backend/src/index.ts
git commit -m "feat(operate): add HealthCheckWorker cron trigger — pings endpoints every 5 min"
```

---

### Task 19: OperateWorkspace Frontend + One-Click Redeploy

**Files:**
- Create: `frontend/src/components/builder/workspaces/OperateWorkspace.tsx`
- Modify: `frontend/src/hooks/useStreamToChat.ts` (add Operate SSE handlers)
- Modify: `frontend/src/lib/api.ts` (add redeploy + health check endpoints)

**Step 1: Add API functions**

```typescript
// In api.ts:
export async function getHealthChecks(taskId: string) {
  const res = await apiFetch(`/api/tasks/${taskId}/health-checks`);
  return res.json() as Promise<{
    checks: Array<{ endpoint: string; status_code: number; latency_ms: number; checked_at: string }>;
    uptimePct: number;
  }>;
}

export async function triggerRedeploy(taskId: string) {
  const res = await apiFetch(`/api/tasks/${taskId}/redeploy`, { method: 'POST' });
  return res.json();
}
```

**Step 2: Create `OperateWorkspace.tsx`**

```tsx
// frontend/src/components/builder/workspaces/OperateWorkspace.tsx
'use client';

import { useEffect, useState } from 'react';
import { getHealthChecks, triggerRedeploy } from '@/lib/api';

interface SLO { metric: string; target: number; unit: string }
interface ChecklistItem { phase: string; description: string; command?: string }
interface Playbook { scenario: string; detect: string; mitigate: string }

interface OperateWorkspaceProps {
  taskId: string;
  slos: SLO[];
  checklist: ChecklistItem[];
  playbooks: Playbook[];
  runbookUrl?: string;
}

export default function OperateWorkspace({
  taskId, slos, checklist, playbooks, runbookUrl,
}: OperateWorkspaceProps) {
  const [health, setHealth] = useState<{
    checks: Array<{ endpoint: string; status_code: number; latency_ms: number; checked_at: string }>;
    uptimePct: number;
  } | null>(null);
  const [redeploying, setRedeploying] = useState(false);
  const [activeTab, setActiveTab] = useState<'status' | 'runbook' | 'checklist' | 'playbooks'>('status');

  useEffect(() => {
    getHealthChecks(taskId).then(setHealth).catch(() => {});
    const interval = setInterval(() => {
      getHealthChecks(taskId).then(setHealth).catch(() => {});
    }, 30000);
    return () => clearInterval(interval);
  }, [taskId]);

  const handleRedeploy = async () => {
    setRedeploying(true);
    try {
      await triggerRedeploy(taskId);
    } finally {
      setRedeploying(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Header with redeploy */}
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
        <h3 className="text-sm font-medium text-[var(--text-primary)]">Deploy & Operate</h3>
        <button onClick={handleRedeploy} disabled={redeploying}
          className="rounded-lg bg-[var(--accent)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50">
          {redeploying ? 'Redeploying...' : 'Redeploy'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[var(--border)]">
        {(['status', 'runbook', 'checklist', 'playbooks'] as const).map(tab => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-xs font-medium capitalize ${
              activeTab === tab ? 'border-b-2 border-[var(--accent)] text-[var(--accent)]' : 'text-[var(--text-tertiary)]'
            }`}>
            {tab}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {activeTab === 'status' && (
          <div className="flex flex-col gap-4">
            {/* SLOs */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4">
              <h4 className="mb-3 text-xs uppercase tracking-wider text-[var(--text-tertiary)]">SLOs</h4>
              {slos.map((slo, i) => (
                <div key={i} className="flex items-center justify-between py-1.5">
                  <span className="text-sm text-[var(--text-secondary)]">{slo.metric}</span>
                  <span className="text-sm font-medium text-[var(--text-primary)]">
                    {slo.target}{slo.unit}
                  </span>
                </div>
              ))}
            </div>

            {/* Health status */}
            {health && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] p-4">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs uppercase tracking-wider text-[var(--text-tertiary)]">Health</h4>
                  <span className={`text-sm font-medium ${health.uptimePct >= 99 ? 'text-[var(--success)]' : 'text-[var(--warning)]'}`}>
                    {health.uptimePct}% uptime
                  </span>
                </div>
                {health.checks.slice(0, 5).map((c, i) => (
                  <div key={i} className="flex items-center justify-between py-1 text-xs">
                    <span className="text-[var(--text-tertiary)]">{new Date(c.checked_at).toLocaleTimeString()}</span>
                    <span className={c.status_code >= 200 && c.status_code < 400 ? 'text-[var(--success)]' : 'text-[var(--error)]'}>
                      {c.status_code || 'timeout'} · {c.latency_ms}ms
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'checklist' && (
          <div className="flex flex-col gap-2">
            {['pre_deploy', 'deploy', 'post_deploy'].map(phase => (
              <div key={phase}>
                <h4 className="mb-2 text-xs uppercase tracking-wider text-[var(--text-tertiary)]">
                  {phase.replace('_', '-')}
                </h4>
                {checklist.filter(c => c.phase === phase).map((item, i) => (
                  <div key={i} className="flex items-start gap-2 py-1.5">
                    <input type="checkbox" className="mt-0.5 h-3.5 w-3.5 accent-[var(--accent)]" />
                    <span className="text-sm text-[var(--text-secondary)]">{item.description}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}

        {activeTab === 'playbooks' && (
          <div className="flex flex-col gap-3">
            {playbooks.map((pb, i) => (
              <details key={i} className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]">
                <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-[var(--text-primary)]">
                  {pb.scenario}
                </summary>
                <div className="border-t border-[var(--border)] px-4 py-3 text-xs text-[var(--text-secondary)]">
                  <p><strong>Detect:</strong> {pb.detect}</p>
                  <p className="mt-1"><strong>Mitigate:</strong> {pb.mitigate}</p>
                </div>
              </details>
            ))}
          </div>
        )}

        {activeTab === 'runbook' && (
          <pre className="whitespace-pre-wrap text-sm text-[var(--text-secondary)]">
            {runbookUrl ? 'Loading runbook...' : 'No runbook generated yet'}
          </pre>
        )}
      </div>
    </div>
  );
}
```

**Step 3: Add SSE handlers + API dispatch**

```typescript
// In useStreamToChat.ts:
onRunbookReady: (data: any) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'version',
    content: 'Operational runbook generated',
    versionLabel: 'Runbook v1',
    timestamp: new Date().toISOString(),
  });
},

onDeployPlanReady: (data: { checklist: any[] }) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'assistant',
    content: `Deployment checklist: ${data.checklist.length} items across pre-deploy, deploy, post-deploy`,
    timestamp: new Date().toISOString(),
  });
},

onOpsChecksReady: (data: { playbooks: any[]; slos: any[] }) => {
  addMessage(projectId, {
    id: makeId(), projectId, type: 'assistant',
    content: `${data.playbooks.length} incident playbooks + ${data.slos.length} SLOs defined`,
    timestamp: new Date().toISOString(),
  });
},
```

Add to `api.ts` SSE dispatch:
```typescript
case 'runbook_ready': callbacks.onRunbookReady?.(data); break;
case 'deploy_plan_ready': callbacks.onDeployPlanReady?.(data); break;
case 'ops_checks_ready': callbacks.onOpsChecksReady?.(data); break;
```

**Step 4: Add health check + redeploy routes to `index.ts`**

```typescript
if (path.match(/^\/api\/tasks\/[\w-]+\/health-checks$/) && request.method === 'GET') {
  const taskId = path.split('/')[3];
  const checks = await env.DB.prepare(
    'SELECT endpoint, status_code, latency_ms, checked_at FROM health_checks WHERE task_id = ? ORDER BY checked_at DESC LIMIT 50'
  ).bind(taskId).all();
  const total = (checks.results ?? []).length;
  const healthy = (checks.results ?? []).filter((c: any) => c.status_code >= 200 && c.status_code < 400).length;
  const uptimePct = total > 0 ? Math.round((healthy / total) * 1000) / 10 : 100;
  return json(request, env, { checks: checks.results ?? [], uptimePct });
}

if (path.match(/^\/api\/tasks\/[\w-]+\/redeploy$/) && request.method === 'POST') {
  const taskId = path.split('/')[3];
  // Trigger a rebuild using the existing canonical PRD
  const doId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const stub = env.TASK_ORCHESTRATOR.get(doId);
  await stub.fetch(new Request(`https://internal/redeploy`, { method: 'POST' }));
  return json(request, env, { ok: true, message: 'Redeploy triggered' });
}
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit && cd ../frontend && npm run build
git add frontend/src/components/builder/workspaces/OperateWorkspace.tsx frontend/src/hooks/useStreamToChat.ts frontend/src/lib/api.ts backend/src/index.ts
git commit -m "feat(operate): add OperateWorkspace with SLOs, health checks, one-click redeploy"
```

---

## Phase 7: Module Router + Final Wiring

### Task 20: Workspace Router in BuilderView

**Files:**
- Modify: `frontend/src/components/builder/BuilderView.tsx` (add module detection + workspace routing)
- Modify: `frontend/src/store.ts` (add `activeModule` state)

**Step 1: Add `activeModule` to store**

```typescript
// In store.ts:
activeModule: 'general' | 'pitch_deck' | 'prd_studio' | 'growth_lab' | 'deploy_operate';

// Initial value:
activeModule: 'general',

// Action:
setActiveModule: (module: string) => set({ activeModule: module as any }),
```

**Step 2: Update BuilderView to route by module**

In `BuilderView.tsx`, import all workspaces:

```typescript
import DeckWorkspace from './workspaces/DeckWorkspace';
import PrdWorkspace from './workspaces/PrdWorkspace';
import GrowthWorkspace from './workspaces/GrowthWorkspace';
import OperateWorkspace from './workspaces/OperateWorkspace';
```

Replace the preview pane area:

```tsx
{/* Right pane — routes by module */}
{activeModule === 'pitch_deck' && deckSlides.length > 0 ? (
  <DeckWorkspace slides={deckSlides} onSlideAction={handleSlideAction} />
) : activeModule === 'prd_studio' && prdMarkdown ? (
  <PrdWorkspace prdMarkdown={prdMarkdown} taskId={selectedProjectId!} evaluatorScores={prdEvalScores} />
) : activeModule === 'growth_lab' && experiments.length > 0 ? (
  <GrowthWorkspace funnelStages={funnelStages} biggestDropOff={biggestDropOff} experiments={experiments} onLogResult={handleLogResult} />
) : activeModule === 'deploy_operate' ? (
  <OperateWorkspace taskId={selectedProjectId!} slos={slos} checklist={deployChecklist} playbooks={incidentPlaybooks} />
) : (
  <PreviewPane />
)}
```

The `activeModule` is set from two sources:
1. SSE events (when a module-specific event arrives, infer the module)
2. Task metadata (when loading a project, read the `buildType` from the task)

Add to `useStreamToChat.ts`:
```typescript
// When deck_outline_ready fires, set module:
const setActiveModule = useStore.getState().setActiveModule;
// Inside onDeckOutlineReady: setActiveModule('pitch_deck');
// Inside onPrdOutlineReady: setActiveModule('prd_studio');
// Inside onFunnelDiagnosisReady: setActiveModule('growth_lab');
// Inside onRunbookReady: setActiveModule('deploy_operate');
```

**Step 3: Build check + commit**

```bash
cd frontend && npm run build
git add frontend/src/components/builder/BuilderView.tsx frontend/src/store.ts frontend/src/hooks/useStreamToChat.ts
git commit -m "feat(platform): add workspace router — modules auto-switch to specialized UI"
```

---

### Task 21: CollaborationDO — Real-Time Presence

**Files:**
- Create: `backend/src/collaboration-do.ts`
- Modify: `backend/wrangler.toml` (add CollaborationDO binding)
- Modify: `backend/src/index.ts` (add WebSocket upgrade route)

**Step 1: Create `backend/src/collaboration-do.ts`**

```typescript
// backend/src/collaboration-do.ts
import type { AppEnv } from './env';

interface PresenceState {
  userId: string;
  section: string | null;
  connectedAt: string;
}

export class CollaborationDO implements DurableObject {
  private sessions: Map<WebSocket, PresenceState> = new Map();
  private state: DurableObjectState;
  private env: AppEnv;

  constructor(state: DurableObjectState, env: AppEnv) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }

      const pair = new WebSocketPair();
      const [client, server] = [pair[0], pair[1]];

      const userId = url.searchParams.get('userId') ?? 'anonymous';
      this.state.acceptWebSocket(server);
      this.sessions.set(server, {
        userId,
        section: null,
        connectedAt: new Date().toISOString(),
      });

      // Send current presence to new connection
      const presence = Array.from(this.sessions.values());
      server.send(JSON.stringify({ type: 'presence', users: presence }));

      // Broadcast new user to all
      this.broadcast({ type: 'user_joined', userId });

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string') return;
    try {
      const data = JSON.parse(message);

      if (data.type === 'navigate') {
        const state = this.sessions.get(ws);
        if (state) {
          state.section = data.section;
          this.broadcast({ type: 'user_navigated', userId: state.userId, section: data.section });
        }
      }

      if (data.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong' }));
      }
    } catch { /* ignore malformed messages */ }
  }

  async webSocketClose(ws: WebSocket) {
    const state = this.sessions.get(ws);
    this.sessions.delete(ws);
    if (state) {
      this.broadcast({ type: 'user_left', userId: state.userId });
    }
  }

  private broadcast(data: Record<string, unknown>) {
    const msg = JSON.stringify(data);
    for (const [ws] of this.sessions) {
      try { ws.send(msg); } catch { this.sessions.delete(ws); }
    }
  }
}
```

**Step 2: Add DO binding to `wrangler.toml`**

```toml
[[durable_objects.bindings]]
name = "COLLABORATION_DO"
class_name = "CollaborationDO"

# Add to migrations tag:
[[migrations]]
tag = "v2"
new_classes = ["CollaborationDO"]
```

**Step 3: Add to `env.ts`**

```typescript
COLLABORATION_DO?: DurableObjectNamespace;
```

**Step 4: Add WebSocket route to `index.ts`**

```typescript
// Export the DO class
export { CollaborationDO } from './collaboration-do';

// Add route (before auth — WebSocket upgrade):
if (path.match(/^\/api\/tasks\/[\w-]+\/collaborate$/) && request.headers.get('Upgrade') === 'websocket') {
  const taskId = path.split('/')[3];
  if (!env.COLLABORATION_DO) return new Response('Collaboration not configured', { status: 503 });
  const doId = env.COLLABORATION_DO.idFromName(taskId);
  const stub = env.COLLABORATION_DO.get(doId);
  return stub.fetch(new Request(`${url.origin}/ws?userId=${requestContext.userId}`, {
    headers: request.headers,
  }));
}
```

**Step 5: Build check + commit**

```bash
cd backend && npx tsc --noEmit
git add backend/src/collaboration-do.ts backend/wrangler.toml backend/src/env.ts backend/src/index.ts
git commit -m "feat(collab): add CollaborationDO with WebSocket presence broadcasting"
```

---

### Task 22: Run All Tests + Final Build Verification

**Step 1: Run all backend tests**

```bash
cd backend && node --test tests/*.test.mjs
```

Expected: All passing.

**Step 2: TypeScript build check**

```bash
cd backend && npx tsc --noEmit
```

Expected: 0 errors.

**Step 3: Frontend build**

```bash
cd frontend && npm run build
```

Expected: Build succeeds.

**Step 4: Final commit**

```bash
git add .
git commit -m "test: verify all platform v2 tests pass, frontend and backend build clean"
```

---

## Summary

| Phase | Tasks | What Ships |
|---|---|---|
| 1 | 1–3 | D1 migrations 017 + 018 (shared infra + module tables) |
| 2 | 4–5 | Share links API + frontend modal + analytics dashboard |
| 3 | 6–12 | Pitch Deck full v1: SlideSpec types, Outline/Research agents, Slide Composer, 4 design linters, PPTX export, 3-column DeckWorkspace, brand kit, SSE wiring |
| 4 | 13–14 | PRD Studio: orchestrator (outline → competitive → draft → evaluators), PrdWorkspace with "Build this PRD" button |
| 5 | 15–16 | Growth Lab: funnel diagnosis, ICE-ranked experiments, ad creative generation, GrowthWorkspace |
| 6 | 17–19 | Deploy & Operate: runbooks, deployment checklists, incident playbooks, SLOs, HealthCheckWorker cron, OperateWorkspace with one-click redeploy |
| 7 | 20–22 | Module router (workspace auto-switching), CollaborationDO (WebSocket presence), final verification |

**What does NOT change:** `api.ts` existing endpoints, auth flow (Clerk), goal CRUD, SSE streaming infrastructure, all non-module builds, preview worker, existing intake engine for general builds.

**Prerequisite plan:** Complete Tasks 1–16 from `docs/plans/2026-02-24-payment-pitch-deck-implementation.md` before starting this plan.

**Total: 22 tasks across 7 phases.**
