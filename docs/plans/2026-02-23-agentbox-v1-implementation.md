# AgentBox v1.0 Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Complete AgentBox from planning engine to autonomous builder with live preview, iterative refinement, FE/BE parity, growth engine, and operate engine.

**Architecture:** Claude generates multi-file web apps → stored in R2 → served by a thin Cloudflare Worker → displayed in the existing split-pane builder UI. Iterative refinement via chat → Claude modifies specific files → preview auto-refreshes. Growth generates landing page variants. Operate generates runbooks.

**Tech Stack:** Cloudflare Workers (Durable Objects), D1, R2, Next.js 14, Zustand, Clerk Auth, Anthropic Claude API, SSE streaming.

**Key Files:**
- Backend core: `backend/src/orchestrator/TaskOrchestrator.ts` (2978 lines)
- Backend router: `backend/src/index.ts` (3900+ lines)
- Frontend API: `frontend/src/lib/api.ts` (1313 lines)
- Frontend stream hook: `frontend/src/hooks/useStreamToChat.ts` (248 lines)
- Frontend types: `frontend/src/types.ts` (154 lines)
- Frontend store: `frontend/src/store.ts` (113 lines)
- Backend config: `backend/wrangler.toml` (73 lines)
- Skills: `.claude/skills/{preview-worker,build-engine,iterative-refinement,fe-be-parity,growth-engine,operate-engine}/SKILL.md`

---

## Phase 1: Preview Serving Worker

**What:** Create a Cloudflare Worker that serves generated app files from R2 at a public URL, so the frontend iframe can display live previews.

**Skill:** `.claude/skills/preview-worker/SKILL.md`

---

### Task 1.1: Scaffold preview-worker project

**Files:**
- Create: `preview-worker/package.json`
- Create: `preview-worker/tsconfig.json`
- Create: `preview-worker/wrangler.toml`

**Step 1: Create package.json**

```json
{
  "name": "agentbox-preview",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "wrangler dev",
    "deploy": "wrangler deploy",
    "deploy:staging": "wrangler deploy --env staging",
    "deploy:production": "wrangler deploy --env production"
  },
  "devDependencies": {
    "@cloudflare/workers-types": "^4.20241127.0",
    "typescript": "^5.6.0",
    "wrangler": "^3.90.0"
  }
}
```

**Step 2: Create tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "lib": ["ES2022"],
    "types": ["@cloudflare/workers-types"],
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*.ts"]
}
```

**Step 3: Create wrangler.toml**

```toml
name = "agentbox-preview"
main = "src/index.ts"
compatibility_date = "2024-12-01"

[[r2_buckets]]
binding = "BUCKET"
bucket_name = "agentbox-workspaces"

[env.staging]
[[env.staging.r2_buckets]]
binding = "BUCKET"
bucket_name = "agentbox-workspaces-staging"

[env.production]
[[env.production.r2_buckets]]
binding = "BUCKET"
bucket_name = "agentbox-workspaces"
```

Note: The R2 bucket names (`agentbox-workspaces` / `agentbox-workspaces-staging`) match the main backend at `backend/wrangler.toml:15`.

**Step 4: Install dependencies**

Run: `cd preview-worker && npm install`

**Step 5: Commit**

```bash
git add preview-worker/package.json preview-worker/tsconfig.json preview-worker/wrangler.toml
git commit -m "feat: scaffold preview-worker project with R2 bindings"
```

---

### Task 1.2: Implement preview-serving Worker

**Files:**
- Create: `preview-worker/src/index.ts`

**Step 1: Write the Worker**

```typescript
interface Env {
  BUCKET: R2Bucket;
}

const MIME_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  mjs: 'application/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  pdf: 'application/pdf',
};

function getMimeType(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function securityHeaders(): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Access-Control-Allow-Origin': '*',
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/').filter(Boolean);

    // Route: /{previewId}/* or /{previewId}
    if (pathParts.length === 0) {
      return new Response('AgentBox Preview Server', { status: 200 });
    }

    const previewId = pathParts[0];
    const filePath = pathParts.slice(1).join('/') || 'index.html';

    // Resolve the R2 prefix via index mapping
    const indexObj = await env.BUCKET.get(`previews/_index/${previewId}.json`);
    if (!indexObj) {
      return new Response(notFoundPage(previewId), {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...securityHeaders() },
      });
    }

    const { prefix } = await indexObj.json<{ prefix: string }>();

    // Try exact file path
    let obj = await env.BUCKET.get(`${prefix}/${filePath}`);

    // SPA fallback: if path has no extension and file not found, try index.html
    if (!obj && !filePath.includes('.')) {
      obj = await env.BUCKET.get(`${prefix}/index.html`);
    }

    if (!obj) {
      return new Response(notFoundPage(previewId), {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...securityHeaders() },
      });
    }

    const contentType = getMimeType(filePath);
    return new Response(obj.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600, s-maxage=86400',
        ...securityHeaders(),
      },
    });
  },
};

function notFoundPage(previewId: string): string {
  return `<!DOCTYPE html>
<html><head><title>Preview Not Found</title>
<style>body{font-family:system-ui;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#0a0a0a;color:#999}
.c{text-align:center}h1{color:#fff;font-size:1.5rem}p{margin-top:0.5rem;font-size:0.875rem}</style>
</head><body><div class="c"><h1>Preview not found</h1><p>ID: ${previewId}</p></div></body></html>`;
}
```

**Step 2: Verify TypeScript compiles**

Run: `cd preview-worker && npx tsc --noEmit`
Expected: No errors.

**Step 3: Commit**

```bash
git add preview-worker/src/index.ts
git commit -m "feat: implement preview-serving Worker with R2, MIME types, SPA fallback"
```

---

### Task 1.3: Add preview index mapping to backend build_frontend

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:2097-2186` (build_frontend case)

