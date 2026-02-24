# AgentBox Intake Engine — Executable Specification

> This document is the implementation contract for the AgentBox intake conversation engine.
> It replaces the current "freeform prompt → immediate planning" flow with a structured
> requirements extraction conversation that produces a Canonical PRD before any code is generated.

## Architecture Overview

The intake engine is a **state machine** that runs between task creation and planning.
It lives in `TaskOrchestrator` as a new phase called `intake` that executes before `planning`.

```
User submits prompt
       ↓
  ┌─────────────┐
  │   INTAKE     │  ← NEW: 2-5 turn conversation
  │  (classify → │     extracts structured requirements
  │   extract →  │     produces Canonical PRD
  │   confirm)   │
  └──────┬──────┘
         ↓
  ┌─────────────┐
  │  PLANNING    │  ← EXISTING: receives Canonical PRD
  │  (unchanged) │     instead of raw instruction
  └──────┬──────┘
         ↓
  ┌─────────────┐
  │  EXECUTION   │  ← EXISTING: phase-gated
  │  (unchanged) │     regardless of request type
  └─────────────┘
```

## Phase 1: Classification (Automatic, No User Input)

When a task is created, the intake engine classifies it before asking any questions.

### Classification Prompt

```
You are a product requirements analyst. Classify this user request.

REQUEST: "${instruction}"
GOAL TYPE: "${goalType}"

Determine:
1. app_type: What category? One of: landing_page, web_app, dashboard, portfolio, ecommerce, blog, tool, saas, game, other
2. complexity: simple (1-3 pages, no auth, no data), medium (3-8 pages, basic data, optional auth), complex (8+ pages, auth, database, API integrations)
3. has_data_layer: Does this need persistent data? true/false
4. has_auth: Does this need user accounts/login? true/false
5. has_payments: Does this involve money/subscriptions? true/false
6. has_external_apis: Does it need third-party integrations? true/false
7. ambiguity_score: 0-10 (0 = crystal clear, 10 = completely vague)
8. missing_requirements: Array of specific things the user hasn't specified that we MUST know

Respond ONLY with JSON:
{
  "app_type": "web_app",
  "complexity": "medium",
  "has_data_layer": true,
  "has_auth": false,
  "has_payments": false,
  "has_external_apis": false,
  "ambiguity_score": 6,
  "missing_requirements": [
    "No color scheme or brand direction specified",
    "Data model unclear — what entities exist?",
    "No target audience defined"
  ]
}
```

### Classification Rules

- If `ambiguity_score <= 2` AND `missing_requirements` is empty → skip to Phase 3 (confirm)
- If `ambiguity_score <= 5` → ask 2-3 targeted questions (Phase 2a: Quick Extract)
- If `ambiguity_score > 5` → ask 4-5 structured questions (Phase 2b: Deep Extract)
- Maximum questions across all rounds: **5** (never more)

## Phase 2: Requirement Extraction (Conversational)

The intake engine generates questions dynamically based on the classification.
Questions are sent to the user as a special `intake_question` message type via SSE.

### Question Generation Prompt

```
You are extracting requirements for a software build. Be conversational, not clinical.

ORIGINAL REQUEST: "${instruction}"
CLASSIFICATION: ${JSON.stringify(classification)}
PREVIOUS ANSWERS: ${JSON.stringify(previousAnswers)}

Generate ${questionCount} questions to fill the gaps in this request.

RULES:
1. Each question MUST resolve a specific item from missing_requirements
2. Every question MUST include 2-4 concrete options the user can pick from
3. Options should represent real design/architecture decisions, not "tell me more"
4. Include a "Surprise me" or "You decide" option on every question — users who don't care should never be blocked
5. Questions must be ordered by impact: the first question should resolve the biggest ambiguity
6. Never ask about technology choices (you decide the stack)
7. Never ask about deployment (it's always Cloudflare)
8. Frame questions around WHAT the user wants, not HOW to build it
9. If the request is visual (landing page, portfolio), ask about mood/style with concrete references
10. If the request involves data, ask about the core entities and their relationships

Respond ONLY with JSON:
{
  "questions": [
    {
      "id": "q1",
      "resolves": "No color scheme or brand direction specified",
      "question": "What visual direction do you want?",
      "options": [
        {"id": "a", "label": "Clean & minimal", "description": "White space, subtle shadows, muted colors — think Linear or Notion"},
        {"id": "b", "label": "Bold & vibrant", "description": "Strong colors, large typography, high contrast — think Stripe or Vercel"},
        {"id": "c", "label": "Dark & premium", "description": "Dark backgrounds, glowing accents, glass effects — think GitHub or Discord"},
        {"id": "d", "label": "You decide", "description": "Pick whatever fits the content best"}
      ]
    }
  ]
}
```

### Interaction Flow

