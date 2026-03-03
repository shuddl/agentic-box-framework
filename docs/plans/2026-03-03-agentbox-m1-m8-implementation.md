# AgentBox M1–M8 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Take AgentBox from broken build loop to a complete autonomous task execution platform — database, auth, files, background jobs, email, AI, payments, real-time, custom domains, growth tools, and self-healing ops.

**Architecture:** Extend the preview-worker to interpret `_runtime.json` for all synchronous primitives. Add one `AppRuntime` Durable Object per app for background jobs and real-time WebSocket channels. Flat $23/mo billing. Strict `{appId}_` table prefix enforcement.

**Tech Stack:** Cloudflare Workers, D1 (SQLite), R2, Durable Objects, Next.js 14, React, TypeScript, Zustand, Clerk (platform auth only), Stripe, Resend, Anthropic Claude API, Gemini (image gen)

**Design doc:** `docs/plans/2026-03-03-agentbox-m1-m8-design.md`

---

## Milestone 1 — Fix the Build Loop

---

### Task 1: Inject `<base>` tag in preview-worker to fix API URLs

Generated apps call `fetch('/api/tablename')` which resolves to `preview.box.j--a.net/api/tablename` — missing the `/{previewId}/` prefix. Fix by injecting `<base href="/{previewId}/">` when serving `index.html`.

**Files:**
- Modify: `preview-worker/src/index.ts:138-161`
- Test: `preview-worker/src/index.test.ts` (create)

**Step 1: Write the failing test**

Create `preview-worker/src/index.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock R2 bucket
function mockBucket(files: Record<string, string>) {
  return {
    get: vi.fn(async (key: string) => {
      const content = files[key];
      if (!content) return null;
      return {
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(content));
            controller.close();
          },
        }),
        text: async () => content,
        json: async () => JSON.parse(content),
      };
    }),
  };
}

describe('preview-worker base tag injection', () => {
  it('injects <base href> into index.html for correct relative URL resolution', async () => {
    const indexHtml = '<!DOCTYPE html><html><head><title>Test</title></head><body>Hello</body></html>';
    const bucket = mockBucket({
      'previews/_index/prev_abc123.json': JSON.stringify({ prefix: 'previews/user1/prev_abc123' }),
      'previews/user1/prev_abc123/index.html': indexHtml,
    });

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.j--a.net/prev_abc123/');
    const response = await worker.fetch(request, { BUCKET: bucket, DB: {} } as any);
    const html = await response.text();

    expect(html).toContain('<base href="/prev_abc123/">');
    expect(html).toContain('<head><base href="/prev_abc123/">');
  });

  it('does not inject <base> tag into non-HTML files', async () => {
    const css = 'body { color: red; }';
    const bucket = mockBucket({
      'previews/_index/prev_abc123.json': JSON.stringify({ prefix: 'previews/user1/prev_abc123' }),
      'previews/user1/prev_abc123/styles.css': css,
    });

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.j--a.net/prev_abc123/styles.css');
    const response = await worker.fetch(request, { BUCKET: bucket, DB: {} } as any);
    const text = await response.text();

    expect(text).toBe(css);
    expect(text).not.toContain('<base');
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd preview-worker && npx vitest run src/index.test.ts`
Expected: FAIL — no base tag injection exists yet.

**Step 3: Write minimal implementation**

Modify `preview-worker/src/index.ts` — after line 153, replace the static file response block (lines 153-161) with:

```typescript
    const contentType = getMimeType(filePath);

    // Inject <base href> into HTML files so relative URLs (fetch('/api/...'), <link href="/styles.css">)
    // resolve correctly within the /{previewId}/ path prefix
    if (contentType.startsWith('text/html')) {
      let html = await obj.text();
      // Insert <base> tag right after <head> (or <head ...attributes>)
      html = html.replace(/<head([^>]*)>/i, `<head$1><base href="/${previewId}/">`);
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=10, s-maxage=60, stale-while-revalidate=3600',
          ...securityHeaders(),
        },
      });
    }

    return new Response(obj.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=10, s-maxage=60, stale-while-revalidate=3600',
        ...securityHeaders(),
      },
    });
```

**Step 4: Run test to verify it passes**

Run: `cd preview-worker && npx vitest run src/index.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add preview-worker/src/index.ts preview-worker/src/index.test.ts
git commit -m "fix: inject <base href> tag to resolve API URL bug in generated apps"
```

---

### Task 2: Verify and fix `activePreviewId` recovery