**Step 1: Read the current build_frontend code**

Read `backend/src/orchestrator/TaskOrchestrator.ts` lines 2130-2170 to find where R2 uploads happen and where the preview record is created.

**Step 2: Add index mapping upload**

After all files are uploaded to R2 but before the preview INSERT, add:

```typescript
// Upload index mapping for preview-serving Worker
await this.appEnv.WORKSPACES.put(
  `previews/_index/${previewId}.json`,
  JSON.stringify({ prefix: `previews/${userId}/${previewId}` }),
  { httpMetadata: { contentType: 'application/json' } }
);
```

Find the exact insertion point: after the file upload loop ends and before the SQL INSERT INTO previews.

**Step 3: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: upload R2 index mapping for preview-serving Worker"
```

---

### Task 1.4: Add _manifest.json upload for file contents

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:2097-2186` (build_frontend case)

**Step 1: Add manifest upload**

After all files are uploaded to R2 (same block as Task 1.3), add:

```typescript
// Store full file contents manifest for iterative refinement
const contentsManifest: Record<string, string> = {};
for (const file of parsed.files) {
  const safePath = file.path.replace(/\.\.\//g, '').replace(/^\//g, '');
  contentsManifest[safePath] = file.content;
}
await this.appEnv.WORKSPACES.put(
  `previews/${userId}/${previewId}/_manifest.json`,
  JSON.stringify(contentsManifest),
  { httpMetadata: { contentType: 'application/json' } }
);
```

Note: `parsed.files` is the variable name used after JSON.parse of Claude's response. Verify the exact variable name by reading the code.

**Step 2: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: store file contents manifest in R2 for iterative refinement"
```

---

## Phase 2: Multi-File Build Engine

**What:** Enhance the build_frontend action to generate 3-15 files per app instead of single-file HTML. Increase token budget. Update planning prompts.

**Skill:** `.claude/skills/build-engine/SKILL.md`

---

### Task 2.1: Enhance build_frontend Claude prompt for multi-file output

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:2097-2186` (build_frontend case)

**Step 1: Read the current Claude prompt**

Read the exact prompt string in the build_frontend case (around lines 2100-2120). Understand what instructions Claude currently receives.

**Step 2: Replace the prompt with multi-file instructions**

Replace the existing prompt with:

```typescript
const frontendPrompt = `You are building a complete web application. Generate multiple files.

GOAL: ${step.description}
CONTEXT: ${contextStr}

Return ONLY valid JSON (no markdown, no backticks):
{
  "files": [
    {"path": "index.html", "content": "<!DOCTYPE html>..."},
    {"path": "styles.css", "content": "/* styles */..."},
    {"path": "app.js", "content": "// logic..."}
  ],
  "entryFile": "index.html",
  "framework": "vanilla"
}

RULES:
1. Generate AT LEAST 3 separate files: index.html, styles.css, app.js
2. CSS MUST be in a separate styles.css file, linked via <link> tag
3. JavaScript MUST be in separate .js files, loaded via <script> tags
4. index.html is the entry point that loads everything
5. Use CDN imports for frameworks (React: unpkg.com/react@18, Vue: cdn.jsdelivr.net/npm/vue@3)
6. All file paths are relative: ./styles.css, ./app.js
7. No build tools, bundlers, or TypeScript — browser-ready code only
8. Make it visually polished with modern design (clean typography, spacing, color)
9. Include responsive design (mobile-first)
10. Use CSS custom properties for theming
11. Every file must contain complete, working code`;
```

**Step 3: Increase token budget from 8000 to 12000**

Find the line where `this.claude(frontendPrompt, 8000)` is called and change to `this.claude(frontendPrompt, 12000)`.

**Step 4: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: enhance build_frontend for multi-file app generation (3-15 files)"
```

---

### Task 2.2: Update file manifest format in preview record

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:2146-2161` (preview INSERT)

**Step 1: Read the current file_manifest format**

Currently the file_manifest is: `JSON.stringify(uploadedPaths)` — just an array of path strings.

**Step 2: Enhance to include size and MIME type**

Replace the file_manifest value in the INSERT with:

```typescript
JSON.stringify(uploadedFiles.map((f: { path: string; size: number }) => ({
  path: f.path,
  size: f.size,
  mimeType: getMimeType(f.path),
})))
```

Where `uploadedFiles` is collected during the upload loop. Add tracking:

```typescript
const uploadedFiles: { path: string; size: number }[] = [];
// Inside the upload loop, after put():
uploadedFiles.push({ path: safePath, size: new TextEncoder().encode(file.content).length });
```

Adjust the exact variable names to match what's already in the code.

**Step 3: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: store enriched file manifest (path, size, mimeType) in preview records"
```

---

### Task 2.3: Update planning prompts for multi-file builds

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:1150-1278` (plan() method)

**Step 1: Read the current planning system prompt**

Read lines 1150-1210 of TaskOrchestrator.ts to find the system prompt used for plan generation.

**Step 2: Add multi-file build instruction**

Add to the planning system prompt (before the closing of the prompt string):

```
When planning a "build" goal:
- ALWAYS include a build_frontend step that generates a MULTI-FILE web application
- The output should be a complete, self-contained app with separate HTML, CSS, and JavaScript files
- Do NOT generate single-file HTML apps with inline styles and scripts
- For apps that need data persistence, include both build_frontend and a preceding analyze step to design the data model
```

