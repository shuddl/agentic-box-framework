# Intake Engine — Design Document

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the freeform "prompt → immediate planning" flow with a structured intake conversation that produces a Canonical PRD, enforces one of five Awwwards-quality design philosophies, shows the user a transparent price, and gates execution into phased checkpoints with AI-evaluated acceptance criteria.

**Architecture:** State machine inside TaskOrchestrator (classify → extract → confirm+price → plan → phase-gated execution). Three new SSE events, one new REST endpoint, five new frontend components, a dynamic theme system that transforms the entire builder UI when a philosophy is chosen.

---

## Why This Makes AgentBox a Winner

Every AI builder today (Lovable, Bolt, v0) does the same thing: user types a prompt, AI guesses, user iterates 15 times to fix what was wrong from the start. The output looks like a template.

AgentBox inverts this:

1. **The intake conversation eliminates guessing.** 2-5 targeted questions with clickable options. The user never writes a requirements doc — they tap through cards. The result is a structured PRD that the build engine can execute against with precision.

2. **Five design philosophies enforce premium output.** Instead of "make it look nice," every generation prompt receives exact CSS tokens, font stacks, spatial rules, and signature effects for the chosen philosophy. The output doesn't look AI-generated — it looks like it was built by an Awwwards-winning studio.

3. **The UI transformation is the product's signature moment.** When the user picks a philosophy, the entire builder morphs — colors, surfaces, borders, typography all shift with a cinematic 600ms transition. Users screenshot this. It's the detail that separates a tool from an experience.

4. **Transparent pricing builds trust.** "This build: $18" shown before any work starts. No subscriptions, no hidden costs, no credit surprises. Pay-per-build tied to complexity. Competitive with Lovable ($20/mo for 5 builds) but more honest.

5. **Phase-gated execution prevents the cascade problem.** Structure → Design → Interactivity → Data → Polish. Each phase has a checkpoint where the user reviews the live preview. AI evaluates acceptance criteria and shows green/yellow/red confidence. The user never has to "start over" because flawed foundations are caught early.

---

## Section 1: The Five Design Philosophies

Each philosophy is a complete design system with concrete CSS tokens, font stacks, effects, and spatial rules. These are injected into every Claude generation prompt to enforce consistent, premium output.

### 1. Void Glass

**Mood:** Precision, control, engineering elegance
**References:** Linear, Vercel, Raycast

```css
--bg-primary:      #000000;
--bg-secondary:    #0a0a0a;
--surface:         rgba(255,255,255,0.03);
--surface-hover:   rgba(255,255,255,0.06);
--border:          rgba(255,255,255,0.08);
--border-hover:    rgba(255,255,255,0.15);
--text-primary:    #EDEDED;
--text-secondary:  #A1A1A1;
--text-tertiary:   #666666;
--accent:          #7C6AFF;
--accent-glow:     rgba(124,106,255,0.15);
--radius-card:     12px;
--radius-input:    8px;
--radius-pill:     9999px;
--blur:            12px;
```

- **Fonts:** Geist Sans (headings 500-600), Inter (body 400), Geist Mono (code)
- **Shadows:** None — use glow: `box-shadow: 0 0 20px var(--accent-glow)`
- **Borders:** 1px rgba translucent, never solid white
- **Effects:** `backdrop-filter: blur(12px) saturate(150%)` on glass cards, radial gradient mesh behind hero at 5-10% opacity, noise texture at 2-3% opacity
- **Motion:** 150ms ease-out on all transitions
- **Best for:** Dev tools, SaaS, AI, productivity, infrastructure

### 2. Editorial Precision

**Mood:** Trust, clarity, institutional confidence
**References:** Stripe, Apple, Notion

```css
--bg-primary:      #FFFFFF;
--bg-secondary:    #F7F7F7;
--surface:         #FFFFFF;
--surface-hover:   #F7F7F7;
--border:          #E5E5E5;
--border-hover:    #D0D0D0;
--text-primary:    #1A1A1A;
--text-secondary:  #6B6B6B;
--text-tertiary:   #9B9B9B;
--accent:          #635BFF;
--accent-glow:     rgba(99,91,255,0.08);
--radius-card:     8px;
--radius-input:    6px;
--radius-pill:     9999px;
--blur:            0;
```

