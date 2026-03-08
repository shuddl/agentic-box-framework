# Obsidian Codex Presentations — Design & Implementation Plan

> **Approach:** Fix Pipeline + Obsidian Codex Slide Engine
> **Quality bar:** Awwwards-level — beyond Gamma.app and Beautiful.ai
> **Primary deliverable:** HTML presentation (shareable link on R2)
> **Secondary deliverable:** PPTX export (existing, kept as convenience)

---

## Current State (Critical Findings)

1. **The agentic pipeline is DISABLED** — `TaskOrchestrator.ts:3156` wraps the old pitch-deck flow in `if (false)`. The current presentation path just asks Claude to generate full HTML/CSS/JS in one shot with no slide-by-slide intelligence.
2. **The agentic pipeline CODE exists** — outline-agent, research-agent, slide-composer, design-linter are all implemented in `backend/src/presentations/` and work correctly.
3. **DeckWorkspace frontend exists** — 3-panel layout with SlidePanel, SlideCanvas, AgentPanel. Keyboard navigation works. But it never receives data because the pipeline is disabled.
4. **Event handlers are orphaned** — `useStreamToChat.ts` has handlers for `deck_slide_draft`, `deck_design_lint` etc. that are never triggered.
5. **The accumulation handler has a bug** — even if events were sent, only slide 0 would render (array not extended for subsequent slides).
6. **Image generation exists** — Gemini API at `POST /api/image/generate` with design philosophy injection.
7. **Brand kit upload exists** — `POST /api/tasks/{id}/brand-kit` stores logo in R2.

## Architecture

```
User describes pitch deck
        ↓
┌─────────────────────────────────┐
│  1. AGENTIC PIPELINE            │  RE-ENABLE the disabled pipeline
│  outline → research → compose   │  Claude generates CONTENT (SlideSpec[])
│  → lint → auto-fix              │  Broadcasts slide-by-slide to frontend
└──────────────┬──────────────────┘
               ↓ SlideSpec[] (with layoutVariant + imageIntent)
┌─────────────────────────────────┐
│  2. OBSIDIAN CODEX RENDERER     │  NEW — deterministic HTML/CSS templates
│  (backend, pure functions)      │  12 slide types × 3 layout variants
│  SlideSpec + BrandKit → HTML    │  Codex design tokens hardcoded
└──────────────┬──────────────────┘
               ↓ HTML string per slide
┌─────────────────────────────────┐
│  3. IMAGE INTEGRATION           │  NEW — Gemini generates visuals for
│  (wired into pipeline)          │  slides with imageIntent (min 1/deck)
│  + Veo video endpoint           │  Images stored in R2, URLs in HTML
└──────────────┬──────────────────┘
               ↓
┌─────────────────────────────────┐
│  4. DELIVERABLE ASSEMBLY        │  Single index.html with embedded CSS
│  Brand kit logo in every slide  │  + JS navigator (arrows, swipe, dots)
│  Deployed to R2 as preview link │  PPTX secondary export (existing)
└─────────────────────────────────┘
```

## Obsidian Codex Design Tokens

```css
/* Colors */
--void: #0A0A0A;           /* Background */
--obsidian-smoke: #1F1F1F; /* Surfaces */
--ghost: #F5F5F5;          /* Primary text */
--signal-lime: #A3E635;    /* Accents */
--warm-pulse: #FF9500;     /* Urgency/highlights */

/* Typography */
--font-headline: 'Monument Grotesk Variable', system-ui;
--font-mono: 'Suisse Intl Mono', ui-monospace, monospace;

/* Rules */
border-radius: 0;          /* ALWAYS — zero rounded corners */
box-shadow: none;           /* No shadows anywhere */
spacing: 8px grid;          /* Sacred 8-point spacing */
/* No blue. No white backgrounds. No generic illustrations. No SaaS tropes. */
```

## Template System

12 slide types × 3 layout variants. Each is a pure function:

