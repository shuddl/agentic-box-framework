# Three-Feature Sprint Design

**Date:** 2026-03-07
**Status:** Approved, implementing

## Features

### 1. Billing Upgrade → Stripe Checkout
**Problem:** `/billing` page `handleUpgrade()` sends `mailto:support@box.j--a.net` instead of calling the fully-implemented `POST /api/billing/checkout` endpoint.

**Fix:** Replace mailto with API call → redirect to Stripe checkout URL on success.

**Files:** `frontend/src/app/billing/page.tsx`, `frontend/src/lib/api.ts`

### 2. Mode Labels + Post-Build UX
**Problem:** "Get Users" and "Run It" mode labels are confusing (P0 per journey audit GAP-001). Iteration updates don't show which files changed.

**Fix:**
- Rename: "Get Users" → "Growth Lab", "Run It" → "Operate"
- Add subtitle text explaining each mode
- Render changed-file list from `preview_updated` SSE event in chat

**Files:** `frontend/src/components/builder/ChatInput.tsx`, `frontend/src/components/builder/ChatMessage.tsx`

### 3. Presentation Pipeline (SlideSpec)
**Problem:** Presentation `buildType` force-overridden to `'general'`. The specialist agent pipeline (outline → research → slide-composer → design-linter → pptx-export) exists but is never called. Slide accumulation bug means only 1 slide renders.

**Approach:** Wire up the full SlideSpec pipeline instead of monolithic HTML generation.

**Backend changes:**
- Allow `'presentation'` through the buildType gate
- Rewrite presentation build branch to call specialist agents in sequence
- Add `POST /api/tasks/:id/export-pptx` endpoint
- Add `POST /api/tasks/:id/deck-action` endpoint for per-slide agent actions

**Frontend changes:**
- Fix slide accumulation bug in store's `updateDeckSlide` (use append instead of map-only)
- Wire `AgentPanel` actions to `deck-action` endpoint
- Add PPTX download button to `DeckWorkspace`
- Add `deck_lint_complete` SSE handler

**Files:** `backend/src/orchestrator/TaskOrchestrator.ts`, `backend/src/index.ts`, `frontend/src/hooks/useStreamToChat.ts`, `frontend/src/store.ts`, `frontend/src/components/builder/workspaces/DeckWorkspace.tsx`, `frontend/src/lib/api.ts`

## Assumptions
- Stripe checkout environment variables are already configured (dev-mode stub if not)
- The `pitch_decks` D1 table already exists from prior migrations
- Preview iframe can render the generated HTML deck without changes to preview-worker
- PPTX export uses existing `pptxgenjs` dependency

## Architecture Decision
Chose SlideSpec agent pipeline over monolithic HTML generation because:
- Per-slide editing (AgentPanel actions) requires discrete slide objects
- Lint/quality checks operate on individual slides
- PPTX export needs structured SlideSpec data
- DeckWorkspace UI already built for SlideSpec rendering