**Step 3: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: update planning prompts to prefer multi-file app generation"
```

---

### Task 2.4: Add file list and file content API endpoints

**Files:**
- Modify: `backend/src/index.ts` (add new route handlers)

**Step 1: Add route matching**

Near the existing task route matches (around lines 84-90 of index.ts), add:

```typescript
// GET /api/tasks/:taskId/files
if (path.match(/^\/api\/tasks\/[\w-]+\/files$/) && request.method === 'GET') {
  return handleListTaskFiles(request, env, taskId);
}
// GET /api/tasks/:taskId/files/:filePath
if (path.match(/^\/api\/tasks\/[\w-]+\/files\/.+/) && request.method === 'GET') {
  const filePath = path.replace(/^\/api\/tasks\/[\w-]+\/files\//, '');
  return handleGetTaskFile(request, env, taskId, filePath);
}
```

**Step 2: Implement handleListTaskFiles**

```typescript
async function handleListTaskFiles(request: Request, env: Env, taskId: string): Promise<Response> {
  // Get the latest preview for this task
  const preview = await env.DB.prepare(
    'SELECT id, r2_prefix, file_manifest FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(taskId).first<{ id: string; r2_prefix: string; file_manifest: string }>();

  if (!preview) {
    return new Response(JSON.stringify({ files: [] }), {
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const manifest = JSON.parse(preview.file_manifest || '[]');
  return new Response(JSON.stringify({ previewId: preview.id, files: manifest }), {
    headers: { 'Content-Type': 'application/json' },
  });
}
```

**Step 3: Implement handleGetTaskFile**

```typescript
async function handleGetTaskFile(request: Request, env: Env, taskId: string, filePath: string): Promise<Response> {
  const preview = await env.DB.prepare(
    'SELECT r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(taskId).first<{ r2_prefix: string }>();

  if (!preview) {
    return new Response('Not found', { status: 404 });
  }

  const obj = await env.WORKSPACES.get(`${preview.r2_prefix}/${filePath}`);
  if (!obj) {
    return new Response('File not found', { status: 404 });
  }

  const text = await obj.text();
  return new Response(JSON.stringify({ path: filePath, content: text }), {
    headers: { 'Content-Type': 'application/json' },
  });
}
```

**Step 4: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 5: Commit**

```bash
git add backend/src/index.ts
git commit -m "feat: add GET /api/tasks/:id/files and /files/:path endpoints"
```

---

## Phase 3: Iterative Refinement

**What:** Wire chat messages to file-level updates so users can request changes to built apps and see the preview update in real-time.

**Skill:** `.claude/skills/iterative-refinement/SKILL.md`

---

### Task 3.1: Add /iterate internal route to TaskOrchestrator

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:131-146` (fetch handler)

**Step 1: Read the current fetch handler**

Read TaskOrchestrator.ts lines 131-146 to see the existing route structure.

**Step 2: Add /iterate route**

Add to the route handling block:

```typescript
if (url.pathname === '/iterate' && request.method === 'POST') {
  const { comment } = await request.json<{ comment: string }>();
  await this.handleIterativeUpdate(comment);
  return new Response(JSON.stringify({ ok: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
}
```

**Step 3: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: Fails — `handleIterativeUpdate` doesn't exist yet. That's fine, we add it next.

**Step 4: Commit (with Task 3.2)**

---

### Task 3.2: Implement handleIterativeUpdate method

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add method near replanRemainingSteps at line ~880)

**Step 1: Add the method**

Add after the `replanRemainingSteps()` method (around line 923):

```typescript
private async handleIterativeUpdate(comment: string): Promise<void> {
  const task = this.state.task;
  if (!task) throw new Error('No active task');

  // Find the latest preview for this task
  const preview = await this.appEnv.DB.prepare(
    'SELECT id, r2_prefix, preview_url FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(task.id).first<{ id: string; r2_prefix: string; preview_url: string }>();

  if (!preview) {
    this.broadcast('output', { content: 'No preview found to update. Run a build first.' });
    return;
  }

  // Read current file contents from R2 manifest
  const manifestObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_manifest.json`);
  let manifest: Record<string, string> = {};
  if (manifestObj) {
    manifest = await manifestObj.json<Record<string, string>>();
  } else {
    this.broadcast('output', { content: 'Cannot read current files. Try rebuilding.' });
    return;
  }

  // Broadcast that we're updating
  this.broadcast('status', { status: 'building', message: 'Applying changes...' });

  // Build context string with current files
  const fileContext = Object.entries(manifest)
    .map(([path, content]) => `--- ${path} ---\n${content}`)
    .join('\n\n');

  // Call Claude to generate changes
  const response = await this.claude(
    `You are modifying an existing web application based on user feedback.

Current files:
${fileContext}

User request: "${comment}"

Return ONLY valid JSON (no markdown, no backticks):
{
  "changedFiles": [
    {"path": "styles.css", "content": "/* full updated file content */"}
  ],
  "explanation": "Brief description of what was changed"
}

RULES:
- Only include files that ACTUALLY need to change
- Return the COMPLETE file content for each changed file (not diffs)
- Preserve all existing functionality that wasn't mentioned
- Keep the same file structure and naming
- You may add NEW files if the request requires them
- If the request is unclear, make your best judgment`,
    10000
  );

  try {
    const result = JSON.parse(response.text);

    // Upload changed files to R2
    for (const file of result.changedFiles) {
      const safePath = file.path.replace(/\.\.\//g, '').replace(/^\//g, '');
      await this.appEnv.WORKSPACES.put(
        `${preview.r2_prefix}/${safePath}`,
        file.content,
        { httpMetadata: { contentType: this.mimeType(safePath) } }
      );
      manifest[safePath] = file.content;
    }

    // Update manifest
    await this.appEnv.WORKSPACES.put(
      `${preview.r2_prefix}/_manifest.json`,
      JSON.stringify(manifest),
      { httpMetadata: { contentType: 'application/json' } }
    );

    // Broadcast update
    this.broadcast('preview_updated', {
      previewUrl: preview.preview_url,
      changedFiles: result.changedFiles.map((f: { path: string }) => f.path),
      explanation: result.explanation,
    });

    this.broadcast('output', {
      content: result.explanation || `Updated ${result.changedFiles.length} file(s).`,
    });

    this.broadcast('status', { status: 'completed' });
  } catch (err) {
    this.broadcast('error', {
      error: `Failed to apply changes: ${err instanceof Error ? err.message : 'Parse error'}`,
    });
  }
}
```

Note: `this.mimeType()` exists at line 2907. `this.claude()` returns `{text, raw}` per line 2275. The R2 bucket binding is `this.appEnv.WORKSPACES` based on wrangler.toml binding name. Verify the exact binding name by reading the code — it may be `WORKSPACES` or `BUCKET`.

**Step 2: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add iterative refinement — update files via chat without full replan"
```

---

### Task 3.3: Wire comments to iterative update for completed tasks

**Files:**
- Modify: `backend/src/index.ts:647-704` (handleCreateTaskComment)

**Step 1: Read the current comment handler**

Read index.ts lines 647-704 to understand the current flow. Lines 693-700 already forward to TaskOrchestrator via `/comment`.

**Step 2: Add conditional routing to /iterate**

After line 691 (pending_comment_count update), before the orchestrator fetch, add:

```typescript
// For completed tasks with a preview, use lightweight iterative update
// instead of full replan
const taskStatus = await env.DB.prepare(
  'SELECT status FROM tasks WHERE id = ?'
).bind(taskId).first<{ status: string }>();

const hasPreview = await env.DB.prepare(
  'SELECT id FROM previews WHERE task_id = ? LIMIT 1'
).bind(taskId).first();

const useIterate = taskStatus?.status === 'completed' && hasPreview;

const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
await orchestrator.fetch(
  new Request(`https://internal/${useIterate ? 'iterate' : 'comment'}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(useIterate
      ? { comment: message }
      : { commentId, message, intent, userId, createdAt }
    ),
  })
);
```

This replaces the existing orchestrator.fetch call (lines 693-700).

**Step 3: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 4: Commit**

```bash
git add backend/src/index.ts
git commit -m "feat: route comments to iterative update for completed tasks with previews"
```

---

### Task 3.4: Handle preview_updated SSE event in frontend

**Files:**
- Modify: `frontend/src/lib/api.ts:980-1200` (streamGoal event listeners)
- Modify: `frontend/src/hooks/useStreamToChat.ts:30-239` (callback handlers)

**Step 1: Add SSE event listener in api.ts**

In `streamGoal()`, find the block of `eventSource.addEventListener(...)` calls (around lines 1012-1193). Add:

```typescript
eventSource.addEventListener('preview_updated', (e) => {
  try {
    const data = JSON.parse(e.data);
    handlers.onPreviewUpdated?.(data);
  } catch {}
});
```

**Step 2: Add onPreviewUpdated to StreamHandlers type**

Find the `StreamHandlers` interface/type in api.ts (should be near line 970). Add:

```typescript
onPreviewUpdated?: (data: { previewUrl: string; changedFiles: string[]; explanation: string }) => void;
```

**Step 3: Add handler in useStreamToChat.ts**

In useStreamToChat.ts, add to the streamGoal callback object (after `onOutput` handler, around line 238):

```typescript
onPreviewUpdated: (data) => {
  // Refresh preview with cache-busting param
  if (data.previewUrl) {
    const cacheBust = `${data.previewUrl}${data.previewUrl.includes('?') ? '&' : '?'}_t=${Date.now()}`;
    setPreviewUrl(cacheBust);
    setPreviewLoading(true);
  }

  addMessage(projectId, {
    id: makeId(),
    projectId,
    type: 'version',
    content: data.explanation || 'Preview updated',
    versionLabel: `Updated ${data.changedFiles?.length || 0} file(s)`,
    previewUrl: data.previewUrl,
    timestamp: new Date().toISOString(),
  });
},
```

**Step 4: Run frontend typecheck**

Run: `cd frontend && npx tsc --noEmit`
Expected: No errors.

**Step 5: Run frontend build**

Run: `cd frontend && npm run build`
Expected: Build succeeds.

**Step 6: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/hooks/useStreamToChat.ts
git commit -m "feat: handle preview_updated SSE event for iterative refinement"
```