1. Questions sent to frontend as `intake_question` SSE event
2. Frontend renders as interactive cards (not plain text)
3. User clicks options or types a freeform response
4. Responses sent back via `POST /api/tasks/:id/intake` endpoint
5. If all `missing_requirements` resolved → move to Phase 3
6. If new ambiguities surface (rare) → one more round of 1-2 questions (max)

### SSE Event Format

```json
{
  "type": "intake_question",
  "data": {
    "round": 1,
    "totalRounds": 2,
    "questions": [/* question objects */],
    "progress": "I understand you want a project management dashboard. A few quick questions to make sure I build exactly what you're imagining:"
  }
}
```

### Intake Response Endpoint

```
POST /api/tasks/:id/intake
Content-Type: application/json

{
  "answers": [
    {"questionId": "q1", "selectedOption": "c", "freeformNote": "similar to Linear's dark mode"},
    {"questionId": "q2", "selectedOption": "a"}
  ]
}
```

## Phase 3: Canonical PRD Generation & Confirmation

After extraction (or immediately for low-ambiguity requests), the intake engine
generates a structured Canonical PRD and shows it to the user for confirmation.

### PRD Generation Prompt

```
You are generating a Canonical PRD (Product Requirements Document) for an AI build system.
This PRD will be the SOLE input to the planning and execution engines. It must be unambiguous,
complete, and structured so that a code generation system can execute against it without
any additional context.

ORIGINAL REQUEST: "${instruction}"
CLASSIFICATION: ${JSON.stringify(classification)}
USER ANSWERS: ${JSON.stringify(allAnswers)}
GOAL TYPE: "${goalType}"

Generate a Canonical PRD with this EXACT structure:

{
  "version": "1.0",
  "product_name": "Short descriptive name",
  "one_liner": "One sentence describing what this is and who it's for",

  "pages": [
    {
      "name": "Home",
      "route": "/",
      "purpose": "What this page does in one sentence",
      "sections": [
        {
          "name": "Hero",
          "description": "What goes here and how it behaves",
          "components": ["heading", "subheading", "cta_button", "hero_image"],
          "interactions": ["cta scrolls to pricing section"]
        }
      ],
      "data_requirements": ["list of data this page needs"],
      "priority": "must_have"
    }
  ],

  "design_system": {
    "style": "clean_minimal | bold_vibrant | dark_premium | organic_warm | custom",
    "primary_color": "#hex or 'auto'",
    "font_direction": "modern_sans | classic_serif | monospace_tech | auto",
    "reference_sites": ["sites the user mentioned or that match the style"],
    "special_effects": ["glass_morphism", "gradient_backgrounds", "micro_animations"]
  },

  "data_model": {
    "entities": [
      {
        "name": "Project",
        "fields": [
          {"name": "title", "type": "string", "required": true},
          {"name": "status", "type": "enum", "values": ["active", "archived"], "default": "active"}
        ],
        "relationships": ["has_many: Task"]
      }
    ],
    "storage_strategy": "localStorage_with_fallback"
  },

  "auth": {
    "required": false,
    "method": "none | email_password | oauth_google | magic_link",
    "roles": []
  },

  "integrations": [],

  "phase_gates": [
    {
      "phase": 1,
      "name": "Structure & Layout",
      "description": "HTML skeleton with semantic structure, routing, and responsive grid",
      "deliverables": ["All pages with correct routes", "Responsive layout grid", "Navigation between pages"],
      "acceptance_criteria": [
        "All pages render at correct routes",
        "Navigation works between all pages",
        "Layout is responsive at 320px, 768px, 1024px, 1440px"
      ],
      "estimated_files": 3,
      "checkpoint": true
    },
    {
      "phase": 2,
      "name": "Design System & Styling",
      "description": "CSS custom properties, typography, color, spacing, component styling",
      "deliverables": ["Design tokens as CSS variables", "All components styled", "Dark/light mode if specified"],
      "acceptance_criteria": [
        "Design matches specified style direction",
        "Typography hierarchy is clear (h1 > h2 > h3 > body)",
        "Color contrast meets WCAG AA",
        "Hover/focus states on all interactive elements"
      ],
      "estimated_files": 5,
      "checkpoint": true
    },
    {
      "phase": 3,
      "name": "Interactivity & Logic",
      "description": "JavaScript behavior, form handling, state management, transitions",
      "deliverables": ["All interactive behaviors working", "Form validation", "State management"],
      "acceptance_criteria": [
        "All buttons/links trigger correct actions",
        "Forms validate inputs before submission",
        "Error states shown for invalid inputs",
        "Loading states during async operations"
      ],
      "estimated_files": 8,
      "checkpoint": true
    },
    {
      "phase": 4,
      "name": "Data Layer & Integration",
      "description": "localStorage fallback, API endpoints (if build_backend), data binding",
      "deliverables": ["Data persistence working", "CRUD operations functional", "API parity validated"],
      "acceptance_criteria": [
        "Data persists across page refreshes",
        "All CRUD operations work correctly",
        "Edge cases handled (empty states, max lengths, special characters)"
      ],
      "estimated_files": 10,
      "checkpoint": true,
      "skip_if": "!has_data_layer"
    },
    {
      "phase": 5,
      "name": "Polish & QA",
      "description": "Animations, micro-interactions, edge cases, performance, final review",
      "deliverables": ["Smooth transitions", "Loading skeletons", "Empty states", "Error boundaries"],
      "acceptance_criteria": [
        "No console errors",
        "Smooth page transitions",
        "Empty states are designed, not broken",
        "Favicon and meta tags present"
      ],
      "estimated_files": 12,
      "checkpoint": false
    }
  ],

  "out_of_scope": [
    "Items explicitly excluded from v1"
  ],

  "success_definition": "One sentence describing what 'done' looks like"
}

RULES:
1. Every page must have a clear route and purpose
2. Every section must list its components explicitly
3. The data_model must define ALL entities with ALL fields — no ambiguity
4. Phase gates are MANDATORY and must follow the 5-phase structure above
5. phase_gates[].acceptance_criteria are used by validate_parity and the iterate loop
6. Estimated file count should increase with each phase (cumulative)
7. If the user said "you decide" on any question, make a strong opinionated choice
8. out_of_scope should be explicit about what this build does NOT include
9. The PRD must be self-contained — a developer reading only this document should be able to build the product
```