- **Fonts:** Inter 600-700 (headings), optional serif pair: Fraunces for hero, Inter (body 400 16-17px, max-width 680px)
- **Shadows:** Soft layered: `0 1px 2px rgba(0,0,0,0.04)`, `0 4px 12px rgba(0,0,0,0.08)`, `0 12px 40px rgba(0,0,0,0.12)`
- **Borders:** None on cards (shadow-based elevation), or very subtle #E5E5E5
- **Effects:** Section backgrounds alternate #FFF / #F7F7F7, scroll-triggered fade-up (translate 20px, opacity 0→1, 600ms), interactive gradient hero
- **Motion:** 600ms ease-out scroll reveals, 200ms hover transitions
- **Best for:** Fintech, enterprise SaaS, documentation, developer platforms

### 3. Raw Signal

**Mood:** Boldness, personality, creative confidence
**References:** Gumroad, brutalist agencies, Awwwards brutalism collection

```css
--bg-primary:      #FFFDF5;
--bg-secondary:    #FFFFFF;
--surface:         #FFFFFF;
--surface-hover:   #FFF9E6;
--border:          #1A1A1A;
--border-hover:    #1A1A1A;
--text-primary:    #1A1A1A;
--text-secondary:  #555555;
--text-tertiary:   #888888;
--accent:          #FFE500;
--accent-secondary:#FF5C93;
--accent-tertiary: #3B5BFF;
--radius-card:     0px;
--radius-input:    0px;
--radius-pill:     0px;
--blur:            0;
```

- **Fonts:** Space Grotesk 700 (headings, 72-120px display), Space Grotesk 400-500 (body 18-20px), all-caps labels with +0.1em tracking
- **Shadows:** Hard offset only: `4px 4px 0 #1A1A1A`, hover increases to `8px 8px 0`
- **Borders:** 2-3px solid black on everything — cards, buttons, inputs
- **Effects:** Solid color block sections (yellow, pink, blue), no gradients, no transparency, occasional -3deg text rotation, sticker/badge elements
- **Motion:** Hover state changes (shadow offset increase, bg color swap), 100ms transitions
- **Best for:** Creator economy, agencies, portfolios, indie SaaS, products targeting young/creative audiences

### 4. Terra Warmth

**Mood:** Warmth, humanity, artisanal care
**References:** Aesop, Glossier, Mejuri, DTC lifestyle brands

```css
--bg-primary:      #FAF6F1;
--bg-secondary:    #F3ECE4;
--surface:         #FFFFFF;
--surface-hover:   #F9F4EE;
--border:          #E0D6CB;
--border-hover:    #D0C4B5;
--text-primary:    #2C2418;
--text-secondary:  #7A6E5D;
--text-tertiary:   #A69882;
--accent:          #C75D3A;
--accent-secondary:#5B7F5E;
--accent-warm:     #D4A853;
--radius-card:     16px;
--radius-input:    12px;
--radius-pill:     9999px;
--blur:            0;
```

- **Fonts:** Fraunces variable (headings, "wonky" old-style serif 48-64px), DM Sans 400 (body 16-17px), DM Sans medium all-caps for labels
- **Shadows:** Warm-tinted: `0 8px 32px rgba(44,36,24,0.08)` — brown shadows, never black
- **Borders:** 1px warm gray, fully rounded buttons (9999px)
- **Effects:** Grain/noise texture at 4-5% opacity, organic blob shapes via asymmetric border-radius, hand-drawn illustration accents, photography: slightly desaturated warm white balance
- **Motion:** Slow easing: 800ms `cubic-bezier(0.16, 1, 0.3, 1)`
- **Best for:** DTC/lifestyle, wellness, food & beverage, sustainable products, boutique services

### 5. Neon Flux

**Mood:** Energy, innovation, building the future
**References:** Vercel AI, Suno, frontier AI products

```css
--bg-primary:      #06060A;
--bg-secondary:    #0C0C14;
--surface:         rgba(255,255,255,0.04);
--surface-hover:   rgba(255,255,255,0.08);
--border:          rgba(255,255,255,0.06);
--border-hover:    rgba(255,255,255,0.12);
--text-primary:    #FFFFFF;
--text-secondary:  #8B8B9E;
--text-tertiary:   #55556A;
--accent:          #00F0FF;
--accent-secondary:#8B5CF6;
--accent-tertiary: #FF2A6D;
--neon-green:      #05FFA1;
--gradient-primary:linear-gradient(135deg, #00F0FF, #8B5CF6, #FF2A6D);
--radius-card:     16px;
--radius-input:    12px;
--radius-pill:     9999px;
--blur:            16px;
```