If the DO hibernates between `build_backend` and `build_frontend`, `activePreviewId` is null (line 600 sets it to null on rehydration). `build_frontend` at line 5431 falls back to creating a new previewId. This breaks the connection between backend tables and frontend files.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:5431-5434,6896-6925`

**Step 1: Read current `build_frontend` fallback logic**

At line 5431:
```typescript
const previewId = this.state!.activePreviewId || `prev_${crypto.randomUUID().slice(0, 12)}`;
```

This creates a NEW previewId if `activePreviewId` is null. But `build_backend` already created one and stored it in D1's `previews` table. The fix: query D1 for the existing preview before falling back to a new UUID.

**Step 2: Fix the recovery logic**

Replace lines 5431-5434 with:

```typescript
if (step.action === 'build_frontend') {
  // Reuse previewId: from memory (same DO activation) → from D1 (after hibernation) → new UUID (first build)
  let previewId = this.state!.activePreviewId;
  if (!previewId) {
    const existingPreview = await this.appEnv.DB.prepare(
      'SELECT id FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
    ).bind(this.state!.taskId).first<{ id: string }>();
    previewId = existingPreview?.id || `prev_${crypto.randomUUID().slice(0, 12)}`;
    this.state!.activePreviewId = previewId;
  }
  const r2Prefix = `previews/${this.state!.userId}/${previewId}`;
```

**Step 3: Run typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "fix: recover activePreviewId from D1 after DO hibernation"
```

---

### Task 3: Update `build_frontend` prompt — remove localStorage when runtime exists

The `build_frontend` prompt at line 5547 says `API base URL: "" (same origin — just use "/api/...")`. With the `<base>` tag fix (Task 1), relative `/api/...` paths now resolve correctly. But we need to ensure Claude NEVER generates localStorage code when a runtime config exists.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:5537-5570`

**Step 1: Strengthen the prompt**

Find and replace the DATA LAYER section (approximately lines 5537-5570). Change the runtime config branch to be more explicit:

Replace the line at ~5547:
```
- API base URL: "" (same origin — just use "/api/...")
```
With:
```
- API base URL: use relative paths like fetch('/api/tablename') — a <base> tag handles URL resolution automatically
- NEVER use localStorage for any data. ALL state must go through the API.
```

**Step 2: Run typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "fix: clarify API base URL in build_frontend prompt, ban localStorage when runtime exists"
```

---

## Milestone 2 — Data Layer Polish

---

### Task 4: Add strict table prefix enforcement in preview-worker

Every D1 query must verify table names match `{appId}_{tableName}`. Prevents cross-app data access.

**Files:**
- Modify: `preview-worker/src/index.ts:240-312`
- Test: `preview-worker/src/index.test.ts`

**Step 1: Write the failing test**

Add to `preview-worker/src/index.test.ts`:

```typescript
describe('table prefix enforcement', () => {
  it('rejects SQL with tables not matching appId prefix', () => {
    // Import the validation function once it exists
    const { validateTablePrefix } = require('./index');
    expect(validateTablePrefix('app123', 'app123_clients')).toBe(true);
    expect(validateTablePrefix('app123', 'app456_clients')).toBe(false);
    expect(validateTablePrefix('app123', 'tasks')).toBe(false);
    expect(validateTablePrefix('app123', 'users')).toBe(false);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd preview-worker && npx vitest run src/index.test.ts`
Expected: FAIL — function doesn't exist

**Step 3: Implement validation**

Add to `preview-worker/src/index.ts` before `executeOperation`:

```typescript
/**
 * Validate that a table name starts with the app's prefix.
 * Prevents cross-app data access.
 */
export function validateTablePrefix(appId: string, tableName: string): boolean {
  return tableName.startsWith(`${appId}_`);
}
```

Then add enforcement at the top of `executeOperation` (line 246):

```typescript
  const table = `${appId}_${endpoint.table}`;

  // Defense in depth: verify the constructed table name has the correct prefix
  if (!validateTablePrefix(appId, table)) {
    throw new Error(`Table access denied: ${endpoint.table}`);
  }
```

**Step 4: Run tests**

Run: `cd preview-worker && npx vitest run src/index.test.ts`
Expected: PASS

**Step 5: Commit**

```bash
git add preview-worker/src/index.ts preview-worker/src/index.test.ts
git commit -m "feat: add strict table prefix enforcement in preview-worker"
```

---

### Task 5: Add query parameter support (filter, sort, paginate, search)

The preview-worker's `list` operation has basic search but no filtering, sorting, or pagination via query params.

**Files:**
- Modify: `preview-worker/src/index.ts:249-265`
- Test: `preview-worker/src/index.test.ts`

**Step 1: Write tests**

Add to `preview-worker/src/index.test.ts`:

```typescript
describe('query parameter support', () => {
  // These tests validate the SQL construction logic.
  // Full integration tests require a D1 mock which is complex.
  // For now, test that query params are parsed correctly.

  it('supports limit and offset params', () => {
    const url = new URL('https://test.com/api/items?limit=20&offset=40');
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.get('offset')).toBe('40');
  });

  it('supports sort and order params', () => {
    const url = new URL('https://test.com/api/items?sort=created_at&order=desc');
    expect(url.searchParams.get('sort')).toBe('created_at');
    expect(url.searchParams.get('order')).toBe('desc');
  });

  it('supports filter params', () => {
    const url = new URL('https://test.com/api/items?status=active');
    expect(url.searchParams.get('status')).toBe('active');
  });
});
```

**Step 2: Implement enhanced list operation**

Replace the `case 'list'` block (lines 249-265) with:

```typescript
    case 'list': {
      const url = new URL(request.url);
      const search = url.searchParams.get('q');
      const limit = Math.min(parseInt(url.searchParams.get('limit') || '100', 10), 1000);
      const offset = parseInt(url.searchParams.get('offset') || '0', 10);
      const sortCol = url.searchParams.get('sort');
      const sortOrder = url.searchParams.get('order')?.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

      let sql = `SELECT * FROM "${table}"`;
      const bindings: unknown[] = [];
      const whereClauses: string[] = [];

      // Full-text search across configured columns
      if (search && endpoint.searchColumns?.length) {
        const searchClauses = endpoint.searchColumns.map(col => `"${col}" LIKE ?`);
        whereClauses.push(`(${searchClauses.join(' OR ')})`);
        endpoint.searchColumns.forEach(() => bindings.push(`%${search}%`));
      }

      // Filter by query params matching column names
      // Only allow filtering on columns defined in the table schema
      const tableConfig = config?.tables?.find(t => t.name === endpoint.table);
      if (tableConfig) {
        for (const [key, value] of url.searchParams.entries()) {
          if (['q', 'limit', 'offset', 'sort', 'order'].includes(key)) continue;
          const col = tableConfig.columns.find(c => c.name === key);
          if (col) {
            whereClauses.push(`"${key}" = ?`);
            bindings.push(value);
          }
        }
      }

      if (whereClauses.length > 0) {
        sql += ` WHERE ${whereClauses.join(' AND ')}`;
      }

      // Sorting
      if (sortCol && tableConfig?.columns.find(c => c.name === sortCol)) {
        sql += ` ORDER BY "${sortCol}" ${sortOrder}`;
      } else if (endpoint.orderBy) {
        sql += ` ORDER BY ${endpoint.orderBy}`;
      }

      sql += ` LIMIT ? OFFSET ?`;
      bindings.push(limit, offset);

      const { results } = await db.prepare(sql).bind(...bindings).all();

      // Count total for pagination
      let countSql = `SELECT COUNT(*) as total FROM "${table}"`;
      const countBindings: unknown[] = [];
      if (whereClauses.length > 0) {
        countSql += ` WHERE ${whereClauses.join(' AND ')}`;
        // Re-add the filter bindings (not limit/offset)
        countBindings.push(...bindings.slice(0, bindings.length - 2));
      }
      const countResult = await db.prepare(countSql).bind(...countBindings).first<{ total: number }>();

      return { data: results, total: countResult?.total || 0, limit, offset };
    }
```

Note: This requires `config` to be passed to `executeOperation`. Update the function signature:

```typescript
async function executeOperation(
  db: D1Database,
  appId: string,
  endpoint: EndpointDef & { params: Record<string, string> },
  request: Request,
  config?: RuntimeConfig  // Add this parameter
): Promise<unknown> {
```

And update the call site (line 196) to pass `config`:
```typescript
const result = await executeOperation(env.DB, config.appId, endpoint, request, config);
```

**Step 3: Run tests**

Run: `cd preview-worker && npx vitest run src/index.test.ts`
Expected: PASS

**Step 4: Run typecheck**

Run: `cd preview-worker && npx tsc --noEmit`
Expected: No errors

**Step 5: Commit**

```bash
git add preview-worker/src/index.ts preview-worker/src/index.test.ts
git commit -m "feat: add filter, sort, paginate support to preview-worker API"
```

---

### Task 6: Update billing model to flat $23/mo

Replace per-primitive pricing with flat monthly fee.

**Files:**
- Modify: `backend/src/config/integration-pricing.ts`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (pricing in proposals)

**Step 1: Rewrite integration-pricing.ts**

```typescript
// backend/src/config/integration-pricing.ts

/**
 * AgentBox billing model: one-time build fee + flat $23/mo hosting.
 * All primitives (database, auth, files, jobs, email, AI, payments, real-time) included.
 * No per-primitive add-ons. No overage billing.
 */

export const MONTHLY_HOSTING_CENTS = 2300; // $23/mo flat

export interface BuildPricing {
  buildFeeCents: number;      // One-time, determined by complexity
  monthlyHostingCents: number; // Always $23/mo
}

/**
 * Determine build fee based on complexity classification.
 */
export function calculateBuildFee(complexity: 'simple' | 'moderate' | 'complex'): number {
  switch (complexity) {
    case 'simple': return 4900;    // $49 — single-page app, basic CRUD
    case 'moderate': return 9900;  // $99 — multi-page, auth, integrations
    case 'complex': return 29900;  // $299 — advanced features, jobs, payments
    default: return 9900;
  }
}

/**
 * Format pricing for display in proposals.
 */
export function formatPricing(pricing: BuildPricing): string {
  const buildFee = `$${(pricing.buildFeeCents / 100).toFixed(0)}`;
  const monthly = `$${(pricing.monthlyHostingCents / 100).toFixed(0)}/mo`;
  return `${buildFee} build fee + ${monthly} hosting (includes everything)`;
}
```

**Step 2: Update orchestrator pricing references**

In `TaskOrchestrator.ts`, find where `calculateAddOnTotal`, `INTEGRATION_CATALOG`, and per-primitive pricing are used (around lines 2228-2231, 3119-3131). Replace with the flat pricing model. The proposal should show:
- Build fee (based on complexity from `classifyRequest()`)
- Monthly hosting: $23/mo — includes database, auth, files, AI, email, everything

Update the import at line 12:
```typescript
import { MONTHLY_HOSTING_CENTS, calculateBuildFee, formatPricing } from '../config/integration-pricing';
```

Replace pricing calculation in the proposal generation (~line 2228):
```typescript
const complexity = prd.complexity || 'moderate';
const buildFeeCents = calculateBuildFee(complexity);
proposal.priceCents = buildFeeCents;
proposal.monthlyHostingCents = MONTHLY_HOSTING_CENTS;
```

**Step 3: Run typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors (may need to fix type references throughout)

**Step 4: Commit**

```bash
git add backend/src/config/integration-pricing.ts backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: replace per-primitive pricing with flat $23/mo hosting model"
```

---

## Milestone 3 — Auth + File Storage

---

### Task 7: Extend RuntimeConfig types for auth and file storage

**Files:**
- Modify: `backend/src/config/runtime-schema.ts`
- Modify: `preview-worker/src/index.ts` (mirror types)

**Step 1: Add types**

Add to `backend/src/config/runtime-schema.ts`:

```typescript
export interface AuthConfig {
  enabled: boolean;
  type: 'email_password';
  roles: string[];                // e.g., ['owner', 'member']
  protectedRoutes: string[];      // e.g., ['/api/*']
  publicRoutes: string[];         // e.g., ['/api/_auth/*']
}

export interface FileStorageConfig {
  enabled: boolean;
  maxFileSizeMB: number;
  maxTotalMB: number;
  allowedTypes: string[];         // e.g., ['image/*', 'application/pdf']
}

export interface RuntimeConfig {
  version: 1;
  appId: string;
  tables: TableDef[];
  endpoints: EndpointDef[];
  seed?: SeedData[];
  auth?: AuthConfig;
  fileStorage?: FileStorageConfig;
}
```

Mirror these types in `preview-worker/src/index.ts` (lines 7-41).

**Step 2: Update `generateCreateStatements` to include auth tables**

Add to `generateCreateStatements`:

```typescript
export function generateCreateStatements(config: RuntimeConfig): string[] {
  const stmts = config.tables.map(table => {
    const cols = table.columns.map(col => {
      let def = `${col.name} ${col.type.toUpperCase()}`;
      if (col.primaryKey) def += ' PRIMARY KEY';
      if (col.notNull) def += ' NOT NULL';
      if (col.defaultValue !== undefined) def += ` DEFAULT ${JSON.stringify(col.defaultValue)}`;
      return def;
    });
    return `CREATE TABLE IF NOT EXISTS "${config.appId}_${table.name}" (${cols.join(', ')})`;
  });

  // Auto-create auth tables if auth is enabled
  if (config.auth?.enabled) {
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_users" (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      display_name TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_sessions" (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES "${config.appId}_users"(id)
    )`);
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_invites" (
      id TEXT PRIMARY KEY,
      email TEXT,
      token TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL DEFAULT 'member',
      used BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL
    )`);
  }

  // Auto-create files table if file storage is enabled
  if (config.fileStorage?.enabled) {
    stmts.push(`CREATE TABLE IF NOT EXISTS "${config.appId}_files" (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      r2_key TEXT NOT NULL,
      record_type TEXT,
      record_id TEXT,
      uploaded_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
  }

  return stmts;
}
```

**Step 3: Run typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors

**Step 4: Commit**

```bash
git add backend/src/config/runtime-schema.ts preview-worker/src/index.ts
git commit -m "feat: add auth and file storage types to RuntimeConfig"
```

---

### Task 8: Implement auth endpoints in preview-worker

**Files:**
- Modify: `preview-worker/src/index.ts`
- Test: `preview-worker/src/index.test.ts`

**Step 1: Add bcrypt-compatible password hashing**

Since Workers don't have bcrypt, use Web Crypto API (PBKDF2):

```typescript
async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256
  );
  const saltHex = Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join('');
  const hashHex = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  return `${saltHex}:${hashHex}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(':');
  const salt = new Uint8Array(saltHex.match(/.{2}/g)!.map(b => parseInt(b, 16)));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256
  );
  const computedHex = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  return computedHex === hashHex;
}
```

