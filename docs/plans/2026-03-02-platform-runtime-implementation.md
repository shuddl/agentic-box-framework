# Platform Runtime Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Generated apps run on a declarative runtime — Claude produces a `_runtime.json` config, the preview-worker interprets it against D1/R2/DO infrastructure. Apps have real databases, API endpoints, and server-side logic without deploying per-app Workers.

**Architecture:** The preview-worker is upgraded from a static file server to a runtime interpreter. For static file requests, it serves from R2 (unchanged). For `/api/*` requests, it reads the app's `_runtime.json` from R2, matches the endpoint, and executes the operation against shared D1. `build_backend` is rewritten to generate `_runtime.json` instead of arbitrary Worker code. Frontend generation is updated to use `fetch('/api/...')` instead of localStorage.

**Tech Stack:** Cloudflare Workers, D1 (SQLite), R2, Durable Objects, TypeScript

**PRD Reference:** `docs/PRD.md` v2, Section 10 (Platform Runtime), Milestones 1-2

---

## Phase 0: M1 Cleanup (Must complete first)

### Task 1: Fix pre-existing TypeScript errors

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (~lines 2039, 2965)
- Modify: `frontend/src/hooks/useStreamToChat.ts` (~line 348)

**Step 1:** Read and fix the 3 pre-existing errors:
- `TaskOrchestrator.ts(2039)`: `string | undefined` not assignable to `string` — add nullish coalescing or type guard
- `TaskOrchestrator.ts(2965)`: `philosophyAnswer` possibly undefined — add optional chaining
- `useStreamToChat.ts(348)`: Property `proposal` doesn't exist — check the SSE event type and add the field or fix the access

**Step 2:** Verify zero TypeScript errors:
```bash
cd backend && npx tsc --noEmit 2>&1 | grep "error TS" | wc -l  # should be 0
cd ../frontend && npx tsc --noEmit 2>&1 | grep "error TS" | wc -l  # should be 0
```

**Step 3:** Commit:
```bash
git commit -m "fix: resolve all pre-existing TypeScript errors"
```

---

### Task 2: Fix frontend build

**Step 1:** Reinstall node_modules:
```bash
cd frontend && rm -rf node_modules .next && npm install
```

**Step 2:** Verify build succeeds:
```bash
npx next build 2>&1 | tail -5
```

**Step 3:** Commit if package-lock changed:
```bash
git add package-lock.json && git commit -m "fix: regenerate frontend package-lock"
```

---

## Phase 1: Runtime Config Schema

### Task 3: Define the _runtime.json schema

**Files:**
- Create: `backend/src/config/runtime-schema.ts`

This is the contract between the build engine (which generates configs) and the preview-worker (which interprets them). Both import this schema.

```typescript
// backend/src/config/runtime-schema.ts

export interface RuntimeConfig {
  version: 1;
  appId: string;
  tables: TableDef[];
  endpoints: EndpointDef[];
  seed?: SeedData[];
}

export interface TableDef {
  name: string;
  columns: ColumnDef[];
}

export interface ColumnDef {
  name: string;
  type: 'text' | 'integer' | 'real' | 'blob';
  primaryKey?: boolean;
  notNull?: boolean;
  defaultValue?: string | number | null;
}

export interface EndpointDef {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;  // e.g., "/api/clients" or "/api/clients/:id"
  operation: 'list' | 'get' | 'create' | 'update' | 'delete' | 'query';
  table: string;
  // For 'query' operation — custom WHERE clause
  filter?: string;
  // For 'list' — ORDER BY
  orderBy?: string;
  // For 'list' — search columns
  searchColumns?: string[];
}

export interface SeedData {
  table: string;
  rows: Record<string, unknown>[];
}

/**
 * Generate SQL CREATE TABLE statements from a RuntimeConfig.
 * Table names are prefixed with appId for isolation.
 */
export function generateCreateStatements(config: RuntimeConfig): string[] {
  return config.tables.map(table => {
    const cols = table.columns.map(col => {
      let def = `${col.name} ${col.type.toUpperCase()}`;
      if (col.primaryKey) def += ' PRIMARY KEY';
      if (col.notNull) def += ' NOT NULL';
      if (col.defaultValue !== undefined) def += ` DEFAULT ${JSON.stringify(col.defaultValue)}`;
      return def;
    });
    return `CREATE TABLE IF NOT EXISTS "${config.appId}_${table.name}" (${cols.join(', ')})`;
  });
}

/**
 * Prefix a table name with the app ID for D1 isolation.
 */
export function prefixTable(appId: string, table: string): string {
  return `${appId}_${table}`;
}
```

