---
name: fe-be-parity
description: Implement frontend-backend parity enforcement in the build engine. Claude generates both frontend UI and backend API endpoints together. Validation step checks all API calls have matching endpoints. Auto-activates for "parity", "backend generation", "full stack", "build_backend", "API endpoints".
---

# FE/BE Parity — Full-Stack Generation

## Purpose

Ensure that when Claude builds an app, it generates both the frontend UI and the backend API endpoints that power it. A validation step confirms every frontend API call has a corresponding backend handler.

## Context

- `build_frontend` generates multi-file HTML/CSS/JS apps (see build-engine skill)
- No `build_backend` action exists yet — needs to be added to TaskOrchestrator
- Backend = Cloudflare Worker script with D1 for data persistence
- For v1, backend is stored alongside frontend in R2 but NOT auto-deployed
- Frontend apps use `fetch('/api/...')` which the preview Worker can proxy or the app can use localStorage as fallback

## v1 Strategy: Client-Side Fallback

For v1, we take a pragmatic approach:

1. Claude generates a backend Worker script (`api/worker.js`) alongside the frontend
2. The frontend includes a **fallback data layer** — if the API isn't available, it uses localStorage
3. This means the app works immediately in preview (using localStorage)
4. When we add backend deployment (v1.1), the localStorage fallback is replaced with real API calls

This avoids the complexity of deploying per-preview Workers while still enforcing the discipline of generating both sides.

## Implementation Steps

### 1. New Action: `build_backend`

Add to TaskOrchestrator's `executeStep()` switch:

```typescript
case 'build_backend': {
  const response = await this.claude(
    `Generate a Cloudflare Worker backend API for this application.

Application context: ${step.description}
Original goal: ${this.state.task.instruction}

Return JSON:
{
  "worker": "export default { async fetch(request, env) { ... } }",
  "schema": "CREATE TABLE IF NOT EXISTS ...; CREATE TABLE IF NOT EXISTS ...;",
  "endpoints": [
    {"method": "GET", "path": "/api/items", "description": "List all items"},
    {"method": "POST", "path": "/api/items", "description": "Create item"}
  ],
  "dataFallback": "// localStorage fallback for frontend\nconst api = { ... }"
}

Rules:
- Worker handles fetch requests with URL routing
- Use env.DB for D1 database queries (prepared statements)
- Include CORS headers (Access-Control-Allow-Origin: *)
- Return JSON responses with appropriate status codes
- Handle errors with try/catch and 500 responses
- Include the dataFallback code that the frontend can use when API is unavailable
- The fallback should mirror the API shape using localStorage`,
    8000
  );

  const result = JSON.parse(response);

  // Store backend files
  const previewId = this.state.currentPreviewId;
  const prefix = `previews/${this.state.task.userId}/${previewId}`;

  await this.env.BUCKET.put(
    `${prefix}/api/worker.js`,
    result.worker,
    { httpMetadata: { contentType: 'application/javascript' } }
  );

  await this.env.BUCKET.put(
    `${prefix}/api/schema.sql`,
    result.schema,
    { httpMetadata: { contentType: 'text/plain' } }
  );

  await this.env.BUCKET.put(
    `${prefix}/api/data-fallback.js`,
    result.dataFallback,
    { httpMetadata: { contentType: 'application/javascript' } }
  );

  // Store endpoint manifest for parity validation
  await this.env.BUCKET.put(
    `${prefix}/api/_endpoints.json`,
    JSON.stringify(result.endpoints)
  );

  return {
    success: true,
    message: `Generated backend with ${result.endpoints.length} API endpoints`,
    outputData: { endpoints: result.endpoints },
  };
}
```

### 2. New Action: `validate_parity`

```typescript
case 'validate_parity': {
  // Read frontend files
  const manifestObj = await this.env.BUCKET.get(
    `${prefix}/_manifest.json`
  );
  const manifest = manifestObj ? JSON.parse(await manifestObj.text()) : {};

  // Read backend endpoints
  const endpointsObj = await this.env.BUCKET.get(
    `${prefix}/api/_endpoints.json`
  );
  const endpoints = endpointsObj ? JSON.parse(await endpointsObj.text()) : [];

  // Ask Claude to validate
  const response = await this.claude(
    `Validate frontend-backend parity.