```typescript
type TemplateRenderer = (
  slide: SlideSpec,
  brandKit: BrandKit | null,
  deckMeta: { companyName: string; totalSlides: number }
) => string; // returns HTML for one slide
```

| Slide Type | Variants | Auto-Image? |
|------------|----------|-------------|
| `title` | `hero-centered`, `hero-split`, `hero-stat` | Optional bg |
| `problem` | `statement`, `two-column`, `full-bleed-image` | Yes |
| `solution` | `demo-screenshot`, `feature-grid`, `narrative` | Yes |
| `why_now` | `timeline`, `stat-highlight`, `narrative` | Optional |
| `market` | `tam-sam-som`, `two-column`, `stat-highlight` | Infographic |
| `traction` | `metrics-grid`, `chart`, `timeline` | Infographic |
| `team` | `headshots-grid`, `bio-cards`, `narrative` | Headshots |
| `ask` | `hero-centered`, `breakdown`, `timeline` | No |
| `competition` | `matrix`, `two-column`, `positioning` | Infographic |
| `financials` | `chart`, `metrics-grid`, `breakdown` | Infographic |
| `product` | `demo-screenshot`, `feature-grid`, `full-bleed-image` | Yes |
| `business_model` | `breakdown`, `two-column`, `narrative` | Optional |

## SlideSpec Extension

Add to existing `SlideSpec` interface:

```typescript
layoutVariant: string;  // e.g., 'hero-centered', 'metrics-grid'
imageIntent?: string;   // e.g., 'TAM/SAM/SOM concentric circles'
imageUrl?: string;      // R2 URL after image generation
```

Claude picks `layoutVariant` and `imageIntent` during slide composition. The renderer uses `layoutVariant` to select the template. The image pipeline fills `imageUrl`.

## Image Pipeline

1. After slide composition, loop through slides with `imageIntent`
2. Call Gemini for each (reuse existing `handleImageGenerate` pattern)
3. Inject Obsidian Codex style instructions into every image prompt
4. Store in R2: `presentations/{taskId}/img-{slideIndex}.png`
5. Update `imageUrl` on SlideSpec before rendering
6. Minimum 1 image per deck — if no slides have `imageIntent`, auto-add to the `problem` or `product` slide

## Video Generation (Veo)

- **Endpoint:** `POST /api/tasks/{taskId}/generate-video`
- **Input:** `{ prompt, aspectRatio: '9:16' | '16:9' | '1:1', duration: 5 | 10 }`
- **Backend:** Call Google Veo API (similar pattern to Gemini image)
- **Storage:** R2 at `deliverables/{taskId}/video-v{version}.mp4`
- **Frontend:** Button in agent panel — user-triggered, not auto
- **Rate limit:** 1 req per 10 seconds per user

## Deliverable Assembly

The assembled deck is a **single `index.html`**:
- All CSS embedded in `<style>` (no external deps)
- Font imports via Google Fonts CDN (Monument Grotesk fallback to system-ui 900)
- Lightweight JS: arrow key nav, swipe on mobile, progress dots, N for speaker notes
- Brand kit logo in bottom-left of every slide (if uploaded)
- Deployed to R2 as shareable preview link (same flow as app previews)

## Frontend Changes

### DeckWorkspace Upgrades
- Wire agent panel actions: "Regenerate slide", "Add image", "Export PPTX", "Generate video"
- Add download/export button to toolbar
- Wire "+ Add slide" button
- Fix SlideCanvas to render `imageUrl` in visual slot (currently shows placeholder)

### Store Changes
- Extend `DeckSlideSpec` with `layoutVariant`, `imageIntent`, `imageUrl`
- Fix `onDeckSlideDraft` handler to accumulate slides (not replace)
- Import types from shared contract (remove duplicate)

### New: Video Section
- Small video player/preview in deliverables area
- "Generate Marketing Video" button

---

## Implementation Tasks (7 parallel-safe domains)