**Step 1:** Create the file with the schema above.

**Step 2:** Verify it compiles:
```bash
cd backend && npx tsc --noEmit 2>&1 | grep runtime-schema
```

**Step 3:** Commit:
```bash
git add backend/src/config/runtime-schema.ts
git commit -m "feat(m2): define _runtime.json schema — tables, endpoints, seed data"
```

---

## Phase 2: Preview-Worker Upgrade

### Task 4: Add D1 binding to preview-worker

**Files:**
- Modify: `preview-worker/wrangler.toml`
- Modify: `preview-worker/src/index.ts` (Env type)

**Step 1:** Add D1 binding to `preview-worker/wrangler.toml`:
```toml
[[d1_databases]]
binding = "DB"
database_name = "agentbox-core"
database_id = "a6996478-36e2-4863-b3d8-93c1617a87a6"
```

Add to staging env section as well with `database_name = "agentbox-core-staging"`.

**Step 2:** Update the Env interface in `preview-worker/src/index.ts`:
```typescript
interface Env {
  BUCKET: R2Bucket;
  DB: D1Database;
}
```

**Step 3:** Verify it compiles, commit:
```bash
git commit -m "feat(m2): add D1 binding to preview-worker"
```

---

### Task 5: Add API route handler to preview-worker

**Files:**
- Modify: `preview-worker/src/index.ts`

This is the core change. The preview-worker currently only serves static files. Add a handler for `/api/*` requests that:

1. Extracts the preview ID from the URL path
2. Reads `_runtime.json` from R2 for that app
3. Matches the request path/method to an endpoint in the config
4. Executes the D1 operation
5. Returns JSON response

**Step 1:** Add the API handler function:

```typescript
async function handleApiRequest(
  request: Request,
  env: Env,
  previewId: string,
  apiPath: string
): Promise<Response> {
  // 1. Load runtime config
  const indexObj = await env.BUCKET.get(`previews/_index/${previewId}.json`);
  if (!indexObj) return new Response('App not found', { status: 404 });
  const { prefix } = await indexObj.json<{ prefix: string }>();

  const configObj = await env.BUCKET.get(`${prefix}/_runtime.json`);
  if (!configObj) {
    // No runtime config = static-only app, no API
    return new Response('No API configured for this app', { status: 404 });
  }
  const config = await configObj.json<RuntimeConfig>();

  // 2. Match endpoint
  const method = request.method;
  const endpoint = matchEndpoint(config.endpoints, method, apiPath);
  if (!endpoint) {
    return new Response(JSON.stringify({ error: 'Endpoint not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // 3. Execute operation
  try {
    const result = await executeOperation(env.DB, config.appId, endpoint, request);
    return new Response(JSON.stringify(result), {
      status: method === 'POST' ? 201 : 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
```

**Step 2:** Add endpoint matching:

```typescript
function matchEndpoint(
  endpoints: EndpointDef[],
  method: string,
  path: string
): (EndpointDef & { params: Record<string, string> }) | null {
  for (const ep of endpoints) {
    if (ep.method !== method) continue;
    const params = matchPath(ep.path, path);
    if (params !== null) return { ...ep, params };
  }
  return null;
}

function matchPath(pattern: string, actual: string): Record<string, string> | null {
  const patternParts = pattern.split('/').filter(Boolean);
  const actualParts = actual.split('/').filter(Boolean);
  if (patternParts.length !== actualParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    if (patternParts[i].startsWith(':')) {
      params[patternParts[i].slice(1)] = actualParts[i];
    } else if (patternParts[i] !== actualParts[i]) {
      return null;
    }
  }
  return params;
}
```