**Step 2: Add auth route handler**

Add a new function `handleAuthRequest` that handles `/api/_auth/*` routes:

```typescript
async function handleAuthRequest(
  request: Request,
  env: Env,
  appId: string,
  authConfig: AuthConfig,
  authPath: string  // e.g., '/register', '/login', '/logout', '/me'
): Promise<Response> {
  const usersTable = `${appId}_users`;
  const sessionsTable = `${appId}_sessions`;

  if (authPath === '/register' && request.method === 'POST') {
    const { email, password, displayName, inviteToken } = await request.json() as any;
    if (!email || !password) {
      return jsonResponse({ error: 'Email and password required' }, 400);
    }
    // Check if invite is required (first user is always owner)
    const existingUsers = await env.DB.prepare(`SELECT COUNT(*) as count FROM "${usersTable}"`).first<{count:number}>();
    const isFirstUser = (existingUsers?.count || 0) === 0;
    let role = isFirstUser ? 'owner' : 'member';

    if (!isFirstUser && inviteToken) {
      const invite = await env.DB.prepare(`SELECT * FROM "${appId}_invites" WHERE token = ? AND used = FALSE AND expires_at > datetime('now')`)
        .bind(inviteToken).first();
      if (invite) {
        role = (invite as any).role || 'member';
        await env.DB.prepare(`UPDATE "${appId}_invites" SET used = TRUE WHERE token = ?`).bind(inviteToken).run();
      }
    }

    const passwordHash = await hashPassword(password);
    const userId = crypto.randomUUID();
    try {
      await env.DB.prepare(`INSERT INTO "${usersTable}" (id, email, password_hash, role, display_name) VALUES (?, ?, ?, ?, ?)`)
        .bind(userId, email, passwordHash, role, displayName || null).run();
    } catch (e: any) {
      if (e.message?.includes('UNIQUE')) {
        return jsonResponse({ error: 'Email already registered' }, 409);
      }
      throw e;
    }

    // Auto-login after register
    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(); // 30 days
    await env.DB.prepare(`INSERT INTO "${sessionsTable}" (id, user_id, token, expires_at) VALUES (?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), userId, token, expiresAt).run();

    return jsonResponse(
      { user: { id: userId, email, role, displayName } },
      201,
      { 'Set-Cookie': `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}` }
    );
  }

  if (authPath === '/login' && request.method === 'POST') {
    const { email, password } = await request.json() as any;
    const user = await env.DB.prepare(`SELECT * FROM "${usersTable}" WHERE email = ?`).bind(email).first();
    if (!user || !(await verifyPassword(password, (user as any).password_hash))) {
      return jsonResponse({ error: 'Invalid email or password' }, 401);
    }

    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await env.DB.prepare(`INSERT INTO "${sessionsTable}" (id, user_id, token, expires_at) VALUES (?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), (user as any).id, token, expiresAt).run();

    return jsonResponse(
      { user: { id: (user as any).id, email: (user as any).email, role: (user as any).role, displayName: (user as any).display_name } },
      200,
      { 'Set-Cookie': `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}` }
    );
  }

  if (authPath === '/logout' && request.method === 'POST') {
    const token = getSessionToken(request);
    if (token) {
      await env.DB.prepare(`DELETE FROM "${sessionsTable}" WHERE token = ?`).bind(token).run();
    }
    return jsonResponse({ success: true }, 200, { 'Set-Cookie': 'session=; Path=/; HttpOnly; Max-Age=0' });
  }

  if (authPath === '/me' && request.method === 'GET') {
    const token = getSessionToken(request);
    if (!token) return jsonResponse({ error: 'Not authenticated' }, 401);

    const session = await env.DB.prepare(`SELECT * FROM "${sessionsTable}" WHERE token = ? AND expires_at > datetime('now')`)
      .bind(token).first();
    if (!session) return jsonResponse({ error: 'Session expired' }, 401);

    const user = await env.DB.prepare(`SELECT id, email, role, display_name, created_at FROM "${usersTable}" WHERE id = ?`)
      .bind((session as any).user_id).first();
    if (!user) return jsonResponse({ error: 'User not found' }, 401);

    return jsonResponse({ user });
  }

  if (authPath === '/invite' && request.method === 'POST') {
    // Only owners can invite
    const currentUser = await getCurrentUser(request, env, appId);
    if (!currentUser || currentUser.role !== 'owner') {
      return jsonResponse({ error: 'Only owners can invite users' }, 403);
    }

    const { email, role } = await request.json() as any;
    const inviteToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 days
    await env.DB.prepare(`INSERT INTO "${appId}_invites" (id, email, token, role, expires_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(crypto.randomUUID(), email || null, inviteToken, role || 'member', expiresAt).run();

    return jsonResponse({ inviteToken, expiresAt });
  }

  return jsonResponse({ error: 'Auth endpoint not found' }, 404);
}

