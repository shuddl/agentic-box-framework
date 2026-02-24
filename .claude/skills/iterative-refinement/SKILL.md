---
name: iterative-refinement
description: Implement chat-driven iterative refinement for built apps. User sends follow-up messages, Claude modifies specific files, preview updates in real-time. Wires goal comments to file-level updates. Auto-activates for "iterative", "refinement", "chat revisions", "update preview", "modify files".
---

# Iterative Refinement — Chat-Driven App Updates

## Purpose

Allow users to request changes to built apps via chat messages. Claude receives current files + instruction, modifies only what's needed, and the preview updates in real-time.

## Context

- Goal comments API exists: `POST /api/tasks/{taskId}/comments`
- Checkpoint/replan system exists in TaskOrchestrator (lines ~774-925)
- File contents stored in R2 at `previews/{userId}/{previewId}/_manifest.json`
- SSE streaming is fully functional
- Frontend ChatInput sends messages via `createGoalComment()` API

## Architecture

```
User types "Make the header blue"
    ↓
Frontend: POST /api/tasks/{id}/comments {content: "Make the header blue"}
    ↓
Backend: TaskOrchestrator receives comment notification
    ↓
Backend: Read _manifest.json from R2 (all current file contents)
    ↓
Backend: Call Claude with current files + user instruction
    ↓
Claude returns: {changedFiles: [{path: "styles.css", content: "updated..."}]}
    ↓
Backend: Upload only changed files to R2 (overwrite)
    ↓
Backend: Update _manifest.json with new contents
    ↓
Backend: Broadcast "preview_updated" SSE event
    ↓
Frontend: iframe refreshes with cache-busting param
    ↓
User sees updated app in ~15-30 seconds
```

## Implementation Steps

### 1. New Method: `handleIterativeUpdate(comment: string)`

Add to TaskOrchestrator:

```typescript
async handleIterativeUpdate(taskId: string, comment: string): Promise<void> {
  // 1. Get preview info from D1
  const preview = await this.getActivePreview(taskId);
  if (!preview) throw new Error('No active preview for this task');

  // 2. Read current file contents from R2
  const manifestObj = await this.env.BUCKET.get(
    `${preview.r2Prefix}/_manifest.json`
  );
  const manifest: Record<string, string> = manifestObj
    ? JSON.parse(await manifestObj.text())
    : {};

  // 3. Call Claude with files + instruction
  const response = await this.claude(
    `You are modifying an existing web application based on user feedback.

Current files:
${Object.entries(manifest).map(([path, content]) =>
  `--- ${path} ---\n${content}`
).join('\n\n')}

User request: "${comment}"

Return JSON with ONLY the files that need to change:
{
  "changedFiles": [
    {"path": "styles.css", "content": "/* updated content */"}
  ],
  "explanation": "Brief description of what changed"
}

Rules:
- Only include files that actually need to change
- Preserve all existing functionality
- Keep the same file structure
- Return the COMPLETE file content for changed files (not diffs)`,
    8000 // token budget for refinement
  );

  // 4. Parse response and upload changed files
  const result = JSON.parse(response);
  for (const file of result.changedFiles) {
    const safePath = file.path.replace(/\.\./g, '').replace(/^\//, '');
    await this.env.BUCKET.put(
      `${preview.r2Prefix}/${safePath}`,
      file.content,
      { httpMetadata: { contentType: getMimeType(safePath) } }
    );
    manifest[safePath] = file.content;
  }

  // 5. Update manifest
  await this.env.BUCKET.put(
    `${preview.r2Prefix}/_manifest.json`,
    JSON.stringify(manifest)
  );

  // 6. Broadcast update
  this.broadcast('preview_updated', {
    previewUrl: preview.previewUrl,
    changedFiles: result.changedFiles.map(f => f.path),
    explanation: result.explanation,
  });

  // 7. Add assistant message
  this.broadcast('output', {
    content: result.explanation || `Updated ${result.changedFiles.length} file(s).`,
  });
}
```

### 2. Wire Comments to Iterative Updates

In the comment handling route (`POST /api/tasks/{id}/comments`), after storing the comment:

```typescript
// If the task has an active preview AND status is 'completed',
// trigger iterative update instead of full replan
if (task.status === 'completed' && task.previewUrl) {
  const stub = env.TASK_ORCHESTRATOR.get(
    env.TASK_ORCHESTRATOR.idFromString(taskId)
  );
  await stub.fetch(new Request('http://internal/iterate', {
    method: 'POST',
    body: JSON.stringify({ comment: body.content }),
  }));
}
```

### 3. Add Internal Route to TaskOrchestrator

In the TaskOrchestrator's `fetch()` handler:

```typescript
if (url.pathname === '/iterate' && request.method === 'POST') {
  const { comment } = await request.json();
  await this.handleIterativeUpdate(this.taskId, comment);
  return new Response('ok');
}
```

### 4. Frontend: Handle preview_updated Event

In `useStreamToChat.ts`, add handler for the new event:

```typescript
onPreviewUpdated: (data) => {
  // Refresh iframe by updating URL with cache-buster
  const url = new URL(data.previewUrl);
  url.searchParams.set('_t', Date.now().toString());
  setPreviewUrl(url.toString());
  setPreviewLoading(true);

  // Show update message in chat
  addMessage(projectId, {
    id: makeId(),
    projectId,
    type: 'assistant',
    content: data.explanation || `Updated ${data.changedFiles?.length || 0} file(s).`,
    timestamp: new Date().toISOString(),
  });
},
```

### 5. Add preview_updated to SSE Event Parser

In `api.ts` `streamGoal()`, add case for `preview_updated` event type in the SSE parser.

## Edge Cases

### User sends multiple rapid updates
- Queue updates — only process one at a time
- Use a simple flag: `this.isIterating = true`
- Queue subsequent requests and process after current completes

### File manifest too large for Claude context
- If total file content > 80K characters, only include files likely relevant:
  - Always include: HTML files, the file that Claude is most likely to modify
  - Summarize others: "app.js (450 lines - handles routing and state)"
- Use a heuristic: if user says "header", include HTML + CSS; if "button click", include HTML + JS

### Preview no longer exists
- Check R2 before attempting update
- If files missing, fall back to full rebuild

## Testing

1. Build an app → get preview URL
2. Send comment: "Change the background to dark gray"
3. Verify only styles.css is regenerated (not all files)
4. Verify preview updates in iframe
5. Verify _manifest.json reflects changes
6. Send another comment: "Add a contact form"
7. Verify new file may be added (contact.html or form section in existing HTML)
8. Verify all previous changes preserved

## Anti-Patterns

- Do NOT trigger full replan for simple changes — use file-level updates
- Do NOT re-upload unchanged files — only upload what Claude changed
- Do NOT break the existing checkpoint/replan system — iterative update is an ADDITIONAL path
- Do NOT send file contents via SSE — only send the explanation and file names