---

## Phase 4: FE/BE Parity

**What:** Add build_backend and validate_parity actions to TaskOrchestrator so Claude generates both frontend and backend code, with validation that they match.

**Skill:** `.claude/skills/fe-be-parity/SKILL.md`

---

### Task 4.1: Add build_backend action

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:1580-2234` (executeStep switch)

**Step 1: Read the executeStep switch structure**

Read lines 1580-1620 to understand the switch/case pattern and variable naming conventions.

**Step 2: Add build_backend case**

Add a new case in the switch block (before the default case):

```typescript
case 'build_backend': {
  const backendPrompt = `Generate a Cloudflare Worker backend API and a matching client-side localStorage fallback.

GOAL: ${step.description}
CONTEXT: ${contextStr}

Return ONLY valid JSON (no markdown, no backticks):
{
  "worker": "export default { async fetch(request, env) { ... } }",
  "schema": "CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, ...);",
  "endpoints": [
    {"method": "GET", "path": "/api/items", "description": "List all items"}
  ],
  "dataFallback": "// Client-side data layer using localStorage\\nconst DB_KEY = 'app_data';\\nexport const api = { ... }"
}

RULES:
- Worker handles HTTP requests with URL-based routing
- Use env.DB for D1 database (prepared statements with ?)
- Include CORS headers: Access-Control-Allow-Origin: *
- Return JSON responses with proper status codes
- Handle errors with try/catch returning 500
- The dataFallback module mirrors the API shape using localStorage
- The frontend should import dataFallback as its data layer
- dataFallback must work without any backend (pure client-side)`;

  const response = await this.claude(backendPrompt, 8000);
  let result;
  try {
    result = JSON.parse(response.text);
  } catch {
    return { success: false, tokensUsed: response.raw?.usage?.output_tokens || 0, message: 'Failed to parse backend generation response' };
  }

  // Get or create preview context
  const userId = this.state.task?.userId || 'anonymous';
  const previewId = this.state.currentPreviewId || `preview_${crypto.randomUUID().slice(0, 12)}`;
  const prefix = `previews/${userId}/${previewId}`;

  // Upload backend files to R2
  if (result.worker) {
    await this.appEnv.WORKSPACES.put(
      `${prefix}/api/worker.js`,
      result.worker,
      { httpMetadata: { contentType: 'application/javascript' } }
    );
  }

  if (result.schema) {
    await this.appEnv.WORKSPACES.put(
      `${prefix}/api/schema.sql`,
      result.schema,
      { httpMetadata: { contentType: 'text/plain' } }
    );
  }

  if (result.dataFallback) {
    await this.appEnv.WORKSPACES.put(
      `${prefix}/data-fallback.js`,
      result.dataFallback,
      { httpMetadata: { contentType: 'application/javascript' } }
    );
  }

  // Store endpoint manifest for parity validation
  if (result.endpoints) {
    await this.appEnv.WORKSPACES.put(
      `${prefix}/api/_endpoints.json`,
      JSON.stringify(result.endpoints),
      { httpMetadata: { contentType: 'application/json' } }
    );
  }

  // Store preview ID for downstream steps
  if (!this.state.currentPreviewId) {
    this.state.currentPreviewId = previewId;
  }

  const endpointCount = result.endpoints?.length || 0;
  this.broadcast('output', {
    content: `Generated backend API with ${endpointCount} endpoints and client-side data layer.`,
  });

  return {
    success: true,
    tokensUsed: response.raw?.usage?.output_tokens || 0,
    message: `Backend: ${endpointCount} endpoints + localStorage fallback`,
  };
}
```

Note: Check whether `this.state.currentPreviewId` exists on the state type. If not, you may need to track the preview ID differently — perhaps read the latest preview from DB or pass it via step context.

**Step 3: Add 'build_backend' to the allowed actions list in plan()**

In the plan() method (lines 1150-1278), find where the list of allowed actions is defined and add `build_backend`.

**Step 4: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors (may need type adjustments).

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add build_backend action — generates Worker API + localStorage fallback"
```