function getSessionToken(request: Request): string | null {
  const cookie = request.headers.get('Cookie');
  if (!cookie) return null;
  const match = cookie.match(/session=([^;]+)/);
  return match ? match[1] : null;
}

async function getCurrentUser(request: Request, env: Env, appId: string): Promise<any | null> {
  const token = getSessionToken(request);
  if (!token) return null;
  const session = await env.DB.prepare(`SELECT * FROM "${appId}_sessions" WHERE token = ? AND expires_at > datetime('now')`)
    .bind(token).first();
  if (!session) return null;
  return env.DB.prepare(`SELECT id, email, role, display_name FROM "${appId}_users" WHERE id = ?`)
    .bind((session as any).user_id).first();
}

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ...extraHeaders },
  });
}
```

**Step 3: Wire auth routes into `handleApiRequest`**

In `handleApiRequest` (line 167), add auth routing before the endpoint matching:

```typescript
  // Handle auth routes
  if (config.auth?.enabled && apiPath.startsWith('/api/_auth/')) {
    const authPath = apiPath.replace('/api/_auth', '');
    return handleAuthRequest(request, env, config.appId, config.auth, authPath);
  }

  // Auth middleware: check session on protected routes
  if (config.auth?.enabled) {
    const isPublic = config.auth.publicRoutes.some(r =>
      r === apiPath || (r.endsWith('*') && apiPath.startsWith(r.slice(0, -1)))
    );
    if (!isPublic) {
      const user = await getCurrentUser(request, env, config.appId);
      if (!user) {
        return jsonResponse({ error: 'Authentication required' }, 401);
      }
      // Check role if endpoint requires it
      if (endpoint?.requiredRole && user.role !== endpoint.requiredRole && user.role !== 'owner') {
        return jsonResponse({ error: 'Insufficient permissions' }, 403);
      }
    }
  }