- **Fonts:** Satoshi 700-900 or Space Grotesk 700 (headings 64-96px, tracking -0.04em to -0.06em), Inter 400 (body 15-16px), JetBrains Mono for data/metrics
- **Shadows:** Colored glow: `0 0 40px rgba(0,240,255,0.15), 0 0 80px rgba(139,92,246,0.1)`
- **Borders:** 1px rgba + glow on hover
- **Effects:** Animated gradient mesh backgrounds (CSS @keyframes, 10-20s cycle), gradient text on hero headings (`-webkit-background-clip: text`), glassmorphism cards, particle/grid backgrounds, scanline overlays
- **Motion:** Scale + opacity scroll reveals (0.95→1.0, 500ms), animated counters with mono font
- **Best for:** AI companies, crypto/web3, generative tools, cutting-edge technology

### Distinctiveness Matrix

| Trait | Void Glass | Editorial | Raw Signal | Terra Warmth | Neon Flux |
|---|---|---|---|---|---|
| Background | Pure black | White | Warm off-white | Parchment | Near-black blue |
| Border style | 1px rgba | None (shadow) | 2-3px solid black | 1px warm gray | 1px rgba+glow |
| Shadow style | Glow | Soft layered | Hard 4px offset | Warm-tinted soft | Colored glow |
| Corner radius | 12px | 8px | 0px | 16-24px | 16px |
| Heading font | Geist/Inter | Inter/Serif | Space Grotesk | Fraunces serif | Satoshi |
| Color count | 1 accent | 1 accent | 2-3 pop | 2-3 warm | 2-3 neon |
| Texture | Noise 2% | None | None (flat) | Noise 4-5% | Noise + mesh |

---

## Section 2: Intake State Machine

### Phase 1: Classification (Auto, ~500 tokens)

Runs immediately when a task is created. No user input. Determines:
- `app_type`: landing_page | web_app | dashboard | portfolio | ecommerce | blog | tool | saas | game | other
- `complexity`: simple | medium | complex
- `has_data_layer`, `has_auth`, `has_payments`, `has_external_apis`: boolean
- `ambiguity_score`: 0-10
- `missing_requirements`: string[]
- `estimated_tokens`: number (total build token budget)
- `estimated_price_cents`: `Math.round(estimated_tokens * 0.0008 * 150 * 100)`

Classification prompt: See INTAKE-ENGINE-SPEC.md Phase 1. Extended with `estimated_tokens` field based on complexity:
- simple: 15,000-25,000 tokens (~$1.80-$3.00)
- medium: 40,000-80,000 tokens (~$4.80-$9.60)
- complex: 100,000-200,000 tokens (~$12.00-$24.00)

### Routing Rules

```
ambiguity_score ≤ 2 AND missing_requirements empty
  → SMART SHORTCUT: auto-generate PRD, auto-select philosophy
    based on app_type, show compact confirmation card with price

ambiguity_score ≤ 5
  → QUICK EXTRACT: 2-3 questions (includes philosophy choice)

ambiguity_score > 5
  → DEEP EXTRACT: 4-5 questions (includes philosophy choice)
```

Max questions across all rounds: **5**. Max revision rounds on PRD: **2**.

### Phase 2: Requirement Extraction (Conversational)

Questions are generated dynamically based on classification. Sent as `intake_question` SSE events. Each question has 2-4 clickable options plus an implicit "You decide" / "Surprise me" option.

**The philosophy question** appears inline with other questions — wherever the classification puts it. When the user selects a philosophy, the builder UI transitions to that philosophy's theme (600ms CSS variable swap with `transition: all 600ms cubic-bezier(0.4, 0, 0.2, 1)`).

**Philosophy selection card** includes **live mini-previews** — 5 small rendered hero sections (one per philosophy). These are static HTML strings baked into the frontend, not dynamically generated. Each is ~50 lines of HTML/CSS that demonstrates the philosophy's fonts, colors, shadows, spacing, and signature effects. The user sees actual output quality before choosing.

### Phase 3: Canonical PRD Generation + Price Gate

After extraction completes, Claude generates a structured Canonical PRD (JSON). The PRD includes:

```typescript
interface CanonicalPrd {
  version: "1.0";
  product_name: string;
  one_liner: string;

  pages: Array<{
    name: string;
    route: string;
    purpose: string;
    sections: Array<{
      name: string;
      description: string;
      components: string[];
      interactions: string[];
    }>;
    data_requirements: string[];
    priority: "must_have" | "nice_to_have";
  }>;

  design_philosophy: "void_glass" | "editorial_precision" | "raw_signal" | "terra_warmth" | "neon_flux";

  design_tokens: {
    // Full CSS variable map for the chosen philosophy
    // Injected directly into every generation prompt
    [key: string]: string;
  };

  font_imports: string; // Google Fonts import URL

  data_model: {
    entities: Array<{
      name: string;
      fields: Array<{ name: string; type: string; required: boolean }>;
      relationships: string[];
    }>;
    storage_strategy: "localStorage_with_fallback";
  };

  auth: {
    required: boolean;
    method: "none" | "email_password" | "oauth_google" | "magic_link";
    roles: string[];
  };

  integrations: string[];

  phase_gates: Array<{
    phase: number;
    name: string;
    description: string;
    deliverables: string[];
    acceptance_criteria: string[];
    estimated_files: number;
    checkpoint: boolean;
    skip_if?: string;
  }>;

  estimated_tokens: number;
  price_cents: number; // estimated_tokens * 0.0008 * 150 * 100

  out_of_scope: string[];
  success_definition: string;
}
```