---

### Task 4.2: Add validate_parity action

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:1580-2234` (executeStep switch)

**Step 1: Add validate_parity case**

```typescript
case 'validate_parity': {
  const userId = this.state.task?.userId || 'anonymous';
  const previewId = this.state.currentPreviewId;
  if (!previewId) {
    return { success: true, tokensUsed: 0, message: 'No preview to validate — skipping parity check' };
  }

  const prefix = `previews/${userId}/${previewId}`;

  // Read frontend manifest
  const manifestObj = await this.appEnv.WORKSPACES.get(`${prefix}/_manifest.json`);
  const manifest: Record<string, string> = manifestObj
    ? await manifestObj.json<Record<string, string>>()
    : {};

  // Read backend endpoints
  const endpointsObj = await this.appEnv.WORKSPACES.get(`${prefix}/api/_endpoints.json`);
  const endpoints = endpointsObj ? await endpointsObj.json() : [];

  // Build context of JS/HTML files
  const frontendCode = Object.entries(manifest)
    .filter(([p]) => p.endsWith('.js') || p.endsWith('.html'))
    .map(([path, content]) => `--- ${path} ---\n${content}`)
    .join('\n\n');

  const response = await this.claude(
    `Validate frontend-backend parity for a web application.

Frontend code:
${frontendCode}

Backend endpoints:
${JSON.stringify(endpoints, null, 2)}

Check:
1. Every fetch() or API call in frontend has a matching backend endpoint
2. Request/response shapes are compatible
3. The data-fallback.js mirrors the backend API shape

Return ONLY valid JSON:
{
  "valid": true,
  "matched": [{"frontend": "fetch('/api/items')", "backend": "GET /api/items"}],
  "missingBackend": [],
  "unusedBackend": [],
  "summary": "All 4 frontend API calls match backend endpoints"
}

If issues found, set valid to false and list them.`,
    4000
  );

  let result;
  try {
    result = JSON.parse(response.text);
  } catch {
    return { success: true, tokensUsed: response.raw?.usage?.output_tokens || 0, message: 'Parity check complete (could not parse detailed results)' };
  }

  this.broadcast('output', {
    content: result.valid
      ? `Parity valid: ${result.matched?.length || 0} API calls matched.`
      : `Parity issues found: ${result.missingBackend?.length || 0} missing backend endpoints, ${result.unusedBackend?.length || 0} unused endpoints.`,
  });

  return {
    success: true,
    tokensUsed: response.raw?.usage?.output_tokens || 0,
    message: result.summary || 'Parity validation complete',
  };
}
```

**Step 2: Add 'validate_parity' to allowed actions in plan()**

Same as Task 4.1 Step 3 — add to the actions list.

**Step 3: Update planning prompt for full-stack builds**

Add to the planning system prompt in `plan()`:

```
For "build" goals that involve data persistence, user accounts, or CRUD operations:
- Include a "build_backend" step BEFORE "build_frontend"
- Include a "validate_parity" step AFTER both build steps
- The frontend should use the data-fallback.js module as its data layer
- Step order: research → build_backend → build_frontend → validate_parity
```

**Step 4: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add validate_parity action + full-stack planning prompts"
```

