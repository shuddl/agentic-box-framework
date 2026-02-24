---
name: operate-engine
description: Implement Operate Engine — runbook generation, health check checklists, performance audits, maintenance schedules. Claude generates operational documentation and optimization suggestions. Auto-activates for "operate engine", "runbook", "monitoring", "maintenance", "health check".
---

# Operate Engine — Runbooks & Operational Intelligence

## Purpose

When users select "Operate" as goal type, Claude generates operational documentation: runbooks, health check checklists, performance audits, maintenance schedules, and optimization suggestions.

## Context

- Goal type "operate" already exists in the type system
- Human task creation works (`human_task` action)
- Content generation and analysis actions work
- No automated monitoring infrastructure — v1 is documentation-focused

## Implementation Steps

### 1. New Action: `generate_runbook`

Add to TaskOrchestrator's `executeStep()`:

```typescript
case 'generate_runbook': {
  // Get app context — either from existing preview or from description
  let appContext = step.description;

  // If there's an active preview, read its files for context
  const previewId = this.state.currentPreviewId;
  if (previewId) {
    const manifestObj = await this.env.BUCKET.get(
      `previews/${this.state.task.userId}/${previewId}/_manifest.json`
    );
    if (manifestObj) {
      const manifest = JSON.parse(await manifestObj.text());
      appContext += '\n\nApp files:\n' + Object.keys(manifest).join('\n');
      // Include key files for analysis
      for (const [path, content] of Object.entries(manifest)) {
        if (path.endsWith('.js') || path.endsWith('.html')) {
          appContext += `\n\n--- ${path} (first 500 chars) ---\n${(content as string).slice(0, 500)}`;
        }
      }
    }
  }

  const response = await this.claude(
    `Generate a comprehensive operational runbook for this application.

Context: ${appContext}
Goal: ${this.state.task.instruction}

Return a markdown document with these sections:

# Operational Runbook: [App Name]

## Overview
Brief description of the application and its purpose.

## Architecture
- Hosting: Cloudflare Workers + R2
- Database: D1 (if applicable)
- CDN: Cloudflare edge network

## Health Checks
Checklist of things to verify the app is working.

## Common Issues & Troubleshooting
Top 5 issues with step-by-step resolution.

## Performance Optimization
Specific suggestions for this app.

## Maintenance Schedule
Weekly, monthly, quarterly tasks.

## Incident Response
Steps to take when something breaks.

## Scaling Guide
When and how to scale this application.

Make it specific to THIS application, not generic. Reference actual endpoints, files, and features from the app context.`,
    6000
  );

  // Store as artifact
  const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
  const r2Key = `workspaces/${this.state.task.userId}/${this.taskId}/${artifactId}/runbook.md`;

  await this.env.BUCKET.put(r2Key, response);

  return {
    success: true,
    message: 'Generated operational runbook',
    outputData: { content: response },
    artifacts: [{
      id: artifactId,
      filename: 'runbook.md',
      mimeType: 'text/markdown',
      size: new TextEncoder().encode(response).length,
      r2Key,
    }],
  };
}
```

### 2. Operate-Specific Planning Prompt

When goal type is "operate", add to planning context:

```
This is an OPERATE goal. The user wants to manage and maintain their application.

Plan steps should include:
1. analyze — Audit the application for potential issues and current state
2. deep_research — Research best practices for operating this type of application
3. generate_runbook — Create a comprehensive operational runbook
4. content_generation — Generate health check script/checklist
5. analyze — Identify performance optimizations specific to this app
6. content_generation — Create maintenance schedule and incident response plan
7. human_task — Create manual tasks for one-time setup (domain, DNS, API keys)

Focus on ACTIONABLE documentation. Every suggestion should have clear steps.
```

### 3. Performance Audit Action Enhancement

Enhance the existing `analyze` action when used in operate context:

Add to the analyze prompt when goal_type is 'operate':
```
Additionally, analyze for:
- Unused CSS/JS that can be removed
- Image optimization opportunities
- Caching strategy improvements
- API call optimization
- Bundle size reduction
- Accessibility issues (WCAG 2.1 Level A)
- Security headers missing
Provide specific, implementable suggestions with code snippets.
```

### 4. Frontend: Runbook Display

Runbooks are markdown artifacts. Display them in a rich format in chat:

```typescript
// When an artifact message contains a .md file, render it as formatted markdown
// Use the existing 'version' message type with enhanced rendering
if (msg.type === 'version' && msg.versionLabel?.endsWith('.md')) {
  // Render markdown content inline in chat
  // Or provide a "View Runbook" button that opens it in the preview pane
}
```

### 5. Operational Status Dashboard (Chat-Based)

When user opens an "operate" project, the chat shows a status summary:

```typescript
// Initial message when operate project is opened
addMessage(projectId, {
  id: makeId(),
  projectId,
  type: 'assistant',
  content: `## App Status

**Preview:** [Live](${previewUrl}) — Last updated ${timeAgo}
**Files:** ${fileCount} files, ${totalSize}
**Last Build:** ${lastBuildTime}

What would you like to do?
- "Run a health check" — Audit current state
- "Optimize performance" — Find improvements
- "Generate a runbook" — Create operational docs
- "What needs attention?" — Get maintenance suggestions`,
  timestamp: new Date().toISOString(),
});
```

## Testing

1. Create goal with type "operate": "Operate and maintain my restaurant booking app"
2. If the app was previously built (has preview), verify runbook references actual app files
3. Verify runbook is generated as markdown artifact
4. Verify human tasks created for manual setup items
5. Verify health check checklist is actionable
6. Verify performance suggestions are specific (not generic)

## Anti-Patterns

- Do NOT implement automated monitoring in v1 — generate documentation instead
- Do NOT ping external URLs — just analyze the code/files
- Do NOT require a previously built app — operate should work standalone too
- Do NOT generate generic operations advice — always be specific to the app context