The PRD is shown to the user via `intake_prd_review` SSE event as a formatted visual summary — NOT raw JSON. The summary includes:
- Product name and one-liner
- Visual page map (list of pages with route and purpose)
- Design philosophy badge with mini-preview
- Data model summary (if applicable)
- Phase timeline (5 phases with estimated progression)
- **Price: "$18.00 — Start building?"**
- Two actions: "Build it" (approve + pay) or "Adjust something" (revise)

On revision: PRD regenerated incorporating feedback. Max 2 revision rounds.
On approval: `canonicalPrd` stored in task state, task moves to `planning` phase.

---

## Section 3: Phase-Gated Execution

### The 5 Build Phases

```
Phase 1: STRUCTURE & LAYOUT
  → HTML skeleton, routing, responsive grid
  → 1-3 execution steps
  → CHECKPOINT: AI evaluates structure

Phase 2: DESIGN SYSTEM & STYLING
  → CSS tokens, typography, colors, component styling
  → 1-3 execution steps
  → CHECKPOINT: AI evaluates visual fidelity to philosophy

Phase 3: INTERACTIVITY & LOGIC
  → JS behavior, forms, state, transitions
  → 1-3 execution steps
  → CHECKPOINT: AI evaluates functionality

Phase 4: DATA LAYER & INTEGRATION (skip if no data)
  → localStorage, API endpoints, data binding
  → 1-3 execution steps
  → CHECKPOINT: AI evaluates persistence

Phase 5: POLISH & QA
  → Animations, micro-interactions, edge cases, performance
  → 1-2 execution steps
  → NO CHECKPOINT: auto-complete
```

### Modified Planning Behavior

The `plan()` method receives the Canonical PRD with `phase_gates`. Instead of free-form step generation, the planner MUST follow phases IN ORDER:

```
PHASE GATING (MANDATORY):
The Canonical PRD includes a phase_gates array. Your plan MUST follow these phases IN ORDER.
Each phase becomes a group of 1-3 execution steps.
Phases with "checkpoint: true" trigger a user review after completion.
Phases with "skip_if" conditions are evaluated and skipped if true.

DESIGN ENFORCEMENT (MANDATORY):
The Canonical PRD includes design_tokens and font_imports. Every generated file MUST:
1. Load fonts via the font_imports URL in <head>
2. Define ALL design_tokens as CSS custom properties in :root
3. Use ONLY design_tokens for colors, spacing, radius — never hardcoded values
4. Apply the philosophy's signature effects (see design_philosophy field)
5. Follow the philosophy's typography scale and spatial rules

CRITICAL: Never execute Phase N+1 until Phase N checkpoint is approved.
```

### Phase Checkpoint Events

At each checkpoint, the AI evaluates the acceptance criteria against the generated code and sends a `phase_checkpoint` SSE event:

```json
{
  "type": "phase_checkpoint",
  "data": {
    "phase": 2,
    "phase_name": "Design System & Styling",
    "evaluation": [
      { "criterion": "Design matches void_glass philosophy", "status": "pass", "detail": "Glass surfaces, violet accent, Geist fonts detected" },
      { "criterion": "Typography hierarchy is clear", "status": "pass", "detail": "h1 48px > h2 32px > h3 24px > body 16px" },
      { "criterion": "Color contrast meets WCAG AA", "status": "warn", "detail": "Secondary text #A1A1A1 on #0a0a0a is 6.8:1 (passes AA, close to AAA)" },
      { "criterion": "Hover/focus states on all interactive elements", "status": "pass", "detail": "All buttons and links have :hover and :focus-visible" }
    ],
    "preview_url": "/preview/{previewId}/",
    "prompt": "Phase 2 complete. The design system is applied. Check the preview — does the visual style match what you wanted?"
  }
}
```

Status values: `pass` (green), `warn` (yellow), `fail` (red).

User can:
- **Approve** → `POST /api/tasks/:id/intake` with `{"action": "phase_approve"}`
- **Request changes** → `POST /api/tasks/:id/intake` with `{"action": "phase_revise", "feedback": "..."}`