### Domain A: Re-enable Pipeline + Fix Accumulation Bug
**Files:** `TaskOrchestrator.ts`, `useStreamToChat.ts`
- Remove `if (false)` wrapper around pitch deck flow
- Update pipeline to use new `presentations/` imports (not old `pitch-deck/`)
- Fix slide accumulation bug in `onDeckSlideDraft` handler
- Extend `SlideSpec` with `layoutVariant`, `imageIntent`, `imageUrl`
- Update slide-composer prompt to include `layoutVariant` and `imageIntent` in output

### Domain B: Obsidian Codex Template Renderer
**Files:** `backend/src/presentations/templates/` (new directory)
- Create `codex-tokens.ts` — design token constants
- Create `slide-renderer.ts` — main renderer that dispatches to template by type+variant
- Create template functions for all 12 slide types (start with 1 variant each, expand to 3)
- Create `deck-assembler.ts` — assembles all slides into single HTML with navigator JS
- Create `navigator.ts` — the embedded JS for keyboard/swipe/progress navigation

### Domain C: Image Integration into Pipeline
**Files:** `TaskOrchestrator.ts`, `presentations/image-pipeline.ts` (new)
- Create `generateSlideImages()` — loops slides with `imageIntent`, calls Gemini
- Inject Obsidian Codex style instructions into each image prompt
- Store images in R2, update `imageUrl` on SlideSpec
- Enforce minimum 1 image per deck
- Wire into pipeline between composition and rendering

### Domain D: Video Generation Endpoint (Veo)
**Files:** `backend/src/index.ts`, `frontend/src/lib/api.ts`
- Add `POST /api/tasks/{taskId}/generate-video` endpoint
- Implement Veo API call (same pattern as Gemini image)
- Store video in R2
- Add frontend API client function
- Add "Generate Video" button to agent panel

### Domain E: Frontend — DeckWorkspace Upgrades
**Files:** `DeckWorkspace.tsx`, `SlideCanvas.tsx`, `AgentPanel` area, `store.ts`
- Wire agent panel buttons to API calls
- Add export/download button to toolbar
- Wire "+ Add slide" button
- Update SlideCanvas to render `imageUrl` instead of placeholder
- Add video player/preview section
- Fix type imports (remove duplicates, import from shared)

### Domain F: Type Unification
**Files:** `shared/presentation-types.ts` (new), `store.ts`, `DeckWorkspace.tsx`, `types.ts`
- Create shared contract file
- Frontend imports from shared (removes 2 duplicate definitions)
- Backend `types.ts` re-exports from shared
- Add `layoutVariant`, `imageIntent`, `imageUrl` to shared type

### Domain G: PPTX Export Polish
**Files:** `backend/src/presentations/pptx-export.ts`
- Apply Obsidian Codex colors to PPTX output (Void background, Ghost text, Lime accents)
- Ensure logo from brand kit renders in PPTX slides
- Keep as secondary export — no major changes needed

---

## Assumptions

1. **Monument Grotesk Variable** is loaded via Google Fonts CDN — if not available, system-ui at 900 weight is the fallback. We do NOT self-host fonts.
2. **Veo API** follows the same REST pattern as Gemini — if the API shape differs, we adapt the endpoint.
3. **Image generation is best-effort** — if Gemini fails for a slide, we render without an image and log a warning (same pattern as brand kit logo failure).
4. **The old `if (false)` pipeline code** is structurally sound — we re-enable it with updated imports, not rewrite it.
5. **36 template variants** are the target but we ship with 12 (1 per slide type) first, then expand.

## Success Criteria

- User describes a pitch deck → gets a 10-12 slide HTML presentation with Obsidian Codex aesthetics
- At least 1 AI-generated image per deck
- Brand kit logo appears on every slide
- Shareable link works (R2 deployment)
- PPTX export available as secondary
- Video generation available on demand
- DeckWorkspace shows live slide-by-slide build progress
- Agent panel actions work (regenerate, add image, export)