**Step 3:** Add operation execution:

```typescript
async function executeOperation(
  db: D1Database,
  appId: string,
  endpoint: EndpointDef & { params: Record<string, string> },
  request: Request
): Promise<unknown> {
  const table = `${appId}_${endpoint.table}`;

  switch (endpoint.operation) {
    case 'list': {
      const url = new URL(request.url);
      const search = url.searchParams.get('q');
      let sql = `SELECT * FROM "${table}"`;
      const bindings: unknown[] = [];

      if (search && endpoint.searchColumns?.length) {
        const clauses = endpoint.searchColumns.map(col => `"${col}" LIKE ?`);
        sql += ` WHERE ${clauses.join(' OR ')}`;
        endpoint.searchColumns.forEach(() => bindings.push(`%${search}%`));
      }
      if (endpoint.orderBy) sql += ` ORDER BY ${endpoint.orderBy}`;
      sql += ' LIMIT 1000';

      const { results } = await db.prepare(sql).bind(...bindings).all();
      return { data: results };
    }

    case 'get': {
      const id = endpoint.params.id;
      const { results } = await db.prepare(`SELECT * FROM "${table}" WHERE id = ?`).bind(id).all();
      if (!results.length) throw new Error('Not found');
      return { data: results[0] };
    }

    case 'create': {
      const body = await request.json() as Record<string, unknown>;
      if (!body.id) body.id = crypto.randomUUID();
      body.created_at = body.created_at || new Date().toISOString();
      body.updated_at = new Date().toISOString();
      const keys = Object.keys(body);
      const placeholders = keys.map(() => '?').join(', ');
      const sql = `INSERT INTO "${table}" (${keys.map(k => `"${k}"`).join(', ')}) VALUES (${placeholders})`;
      await db.prepare(sql).bind(...keys.map(k => body[k])).run();
      return { data: body };
    }

    case 'update': {
      const id = endpoint.params.id;
      const body = await request.json() as Record<string, unknown>;
      body.updated_at = new Date().toISOString();
      const keys = Object.keys(body).filter(k => k !== 'id');
      const sets = keys.map(k => `"${k}" = ?`).join(', ');
      const sql = `UPDATE "${table}" SET ${sets} WHERE id = ?`;
      await db.prepare(sql).bind(...keys.map(k => body[k]), id).run();
      return { data: { id, ...body } };
    }

    case 'delete': {
      const id = endpoint.params.id;
      await db.prepare(`DELETE FROM "${table}" WHERE id = ?`).bind(id).run();
      return { success: true };
    }

    case 'query': {
      const sql = `SELECT * FROM "${table}" ${endpoint.filter ? 'WHERE ' + endpoint.filter : ''} ${endpoint.orderBy ? 'ORDER BY ' + endpoint.orderBy : ''} LIMIT 1000`;
      const { results } = await db.prepare(sql).all();
      return { data: results };
    }

    default:
      throw new Error(`Unknown operation: ${endpoint.operation}`);
  }
}
```

**Step 4:** Wire into the main fetch handler. In the existing `fetch()` handler, before the static file serving logic, add:

```typescript
// Handle API requests
if (pathParts.length >= 2 && pathParts[1] === 'api') {
  const previewId = pathParts[0];
  const apiPath = '/' + pathParts.slice(1).join('/');

  // Handle CORS preflight
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      }
    });
  }

  return handleApiRequest(request, env, previewId, apiPath);
}
```

**Step 5:** Import RuntimeConfig type (copy the interfaces inline or share via a build step — for now, inline the types since preview-worker is a separate deployment).

**Step 6:** Verify compilation, commit:
```bash
git commit -m "feat(m2): preview-worker handles /api/* via declarative runtime config"
```

---

## Phase 3: Build Engine Updates

### Task 6: Rewrite build_backend to generate _runtime.json

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (~lines 5533-5600)

**Step 1:** Replace the existing `build_backend` action handler. Instead of asking Claude to generate Worker code, ask Claude to generate a `_runtime.json` config that matches the RuntimeConfig schema:

Claude prompt should be:
```
You are defining the backend data layer for a web application.

APP SPECIFICATION:
{canonicalPrd}

Generate a runtime configuration as JSON:
{
  "version": 1,
  "appId": "{taskId}",
  "tables": [
    {
      "name": "table_name",
      "columns": [
        { "name": "id", "type": "text", "primaryKey": true },
        { "name": "column_name", "type": "text|integer|real", "notNull": true|false }
      ]
    }
  ],
  "endpoints": [
    { "method": "GET", "path": "/api/table_name", "operation": "list", "table": "table_name", "orderBy": "created_at DESC", "searchColumns": ["name", "email"] },
    { "method": "GET", "path": "/api/table_name/:id", "operation": "get", "table": "table_name" },
    { "method": "POST", "path": "/api/table_name", "operation": "create", "table": "table_name" },
    { "method": "PUT", "path": "/api/table_name/:id", "operation": "update", "table": "table_name" },
    { "method": "DELETE", "path": "/api/table_name/:id", "operation": "delete", "table": "table_name" }
  ],
  "seed": [
    { "table": "table_name", "rows": [{ "id": "uuid", "name": "Sample", ... }] }
  ]
}

RULES:
- Every table MUST have: id (text, primary key), created_at (text), updated_at (text)
- Every table MUST have full CRUD endpoints (list, get, create, update, delete)
- Seed with 3-5 realistic sample records per table
- Use descriptive table and column names
- Add searchColumns for columns users would search by
```

**Step 2:** After Claude returns the config:
1. Parse the JSON
2. Store as `{r2Prefix}/_runtime.json` in R2
3. Execute `CREATE TABLE` statements against D1 using `generateCreateStatements()`
4. Execute seed data `INSERT` statements against D1
5. Return success with endpoint count

**Step 3:** Verify compilation, commit:
```bash
git commit -m "feat(m2): build_backend generates _runtime.json + creates D1 tables + seeds data"
```

---

### Task 7: Update build_frontend to use fetch() instead of localStorage

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (~lines 5256-5531, the build_frontend prompt)

**Step 1:** Update the build_frontend prompt. When a `_runtime.json` exists for this app (meaning build_backend already ran), change the data layer instructions:

Replace the localStorage mandate with:

```
DATA LAYER:
- This app has a real backend API. All data operations go through fetch() calls.
- API base URL: "" (same origin — just use "/api/...")
- Available endpoints (from the app's runtime config):
{list of endpoints from _runtime.json}

- For lists: fetch('/api/tablename') → { data: [...] }
- For single record: fetch('/api/tablename/id') → { data: {...} }
- For create: fetch('/api/tablename', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(record) }) → { data: {...} }
- For update: fetch('/api/tablename/id', { method: 'PUT', headers: {'Content-Type':'application/json'}, body: JSON.stringify(changes) }) → { data: {...} }
- For delete: fetch('/api/tablename/id', { method: 'DELETE' }) → { success: true }
- For search: fetch('/api/tablename?q=searchterm') → { data: [...] }

DO NOT use localStorage for data. All data MUST go through the API.
```

If no `_runtime.json` exists (simple static app), keep the localStorage instructions as fallback.

**Step 2:** Verify compilation, commit:
```bash
git commit -m "feat(m2): build_frontend uses fetch() API when runtime config exists"
```

---

### Task 8: Update handleIterativeUpdate to patch _runtime.json

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (~lines 3853-3972)

**Step 1:** When handling an iterative update (user says "add an email column to clients"), the update handler needs to:

1. Load `_runtime.json` alongside `_manifest.json`
2. Include the runtime config in Claude's context
3. If Claude's response includes a `runtimeChanges` field, apply it:
   - New tables → `CREATE TABLE` + add to config
   - New columns → `ALTER TABLE ADD COLUMN` + update config
   - New endpoints → add to config
   - New seed data → `INSERT` statements
4. Save updated `_runtime.json` to R2