On revision: uses existing `handleIterativeUpdate` to modify the preview, then re-evaluates and re-sends checkpoint.

---

## Section 4: Pricing Model

### Formula

```
estimated_tokens (from classification) × $0.0008/token × 150 markup = user_price
```

### Price Ranges

| Complexity | Token Range | Cost Range | User Price Range |
|---|---|---|---|
| Simple (landing page, portfolio) | 15K-25K | $0.012-$0.020 | $1.80-$3.00 |
| Medium (web app, dashboard) | 40K-80K | $0.032-$0.064 | $4.80-$9.60 |
| Complex (auth + data + API) | 100K-200K | $0.080-$0.160 | $12.00-$24.00 |

### Price Display

Shown prominently in the PRD confirmation card:
```
┌──────────────────────────────────────┐
│  Project Management Dashboard        │
│  5 pages · Void Glass · localStorage │
│                                      │
│  Estimated build cost                │
│  ████████████████████  $18.00        │
│                                      │
│  [Adjust something]  [Build it →]    │
└──────────────────────────────────────┘
```

The price is an estimate. If actual token usage exceeds the estimate by >20%, the system pauses at the next checkpoint and informs the user of the revised cost. The user can continue or stop.

### Price Storage

```sql
ALTER TABLE tasks ADD COLUMN estimated_price_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN agreed_price_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN actual_cost_cents INTEGER DEFAULT 0;
```

---

## Section 5: Dynamic Theme System

### How It Works

The current `globals.css` defines CSS custom properties in `:root`. The theme system extends this with a `data-theme` attribute on `<html>`:

```css
:root { /* defaults = current dark theme */ }

html[data-theme="void_glass"] {
  --bg-primary: #000000;
  --accent: #7C6AFF;
  /* ... full token override ... */
}

html[data-theme="editorial_precision"] {
  --bg-primary: #FFFFFF;
  --accent: #635BFF;
  /* ... full token override ... */
}

/* etc for all 5 */
```

All existing components already use CSS variables (`var(--accent)`, `var(--bg-primary)`, etc.), so swapping the theme attribute instantly transforms the entire UI.

### Transition

When the user selects a philosophy during intake:

```css
html {
  transition: background-color 600ms cubic-bezier(0.4, 0, 0.2, 1),
              color 600ms cubic-bezier(0.4, 0, 0.2, 1);
}

html * {
  transition: background-color 600ms cubic-bezier(0.4, 0, 0.2, 1),
              border-color 600ms cubic-bezier(0.4, 0, 0.2, 1),
              color 400ms cubic-bezier(0.4, 0, 0.2, 1),
              box-shadow 400ms cubic-bezier(0.4, 0, 0.2, 1);
}
```

The theme is stored in Zustand and persisted to localStorage, so it survives page refreshes and re-applies when the user returns to a project.

### Scrollbar & Selection Adaptation

Each theme also customizes:
- Scrollbar thumb color
- Text selection background
- Focus ring color (uses `--accent`)

---

## Section 6: Frontend Components

### 6.1 IntakeQuestionCard

Renders a single intake question with clickable option cards.

```
┌─────────────────────────────────────────────────┐
│  What visual direction do you want?              │
│                                                  │
│  ┌─────────────┐  ┌─────────────┐               │
│  │ Void Glass  │  │  Editorial  │               │
│  │ [mini hero] │  │ [mini hero] │               │
│  │             │  │             │               │
│  └─────────────┘  └─────────────┘               │
│  ┌─────────────┐  ┌─────────────┐               │
│  │ Raw Signal  │  │Terra Warmth │               │
│  │ [mini hero] │  │ [mini hero] │               │
│  └─────────────┘  └─────────────┘               │
│  ┌─────────────┐                                 │
│  │ Neon Flux   │  ┌──────────────────────────┐  │
│  │ [mini hero] │  │ Optional: describe your  │  │
│  └─────────────┘  │ own style...             │  │
│                    └──────────────────────────┘  │
└─────────────────────────────────────────────────┘
```

For non-philosophy questions, each option is a standard card:
```
┌─────────────────────────────────┐
│  ● Clean & minimal              │
│  White space, subtle shadows,   │
│  muted colors — think Linear    │
└─────────────────────────────────┘
```

**Props:** `question: IntakeQuestion`, `onSelect: (questionId, optionId, freeformNote?) => void`
**States:** unselected, hovered, selected (accent border + checkmark)

### 6.2 IntakePrdReview

Renders the PRD summary with price and approve/revise actions.

