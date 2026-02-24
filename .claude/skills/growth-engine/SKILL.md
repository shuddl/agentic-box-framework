---
name: growth-engine
description: Implement Growth Engine — variant generation, SEO optimization, email templates, social copy. Claude generates landing page variants as separate previews. Comparison view in chat. Auto-activates for "growth engine", "generate variants", "landing page", "SEO", "growth experiments".
---

# Growth Engine — Variant Generation & Marketing Assets

## Purpose

When users select "Grow" as goal type, Claude generates growth experiments: landing page variants, SEO meta tags, email templates, and social media copy. Each variant is a deployable preview.

## Context

- Goal type "grow" already exists in the type system
- `growth_experiment` action exists (lines ~1715-1734) but only generates text plans
- R2 storage and preview system already work
- Need: actual variant HTML generation + frontend comparison view

## Implementation Steps

### 1. New Action: `generate_variants`

Add to TaskOrchestrator's `executeStep()`:

```typescript
case 'generate_variants': {
  const variantCount = 3; // Default to 3 variants
  const variantGroupId = `vg_${crypto.randomUUID().slice(0, 12)}`;
  const variants = [];

  for (let i = 0; i < variantCount; i++) {
    const variantLabel = ['A', 'B', 'C', 'D'][i];
    const variantFocus = [
      'headline-focused: lead with a compelling value proposition',
      'social-proof-focused: lead with testimonials, stats, and trust signals',
      'urgency-focused: lead with scarcity, time-limited offers, or FOMO',
      'benefit-focused: lead with specific outcomes and benefits',
    ][i];

    const response = await this.claude(
      `Generate a landing page variant (Variant ${variantLabel}).

Goal: ${this.state.task.instruction}
Focus: ${variantFocus}

Return JSON:
{
  "files": [
    {"path": "index.html", "content": "<!DOCTYPE html>..."},
    {"path": "styles.css", "content": "..."}
  ],
  "headline": "The main headline used",
  "approach": "Brief description of the variant's strategy"
}

Rules:
- Complete, self-contained landing page
- Modern, polished design with strong visual hierarchy
- Mobile responsive
- Include clear CTA button
- Use the ${variantFocus} approach
- No JavaScript frameworks — pure HTML/CSS with minimal vanilla JS
- Include meta tags for SEO`,
      8000
    );

    const result = JSON.parse(response);
    const previewId = `preview_${crypto.randomUUID().slice(0, 12)}`;
    const prefix = `previews/${this.state.task.userId}/${previewId}`;

    // Upload variant files to R2
    for (const file of result.files) {
      const safePath = file.path.replace(/\.\./g, '').replace(/^\//, '');
      await this.env.BUCKET.put(
        `${prefix}/${safePath}`,
        file.content,
        { httpMetadata: { contentType: getMimeType(safePath) } }
      );
    }

    // Upload index mapping for preview worker
    await this.env.BUCKET.put(
      `previews/_index/${previewId}.json`,
      JSON.stringify({ prefix })
    );

    // Create preview record
    const previewUrl = `/preview/${previewId}/`;
    // Insert into previews table...

    variants.push({
      id: previewId,
      label: `Variant ${variantLabel}`,
      headline: result.headline,
      approach: result.approach,
      previewUrl,
    });
  }

  // Broadcast variants_ready event
  this.broadcast('variants_ready', {
    variantGroupId,
    variants,
  });

  return {
    success: true,
    message: `Generated ${variants.length} landing page variants`,
    outputData: { variantGroupId, variants },
  };
}
```

### 2. Growth-Specific Planning Prompt

When goal type is "grow", add to planning context:

```
This is a GROWTH goal. The user wants to grow their product/business.

Plan steps should include:
1. analyze — Analyze the current product/landing page (if URL provided)
2. deep_research — Research competitor growth strategies and best practices
3. generate_variants — Create 3 landing page variants with different strategies
4. content_generation — Generate SEO meta tags, email templates, social copy
5. content_generation — Create a growth experiment plan with metrics

Focus on ACTIONABLE outputs that the user can immediately use.
```

### 3. Frontend: Variants Chat Message

Add new message type `variants` to the chat:

```typescript
// In types.ts
export interface VariantInfo {
  id: string;
  label: string;
  headline: string;
  approach: string;
  previewUrl: string;
}

// Add to ChatMessage:
variants?: VariantInfo[];
```

```typescript
// In ChatMessage.tsx, add variant rendering:
if (msg.type === 'variants' && msg.variants) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {msg.variants.map((v) => (
        <button
          key={v.id}
          onClick={() => setPreviewUrl(v.previewUrl)}
          className="rounded-lg border border-[var(--border)] p-3 text-left
                     hover:border-[var(--accent)] transition-colors"
        >
          <div className="text-xs font-medium text-[var(--accent)]">{v.label}</div>
          <div className="mt-1 text-sm font-medium text-[var(--text-primary)]">
            {v.headline}
          </div>
          <div className="mt-1 text-xs text-[var(--text-secondary)]">
            {v.approach}
          </div>
        </button>
      ))}
    </div>
  );
}
```

### 4. Handle variants_ready SSE Event

In `useStreamToChat.ts`:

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

### 5. Growth Output Artifacts

| Output | Action | Format |
|--------|--------|--------|
| Landing page variants | generate_variants | HTML files in R2 |
| SEO meta tags | content_generation | JSON artifact |
| Email templates | content_generation | HTML artifact |
| Social media copy | content_generation | Markdown artifact |
| Growth plan | growth_experiment | Markdown artifact |

## SSE Event Additions

Add to the api.ts streamGoal parser:
- `variants_ready` → maps to `onVariantsReady` callback

## Testing

1. Create goal with type "grow": "Grow signups for my SaaS landing page"
2. Verify plan includes generate_variants step
3. Verify 3 variants generated with different strategies
4. Verify each variant has its own preview URL
5. Verify variants appear in chat as clickable cards
6. Clicking a variant loads it in the preview iframe
7. Verify SEO and email artifacts also generated

## Anti-Patterns

- Do NOT generate variants sequentially if they can be parallelized (but Claude calls are sequential due to rate limits — keep sequential for v1)
- Do NOT create a separate comparison page — use the chat + preview pane
- Do NOT track actual metrics in v1 — just generate the experiments