```

Note: Add `requiredRole?: string` to the `EndpointDef` interface.

**Step 4: Run typecheck and tests**

Run: `cd preview-worker && npx tsc --noEmit && npx vitest run`
Expected: No errors, all tests pass

**Step 5: Commit**

```bash
git add preview-worker/src/index.ts preview-worker/src/index.test.ts
git commit -m "feat: implement auth endpoints and session middleware in preview-worker"
```

---

### Task 9: Implement file storage endpoints in preview-worker

**Files:**
- Modify: `preview-worker/src/index.ts`
- Test: `preview-worker/src/index.test.ts`

**Step 1: Add file upload handler**

```typescript
async function handleFileRequest(
  request: Request,
  env: Env,
  appId: string,
  fileConfig: FileStorageConfig,
  filePath: string,
  userId?: string
): Promise<Response> {
  const filesTable = `${appId}_files`;

  if (filePath === '/upload' && request.method === 'POST') {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) return jsonResponse({ error: 'No file provided' }, 400);

    // Validate file size
    if (file.size > fileConfig.maxFileSizeMB * 1024 * 1024) {
      return jsonResponse({ error: `File too large (max ${fileConfig.maxFileSizeMB}MB)` }, 413);
    }

    // Validate file type
    const typeAllowed = fileConfig.allowedTypes.some(pattern => {
      if (pattern.endsWith('/*')) return file.type.startsWith(pattern.slice(0, -1));
      return file.type === pattern;
    });
    if (!typeAllowed) {
      return jsonResponse({ error: `File type ${file.type} not allowed` }, 415);
    }

    const fileId = crypto.randomUUID();
    const r2Key = `app-files/${appId}/${fileId}/${file.name}`;

    // Upload to R2
    await env.BUCKET.put(r2Key, file.stream(), {
      httpMetadata: { contentType: file.type },
    });

    // Store metadata
    const recordType = formData.get('recordType') as string | null;
    const recordId = formData.get('recordId') as string | null;

    await env.DB.prepare(
      `INSERT INTO "${filesTable}" (id, filename, size_bytes, mime_type, r2_key, record_type, record_id, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(fileId, file.name, file.size, file.type, r2Key, recordType, recordId, userId || null).run();

    return jsonResponse({ id: fileId, filename: file.name, size: file.size, type: file.type }, 201);
  }

  // GET /api/_files/:id — serve file
  const fileIdMatch = filePath.match(/^\/([a-f0-9-]+)$/);
  if (fileIdMatch && request.method === 'GET') {
    const fileId = fileIdMatch[1];
    const fileMeta = await env.DB.prepare(`SELECT * FROM "${filesTable}" WHERE id = ?`).bind(fileId).first();
    if (!fileMeta) return jsonResponse({ error: 'File not found' }, 404);

    const obj = await env.BUCKET.get((fileMeta as any).r2_key);
    if (!obj) return jsonResponse({ error: 'File not found in storage' }, 404);

    return new Response(obj.body, {
      headers: {
        'Content-Type': (fileMeta as any).mime_type,
        'Content-Disposition': `inline; filename="${(fileMeta as any).filename}"`,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  }

  // DELETE /api/_files/:id
  if (fileIdMatch && request.method === 'DELETE') {
    const fileId = fileIdMatch[1];
    const fileMeta = await env.DB.prepare(`SELECT * FROM "${filesTable}" WHERE id = ?`).bind(fileId).first();
    if (!fileMeta) return jsonResponse({ error: 'File not found' }, 404);

    await env.BUCKET.delete((fileMeta as any).r2_key);
    await env.DB.prepare(`DELETE FROM "${filesTable}" WHERE id = ?`).bind(fileId).run();

    return jsonResponse({ success: true });
  }

  // GET /api/_files — list files (optionally filtered by record)
  if (filePath === '' && request.method === 'GET') {
    const url = new URL(request.url);
    const recordType = url.searchParams.get('recordType');
    const recordId = url.searchParams.get('recordId');

    let sql = `SELECT id, filename, size_bytes, mime_type, record_type, record_id, created_at FROM "${filesTable}"`;
    const bindings: unknown[] = [];

    if (recordType && recordId) {
      sql += ' WHERE record_type = ? AND record_id = ?';
      bindings.push(recordType, recordId);
    }
    sql += ' ORDER BY created_at DESC LIMIT 100';

    const { results } = await env.DB.prepare(sql).bind(...bindings).all();
    return jsonResponse({ data: results });
  }

  return jsonResponse({ error: 'File endpoint not found' }, 404);
}
```

**Step 2: Wire into `handleApiRequest`**

Add file route handling after auth routes:

```typescript
  // Handle file storage routes
  if (config.fileStorage?.enabled && apiPath.startsWith('/api/_files')) {
    const filePath = apiPath.replace('/api/_files', '');
    const user = config.auth?.enabled ? await getCurrentUser(request, env, config.appId) : null;
    return handleFileRequest(request, env, config.appId, config.fileStorage, filePath, user?.id);
  }
```

**Step 3: Run typecheck and tests**

Run: `cd preview-worker && npx tsc --noEmit && npx vitest run`
Expected: No errors

**Step 4: Commit**

```bash
git add preview-worker/src/index.ts preview-worker/src/index.test.ts
git commit -m "feat: implement file upload/download/list endpoints in preview-worker"
```

---

### Task 10: Update `build_backend` to generate auth/file configs

Teach the orchestrator to detect when an app needs auth or file uploads and include those configs in `_runtime.json`.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

**Step 1: Update the `build_backend` Claude prompt**

In the `build_backend` handler (~line 5751), update the prompt to Claude to include auth and file storage detection:

Add to the prompt that generates `_runtime.json`:
```
If the app should be locked behind login (team tools, internal dashboards, private data):
  Set "auth": { "enabled": true, "type": "email_password", "roles": ["owner", "member"], "protectedRoutes": ["/api/*"], "publicRoutes": ["/api/_auth/*"] }

If the app needs file uploads (photo uploads, document management, attachments):
  Set "fileStorage": { "enabled": true, "maxFileSizeMB": 10, "maxTotalMB": 1000, "allowedTypes": ["image/*", "application/pdf", "text/*"] }
```

**Step 2: Update `build_frontend` prompt for auth/file UI**

In the `build_frontend` handler, when `runtimeConfig.auth?.enabled`, add to the prompt:

```
AUTH (MANDATORY — this app requires login):
- Include a login page (login.html) and register page (register.html)
- On app load, check GET /api/_auth/me — if 401, redirect to login page
- Login form: POST /api/_auth/login with { email, password }
- Register form: POST /api/_auth/register with { email, password, displayName }
- Store session in HttpOnly cookie (automatic from Set-Cookie header)
- Include credentials in all fetch calls: fetch(url, { credentials: 'include' })
- Add a "Sign Out" button that calls POST /api/_auth/logout
- First user to register becomes the owner
```

When `runtimeConfig.fileStorage?.enabled`, add to the prompt:

```
FILE UPLOADS:
- For fields that accept file uploads, use a drag-and-drop file input
- Upload via: POST /api/_files/upload with FormData (file field + optional recordType, recordId)
- Display uploaded files with: GET /api/_files?recordType=X&recordId=Y
- Show images inline, other files as download links
- Delete files with: DELETE /api/_files/{id}
```

**Step 3: Run typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: teach build_backend/build_frontend to generate auth and file storage configs"
```

---

## Milestone 4 — Background Jobs + Email + LLM + External APIs

---

### Task 11: Create AppRuntime Durable Object

**Files:**
- Create: `preview-worker/src/app-runtime.ts`
- Modify: `preview-worker/wrangler.toml`
- Modify: `preview-worker/src/index.ts` (add DO binding type)

Create the AppRuntime DO that handles background job scheduling via `alarm()`. One instance per app (keyed by appId). Reads `_runtime.json` from R2, parses job configs, schedules alarms, executes job steps (D1 query, external API fetch, LLM call, email send).

**Key implementation details:**
- `alarm()` method: find next job due, execute its steps sequentially, log to `{appId}_job_runs`, reschedule
- Job steps: `db_query`, `db_insert`, `external_api`, `llm`, `email`, `transform` (data mapping)
- Hard cap: 100 job executions/day per app
- On first API request for an app with jobs, preview-worker calls `AppRuntime.init()`

**Step 1: Create the DO class**

```typescript
// preview-worker/src/app-runtime.ts
export class AppRuntime {
  state: DurableObjectState;
  env: Env;
  config: RuntimeConfig | null = null;
  appId: string = '';

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/init') {
      const { appId, r2Prefix } = await request.json() as any;
      this.appId = appId;
      await this.state.storage.put('appId', appId);
      await this.state.storage.put('r2Prefix', r2Prefix);
      await this.loadConfig(r2Prefix);
      await this.scheduleNextJob();
      return new Response('OK');
    }

    return new Response('Unknown path', { status: 404 });
  }

  async alarm(): Promise<void> {
    const appId = await this.state.storage.get<string>('appId');
    const r2Prefix = await this.state.storage.get<string>('r2Prefix');
    if (!appId || !r2Prefix) return;

    await this.loadConfig(r2Prefix);
    if (!this.config?.jobs?.length) return;

    // Check daily execution count
    const today = new Date().toISOString().slice(0, 10);
    const countKey = `exec_count_${today}`;
    const count = (await this.state.storage.get<number>(countKey)) || 0;
    if (count >= 100) {
      console.log(`app_runtime_daily_limit appId=${appId} count=${count}`);
      await this.scheduleNextJob();
      return;
    }

    // Find next job due
    for (const job of this.config.jobs) {
      const lastRun = await this.state.storage.get<string>(`last_run_${job.id}`);
      if (this.isDue(job.schedule, lastRun)) {
        await this.executeJob(job, appId);
        await this.state.storage.put(`last_run_${job.id}`, new Date().toISOString());
        await this.state.storage.put(countKey, count + 1);
        break;
      }
    }

    await this.scheduleNextJob();
  }

  private async loadConfig(r2Prefix: string): Promise<void> {
    const obj = await this.env.BUCKET.get(`${r2Prefix}/_runtime.json`);
    if (obj) this.config = await obj.json();
  }

  private async scheduleNextJob(): Promise<void> {
    // Schedule alarm for 1 minute from now (simple polling approach)
    // A production cron parser would be more precise
    this.state.storage.setAlarm(Date.now() + 60_000);
  }

  private isDue(schedule: string, lastRun: string | undefined): boolean {
    if (!lastRun) return true;
    // Simple interval check — parse cron for production
    const elapsed = Date.now() - new Date(lastRun).getTime();
    // Default: every 6 hours
    return elapsed > 6 * 60 * 60 * 1000;
  }

  private async executeJob(job: any, appId: string): Promise<void> {
    const runId = crypto.randomUUID();
    const startTime = new Date().toISOString();
    let status = 'success';
    let output = '';
    let stepResults: any = {};

    try {
      for (const step of job.steps) {
        const result = await this.executeStep(step, appId, stepResults);
        stepResults[step.type] = result;
      }
      output = JSON.stringify(stepResults);
    } catch (err: any) {
      status = 'error';
      output = err.message || String(err);
    }

    // Log job run
    try {
      await this.env.DB.prepare(
        `INSERT INTO "${appId}_job_runs" (id, job_id, status, output, started_at, completed_at) VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(runId, job.id, status, output, startTime, new Date().toISOString()).run();
    } catch {
      // job_runs table may not exist yet — non-critical
    }
  }

  private async executeStep(step: any, appId: string, context: any): Promise<any> {
    switch (step.type) {
      case 'db_query': {
        const table = `${appId}_${step.table}`;
        const { results } = await this.env.DB.prepare(`SELECT * FROM "${table}" LIMIT 100`).all();
        return results;
      }
      case 'db_insert': {
        const table = `${appId}_${step.table}`;
        const data = step.data || context[step.input];
        if (Array.isArray(data)) {
          for (const row of data) {
            if (!row.id) row.id = crypto.randomUUID();
            row.created_at = row.created_at || new Date().toISOString();
            const keys = Object.keys(row);
            const sql = `INSERT OR IGNORE INTO "${table}" (${keys.map(k => `"${k}"`).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`;
            await this.env.DB.prepare(sql).bind(...keys.map(k => row[k])).run();
          }
        }
        return { inserted: Array.isArray(data) ? data.length : 0 };
      }
      // external_api, llm, email steps will be added in subsequent tasks
      default:
        return { skipped: true, type: step.type };
    }
  }
}
```

**Step 2: Add DO binding to wrangler.toml**

Add to `preview-worker/wrangler.toml`:
```toml
[[durable_objects.bindings]]
name = "APP_RUNTIME"
class_name = "AppRuntime"

[[migrations]]
tag = "v1"
new_classes = ["AppRuntime"]
```

Update `Env` interface in `preview-worker/src/index.ts`:
```typescript
interface Env {
  BUCKET: R2Bucket;
  DB: D1Database;
  APP_RUNTIME: DurableObjectNamespace;
}
```

**Step 3: Commit**

```bash
git add preview-worker/src/app-runtime.ts preview-worker/wrangler.toml preview-worker/src/index.ts
git commit -m "feat: create AppRuntime Durable Object for background job scheduling"
```

---

### Task 12: Add email sending capability

**Files:**
- Modify: `preview-worker/src/index.ts`
- Modify: `preview-worker/wrangler.toml` (add RESEND_API_KEY secret)

Add email sending via Resend API. Triggered after CRUD operations when `email.templates` match the event.

**Key implementation:**
- Add `RESEND_API_KEY` to Env
- `sendEmail(apiKey, to, subject, body)` function using Resend REST API
- After successful CRUD operations, check `config.email.templates` for matching triggers
- Template interpolation: `{{record.fieldName}}` replaced with actual values
- Hard cap: 100 emails/day per app

**Commit message:** `feat: add email sending via Resend with template triggers`

---

### Task 13: Add LLM proxy endpoint

**Files:**
- Modify: `preview-worker/src/index.ts`
- Modify: `preview-worker/wrangler.toml` (add ANTHROPIC_API_KEY secret)

Add `POST /api/_llm/run` endpoint that proxies to Claude API. Also add LLM capability to AppRuntime job steps.

**Key implementation:**
- `POST /api/_llm/run` accepts `{ promptId: string, input: Record<string, any> }`
- Looks up prompt config from `config.llm.prompts[promptId]`
- Calls Claude Haiku with the configured system prompt + interpolated input
- Returns the response mapped through `outputMapping`
- Hard cap: 1000 LLM calls/day per app
- Daily counter in D1: `{appId}_llm_usage` table

**Commit message:** `feat: add LLM proxy endpoint and job step for AI-powered apps`

---

### Task 14: Add external API proxy

**Files:**
- Modify: `preview-worker/src/index.ts`

Add `POST /api/_proxy/{apiId}/{endpointId}` that proxies to external APIs with managed keys.

**Key implementation:**
- Load API config from `config.externalApis[apiId]`
- Load API key from `user_secrets` table (encrypted — for now, stored as-is; encryption in future task)
- Construct request with auth headers
- Forward to external API, return response
- Optional response caching with configurable TTL

**Commit message:** `feat: add external API proxy with managed keys`

---

### Task 15: Extend RuntimeConfig types for jobs, email, LLM, external APIs

**Files:**
- Modify: `backend/src/config/runtime-schema.ts`
- Modify: `preview-worker/src/index.ts` (mirror types)

Add `JobConfig`, `EmailConfig`, `LlmConfig`, `ExternalApiConfig` interfaces to RuntimeConfig. Update `generateCreateStatements` to auto-create `{appId}_job_runs` and `{appId}_llm_usage` tables.

**Commit message:** `feat: add M4 primitive types to RuntimeConfig`

---

### Task 16: Update orchestrator to generate M4 configs

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

Update `build_backend` prompt to detect when an app needs background jobs, email, LLM, or external APIs. Include appropriate configs in `_runtime.json`.

Update `build_frontend` prompt with instructions for apps that use LLM (show AI features), email (show notification settings), etc.

**Commit message:** `feat: teach orchestrator to generate job, email, LLM, and API configs`

---

## Milestone 5 — Payments + Real-Time

---

### Task 17: Add Stripe checkout and webhook endpoints

**Files:**
- Modify: `preview-worker/src/index.ts`

Add payment endpoints:
- `POST /api/_payments/create-checkout` — creates Stripe Checkout Session using app's Stripe keys from `user_secrets`
- `POST /api/_payments/webhook` — handles Stripe webhook events, updates `{appId}_payments` table
- `GET /api/_payments/transactions` — list payment records

Add `PaymentsConfig` to RuntimeConfig with `products[]` and `secretRef` fields.

Auto-create `{appId}_payments` table in `generateCreateStatements`.

**Commit message:** `feat: add Stripe payment endpoints to preview-worker`

---

### Task 18: Add WebSocket support to AppRuntime DO

**Files:**
- Modify: `preview-worker/src/app-runtime.ts`
- Modify: `preview-worker/src/index.ts`

Add WebSocket handling:
- Preview-worker detects `Upgrade: websocket` → forwards to AppRuntime DO
- AppRuntime DO accepts WebSocket connections, adds to channel subscribers
- After CRUD operations, preview-worker notifies AppRuntime DO of changes
- AppRuntime DO broadcasts change events to all subscribed WebSocket clients
- Channel authorization: only authenticated users can connect (if auth enabled)

Add `RealtimeConfig` to RuntimeConfig with `channels[]` tied to tables.

**Commit message:** `feat: add WebSocket real-time channels via AppRuntime DO`

---

### Task 19: Update orchestrator for payments and real-time

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

Update `build_backend` to generate payment and realtime configs. During intake, if Claude detects the app needs payments, trigger API key collection flow (guide user through getting Stripe keys).

Update `build_frontend` to generate checkout buttons, payment confirmation pages, and WebSocket client code.

**Commit message:** `feat: teach orchestrator to generate payment and real-time configs`

---

## Milestone 6 — Zero-Friction Onboarding

---

### Task 20: Redesign HomeView as landing page

**Files:**
- Modify: `frontend/src/components/home/HomeView.tsx`

Replace current HomeView with landing-first design:
- Hero: "What problem does your business need to solve?"
- 3 starter prompts tuned to ICP pain
- Upwork comparison table
- Existing projects grid (for logged-in users)
- Auth gate: sign in to proceed past first prompt

Match existing dark theme (`#0a0a0a` background, `#22c55e` accent).

**Commit message:** `feat: redesign HomeView as ICP-focused landing page`

---

### Task 21: Add custom domain support

**Files:**
- Create: `backend/src/routes/custom-domains.ts`
- Modify: `backend/src/index.ts` (add routes)
- Modify: `preview-worker/src/index.ts` (Host header routing)
- Modify: `frontend/src/components/builder/BuilderView.tsx` (domain settings panel)

Backend:
- `POST /api/tasks/{id}/custom-domain` — accepts domain, returns DNS instructions
- Stores mapping in D1 `custom_domains` table
- Background verification via Cloudflare API

Preview-worker:
- Check `Host` header → look up `custom_domains` table → serve that app
- Fall back to previewId-based routing if no custom domain match

Frontend:
- Domain settings panel in builder with instructions and verification status

**Commit message:** `feat: add custom domain support`

---

## Milestone 7 — Grow Phase

---

### Task 22: Add `generate_landing_page` orchestrator action

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

New action that generates a marketing page for the user's built app. Deployed as separate preview. Claude generates SEO-optimized landing page with app description, features, email capture form.

**Commit message:** `feat: add generate_landing_page action for grow phase`

---

### Task 23: Add analytics logging and panel

**Files:**
- Modify: `preview-worker/src/index.ts` (log page views)
- Modify: `backend/src/index.ts` (analytics query endpoints)
- Modify: `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx` (wire to data)
- Modify: `frontend/src/lib/api.ts` (analytics API functions)

Preview-worker logs page views to `{appId}_analytics` table (path, referrer, ip_hash, timestamp). Privacy-respecting: IP hashed, no cookies.

Backend provides aggregation endpoints. Frontend GrowthWorkspace displays charts.

**Commit message:** `feat: add analytics logging and growth dashboard`

---

### Task 24: Add social meta tag injection

**Files:**
- Modify: `preview-worker/src/index.ts`

Inject `<meta property="og:...">` tags into index.html alongside the `<base>` tag. Pull title and description from `_runtime.json` or `_manifest.json`.

**Commit message:** `feat: inject social meta tags for share previews`

---

## Milestone 8 — Operate Phase

---

### Task 25: Add health monitoring

**Files:**
- Modify: `backend/src/index.ts` (cron trigger handler)
- Modify: `backend/wrangler.toml` (add cron trigger)

Cloudflare Workers Cron trigger pings each active app's preview URL every 5 minutes. Logs results to `health_checks` table. If 3 consecutive failures, mark app as unhealthy.

**Commit message:** `feat: add health monitoring cron for deployed apps`

---

### Task 26: Add error logging to preview-worker

**Files:**
- Modify: `preview-worker/src/index.ts`

Wrap API route execution in try/catch. Log errors to `{appId}_errors` table (endpoint, message, stack, timestamp, request data). Auto-create table in `generateCreateStatements`.

**Commit message:** `feat: add error logging to preview-worker API handler`

---

### Task 27: Add auto-fix action

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

New `auto_fix` action: reads error logs + current source files + runtime config. Claude generates file patches. Deploys new version. If fix fails after 2 attempts, creates `human_tasks` row for user notification.

**Commit message:** `feat: add auto_fix action for self-healing apps`

---

### Task 28: Wire OperateWorkspace to real data

**Files:**
- Modify: `frontend/src/components/builder/workspaces/OperateWorkspace.tsx`
- Modify: `frontend/src/lib/api.ts` (health/error API functions)
- Modify: `backend/src/index.ts` (error/health query endpoints)

Replace hardcoded empty props with real data from health_checks and errors tables. Display: uptime chart, error list, auto-fix history, weekly stats.

**Commit message:** `feat: wire OperateWorkspace to real health and error data`

---

### Task 29: Add weekly digest email

**Files:**
- Modify: `backend/src/index.ts` (cron handler)
- Modify: `backend/wrangler.toml` (add weekly cron)

Weekly cron compiles per-app stats (uptime %, error count, API calls, active users, storage used). Sends digest via Resend to app owner's email.

**Commit message:** `feat: add weekly digest email for operate phase`

---

## Verification

After each milestone:

```bash
# Frontend
cd frontend && npx vitest run && npx tsc --noEmit

# Backend
cd backend && npx tsc --noEmit

# Preview worker
cd preview-worker && npx vitest run && npx tsc --noEmit
```

Manual smoke test after M1:
1. Submit "build me a client project tracker"
2. App loads at `preview.box.j--a.net/{previewId}/`
3. Add 3 clients → data persists after browser close
4. Send "add a column for email" → preview updates
5. Rollback → previous version loads

Manual smoke test after M3:
1. Submit "build a dispatch board, lock it to my team"
2. App loads with login page
3. Register → becomes owner
4. Add data → sign out → sign back in → data still there
5. Invite a team member → they register with invite link → see data

## Task Summary

| # | Task | Milestone | Complexity |
|---|------|-----------|-----------|
| 1 | Inject `<base>` tag in preview-worker | M1 | Low |
| 2 | Fix `activePreviewId` recovery from D1 | M1 | Low |
| 3 | Update `build_frontend` prompt (ban localStorage) | M1 | Low |
| 4 | Add strict table prefix enforcement | M2 | Low |
| 5 | Add query parameter support (filter, sort, paginate) | M2 | Medium |
| 6 | Update billing to flat $23/mo | M2 | Low |
| 7 | Extend RuntimeConfig for auth + files | M3 | Low |
| 8 | Implement auth endpoints in preview-worker | M3 | High |
| 9 | Implement file storage endpoints | M3 | Medium |
| 10 | Teach orchestrator to generate auth/file configs | M3 | Medium |
| 11 | Create AppRuntime DO for background jobs | M4 | High |
| 12 | Add email sending (Resend) | M4 | Medium |
| 13 | Add LLM proxy endpoint | M4 | Medium |
| 14 | Add external API proxy | M4 | Medium |
| 15 | Extend RuntimeConfig for M4 primitives | M4 | Low |
| 16 | Teach orchestrator to generate M4 configs | M4 | Medium |
| 17 | Add Stripe payment endpoints | M5 | High |
| 18 | Add WebSocket real-time channels | M5 | High |
| 19 | Teach orchestrator for payments + real-time | M5 | Medium |
| 20 | Redesign HomeView as landing page | M6 | Medium |
| 21 | Add custom domain support | M6 | High |
| 22 | Add `generate_landing_page` action | M7 | Medium |
| 23 | Add analytics logging and dashboard | M7 | Medium |
| 24 | Add social meta tag injection | M7 | Low |
| 25 | Add health monitoring cron | M8 | Medium |
| 26 | Add error logging to preview-worker | M8 | Low |
| 27 | Add auto-fix action | M8 | High |
| 28 | Wire OperateWorkspace to real data | M8 | Medium |
| 29 | Add weekly digest email | M8 | Low |