```
┌─────────────────────────────────────────────────┐
│  ✦ Here's what I'll build                        │
│                                                  │
│  PROJECT MANAGEMENT DASHBOARD                    │
│  A dark-themed dashboard for tracking projects   │
│  and tasks with real-time status updates.        │
│                                                  │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐        │
│  │ Home  /  │ │Projects  │ │ Tasks    │        │
│  │          │ │ /projects│ │ /tasks   │        │
│  └──────────┘ └──────────┘ └──────────┘        │
│  ┌──────────┐ ┌──────────┐                      │
│  │Settings  │ │ Login    │                      │
│  │/settings │ │ /login   │                      │
│  └──────────┘ └──────────┘                      │
│                                                  │
│  Design: ◆ Void Glass                            │
│  Data: Projects → Tasks → Comments (localStorage)│
│  Auth: None for v1                               │
│                                                  │
│  ─── Build Phases ───                            │
│  1. Structure & Layout          ░░░░░            │
│  2. Design System & Styling     ░░░░░░░          │
│  3. Interactivity & Logic       ░░░░░░░░░        │
│  4. Data Layer                  ░░░░░░░░░░░      │
│  5. Polish & QA                 ░░░░░░░░░░░░░    │
│                                                  │
│  ┌──────────────────────────────────────────┐    │
│  │              $18.00                       │    │
│  │     Estimated build cost                  │    │
│  └──────────────────────────────────────────┘    │
│                                                  │
│  [Adjust something]           [Build it →]       │
└─────────────────────────────────────────────────┘
```

**Props:** `prd: CanonicalPrd`, `summary: string`, `onApprove: () => void`, `onRevise: (feedback: string) => void`

### 6.3 PhaseCheckpoint

Renders phase completion with AI-evaluated acceptance criteria.

```
┌─────────────────────────────────────────────────┐
│  ✓ Phase 2: Design System & Styling             │
│                                                  │
│  ✅ Design matches void_glass philosophy         │
│     Glass surfaces, violet accent, Geist fonts   │
│                                                  │
│  ✅ Typography hierarchy is clear                │
│     h1 48px > h2 32px > h3 24px > body 16px     │
│                                                  │
│  ⚠️ Color contrast meets WCAG AA                 │
│     Secondary text close to AAA boundary          │
│                                                  │
│  ✅ Hover/focus states present                   │
│     All interactive elements have states          │
│                                                  │
│  Preview is live → check the right panel          │
│                                                  │
│  [Request changes]           [Approve & continue]│
└─────────────────────────────────────────────────┘
```

**Props:** `phase: number`, `phaseName: string`, `evaluation: CriterionResult[]`, `previewUrl: string`, `onApprove: () => void`, `onRevise: (feedback: string) => void`

### 6.4 SmartShortcutCard

Compact confirmation for low-ambiguity requests (replaces full intake).

```
┌─────────────────────────────────────────────────┐
│  I understand what you need. Here's my plan:     │
│                                                  │
│  PORTFOLIO WEBSITE                               │
│  A minimal personal portfolio with projects      │
│  and contact page.                               │
│                                                  │
│  3 pages · Editorial Precision · No data layer   │
│                                                  │
│  $4.80                                           │
│                                                  │
│  [Customize]                [Build it →]         │
└─────────────────────────────────────────────────┘
```

"Customize" expands into full intake question flow.

### 6.5 PhilosophyMiniPreview

Small rendered HTML snippets (one per philosophy) embedded in the philosophy selection card. Each is a self-contained ~50 line HTML/CSS snippet showing a hero section in the philosophy's style: heading, subheading, CTA button, decorative elements.

These are **hardcoded static strings** in the frontend — not dynamically generated. Rendered inside small iframes (280x180px) or `dangerouslySetInnerHTML` divs with `pointer-events: none` and `transform: scale(0.4)` to fit in a card.

---

## Section 7: Backend Changes

### 7.1 New Route: `POST /intake`

Added to TaskOrchestrator fetch handler:

```typescript
if (path === '/intake' && request.method === 'POST') {
  const body = await request.json();
  // body variants:
  // { answers: [...] }           — answer intake questions
  // { action: "approve" }        — approve PRD (starts build)
  // { action: "revise", feedback: "..." } — revise PRD
  // { action: "phase_approve" }  — approve phase checkpoint
  // { action: "phase_revise", feedback: "..." } — revise phase
  return this.handleIntake(body);
}
```

### 7.2 New Methods on TaskOrchestrator

