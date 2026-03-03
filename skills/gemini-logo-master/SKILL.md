---
name: gemini-logo-master
description: Use when building or updating the logo/image generation feature. Implements a server-side Avant-Garde Logo Generator using the gemini-3-pro-image-preview endpoint with strict prompt-engineering middleware, backend REST fetch, and responsive frontend.
---

# Gemini Logo Master & Avant-Garde Designer

## Overview

Premium logo generator using `gemini-3-pro-image-preview` via server-side REST API. Never exposes API keys to the browser. Wraps every user prompt in Design Director Middleware to force high-end, abstract, vector-style logo generation.

## Non-Negotiable Constraints

- **Server-Side Only:** NEVER expose `GEMINI_API_KEY` to the browser.
- **Model:** Must strictly use `gemini-3-pro-image-preview`.
- **Modality:** Must request `generationConfig.responseModalities = ["TEXT", "IMAGE"]`.
- **Image Size:** Must use uppercase sizes like `"1K"`.
- **Prompt Augmentation:** NEVER pass the user's raw prompt directly to the model. Wrap in Design Director Middleware to force high-end, abstract, vector-style output.

## Architecture

### File A: API Wrapper (`lib/geminiImage.ts`)

Robust fetch wrapper for Gemini REST API.

```typescript
// Endpoint
POST https://generativelanguage.googleapis.com/v1beta/models/gemini-3-pro-image-preview:generateContent

// Headers
x-goog-api-key: <GEMINI_API_KEY>
Content-Type: application/json

// Body
{
  contents: [{ parts: [{ text: opts.prompt }] }],
  generationConfig: {
    responseModalities: ["TEXT", "IMAGE"],
    imageConfig: { aspectRatio: "1:1", imageSize: "1K" }
  }
}
```

Response parsing: iterate `candidates[0].content.parts`. Extract `inlineData.mimeType` and `inlineData.data` (base64). Return `{ mimeType, bytes: Buffer.from(b64, "base64"), text }`.

### File B: Design Director API Route

Middleware layer that augments prompts with design philosophies.

**Design Philosophies:**

| Philosophy | Rules |
|------------|-------|
| Bauhaus Minimalism | Primary colors, geometric primitives, no gradients |
| Swiss Typographic Style | Grid-based, asymmetrical, bold solid shapes |
| Brutalist / Anti-Design | Raw, high contrast, heavy monolithic shapes |
| Paul Rand Corporate Modernism | Visual puns, distillation, flat shapes |

**Prompt construction:**
1. Randomly select a philosophy
2. Combine user prompt + philosophy rules + execution rules
3. Execution rules: "Flat colors only, no 3D rendering, no drop shadows. Background solid pure white."
4. If `brandName` provided, append instructions to integrate text seamlessly

### File C: Frontend Component (`LogoGenerator.tsx`)

- **Inputs:** `prompt` (text description) and `brandName` (optional brand text)
- **Loading state:** Cycle through phrases every 2s ("Applying Bauhaus Minimalism...", "Calculating Golden Ratio...", "Distilling Visual Identity...", "Composing Geometric Harmony...")
- **Result:** Render base64 image via `data:` URL, display applied philosophy rationale below

## Execution Steps

1. Check project structure (App Router vs backend pattern)
2. Create/update API wrapper
3. Create/update API route with Design Philosophies
4. Create/update frontend component
5. Set `GEMINI_API_KEY` in environment

## Anti-Patterns

- Exposing API key in frontend code or query parameters
- Passing raw user prompts without design augmentation
- Using older Imagen SDK methods instead of REST fetch
- Hardcoding a single philosophy instead of random selection
- Skipping the brand name integration when provided
