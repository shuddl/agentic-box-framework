---
name: build-engine
description: Enhance TaskOrchestrator to generate multi-file web apps. Upgrades build_frontend to produce index.html + styles.css + app.js + pages. Updates Claude prompts for structured multi-file output. Auto-activates for "multi-file", "build engine", "app generation", "build_frontend".
---

# Build Engine — Multi-File App Generation

## Purpose

Upgrade the existing `build_frontend` action in TaskOrchestrator from single-file HTML to multi-file web applications (3-15 files per app).

## Context

- TaskOrchestrator is at `backend/src/durable-objects/TaskOrchestrator.ts`
- Current `build_frontend` action: lines ~2097-2186
- It already uploads to R2 and creates preview records
- Token budget is currently 8000 — increase to 12000
- Claude model: `claude-sonnet-4-20250514` (hardcoded at line ~119)

## Current build_frontend Flow

1. Claude receives prompt about what to build
2. Claude returns JSON: `{files: [{path: "index.html", content: "..."}]}`
3. Each file uploaded to R2: `previews/{userId}/{previewId}/{safePath}`
4. Preview record created in D1 with `r2_prefix`, `preview_url`, `file_manifest`
5. `preview_ready` event broadcast via SSE

## What to Change

### 1. Enhanced Claude Prompt

Replace the current prompt with a more detailed one that produces multiple files:

```
Generate a complete web application as multiple files. Return JSON:
{
  "files": [
    {"path": "index.html", "content": "<!DOCTYPE html>..."},
    {"path": "styles.css", "content": "/* Global styles */..."},
    {"path": "app.js", "content": "// Main application logic..."},
    {"path": "components/header.js", "content": "..."}
  ],
  "entryFile": "index.html",
  "framework": "vanilla"
}

RULES:
1. Generate AT LEAST 3 files: index.html, styles.css, app.js
2. For frameworks, use CDN imports:
   - React: unpkg.com/react@18/umd/react.production.min.js
   - Vue: unpkg.com/vue@3/dist/vue.global.prod.js
   - Alpine: cdn.jsdelivr.net/npm/alpinejs@3
3. CSS must be in a separate file, linked from HTML
4. JavaScript must be in separate files, loaded from HTML
5. index.html is the entry point — it loads everything
6. Use ES modules where possible (<script type="module">)
7. All paths are relative (./styles.css, ./app.js)
8. The app must work WITHOUT any build step or bundler
9. Make it visually polished — use a modern design system
10. Include responsive design and dark mode support
11. Generate clean, well-structured code
```

### 2. Increase Token Budget

In the `build_frontend` case of `executeStep()`:

```typescript
// Change from:
const budget = 8000;
// To:
const budget = 12000;
```

### 3. Upload Preview Index Mapping

After uploading all files to R2, also upload the index mapping for the preview-serving Worker:

```typescript
await env.BUCKET.put(
  `previews/_index/${previewId}.json`,
  JSON.stringify({ prefix: `previews/${userId}/${previewId}` })
);
```

### 4. Enhanced File Manifest

Update the preview record to store richer metadata:

```typescript
// Current:
file_manifest: JSON.stringify(uploadedFiles.map(f => f.path))

// Enhanced:
file_manifest: JSON.stringify(uploadedFiles.map(f => ({
  path: f.path,
  size: f.size,
  mimeType: f.mimeType,
})))
```

### 5. Store File Contents for Retrieval

For iterative refinement, store file contents in a retrievable format:

```typescript
// After uploading all files, store a contents manifest:
const contentsManifest: Record<string, string> = {};
for (const file of generatedFiles) {
  contentsManifest[file.path] = file.content;
}
await env.BUCKET.put(
  `previews/${userId}/${previewId}/_manifest.json`,
  JSON.stringify(contentsManifest)
);
```

This allows the iterative refinement system to read all current file contents in one R2 call.

### 6. Update Planning Prompts

In the `plan()` method, update the system prompt to prefer multi-file builds:

Add to the planning context:
```
When planning a "build" goal, ALWAYS include a build_frontend step that generates
a multi-file web application. The output should be a complete, self-contained app
with separate HTML, CSS, and JavaScript files. Do NOT generate single-file HTML apps.
```

## File Structure Examples

### Simple App (3 files)
```
index.html    — Shell with links to CSS/JS
styles.css    — All styling
app.js        — All logic
```

### Medium App (6-8 files)
```
index.html        — Shell
styles.css         — Global styles
app.js             — Entry point / router
components/
  header.js        — Header component
  footer.js        — Footer component
pages/
  home.js          — Home page
  about.js         — About page
data/
  config.json      — App configuration
```

### Complex App (10-15 files)
```
index.html
styles/
  global.css
  components.css
  utilities.css
js/
  app.js
  router.js
  api.js
  store.js
components/
  nav.js
  card.js
  modal.js
  form.js
pages/
  dashboard.js
  settings.js
```

## Testing

1. Create a goal: "Build a todo app with categories and due dates"
2. Verify Claude returns 3+ files
3. Verify all files upload to R2
4. Verify preview record has complete file manifest
5. Verify _manifest.json has all file contents
6. Verify _index/{previewId}.json mapping created
7. Verify preview URL loads the app correctly

## Anti-Patterns

- Do NOT use webpack, vite, or any bundler — apps must work as-is
- Do NOT install npm packages — use CDN imports only
- Do NOT generate TypeScript — browsers can't run it directly
- Do NOT exceed 15 files — keep apps manageable for Claude's context
- Do NOT change the R2 path structure — keep `previews/{userId}/{previewId}/`