Frontend files:
${Object.entries(manifest)
  .filter(([p]) => p.endsWith('.js') || p.endsWith('.html'))
  .map(([path, content]) => `--- ${path} ---\n${content}`)
  .join('\n\n')}

Backend endpoints:
${JSON.stringify(endpoints, null, 2)}

Check:
1. Every fetch() or XMLHttpRequest in frontend code has a matching backend endpoint
2. Every backend endpoint is called by the frontend
3. Request/response shapes are compatible

Return JSON:
{
  "valid": true/false,
  "matched": [{"frontend": "fetch('/api/items')", "backend": "GET /api/items"}],
  "missingBackend": [{"call": "fetch('/api/users')", "file": "app.js"}],
  "unusedBackend": [{"endpoint": "DELETE /api/items/:id"}],
  "fixes": [{"file": "path", "content": "full corrected content"}]
}

If not valid, include fixes that add the missing endpoints or frontend calls.`,
    6000
  );

  const result = JSON.parse(response);

  if (!result.valid && result.fixes?.length > 0) {
    // Auto-fix parity issues
    for (const fix of result.fixes) {
      await this.env.BUCKET.put(
        `${prefix}/${fix.file}`,
        fix.content,
        { httpMetadata: { contentType: getMimeType(fix.file) } }
      );
      if (manifest[fix.file] !== undefined) {
        manifest[fix.file] = fix.content;
      }
    }
    await this.env.BUCKET.put(
      `${prefix}/_manifest.json`,
      JSON.stringify(manifest)
    );
  }

  return {
    success: true,
    message: result.valid
      ? `Parity valid: ${result.matched.length} matched endpoints`
      : `Fixed ${result.fixes?.length || 0} parity issues`,
    outputData: result,
  };
}
```

### 3. Update Planning Prompts

In the `plan()` method, add to the system prompt:

```
For "build" goals that involve data persistence or user interactions:
1. Include a "build_backend" step BEFORE "build_frontend"
2. Include a "validate_parity" step AFTER both build steps
3. The frontend should import the data-fallback.js module as a client-side API layer
4. The backend generates the real API + a matching localStorage fallback

Step order for full-stack apps:
1. Research/analyze
2. build_backend (API + schema + fallback)
3. build_frontend (UI that imports data-fallback.js)
4. validate_parity (check all calls match)
5. Deploy preview
```

### 4. Frontend Data Layer Pattern

The generated frontend should include this pattern:

```javascript
// data-fallback.js (generated by build_backend)
const API_BASE = '/api';

async function apiCall(method, path, body) {
  try {
    const res = await fetch(API_BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return res.json();
    throw new Error('API unavailable');
  } catch {
    // Fallback to localStorage
    return localStorageFallback(method, path, body);
  }
}

function localStorageFallback(method, path, body) {
  const key = `agentbox_${path.replace(/\//g, '_')}`;
  // ... localStorage CRUD operations
}

export const api = {
  getItems: () => apiCall('GET', '/items'),
  createItem: (data) => apiCall('POST', '/items', data),
  // ... etc
};
```

## Testing

1. Create goal: "Build a task management app with categories and due dates"
2. Verify plan includes: build_backend → build_frontend → validate_parity
3. Verify api/worker.js generated with correct endpoints
4. Verify api/data-fallback.js generated with localStorage fallback
5. Verify frontend imports and uses data-fallback.js
6. Verify validate_parity detects all matches
7. Preview loads and works (using localStorage fallback)
8. Data persists across page refreshes (localStorage)

## Anti-Patterns

- Do NOT deploy per-preview Workers in v1 — use localStorage fallback
- Do NOT require the user to configure D1 for each app — that's v1.1
- Do NOT skip parity validation — it catches real bugs in generated code
- Do NOT generate backend without frontend fallback — previews must work immediately