Add to the iterate prompt:
```
The app also has a backend runtime config. If your changes require new tables, columns, or endpoints, include a "runtimeChanges" field:
{
  "runtimeChanges": {
    "addTables": [...],
    "addColumns": [{ "table": "name", "column": { "name": "email", "type": "text" } }],
    "addEndpoints": [...]
  }
}
```

**Step 2:** Verify compilation, commit:
```bash
git commit -m "feat(m2): iterative updates can modify runtime config (add tables, columns, endpoints)"
```

---

### Task 9: Update plan() to enforce build_backend before build_frontend

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (~lines 4288-4360)

**Step 1:** The plan prompt already has FE/BE parity rules. Verify these are still correct:
- `build_backend` MUST come before `build_frontend`
- `validate_parity` MUST come after both
- Add clarification that `build_backend` now generates `_runtime.json` (not Worker code)

**Step 2:** Commit:
```bash
git commit -m "feat(m2): plan() enforces build_backend → build_frontend → validate_parity"
```

---

## Phase 4: End-to-End Verification

### Task 10: Verify full pipeline locally

**Step 1:** Backend TypeScript check:
```bash
cd backend && npx tsc --noEmit 2>&1 | grep "error TS" | wc -l  # must be 0
```

**Step 2:** Frontend TypeScript check:
```bash
cd frontend && npx tsc --noEmit 2>&1 | grep "error TS" | wc -l  # must be 0
```

**Step 3:** Preview-worker TypeScript check:
```bash
cd preview-worker && npx tsc --noEmit 2>&1 | grep "error TS" | wc -l  # must be 0
```

**Step 4:** Deploy preview-worker to staging:
```bash
cd preview-worker && npx wrangler deploy --env staging
```

**Step 5:** Deploy backend to staging:
```bash
cd backend && npx wrangler deploy --env staging
```

**Step 6:** End-to-end smoke test:
1. Open staging frontend
2. Submit: "Build me a client project tracker with columns for name, email, company, status, and notes"
3. Wait for build to complete
4. Verify: app loads at preview URL
5. Verify: add a client → data persists
6. Verify: clear browser cache → data still there (server-side D1)
7. Verify: open in different browser → same data

**Step 7:** Commit any fixes:
```bash
git commit -m "fix(m2): address e2e verification findings"
```

---

## What's NOT in This Plan (Future Milestones)

These primitives are NOT implemented in this plan. They are M3-M5 work:

| Primitive | Milestone | Depends On |
|-----------|-----------|------------|
| Auth (login, sessions, roles) | M3 | M2 (data layer) |
| File storage (uploads, R2) | M3 | M2 (data layer for metadata) |
| Background jobs (DO alarms) | M4 | M2 (data layer), new AppRuntime DO |
| Email (Resend/Mailgun) | M4 | M2, email provider account |
| LLM integration (Claude API proxy) | M4 | M2, metering system |
| External API connectors | M4 | M2, API key vault |
| Payments (Stripe) | M5 | M2, M3 (auth), M4 (email for receipts) |
| Real-time (WebSockets) | M5 | M2, new AppRuntime DO |

Each of these will get its own implementation plan when its milestone is next.

---

## Blocker Checklist (All Must Be Green Before M2 Launch)

- [ ] Zero TypeScript errors in backend, frontend, and preview-worker
- [ ] Frontend `next build` succeeds
- [ ] Preview-worker has D1 binding in both staging and production wrangler.toml
- [ ] Preview-worker handles `/api/*` requests via runtime config
- [ ] Preview-worker handles CORS preflight for API requests
- [ ] `build_backend` generates valid `_runtime.json`
- [ ] `build_backend` executes `CREATE TABLE` statements against D1
- [ ] `build_backend` seeds tables with sample data
- [ ] `build_frontend` generates `fetch('/api/...')` calls when runtime config exists
- [ ] `build_frontend` falls back to localStorage when no runtime config
- [ ] `handleIterativeUpdate` can modify `_runtime.json` (add tables, columns, endpoints)
- [ ] Rollback restores both `_manifest.json` AND `_runtime.json`
- [ ] End-to-end test passes: data persists across browser clears
- [ ] Deployed to staging with successful smoke test