- `runIntake()` — Orchestrates classify → extract → confirm flow. Called from `execute()` before `plan()`.
- `classifyRequest()` — Runs classification prompt, returns `Classification` object with token estimate and price.
- `generateQuestions(classification, previousAnswers)` — Generates intake questions dynamically.
- `generateCanonicalPrd(classification, answers)` — Generates structured PRD JSON.
- `handleIntake(body)` — Routes intake actions (answers, approve, revise, phase_approve, phase_revise).
- `evaluatePhase(phase, acceptanceCriteria)` — AI reads generated code and evaluates each criterion.

### 7.3 Modified `execute()` Flow

```typescript
async execute() {
  // NEW: Run intake first (if not already completed)
  if (!this.state.intakeState?.prdApproved) {
    this.state.status = 'intake';
    await this.runIntake();
    // runIntake() pauses here — waits for user responses via /intake endpoint
    // When PRD is approved, runIntake() returns and execution continues
  }

  // EXISTING: Plan using Canonical PRD
  this.state.status = 'planning';
  await this.plan(cycle);

  // MODIFIED: Phase-gated execution
  for (const phase of this.state.intakeState.canonicalPrd.phase_gates) {
    if (phase.skip_if && this.evaluateSkipCondition(phase.skip_if)) continue;

    // Execute steps for this phase
    await this.runPhaseSteps(phase);

    // Checkpoint (if required)
    if (phase.checkpoint) {
      const evaluation = await this.evaluatePhase(phase);
      this.broadcast('phase_checkpoint', { phase: phase.phase, ... evaluation });
      // Wait for user response via /intake endpoint
      await this.waitForPhaseApproval(phase.phase);
    }
  }
}
```

### 7.4 Intake State

```typescript
interface IntakeState {
  classification?: Classification;
  questions?: IntakeQuestion[];
  answers?: IntakeAnswer[];
  canonicalPrd?: CanonicalPrd;
  prdApproved?: boolean;
  prdRevisions: number;
  currentPhase: number;
  phaseApprovals: Record<number, boolean>;
  agreedPriceCents: number;
}
```

Added to `TaskState` as `intakeState?: IntakeState`.

### 7.5 Design Token Injection in Generation Prompts

Every `build_frontend` and related generation prompt now includes:

```
DESIGN SYSTEM (MANDATORY — do not deviate):
Philosophy: ${prd.design_philosophy}
Font imports: ${prd.font_imports}

CSS Custom Properties (define in :root):
${Object.entries(prd.design_tokens).map(([k,v]) => `  ${k}: ${v};`).join('\n')}

RULES:
1. Include <link> for Google Fonts in <head>
2. Define ALL tokens above as CSS custom properties in :root { }
3. Use ONLY these tokens for colors, spacing, radius — never hardcode
4. ${philosophySpecificInstructions[prd.design_philosophy]}
```

Where `philosophySpecificInstructions` contains philosophy-specific directives:
- **Void Glass:** "Use backdrop-filter: blur(12px) on cards. Add noise texture via SVG data URI. Use radial gradient mesh behind hero. All borders are 1px rgba, never solid."
- **Editorial Precision:** "Use box-shadow for elevation, not borders. Alternate section backgrounds white/gray. Include scroll-triggered fade-up animations. Max prose width 680px."
- **Raw Signal:** "All borders 2-3px solid black. Hard offset shadows 4px 4px 0 #000. No gradients, no blur. Use solid color block sections. Oversized display text 72px+."
- **Terra Warmth:** "Use warm brown shadows, not black. Include noise/grain texture. Organic border-radius on decorative elements. Serif headings, sans body. Fully rounded buttons."
- **Neon Flux:** "Use gradient text on hero heading. Animated gradient mesh background. Colored glow shadows. Glassmorphism on cards. Include animated counter or metric element."

### 7.6 D1 Migration: `015_intake_engine.sql`

```sql
ALTER TABLE tasks ADD COLUMN intake_state TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN canonical_prd TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN current_build_phase INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN estimated_price_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN agreed_price_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN actual_cost_cents INTEGER DEFAULT 0;
```

---

## Section 8: SSE Events & API

### New SSE Events

```typescript
// Intake questions
{ type: "intake_question", data: {
  round: number,
  totalRounds: number,
  questions: IntakeQuestion[],
  progress: string // conversational lead-in
}}

// PRD review with price
{ type: "intake_prd_review", data: {
  prd: CanonicalPrd,
  summary: string, // formatted text summary
  priceCents: number
}}

// Phase checkpoint with AI evaluation
{ type: "phase_checkpoint", data: {
  phase: number,
  phase_name: string,
  evaluation: Array<{ criterion: string, status: "pass"|"warn"|"fail", detail: string }>,
  preview_url: string,
  prompt: string
}}
```