---

## Phase 5: Growth Engine

**What:** Add variant generation action so "Grow" goals produce multiple landing page versions as separate previews, displayed in a comparison view.

**Skill:** `.claude/skills/growth-engine/SKILL.md`

---

### Task 5.1: Add generate_variants action to backend

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:1580-2234` (executeStep switch)

**Step 1: Add the case**

```typescript
case 'generate_variants': {
  const userId = this.state.task?.userId || 'anonymous';
  const variantGroupId = `vg_${crypto.randomUUID().slice(0, 12)}`;
  const strategies = [
    { label: 'A', focus: 'Lead with a compelling headline and clear value proposition' },
    { label: 'B', focus: 'Lead with social proof — testimonials, stats, and trust signals' },
    { label: 'C', focus: 'Lead with urgency — scarcity, time limits, or fear of missing out' },
  ];

  const variants: Array<{ id: string; label: string; headline: string; approach: string; previewUrl: string }> = [];

  for (const strategy of strategies) {
    const variantResponse = await this.claude(
      `Generate a landing page variant (Variant ${strategy.label}).

GOAL: ${step.description}
ORIGINAL GOAL: ${this.state.task?.instruction || ''}
STRATEGY: ${strategy.focus}

Return ONLY valid JSON:
{
  "files": [
    {"path": "index.html", "content": "<!DOCTYPE html>..."},
    {"path": "styles.css", "content": "..."}
  ],
  "headline": "The main headline used on this page",
  "approach": "One sentence describing the strategy used"
}

RULES:
- Complete, self-contained landing page
- Modern, polished design with strong visual hierarchy
- Mobile responsive
- Include a clear call-to-action button
- Use the ${strategy.focus} strategy
- No JavaScript frameworks — pure HTML/CSS with minimal vanilla JS
- Include SEO meta tags (title, description, og:image)
- Make it visually distinct from other variants`,
      8000
    );

    let result;
    try {
      result = JSON.parse(variantResponse.text);
    } catch {
      continue; // Skip failed variants
    }

    const previewId = `preview_${crypto.randomUUID().slice(0, 12)}`;
    const prefix = `previews/${userId}/${previewId}`;

    // Upload variant files
    for (const file of result.files || []) {
      const safePath = file.path.replace(/\.\.\//g, '').replace(/^\//g, '');
      await this.appEnv.WORKSPACES.put(
        `${prefix}/${safePath}`,
        file.content,
        { httpMetadata: { contentType: this.mimeType(safePath) } }
      );
    }

    // Upload index mapping
    await this.appEnv.WORKSPACES.put(
      `previews/_index/${previewId}.json`,
      JSON.stringify({ prefix }),
      { httpMetadata: { contentType: 'application/json' } }
    );

    const previewUrl = `/preview/${previewId}/`;

    // Insert preview record
    const now = new Date().toISOString();
    await this.appEnv.DB.prepare(
      `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, file_manifest, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'live', 'static', 'index.html', ?, ?, ?, ?, ?)`
    ).bind(
      previewId, this.state.task!.id, userId,
      `Variant ${strategy.label}`, prefix, previewUrl,
      JSON.stringify((result.files || []).map((f: { path: string }) => f.path)),
      now, now
    ).run();

    variants.push({
      id: previewId,
      label: `Variant ${strategy.label}`,
      headline: result.headline || 'Untitled',
      approach: result.approach || strategy.focus,
      previewUrl,
    });
  }

  // Broadcast variants
  this.broadcast('variants_ready', { variantGroupId, variants });

  return {
    success: true,
    tokensUsed: 0, // Tracked per-call already
    message: `Generated ${variants.length} landing page variants`,
  };
}
```

**Step 2: Add 'generate_variants' to allowed actions in plan()**

**Step 3: Add growth-specific planning context**

Add to plan() when goal type is 'grow':

```
This is a GROWTH goal. Plan steps should focus on:
1. analyze — Analyze the current product or concept
2. deep_research — Research competitor growth strategies
3. generate_variants — Create 3 landing page variants with different strategies
4. content_generation — Generate SEO meta tags, email templates, social copy
5. growth_experiment — Design measurable growth experiment plan
```

**Step 4: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add generate_variants action for growth engine"
```

---

### Task 5.2: Add variants message type to frontend

**Files:**
- Modify: `frontend/src/types.ts:127-154`
- Modify: `frontend/src/hooks/useStreamToChat.ts`
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/components/builder/ChatMessage.tsx`

**Step 1: Add VariantInfo type and update ChatMessage**

In `frontend/src/types.ts`, add before the ChatMessage interface:

```typescript
export interface VariantInfo {
  id: string;
  label: string;
  headline: string;
  approach: string;
  previewUrl: string;
}
```

Add to `ChatMessageType`:
```typescript
export type ChatMessageType = 'user' | 'assistant' | 'progress' | 'approval' | 'version' | 'error' | 'variants';
```

Add to `ChatMessage` interface:
```typescript
variants?: VariantInfo[];
```

**Step 2: Add variants_ready SSE handler in api.ts**

In the streamGoal function, add event listener:

```typescript
eventSource.addEventListener('variants_ready', (e) => {
  try {
    const data = JSON.parse(e.data);
    handlers.onVariantsReady?.(data);
  } catch {}
});
```

Add to StreamHandlers type:
```typescript
onVariantsReady?: (data: { variantGroupId: string; variants: Array<{ id: string; label: string; headline: string; approach: string; previewUrl: string }> }) => void;
```

**Step 3: Add handler in useStreamToChat.ts**

```typescript
onVariantsReady: (data) => {
  addMessage(projectId, {
    id: makeId(),
    projectId,
    type: 'variants',
    content: `Generated ${data.variants.length} landing page variants. Click to preview each one.`,
    variants: data.variants,
    timestamp: new Date().toISOString(),
  });
},
```

**Step 4: Add variants rendering in ChatMessage.tsx**

Add a case for the `variants` message type:

```tsx
if (msg.type === 'variants' && msg.variants) {
  return (
    <div className="animate-message-enter max-w-[90%]">
      <p className="mb-3 text-sm text-[var(--text-secondary)]">{msg.content}</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {msg.variants.map((v) => (
          <button
            key={v.id}
            onClick={() => {
              useStore.getState().setPreviewUrl(v.previewUrl);
              useStore.getState().setPreviewLoading(true);
            }}
            className="flex flex-col gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] p-3 text-left transition-all hover:border-[var(--accent)] hover:shadow-md"
          >
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
              {v.label}
            </span>
            <span className="text-sm font-medium text-[var(--text-primary)] line-clamp-2">
              {v.headline}
            </span>
            <span className="text-xs text-[var(--text-tertiary)]">
              {v.approach}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
```

**Step 5: Run frontend build**

Run: `cd frontend && npm run build`
Expected: Build succeeds.

**Step 6: Commit**

```bash
git add frontend/src/types.ts frontend/src/lib/api.ts frontend/src/hooks/useStreamToChat.ts frontend/src/components/builder/ChatMessage.tsx
git commit -m "feat: add variants message type for growth engine comparison view"
```

---

## Phase 6: Operate Engine

**What:** Add generate_runbook action and operate-specific planning prompts so "Operate" goals produce actionable operational documentation.

**Skill:** `.claude/skills/operate-engine/SKILL.md`

---

### Task 6.1: Add generate_runbook action

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:1580-2234` (executeStep switch)

**Step 1: Add the case**

```typescript
case 'generate_runbook': {
  const userId = this.state.task?.userId || 'anonymous';
  const taskId = this.state.task?.id || '';

  // Try to get app context from existing preview
  let appContext = `Goal: ${this.state.task?.instruction || step.description}`;
  const preview = await this.appEnv.DB.prepare(
    'SELECT r2_prefix FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(taskId).first<{ r2_prefix: string }>();

  if (preview) {
    const manifestObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_manifest.json`);
    if (manifestObj) {
      const manifest = await manifestObj.json<Record<string, string>>();
      const fileList = Object.keys(manifest).join(', ');
      appContext += `\nApp files: ${fileList}`;
      // Include small excerpts of key files
      for (const [path, content] of Object.entries(manifest)) {
        if (path.endsWith('.html') || path.endsWith('.js')) {
          appContext += `\n\n--- ${path} (excerpt) ---\n${(content as string).slice(0, 800)}`;
        }
      }
    }
  }

  const response = await this.claude(
    `Generate a comprehensive operational runbook for this application.

${appContext}

Write a complete markdown document with these sections:
# Operational Runbook

## Overview
Brief description of what this app does.

## Architecture
- Where it's hosted and how it works

## Health Checks
Concrete checklist of things to verify the app is working.

## Common Issues & Troubleshooting
Top 5 specific issues with step-by-step resolution.

## Performance Optimization
Specific suggestions for this particular app.

## Maintenance Schedule
Weekly, monthly, quarterly tasks.

## Incident Response
Steps to take when something breaks.

Make it SPECIFIC to this application. Reference actual pages, features, and endpoints.`,
    6000
  );

  // Store as artifact in R2
  const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
  const r2Key = `workspaces/${userId}/${taskId}/${artifactId}/runbook.md`;

  await this.appEnv.WORKSPACES.put(r2Key, response.text, {
    httpMetadata: { contentType: 'text/markdown' },
  });

  this.broadcast('artifact', { filename: 'runbook.md', artifactId, mimeType: 'text/markdown' });
  this.broadcast('output', { content: response.text });

  return {
    success: true,
    tokensUsed: response.raw?.usage?.output_tokens || 0,
    message: 'Generated operational runbook',
    artifact: {
      id: artifactId,
      filename: 'runbook.md',
      mimeType: 'text/markdown',
      size: new TextEncoder().encode(response.text).length,
      r2Key,
      createdAt: new Date().toISOString(),
    },
  };
}
```

**Step 2: Add 'generate_runbook' to allowed actions in plan()**

**Step 3: Add operate-specific planning context**

Add to plan() when goal type is 'operate':

```
This is an OPERATE goal. Plan steps should focus on:
1. analyze — Audit the application for potential issues
2. deep_research — Research best practices for operating this type of app
3. generate_runbook — Create a comprehensive operational runbook
4. content_generation — Generate health check procedures and maintenance schedules
5. human_task — Create manual tasks for one-time setup items (domain, DNS, API keys)
```

**Step 4: Run backend typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors.

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add generate_runbook action for operate engine"
```

---

## Phase 7: D1 Migration

**What:** Add schema columns needed for variant groups and file contents tracking.

---

### Task 7.1: Create migration for preview schema updates

**Files:**
- Create: `backend/migrations/014_preview_enhancements.sql`

**Step 1: Write the migration**

```sql
-- Add variant_group for growth engine variant tracking
ALTER TABLE previews ADD COLUMN variant_group TEXT;

-- Add file_contents for quick retrieval (JSON map of path → content)
ALTER TABLE previews ADD COLUMN file_contents TEXT;

-- Index for efficient variant group queries
CREATE INDEX IF NOT EXISTS idx_previews_variant_group ON previews(variant_group);
```

**Step 2: Run migration on staging**

Run: `cd backend && npx wrangler d1 execute agentbox-core-staging --file migrations/014_preview_enhancements.sql --env staging`
Expected: Success (ALTER TABLE may warn if columns already exist).

**Step 3: Commit**

```bash
git add backend/migrations/014_preview_enhancements.sql
git commit -m "feat: add variant_group and file_contents columns to previews table"
```

---

## Phase 8: Polish & Deploy

**What:** Deploy all changes, verify end-to-end, handle edge cases.

**Skill:** `.claude/skills/deploy-agentbox/SKILL.md`

---

### Task 8.1: Run full backend typecheck and fix any issues

**Files:**
- All modified backend files

**Step 1: Run typecheck**

Run: `cd backend && npx tsc --noEmit`
Expected: No errors. If there are errors, fix them.

**Step 2: Commit fixes if any**

---

### Task 8.2: Run full frontend build and fix any issues

**Files:**
- All modified frontend files

**Step 1: Run build**

Run: `cd frontend && npm run build`
Expected: Build succeeds.

**Step 2: Commit fixes if any**

---

### Task 8.3: Deploy backend to Cloudflare Workers

**Step 1: Deploy**

Run: `cd backend && npx wrangler deploy --env production`
Expected: Deployment succeeds.

**Step 2: Verify health**

Run: `curl https://api.box.j--a.net/api/health` (or whatever the API domain is)
Expected: 200 OK.

---

### Task 8.4: Run production D1 migration

**Step 1: Run migration**

Run: `cd backend && npx wrangler d1 execute agentbox-core --env production --file migrations/014_preview_enhancements.sql`
Expected: Success.

---

### Task 8.5: Deploy preview-worker

**Step 1: Install deps**

Run: `cd preview-worker && npm install`

**Step 2: Deploy**

Run: `cd preview-worker && npx wrangler deploy --env production`
Expected: Deployment succeeds.

**Step 3: Verify**

The preview-worker needs a route/domain configured. This may require Spencer to set up a custom domain or route in Cloudflare dashboard.

---

### Task 8.6: Deploy frontend to Cloudflare Pages

**Step 1: Build**

Run: `cd frontend && npm run build`

**Step 2: Deploy**

Run: `cd frontend && npx wrangler pages deploy .vercel/output/static --project-name agentbox-app`
Expected: Deployment succeeds.

**Step 3: Verify**

Visit https://box.j--a.net (or the configured domain). Frontend should load.

---

### Task 8.7: End-to-end verification

**Step 1: Test Build engine**

1. Open the app, type "Build a simple todo app"
2. Watch SSE streaming progress in chat
3. Verify preview loads in iframe when complete
4. Type "Make the header dark blue" — verify iterative update

**Step 2: Test Growth engine**

1. Create a "Grow" goal: "Create landing page variants for a SaaS product"
2. Verify 3 variant cards appear in chat
3. Click each variant — verify different pages load in preview

**Step 3: Test Operate engine**

1. Create an "Operate" goal: "Create a runbook for my todo app"
2. Verify runbook appears as markdown in chat
3. Verify it references the actual app (if previously built)

---

## Summary of All Files Changed

### New Files (5)
- `preview-worker/package.json`
- `preview-worker/tsconfig.json`
- `preview-worker/wrangler.toml`
- `preview-worker/src/index.ts`
- `backend/migrations/014_preview_enhancements.sql`

### Modified Backend Files (2)
- `backend/src/orchestrator/TaskOrchestrator.ts` — add 5 new actions (build_backend, validate_parity, generate_variants, generate_runbook, handleIterativeUpdate), enhance build_frontend, update planning prompts, add /iterate route
- `backend/src/index.ts` — add file list/content endpoints, wire comments to iterative update

### Modified Frontend Files (4)
- `frontend/src/types.ts` — add VariantInfo, 'variants' message type
- `frontend/src/lib/api.ts` — add preview_updated + variants_ready SSE handlers
- `frontend/src/hooks/useStreamToChat.ts` — add onPreviewUpdated + onVariantsReady handlers
- `frontend/src/components/builder/ChatMessage.tsx` — add variants rendering

### Total: ~600 lines of new code across 11 files