### PRD Confirmation Flow

The generated PRD is shown to the user as a formatted summary (not raw JSON).

SSE event:
```json
{
  "type": "intake_prd_review",
  "data": {
    "prd": { /* full canonical PRD */ },
    "summary": "Here's what I'm going to build:\n\n**Project Management Dashboard** — A dark-themed dashboard for tracking projects and tasks.\n\n**5 pages:** Home, Projects, Tasks, Settings, Login\n**Style:** Dark & premium (think Linear)\n**Data:** Projects → Tasks → Comments (localStorage)\n**Auth:** None for v1\n\n**Build phases:**\n1. Structure & Layout\n2. Design System & Styling\n3. Interactivity & Logic\n4. Data Layer\n5. Polish & QA\n\nEach phase has a checkpoint where you can review and request changes before I continue.\n\nDoes this look right? You can approve, or tell me what to change."
  }
}
```

User can:
- **Approve** → `POST /api/tasks/:id/intake` with `{"action": "approve"}`
- **Request changes** → `POST /api/tasks/:id/intake` with `{"action": "revise", "feedback": "..."}`

On revision, the PRD is regenerated incorporating the feedback (max 2 revision rounds).

On approval, the Canonical PRD replaces `this.state.canonicalPrd` and the task moves to `planning` phase.

## Phase Gating During Execution

The planning prompt already receives `canonicalPrd`. The change is that the planner
now uses the `phase_gates` array to structure its plan.

### Modified Planning Behavior

Replace the current planning prompt's free-form step generation with:

```
PHASE GATING (MANDATORY):
The Canonical PRD includes a phase_gates array. Your plan MUST follow these phases IN ORDER.
Each phase becomes a group of 1-3 execution steps.
Phases with "checkpoint: true" MUST trigger a user review checkpoint after completion.
Phases with "skip_if" conditions should be evaluated and skipped if the condition is true.

PLANNING STRUCTURE:
- Phase 1 steps → checkpoint → user reviews structure
- Phase 2 steps → checkpoint → user reviews design
- Phase 3 steps → checkpoint → user reviews interactivity
- Phase 4 steps → checkpoint → user reviews data layer (if applicable)
- Phase 5 steps → no checkpoint → auto-complete

At each checkpoint, the user sees the live preview and can:
1. Approve → continue to next phase
2. Request changes → iterate on current phase (uses handleIterativeUpdate)
3. Go back → re-execute previous phase with modifications

CRITICAL: Never execute Phase N+1 until Phase N is approved.
This prevents the cascade problem where later phases build on flawed foundations.
```

### Checkpoint Enhancement

Current checkpoint behavior sends a generic "ready for review" message.
Enhanced behavior sends phase-specific review prompts:

```json
{
  "type": "phase_checkpoint",
  "data": {
    "phase": 2,
    "phase_name": "Design System & Styling",
    "acceptance_criteria": [
      "Design matches specified style direction",
      "Typography hierarchy is clear",
      "Color contrast meets WCAG AA",
      "Hover/focus states on all interactive elements"
    ],
    "preview_url": "https://preview.box.j--a.net/{previewId}/",
    "prompt": "Phase 2 is complete. Check the preview and let me know:\n- Does the visual style match what you wanted?\n- Any colors, fonts, or spacing to adjust?\n\nApprove to move to interactivity, or tell me what to change."
  }
}
```