### New API Endpoint

```
POST /api/tasks/:id/intake
Content-Type: application/json

// Answer questions
{ "answers": [{ "questionId": "q1", "selectedOption": "c", "freeformNote": "optional" }] }

// Approve PRD + price
{ "action": "approve" }

// Revise PRD
{ "action": "revise", "feedback": "Change to 3 pages instead of 5" }

// Approve phase checkpoint
{ "action": "phase_approve" }

// Revise at phase checkpoint
{ "action": "phase_revise", "feedback": "Make the header sticky" }
```

Routes through `backend/src/index.ts` to the DO's `/intake` handler, same pattern as `/comment` and `/iterate`.

---

## Section 9: Frontend Type Additions

```typescript
// New message types added to ChatMessageType union
type ChatMessageType =
  | 'user' | 'assistant' | 'progress' | 'approval'
  | 'version' | 'error' | 'variants'
  | 'intake_question' | 'intake_prd_review' | 'phase_checkpoint'
  | 'smart_shortcut';

// Intake types
interface IntakeQuestion {
  id: string;
  resolves: string;
  question: string;
  isPhilosophyQuestion?: boolean;
  options: Array<{
    id: string;
    label: string;
    description: string;
    miniPreviewHtml?: string; // only for philosophy options
  }>;
}

interface IntakeAnswer {
  questionId: string;
  selectedOption: string;
  freeformNote?: string;
}

interface CriterionResult {
  criterion: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

// Extended ChatMessage
interface ChatMessage {
  // ... existing fields ...
  intakeQuestions?: { round: number; totalRounds: number; questions: IntakeQuestion[]; progress: string };
  intakePrd?: { prd: CanonicalPrd; summary: string; priceCents: number };
  phaseCheckpoint?: { phase: number; phaseName: string; evaluation: CriterionResult[]; previewUrl: string; prompt: string };
  smartShortcut?: { prd: CanonicalPrd; summary: string; priceCents: number };
}
```

### Store Additions

```typescript
// Theme management
activeTheme: 'default' | 'void_glass' | 'editorial_precision' | 'raw_signal' | 'terra_warmth' | 'neon_flux';
setActiveTheme: (theme: string) => void;
```

Theme change triggers `document.documentElement.setAttribute('data-theme', theme)` and persists to localStorage.

---

## Section 10: Edge Cases

1. **"Just build it"** — Classification returns ambiguity ≤ 2 → smart shortcut. User sees compact card. One tap to approve.

2. **User provides screenshot/mockup** — Classification detects visual reference, asks fewer design questions, more functional. Philosophy can be auto-suggested from the visual.

3. **Growth/Operate goal types** — Not frontend builds. Skip design philosophy selection. Phase gates replaced with goal-type-specific phases (research → strategy → deliverables → review).

4. **Timeout** — If user doesn't respond within 30 minutes, auto-generate PRD with defaults and hold at confirmation indefinitely. No auto-execution without price approval.

5. **Price overrun** — If actual tokens exceed estimate by >20%, pause at next checkpoint. Show: "Build is taking more resources than expected. Revised estimate: $22.40. Continue?" User can approve revised price or stop.

6. **Philosophy not chosen** — If the user answers "You decide" for the philosophy question, auto-select based on app_type: landing_page→editorial_precision, web_app→void_glass, portfolio→editorial_precision, ecommerce→terra_warmth, saas→void_glass, game→neon_flux, tool→void_glass, other→void_glass.

7. **Revision limits** — Max 2 PRD revisions. Max 3 phase revisions per checkpoint. After limits hit, force approve or abandon.

---

## What Does NOT Change

- `api.ts` streaming infrastructure (add new event listeners, same pattern)
- `api-base.ts` proxy resolution
- Auth flow (Clerk)
- Existing build_frontend, build_backend, validate_parity actions (enhanced but compatible)
- Preview worker (serves generated files, unchanged)
- Existing checkpoint/comment system (enhanced, not replaced)

## Verification

1. `npm run build` passes in frontend/
2. Backend typecheck passes
3. Intake flow: user types prompt → classification runs → questions appear as interactive cards
4. Philosophy selection triggers UI theme transition (600ms)
5. Mini-previews render in philosophy selection cards
6. PRD confirmation shows visual summary with price
7. "Build it" triggers planning + phase-gated execution
8. Phase checkpoints show AI-evaluated criteria with green/yellow/red
9. Phase revisions use iterative update to modify preview
10. Smart shortcut works for low-ambiguity requests
11. Price is calculated correctly (150x token cost)
12. Theme persists across page refresh via localStorage
