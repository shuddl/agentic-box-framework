---
name: preview-worker
description: Build the Cloudflare Worker that serves generated app previews from R2. Creates preview-worker/ directory with wrangler.toml and Worker script. Handles MIME types, SPA fallback, caching, security headers. Auto-activates for "preview serving", "deploy preview", "preview worker".
---

# Preview Serving Worker

## Purpose

Create a thin Cloudflare Worker that serves generated app files from R2 at `preview.{domain}/{previewId}/*`.

## Context

- R2 bucket `agentbox-workspaces` already has files at `previews/{userId}/{previewId}/`
- Preview records exist in D1 `previews` table with `r2_prefix`, `preview_url`, `entry_file`, `file_manifest`
- The main backend Worker (`agentbox-engine`) already uploads files — this Worker only SERVES them
- Backend wrangler.toml is at `backend/wrangler.toml`

## Implementation Steps

### 1. Create `preview-worker/` directory at project root

```
preview-worker/
├── wrangler.toml
├── src/
│   └── index.ts
├── package.json
└── tsconfig.json
```

### 2. wrangler.toml

```toml
name = "agentbox-preview"
main = "src/index.ts"
compatibility_date = "2024-12-01"

[env.production]
r2_buckets = [
  { binding = "BUCKET", bucket_name = "agentbox-workspaces" }
]

[env.staging]
r2_buckets = [
  { binding = "BUCKET", bucket_name = "agentbox-workspaces-staging" }
]
```

Bind the SAME R2 bucket as the main backend — `agentbox-workspaces` (production) or `agentbox-workspaces-staging` (staging).

### 3. Worker Logic (~80 lines)

```typescript
// Route: preview.domain/{previewId}/*
// 1. Parse previewId from URL path
// 2. Look up R2 key: previews/*/{previewId}/{requestedPath}
// 3. If file exists in R2, return with correct Content-Type
// 4. If not, try index.html (SPA fallback)
// 5. If nothing, return 404
```

Key behaviors:
- **MIME types:** Map extensions → Content-Type (html, css, js, json, png, jpg, svg, ico, woff2)
- **SPA fallback:** If path has no extension and file not found, serve index.html
- **Caching:** `Cache-Control: public, max-age=3600` (files are version-immutable per previewId)
- **Security headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`
- **CORS:** Allow requests from the main app domain
- **No auth required:** Previews are public

### 4. R2 Key Resolution

The tricky part: the R2 path includes `{userId}` but the URL only has `{previewId}`. Two options:

**Option A (Recommended):** Store a mapping file at `previews/_index/{previewId}.json` containing the full R2 prefix. The backend uploads this when creating a preview.

**Option B:** Query D1 for the preview record. Requires D1 binding on this Worker.

Go with **Option A** to keep this Worker stateless and fast.

### 5. Testing

- Deploy to Cloudflare
- Create a test preview manually: upload `previews/test-user/test-id/index.html` to R2
- Upload mapping: `previews/_index/test-id.json` → `{"prefix": "previews/test-user/test-id"}`
- Hit `preview.domain/test-id/` → should return index.html
- Hit `preview.domain/test-id/styles.css` → should return CSS
- Hit `preview.domain/test-id/nonexistent` → should fallback to index.html (SPA) or 404

### 6. Backend Changes

In TaskOrchestrator, after uploading preview files to R2, also upload the index mapping:

```typescript
await env.BUCKET.put(
  `previews/_index/${previewId}.json`,
  JSON.stringify({ prefix: `previews/${userId}/${previewId}` })
);
```

This is a one-line addition to the existing `build_frontend` action.

## Anti-Patterns

- Do NOT add authentication to previews — they should be shareable
- Do NOT query D1 from this Worker — keep it R2-only for speed
- Do NOT serve the main app from this Worker — it only serves generated previews
- Do NOT add a build step — this is plain TypeScript that Wrangler bundles

## Verification

1. `wrangler deploy --env production` succeeds
2. Preview URL returns HTML with correct Content-Type
3. CSS/JS files load with correct MIME types
4. SPA routing works (deep links fallback to index.html)
5. 404 returns a clean error page
6. Response time < 50ms (R2 edge serving)