## Frontend Changes Required

### New Components

1. **IntakeQuestionCard** — Renders a question with clickable option cards
   - Props: `question`, `onSelect(questionId, optionId, freeformNote?)`
   - Visual: Card-based layout, each option is a clickable card with label + description
   - Selected state: highlighted border, checkmark
   - Includes optional freeform text input below options

2. **IntakePrdReview** — Renders the PRD summary for approval
   - Props: `prd`, `summary`, `onApprove()`, `onRevise(feedback)`
   - Visual: Formatted summary with collapsible details
   - Two buttons: "Looks good, build it" (primary) and "Let me adjust" (secondary)

3. **PhaseCheckpoint** — Renders phase completion review
   - Props: `phase`, `acceptanceCriteria`, `previewUrl`, `onApprove()`, `onRequestChanges(feedback)`
   - Visual: Checklist of acceptance criteria with preview embed

### SSE Handler Updates

Add handlers in `useStreamToChat.ts`:

```typescript
intake_question: (data) => {
  // Add to chat as interactive message
  addMessage({ type: 'intake_question', data });
},
intake_prd_review: (data) => {
  // Add to chat as PRD review card
  addMessage({ type: 'intake_prd_review', data });
},
phase_checkpoint: (data) => {
  // Add to chat as phase review card
  addMessage({ type: 'phase_checkpoint', data });
}
```

### ChatMessage Rendering

Extend `ChatMessage.tsx` to render the three new message types with their
respective interactive components.

## Backend Changes Required

### New Endpoint

```
POST /api/tasks/:id/intake
```

Body variants:
```json
// Answer intake questions
{"answers": [{"questionId": "q1", "selectedOption": "a", "freeformNote": "optional"}]}

// Approve PRD
{"action": "approve"}

// Revise PRD
{"action": "revise", "feedback": "Change the color scheme to blue"}

// Phase checkpoint response
{"action": "phase_approve"}
{"action": "phase_revise", "feedback": "Make the header sticky"}
```

### TaskOrchestrator Changes

1. New `intake` phase added to phase sequence: `['intake', 'planning', 'executing', 'complete']`
2. New method: `async runIntake()` — orchestrates the classify → extract → confirm flow
3. New method: `async classifyRequest()` — runs classification prompt
4. New method: `async generateQuestions()` — runs question generation prompt
5. New method: `async generateCanonicalPrd()` — runs PRD generation prompt
6. Modified: `plan()` — now reads `this.state.canonicalPrd` as structured JSON, uses phase_gates
7. Modified: checkpoint handling — sends phase-specific prompts instead of generic messages

### State Schema Addition

```typescript
interface TaskState {
  // ... existing fields ...
  intakeState?: {
    classification?: Classification;
    questions?: IntakeQuestion[];
    answers?: IntakeAnswer[];
    canonicalPrd?: CanonicalPrd;
    prdRevisions?: number;
    currentPhase?: number;
    phaseApprovals?: Record<number, boolean>;
  };
}
```

### D1 Migration

```sql
-- 015_intake_engine.sql
ALTER TABLE tasks ADD COLUMN intake_state TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN canonical_prd TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN current_build_phase INTEGER DEFAULT 0;
```

## Edge Cases

1. **User says "just build it"** — If the user explicitly says they don't want questions,
   set ambiguity_score override to 0, generate PRD with best-guess defaults, show for
   confirmation. Never skip confirmation.

2. **User provides a screenshot/mockup reference** — Classification should detect visual
   references and ask fewer design questions, more functional questions.

3. **Template-based tasks** — If a template is selected, pre-fill the classification
   from the template's category and skip to Phase 2b or Phase 3.

4. **Growth/Operate goal types** — These don't produce frontend builds, so phase_gates
   should be replaced with goal-type-specific phases (research → strategy → deliverables → review).

5. **Timeout** — If user doesn't respond to intake questions within 30 minutes,
   auto-generate PRD with defaults and hold at confirmation step indefinitely.

## Token Budget

- Classification: ~500 tokens ($0.001)
- Question generation: ~1,000 tokens ($0.002)
- PRD generation: ~2,000 tokens ($0.004)
- Total intake overhead: ~3,500 tokens (~$0.007) — negligible vs build cost

## Success Metrics

- **First-build accuracy**: % of builds where user approves Phase 1 without changes (target: 80%)
- **Total iterations**: Average number of iterate calls per completed build (target: <3)
- **Intake completion rate**: % of users who complete intake vs abandon (target: >90%)
- **Time-to-first-preview**: Median time from task creation to first preview render (target: <90 seconds)
