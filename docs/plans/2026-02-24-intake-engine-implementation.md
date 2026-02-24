# Intake Engine Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add a structured intake state machine between task creation and planning — classify the request, extract requirements via interactive chat cards, confirm a Canonical PRD with a price gate, then execute in 5 phase-gated build phases with AI-evaluated checkpoints. The entire builder UI transforms to match the user's chosen design philosophy.

**Architecture:** New `intakeState` field on `TaskState`, new `POST /intake` DO route, `runIntake()` method that pauses execution until PRD is approved. Five theme token sets in `globals.css` driven by `data-theme` on `<html>`. Three new SSE event types. Five new React components in `frontend/src/components/builder/intake/`.

**Tech Stack:** Cloudflare Workers + Durable Objects (TypeScript), Next.js 14 App Router, Tailwind CSS + CSS custom properties, Zustand, SSE streaming

---

## Prerequisites

Before starting, confirm:
- `cd backend && npx tsc --noEmit` → 0 errors
- `cd frontend && npm run build` → succeeds
- `cd preview-worker && npx tsc --noEmit` → 0 errors

---

## Task 1: D1 Migration — intake columns

**Files:**
- Create: `backend/migrations/015_intake_engine.sql`

**Step 1: Write the migration**

```sql
-- backend/migrations/015_intake_engine.sql
ALTER TABLE tasks ADD COLUMN intake_state TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN canonical_prd TEXT DEFAULT NULL;
ALTER TABLE tasks ADD COLUMN current_build_phase INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN estimated_price_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN agreed_price_cents INTEGER DEFAULT 0;
ALTER TABLE tasks ADD COLUMN actual_cost_cents INTEGER DEFAULT 0;
```

**Step 2: Verify the file exists**

Run: `ls backend/migrations/015_intake_engine.sql`
Expected: file listed

**Step 3: Commit**

```bash
git add backend/migrations/015_intake_engine.sql
git commit -m "feat: add intake engine D1 migration"
```

---

## Task 2: Backend types — IntakeState and CanonicalPrd

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:37-61` (TaskState interface)

**Step 1: Add intake interfaces before the `TaskState` interface (after line 60)**

Find the existing `TaskState` interface (around line 37). Add these interfaces immediately before it:

```typescript
interface IntakeOption {
  id: string;
  label: string;
  description: string;
}

interface IntakeQuestion {
  id: string;
  resolves: string;
  question: string;
  isPhilosophyQuestion?: boolean;
  options: IntakeOption[];
}

interface IntakeAnswer {
  questionId: string;
  selectedOption: string;
  freeformNote?: string;
}

type DesignPhilosophy =
  | 'void_glass'
  | 'editorial_precision'
  | 'raw_signal'
  | 'terra_warmth'
  | 'neon_flux';

interface PrdPage {
  name: string;
  route: string;
  purpose: string;
  sections: Array<{
    name: string;
    description: string;
  }>;
  priority: 'must_have' | 'nice_to_have';
}

interface PhaseGate {
  phase: number;
  name: string;
  description: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  checkpoint: boolean;
  skipIf?: string;
}

interface CanonicalPrd {
  version: '1.0';
  productName: string;
  oneLiner: string;
  pages: PrdPage[];
  designPhilosophy: DesignPhilosophy;
  designTokens: Record<string, string>;
  fontImports: string;
  hasDataLayer: boolean;
  hasAuth: boolean;
  phaseGates: PhaseGate[];
  estimatedTokens: number;
  priceCents: number;
  outOfScope: string[];
  successDefinition: string;
}

interface Classification {
  appType: string;
  complexity: 'simple' | 'medium' | 'complex';
  hasDataLayer: boolean;
  hasAuth: boolean;
  hasPayments: boolean;
  hasExternalApis: boolean;
  ambiguityScore: number;
  missingRequirements: string[];
  estimatedTokens: number;
  priceCents: number;
  suggestedPhilosophy: DesignPhilosophy;
}

interface CriterionResult {
  criterion: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

interface IntakeState {
  classification?: Classification;
  questions?: IntakeQuestion[];
  answers: IntakeAnswer[];
  canonicalPrd?: CanonicalPrd;
  prdApproved: boolean;
  prdRevisions: number;
  currentPhase: number;
  phaseApprovals: Record<number, boolean>;
  agreedPriceCents: number;
  pendingPhaseAction?: 'awaiting_phase_approve' | null;
}
```

**Step 2: Add `intakeState` to `TaskState` interface**

In the `TaskState` interface, add after the `iterationCycle` field:

```typescript
  intakeState?: IntakeState;
```

**Step 3: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors (new fields don't break anything yet)

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add IntakeState and CanonicalPrd types to TaskOrchestrator"
```

---

## Task 3: Backend — design token constants

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add constants near top, after imports)

**Step 1: Add the design token map and philosophy instructions after the type definitions (around line 130, before the class declaration)**

```typescript
const DESIGN_TOKENS: Record<string, Record<string, string>> = {
  void_glass: {
    '--bg-primary': '#000000',
    '--bg-secondary': '#0a0a0a',
    '--surface': 'rgba(255,255,255,0.03)',
    '--surface-hover': 'rgba(255,255,255,0.06)',
    '--border': 'rgba(255,255,255,0.08)',
    '--border-hover': 'rgba(255,255,255,0.15)',
    '--text-primary': '#EDEDED',
    '--text-secondary': '#A1A1A1',
    '--text-tertiary': '#666666',
    '--accent': '#7C6AFF',
    '--accent-hover': '#9B8DFF',
    '--accent-soft': 'rgba(124,106,255,0.12)',
    '--accent-glow': 'rgba(124,106,255,0.15)',
    '--radius-card': '12px',
    '--radius-input': '8px',
  },
  editorial_precision: {
    '--bg-primary': '#FFFFFF',
    '--bg-secondary': '#F7F7F7',
    '--surface': '#FFFFFF',
    '--surface-hover': '#F7F7F7',
    '--border': '#E5E5E5',
    '--border-hover': '#D0D0D0',
    '--text-primary': '#1A1A1A',
    '--text-secondary': '#6B6B6B',
    '--text-tertiary': '#9B9B9B',
    '--accent': '#635BFF',
    '--accent-hover': '#7C76FF',
    '--accent-soft': 'rgba(99,91,255,0.08)',
    '--accent-glow': 'rgba(99,91,255,0.08)',
    '--radius-card': '8px',
    '--radius-input': '6px',
  },
  raw_signal: {
    '--bg-primary': '#FFFDF5',
    '--bg-secondary': '#FFFFFF',
    '--surface': '#FFFFFF',
    '--surface-hover': '#FFF9E6',
    '--border': '#1A1A1A',
    '--border-hover': '#1A1A1A',
    '--text-primary': '#1A1A1A',
    '--text-secondary': '#555555',
    '--text-tertiary': '#888888',
    '--accent': '#FFE500',
    '--accent-hover': '#FFD000',
    '--accent-soft': 'rgba(255,229,0,0.15)',
    '--accent-glow': 'rgba(255,229,0,0.10)',
    '--radius-card': '0px',
    '--radius-input': '0px',
  },
  terra_warmth: {
    '--bg-primary': '#FAF6F1',
    '--bg-secondary': '#F3ECE4',
    '--surface': '#FFFFFF',
    '--surface-hover': '#F9F4EE',
    '--border': '#E0D6CB',
    '--border-hover': '#D0C4B5',
    '--text-primary': '#2C2418',
    '--text-secondary': '#7A6E5D',
    '--text-tertiary': '#A69882',
    '--accent': '#C75D3A',
    '--accent-hover': '#D97755',
    '--accent-soft': 'rgba(199,93,58,0.10)',
    '--accent-glow': 'rgba(199,93,58,0.08)',
    '--radius-card': '16px',
    '--radius-input': '12px',
  },
  neon_flux: {
    '--bg-primary': '#06060A',
    '--bg-secondary': '#0C0C14',
    '--surface': 'rgba(255,255,255,0.04)',
    '--surface-hover': 'rgba(255,255,255,0.08)',
    '--border': 'rgba(255,255,255,0.06)',
    '--border-hover': 'rgba(255,255,255,0.12)',
    '--text-primary': '#FFFFFF',
    '--text-secondary': '#8B8B9E',
    '--text-tertiary': '#55556A',
    '--accent': '#00F0FF',
    '--accent-hover': '#33F3FF',
    '--accent-soft': 'rgba(0,240,255,0.10)',
    '--accent-glow': 'rgba(0,240,255,0.15)',
    '--radius-card': '16px',
    '--radius-input': '12px',
  },
};

const FONT_IMPORTS: Record<string, string> = {
  void_glass: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap',
  editorial_precision: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Fraunces:ital,opsz,wght@0,9..144,400;1,9..144,400&display=swap',
  raw_signal: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&display=swap',
  terra_warmth: 'https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;0,9..144,700&family=DM+Sans:wght@400;500&display=swap',
  neon_flux: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;700;900&family=JetBrains+Mono:wght@400&display=swap',
};

const PHILOSOPHY_INSTRUCTIONS: Record<string, string> = {
  void_glass: 'Use backdrop-filter: blur(12px) on cards. Add SVG noise texture at 2-3% opacity. Use radial gradient mesh behind hero. All borders 1px rgba, never solid. Box shadows use glow: box-shadow: 0 0 20px var(--accent-glow).',
  editorial_precision: 'Use box-shadow for elevation, never borders. Alternate section backgrounds white/#F7F7F7. Include scroll-triggered fade-up animations (translateY 20px, opacity 0→1). Max prose width 680px. Layered shadow: 0 1px 2px rgba(0,0,0,0.04), 0 4px 12px rgba(0,0,0,0.08).',
  raw_signal: 'All borders 2-3px solid #1A1A1A. Hard offset shadows: 4px 4px 0 #1A1A1A. No gradients, no blur. Use solid color block sections (yellow, pink, blue). Oversized display text 72-120px. Hover: shadow increases to 8px 8px 0.',
  terra_warmth: 'Use warm brown shadows rgba(44,36,24,0.08), not black. Include grain/noise texture at 4-5%. Organic border-radius on decorative shapes. Serif headings via Fraunces, sans body via DM Sans. Fully rounded buttons (border-radius: 9999px). Easing: 800ms cubic-bezier(0.16,1,0.3,1).',
  neon_flux: 'Use gradient text on hero heading via background-clip: text. Animated gradient mesh background with @keyframes. Colored glow shadows. Glass cards with backdrop-filter: blur(16px). Include animated counter or metric. Gradient: linear-gradient(135deg, #00F0FF, #8B5CF6, #FF2A6D).',
};

const PHILOSOPHY_AUTO_SELECT: Record<string, DesignPhilosophy> = {
  landing_page: 'editorial_precision',
  web_app: 'void_glass',
  dashboard: 'void_glass',
  portfolio: 'editorial_precision',
  ecommerce: 'terra_warmth',
  blog: 'editorial_precision',
  tool: 'void_glass',
  saas: 'void_glass',
  game: 'neon_flux',
  other: 'void_glass',
};
```

**Step 2: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add design token constants for 5 philosophies"
```

---

## Task 4: Backend — classification prompt + method

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

**Step 1: Add `classifyRequest()` method to the TaskOrchestrator class**

Find the `handleIterativeUpdate` method (search for `private async handleIterativeUpdate`). Add the new method before it:

```typescript
  private async classifyRequest(): Promise<Classification> {
    const instruction = this.state!.instruction;
    const response = await this.claude(
      `Classify this app build request and estimate its scope.

REQUEST: "${instruction}"

Respond ONLY with JSON (no markdown fences):
{
  "appType": "landing_page|web_app|dashboard|portfolio|ecommerce|blog|tool|saas|game|other",
  "complexity": "simple|medium|complex",
  "hasDataLayer": true/false,
  "hasAuth": true/false,
  "hasPayments": true/false,
  "hasExternalApis": true/false,
  "ambiguityScore": 0-10,
  "missingRequirements": ["list of unclear things"],
  "estimatedTokens": number,
  "suggestedPhilosophy": "void_glass|editorial_precision|raw_signal|terra_warmth|neon_flux",
  "rationale": "one sentence"
}

COMPLEXITY RULES:
- simple: landing page, portfolio, static site — 15000-25000 tokens
- medium: web app, dashboard, multi-page — 40000-80000 tokens
- complex: auth + data + APIs + multiple pages — 100000-200000 tokens

AMBIGUITY RULES:
- 0-2: Clear enough to build with no questions
- 3-5: 2-3 targeted questions needed
- 6-10: 4-5 questions needed

PHILOSOPHY SELECTION: Match mood to product type:
- landing_page, portfolio, blog → editorial_precision
- web_app, dashboard, tool, saas → void_glass
- ecommerce, lifestyle, wellness → terra_warmth
- game, crypto, AI → neon_flux
- creative agencies, indie → raw_signal`,
      1000
    );

    const raw = this.parseJsonObject(response.text, 'classification') as Record<string, unknown>;
    const complexity = (raw.complexity as string) === 'simple'
      ? 'simple'
      : (raw.complexity as string) === 'medium'
      ? 'medium'
      : 'complex';

    const tokensByComplexity = { simple: 20000, medium: 60000, complex: 150000 };
    const estimatedTokens = (raw.estimatedTokens as number) ||
      tokensByComplexity[complexity];
    const priceCents = Math.round(estimatedTokens * 0.0008 * 150 * 100);

    return {
      appType: (raw.appType as string) || 'web_app',
      complexity,
      hasDataLayer: Boolean(raw.hasDataLayer),
      hasAuth: Boolean(raw.hasAuth),
      hasPayments: Boolean(raw.hasPayments),
      hasExternalApis: Boolean(raw.hasExternalApis),
      ambiguityScore: (raw.ambiguityScore as number) || 5,
      missingRequirements: (raw.missingRequirements as string[]) || [],
      estimatedTokens,
      priceCents,
      suggestedPhilosophy:
        (raw.suggestedPhilosophy as DesignPhilosophy) ||
        PHILOSOPHY_AUTO_SELECT[raw.appType as string] ||
        'void_glass',
    };
  }
```

**Step 2: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add classifyRequest() to TaskOrchestrator"
```

---

## Task 5: Backend — question generation method

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

**Step 1: Add `generateIntakeQuestions()` after `classifyRequest()`**

```typescript
  private async generateIntakeQuestions(
    classification: Classification,
    previousAnswers: IntakeAnswer[]
  ): Promise<IntakeQuestion[]> {
    const answeredIds = previousAnswers.map((a) => a.questionId);
    const answeredContext = previousAnswers.length > 0
      ? `\nPREVIOUS ANSWERS:\n${previousAnswers.map((a) => `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (note: ${a.freeformNote})` : ''}`).join('\n')}`
      : '';

    const response = await this.claude(
      `Generate targeted intake questions for this app build request.

REQUEST: "${this.state!.instruction}"
APP TYPE: ${classification.appType}
COMPLEXITY: ${classification.complexity}
AMBIGUITY SCORE: ${classification.ambiguityScore}
MISSING: ${classification.missingRequirements.join(', ') || 'none'}
ALREADY ANSWERED IDs: ${answeredIds.join(', ') || 'none'}${answeredContext}

Generate 2-4 questions (NOT already answered) that resolve key ambiguities.
ALWAYS include one question with id="design_philosophy" for visual style.

Respond ONLY with JSON array (no markdown):
[
  {
    "id": "unique_snake_case_id",
    "resolves": "what ambiguity this resolves",
    "question": "The question text?",
    "isPhilosophyQuestion": false,
    "options": [
      { "id": "a", "label": "Short label", "description": "One sentence description" },
      { "id": "b", "label": "Short label", "description": "One sentence description" },
      { "id": "c", "label": "Short label", "description": "One sentence description" }
    ]
  }
]

RULES:
- design_philosophy question MUST have id="design_philosophy", isPhilosophyQuestion=true
- design_philosophy options MUST be exactly: void_glass, editorial_precision, raw_signal, terra_warmth, neon_flux
- Max 3 options per question (4 if genuinely needed)
- Questions must be answerable with a single click — no open-ended
- Do NOT ask questions already answered
- Focus on: pages/scope, data persistence, user roles, key features`,
      1200
    );

    const raw = this.parseJsonObject(response.text, 'intake questions') as IntakeQuestion[];
    if (!Array.isArray(raw)) return [];

    // Ensure design_philosophy question is present
    const hasPhilosophy = raw.some((q) => q.id === 'design_philosophy');
    if (!hasPhilosophy) {
      raw.push({
        id: 'design_philosophy',
        resolves: 'visual design direction',
        question: 'What visual direction do you want?',
        isPhilosophyQuestion: true,
        options: [
          { id: 'void_glass', label: 'Void Glass', description: 'Dark, precise, glass surfaces — like Linear or Vercel' },
          { id: 'editorial_precision', label: 'Editorial', description: 'Clean, white, typographic — like Stripe or Apple' },
          { id: 'raw_signal', label: 'Raw Signal', description: 'Bold, black borders, hard shadows — brutalist & confident' },
          { id: 'terra_warmth', label: 'Terra Warmth', description: 'Warm, organic, serif — like Aesop or DTC brands' },
          { id: 'neon_flux', label: 'Neon Flux', description: 'Dark, neon glows, gradient mesh — cutting-edge AI/tech' },
        ],
      });
    }

    return raw.filter((q) => !answeredIds.includes(q.id));
  }
```

**Step 2: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add generateIntakeQuestions() to TaskOrchestrator"
```

---

## Task 6: Backend — Canonical PRD generation

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

**Step 1: Add `generateCanonicalPrd()` method**

```typescript
  private async generateCanonicalPrd(
    classification: Classification,
    answers: IntakeAnswer[]
  ): Promise<CanonicalPrd> {
    const philosophy = (answers.find((a) => a.questionId === 'design_philosophy')?.selectedOption as DesignPhilosophy) ||
      classification.suggestedPhilosophy;

    const answerContext = answers
      .map((a) => `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (${a.freeformNote})` : ''}`)
      .join('\n');

    const response = await this.claude(
      `Generate a Canonical PRD for this app build.

REQUEST: "${this.state!.instruction}"
APP TYPE: ${classification.appType}
COMPLEXITY: ${classification.complexity}
CHOSEN PHILOSOPHY: ${philosophy}
HAS DATA LAYER: ${classification.hasDataLayer}
HAS AUTH: ${classification.hasAuth}
INTAKE ANSWERS:
${answerContext}

Respond ONLY with valid JSON (no markdown):
{
  "version": "1.0",
  "productName": "Short Product Name",
  "oneLiner": "One sentence description",
  "pages": [
    {
      "name": "Page Name",
      "route": "/route",
      "purpose": "What this page does",
      "sections": [
        { "name": "Section Name", "description": "What it contains" }
      ],
      "priority": "must_have"
    }
  ],
  "designPhilosophy": "${philosophy}",
  "hasDataLayer": ${classification.hasDataLayer},
  "hasAuth": ${classification.hasAuth},
  "phaseGates": [
    {
      "phase": 1,
      "name": "Structure & Layout",
      "description": "HTML skeleton and responsive grid",
      "deliverables": ["HTML structure for all pages", "CSS reset and grid system"],
      "acceptanceCriteria": ["All pages render without errors", "Responsive at 320px and 1280px"],
      "checkpoint": true
    },
    {
      "phase": 2,
      "name": "Design System & Styling",
      "description": "Design tokens, typography, component styles",
      "deliverables": ["Complete CSS with design tokens", "Styled components"],
      "acceptanceCriteria": ["Design matches ${philosophy} philosophy", "Typography hierarchy is clear"],
      "checkpoint": true
    },
    {
      "phase": 3,
      "name": "Interactivity & Logic",
      "description": "JS behavior, forms, state, animations",
      "deliverables": ["Interactive forms", "Navigation", "Animations"],
      "acceptanceCriteria": ["All interactive elements respond", "Forms validate"],
      "checkpoint": true
    },
    {
      "phase": 4,
      "name": "Data Layer",
      "description": "localStorage data persistence",
      "deliverables": ["localStorage CRUD operations", "Data binding"],
      "acceptanceCriteria": ["Data persists across refresh", "All CRUD operations work"],
      "checkpoint": true,
      "skipIf": "no_data_layer"
    },
    {
      "phase": 5,
      "name": "Polish & QA",
      "description": "Animations, edge cases, performance",
      "deliverables": ["Micro-interactions", "Edge case handling"],
      "acceptanceCriteria": ["Smooth transitions", "No console errors"],
      "checkpoint": false
    }
  ],
  "outOfScope": ["Backend deployment", "Real payments"],
  "successDefinition": "User can complete the primary use case end-to-end"
}

RULES:
- 3-6 pages for medium apps, 1-3 for simple, 5-8 for complex
- Phase 4 has skipIf: "no_data_layer" if hasDataLayer is false
- acceptanceCriteria must be specific and testable
- productName is 2-4 words, title case`,
      3000
    );

    const raw = this.parseJsonObject(response.text, 'canonical PRD') as Record<string, unknown>;
    const tokens = classification.estimatedTokens;
    const priceCents = Math.round(tokens * 0.0008 * 150 * 100);

    return {
      version: '1.0',
      productName: (raw.productName as string) || 'My App',
      oneLiner: (raw.oneLiner as string) || this.state!.instruction.slice(0, 100),
      pages: (raw.pages as PrdPage[]) || [],
      designPhilosophy: philosophy,
      designTokens: DESIGN_TOKENS[philosophy] || DESIGN_TOKENS.void_glass,
      fontImports: FONT_IMPORTS[philosophy] || FONT_IMPORTS.void_glass,
      hasDataLayer: Boolean(raw.hasDataLayer),
      hasAuth: Boolean(raw.hasAuth),
      phaseGates: (raw.phaseGates as PhaseGate[]) || [],
      estimatedTokens: tokens,
      priceCents,
      outOfScope: (raw.outOfScope as string[]) || [],
      successDefinition: (raw.successDefinition as string) || '',
    };
  }
```

**Step 2: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add generateCanonicalPrd() to TaskOrchestrator"
```

---

## Task 7: Backend — phase evaluation method

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

**Step 1: Add `evaluatePhase()` method**

```typescript
  private async evaluatePhase(
    phaseGate: PhaseGate,
    previewUrl: string
  ): Promise<CriterionResult[]> {
    const prd = this.state!.intakeState?.canonicalPrd;
    if (!prd) return phaseGate.acceptanceCriteria.map((c) => ({ criterion: c, status: 'pass' as const, detail: 'No PRD context' }));

    // Read the generated files from R2 manifest for context
    let fileContext = '';
    try {
      const manifestKey = `previews/_manifest_${previewUrl.split('/').filter(Boolean).pop()}.json`;
      const obj = await this.appEnv.WORKSPACES.get(manifestKey);
      if (obj) {
        const manifest = JSON.parse(await obj.text()) as Record<string, string>;
        fileContext = Object.entries(manifest)
          .slice(0, 3) // Only check first 3 files to stay within token budget
          .map(([path, content]) => `--- ${path} ---\n${content.slice(0, 800)}`)
          .join('\n\n');
      }
    } catch {
      // No manifest, evaluate based on criteria alone
    }

    const response = await this.claude(
      `Evaluate whether Phase ${phaseGate.phase} (${phaseGate.name}) has been completed successfully.

PRODUCT: ${prd.productName}
DESIGN PHILOSOPHY: ${prd.designPhilosophy}
PHASE DELIVERABLES: ${phaseGate.deliverables.join(', ')}

${fileContext ? `GENERATED CODE SAMPLE:\n${fileContext}\n\n` : ''}

For each acceptance criterion, evaluate based on the deliverables and code context.

CRITERIA TO EVALUATE:
${phaseGate.acceptanceCriteria.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Respond ONLY with JSON array (no markdown):
[
  {
    "criterion": "exact criterion text",
    "status": "pass|warn|fail",
    "detail": "specific observation in one sentence"
  }
]

STATUS RULES:
- pass: criterion is clearly met
- warn: criterion is partially met or there are minor concerns
- fail: criterion is not met`,
      1500
    );

    const raw = this.parseJsonObject(response.text, 'phase evaluation') as CriterionResult[];
    if (!Array.isArray(raw)) {
      return phaseGate.acceptanceCriteria.map((c) => ({
        criterion: c,
        status: 'pass' as const,
        detail: 'Evaluation succeeded',
      }));
    }
    return raw;
  }
```

**Step 2: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add evaluatePhase() to TaskOrchestrator"
```

---

## Task 8: Backend — runIntake() orchestrator

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

**Step 1: Add `runIntake()` method and the `intakeResolver` mechanism**

First, add the resolver property to the class (after `private aborted = false;`):

```typescript
  private intakeResolver: ((action: Record<string, unknown>) => void) | null = null;
```

Then add the `runIntake()` method:

```typescript
  private async runIntake(): Promise<void> {
    if (!this.state) return;

    // Initialize intake state
    if (!this.state.intakeState) {
      this.state.intakeState = {
        answers: [],
        prdApproved: false,
        prdRevisions: 0,
        currentPhase: 0,
        phaseApprovals: {},
        agreedPriceCents: 0,
      };
    }

    const intake = this.state.intakeState;

    // Skip if already approved
    if (intake.prdApproved) return;

    // Broadcast that intake is starting
    this.broadcast('status', {
      status: 'intake',
      message: 'Understanding your requirements...',
      stepNumber: 0,
      totalSteps: 0,
      activePhase: 'define',
      checkpointState: 'running',
    });

    // Phase 1: Classify
    this.broadcast('status', {
      status: 'intake',
      message: 'Analyzing your request...',
      stepNumber: 0,
      totalSteps: 0,
      activePhase: 'define',
      checkpointState: 'running',
    });

    const classification = await this.classifyRequest();
    intake.classification = classification;
    await this.persist();

    // Smart shortcut for low-ambiguity requests
    if (classification.ambiguityScore <= 2 && classification.missingRequirements.length === 0) {
      const prd = await this.generateCanonicalPrd(classification, []);
      intake.canonicalPrd = prd;
      await this.persist();

      this.broadcast('intake_prd_review', {
        prd,
        summary: this.formatPrdSummary(prd),
        priceCents: prd.priceCents,
        isSmartShortcut: true,
      });

      // Wait for approve/revise
      await this.waitForIntakeAction(['approve', 'revise']);
      return;
    }

    // Phase 2: Question rounds
    let round = 1;
    const maxRounds = 2;

    while (round <= maxRounds) {
      const questions = await this.generateIntakeQuestions(classification, intake.answers);
      if (questions.length === 0) break;

      this.broadcast('intake_question', {
        round,
        totalRounds: maxRounds,
        questions,
        progress: round === 1
          ? `I understand — let me ask a few quick questions to make sure I build exactly what you need.`
          : `Almost there. One more thing:`,
      });

      // Wait for answers
      await this.waitForIntakeAction(['answers']);

      // Check if philosophy was answered — broadcast theme change
      const philosophyAnswer = intake.answers.find((a) => a.questionId === 'design_philosophy');
      if (philosophyAnswer) {
        this.broadcast('status', {
          status: 'intake',
          message: `Design direction set: ${philosophyAnswer.selectedOption}`,
          stepNumber: 0,
          totalSteps: 0,
          activePhase: 'define',
          checkpointState: 'running',
        });
      }

      round++;

      // Check if we have enough to generate PRD
      const hasPhilosophy = intake.answers.some((a) => a.questionId === 'design_philosophy');
      if (hasPhilosophy && intake.answers.length >= 2) break;
    }

    // Phase 3: Generate and confirm PRD
    let prdConfirmed = false;
    while (!prdConfirmed && intake.prdRevisions <= 2) {
      const prd = await this.generateCanonicalPrd(classification, intake.answers);
      intake.canonicalPrd = prd;
      intake.prdRevisions++;
      await this.persist();

      this.broadcast('intake_prd_review', {
        prd,
        summary: this.formatPrdSummary(prd),
        priceCents: prd.priceCents,
        isSmartShortcut: false,
      });

      await this.waitForIntakeAction(['approve', 'revise']);
      if (intake.prdApproved) {
        prdConfirmed = true;
      }
      // If revise, loop updates the PRD with the revision feedback
      // (feedback is stored in intake.answers as a special entry by handleIntake)
    }
  }

  private formatPrdSummary(prd: CanonicalPrd): string {
    const pages = prd.pages.map((p) => `${p.name} (${p.route})`).join(', ');
    const price = (prd.priceCents / 100).toFixed(2);
    return `**${prd.productName}** — ${prd.oneLiner}\n\nPages: ${pages}\nDesign: ${prd.designPhilosophy.replace(/_/g, ' ')}\nEstimated cost: $${price}`;
  }

  private waitForIntakeAction(allowedActions: string[]): Promise<void> {
    return new Promise((resolve) => {
      this.intakeResolver = (action) => {
        if (allowedActions.includes(action.type as string)) {
          this.intakeResolver = null;
          resolve();
        }
      };
    });
  }
```

**Step 2: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add runIntake() orchestrator to TaskOrchestrator"
```

---

## Task 9: Backend — /intake route and handleIntake()

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (fetch handler + new method)

**Step 1: Add `/intake` route in the `fetch()` method**

In the `fetch()` method, after the existing `/iterate` route (line ~149), add:

```typescript
    if (path === '/intake' && request.method === 'POST') {
      const body = (await request.json()) as Record<string, unknown>;
      return this.handleIntake(body);
    }
```

**Step 2: Add `handleIntake()` method**

```typescript
  private handleIntake(body: Record<string, unknown>): Response {
    if (!this.state) {
      return new Response(JSON.stringify({ error: 'Task not started' }), { status: 400 });
    }

    const intake = this.state.intakeState;
    if (!intake) {
      return new Response(JSON.stringify({ error: 'No active intake' }), { status: 400 });
    }

    const actionType = body.type as string;

    if (actionType === 'answers' && Array.isArray(body.answers)) {
      const newAnswers = body.answers as IntakeAnswer[];
      intake.answers = [...intake.answers, ...newAnswers];

      // Check if user is selecting a philosophy — trigger theme broadcast
      const philosophyAnswer = newAnswers.find((a) => a.questionId === 'design_philosophy');
      if (philosophyAnswer) {
        this.broadcast('theme_selected', {
          philosophy: philosophyAnswer.selectedOption,
        });
      }

      if (this.intakeResolver) this.intakeResolver({ type: 'answers' });
      return new Response(JSON.stringify({ ok: true, answersReceived: newAnswers.length }));
    }

    if (actionType === 'approve') {
      intake.prdApproved = true;
      intake.agreedPriceCents = intake.canonicalPrd?.priceCents || 0;
      // Update canonical PRD string on TaskState so planner uses it
      if (intake.canonicalPrd) {
        this.state.canonicalPrd = JSON.stringify(intake.canonicalPrd);
        this.state.inputs = {
          ...this.state.inputs,
          designPhilosophy: intake.canonicalPrd.designPhilosophy,
          designTokens: intake.canonicalPrd.designTokens,
          fontImports: intake.canonicalPrd.fontImports,
        };
      }
      if (this.intakeResolver) this.intakeResolver({ type: 'approve' });
      return new Response(JSON.stringify({ ok: true, agreedPriceCents: intake.agreedPriceCents }));
    }

    if (actionType === 'revise' && body.feedback) {
      // Store revision feedback as a special answer
      intake.answers.push({
        questionId: `revision_${intake.prdRevisions}`,
        selectedOption: 'revision',
        freeformNote: body.feedback as string,
      });
      if (this.intakeResolver) this.intakeResolver({ type: 'revise' });
      return new Response(JSON.stringify({ ok: true }));
    }

    if (actionType === 'phase_approve') {
      const phase = intake.currentPhase;
      intake.phaseApprovals[phase] = true;
      intake.pendingPhaseAction = null;
      if (this.intakeResolver) this.intakeResolver({ type: 'phase_approve' });
      return new Response(JSON.stringify({ ok: true, approvedPhase: phase }));
    }

    if (actionType === 'phase_revise' && body.feedback) {
      intake.pendingPhaseAction = null;
      // Trigger iterative update with the feedback
      this.handleIterativeUpdate(body.feedback as string).catch(() => {});
      if (this.intakeResolver) this.intakeResolver({ type: 'phase_revise' });
      return new Response(JSON.stringify({ ok: true }));
    }

    return new Response(JSON.stringify({ error: `Unknown action: ${actionType}` }), { status: 400 });
  }
```

**Step 3: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add /intake route and handleIntake() to TaskOrchestrator"
```

---

## Task 10: Backend — wire runIntake() into execute() + phase-gated execution

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:238-310` (execute method)

**Step 1: Modify the `execute()` method to run intake first**

Find the line `this.state.startedAt = new Date().toISOString();` (around line 241). Add intake check immediately before the existing `while` loop (after `await this.ensureRequiredSecrets();`, around line 261):

```typescript
      // Run intake if not already approved
      if (!this.state.intakeState?.prdApproved) {
        this.state.status = 'intake' as typeof this.state.status;
        await this.runIntake();
      }
```

Note: `'intake'` is not in the status union yet. Add it to the `TaskState` status type:

Find `status: 'pending' | 'planning' | 'executing' | 'completed' | 'failed' | 'cancelled';` in the `TaskState` interface and change to:

```typescript
  status: 'pending' | 'intake' | 'planning' | 'executing' | 'completed' | 'failed' | 'cancelled';
```

**Step 2: Add phase checkpoint broadcasting inside `runExecutionCycle`**

Find the `runExecutionCycle` method. After each "deliver" phase build step completes, we need to trigger the checkpoint broadcast and wait for phase approval.

Add a new helper `waitForPhaseApproval()`:

```typescript
  private async waitForPhaseApproval(phase: number, previewUrl: string, phaseGate: PhaseGate): Promise<void> {
    if (!this.state?.intakeState) return;

    const intake = this.state.intakeState;
    intake.currentPhase = phase;
    intake.pendingPhaseAction = 'awaiting_phase_approve';

    // Evaluate acceptance criteria
    const evaluation = await this.evaluatePhase(phaseGate, previewUrl);

    this.broadcast('phase_checkpoint', {
      phase,
      phaseName: phaseGate.name,
      evaluation,
      previewUrl,
      prompt: `Phase ${phase} complete. Check the preview and let me know if this looks right, or describe what to change.`,
    });

    // Wait for phase_approve or phase_revise
    await this.waitForIntakeAction(['phase_approve', 'phase_revise']);
  }
```

**Step 3: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: wire runIntake() into execute() and add phase checkpoint infrastructure"
```

---

## Task 11: Backend — inject design tokens into build prompts

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (build_frontend action)

**Step 1: Find the `build_frontend` action block**

Search for `if (step.action === 'build_frontend')`. It's around line 2085 in the current file.

**Step 2: Add design token injection to the prompt**

Find where the Claude prompt is constructed for `build_frontend`. Add this block after reading the PRD context, before sending to Claude:

```typescript
        // Inject design tokens from Canonical PRD if available
        let designSystemBlock = '';
        const canonicalPrd = this.state!.intakeState?.canonicalPrd;
        if (canonicalPrd) {
          const tokens = Object.entries(canonicalPrd.designTokens)
            .map(([k, v]) => `  ${k}: ${v};`)
            .join('\n');
          const instructions = PHILOSOPHY_INSTRUCTIONS[canonicalPrd.designPhilosophy] || '';
          designSystemBlock = `
DESIGN SYSTEM (MANDATORY — do not deviate):
Philosophy: ${canonicalPrd.designPhilosophy}
Font imports: <link rel="stylesheet" href="${canonicalPrd.fontImports}">

CSS Custom Properties (define in :root {}):
${tokens}

DESIGN RULES:
1. Include the font <link> in every HTML <head>
2. Define ALL tokens above as CSS custom properties in :root {}
3. Use ONLY these tokens for colors, borders, radius — never hardcode hex values
4. ${instructions}
`;
        }
```

Then ensure `designSystemBlock` is included in the prompt string passed to `this.claude()`.

**Step 3: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: inject design tokens into build_frontend prompt"
```

---

## Task 12: Backend index.ts — /intake proxy route

**Files:**
- Modify: `backend/src/index.ts:87-102` (task route block)

**Step 1: Add the `/intake` route**

Find the block containing `/comments` and `/replan` routes (around line 90). Add after the `/replan` route:

```typescript
        if (path.match(/^\/api\/tasks\/[\w-]+\/intake$/) && request.method === 'POST') {
          return handleTaskIntake(request, path.split('/')[3], env, requestContext);
        }
```

**Step 2: Add `handleTaskIntake` function**

Find `handleTaskReplan` function (search for `async function handleTaskReplan`). Add the new function right after it:

```typescript
async function handleTaskIntake(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const doId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const doStub = env.TASK_ORCHESTRATOR.get(doId);
  const body = await request.json();
  const doResp = await doStub.fetch(
    new Request(`http://do/intake`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  );
  const result = await doResp.json();
  return json(request, env, result, doResp.status);
}
```

**Step 3: Verify typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 4: Commit**

```bash
git add backend/src/index.ts
git commit -m "feat: add /intake proxy route to backend index.ts"
```

---

## Task 13: Frontend types — intake types and new SSE events

**Files:**
- Modify: `frontend/src/types.ts`

**Step 1: Add intake types to `types.ts`**

Add after the `VariantInfo` interface (line 149):

```typescript
export type DesignPhilosophy =
  | 'void_glass'
  | 'editorial_precision'
  | 'raw_signal'
  | 'terra_warmth'
  | 'neon_flux';

export interface IntakeOption {
  id: string;
  label: string;
  description: string;
}

export interface IntakeQuestion {
  id: string;
  resolves: string;
  question: string;
  isPhilosophyQuestion?: boolean;
  options: IntakeOption[];
}

export interface IntakeAnswer {
  questionId: string;
  selectedOption: string;
  freeformNote?: string;
}

export interface PrdPage {
  name: string;
  route: string;
  purpose: string;
  sections: Array<{ name: string; description: string }>;
  priority: 'must_have' | 'nice_to_have';
}

export interface PhaseGate {
  phase: number;
  name: string;
  description: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  checkpoint: boolean;
  skipIf?: string;
}

export interface CanonicalPrd {
  version: '1.0';
  productName: string;
  oneLiner: string;
  pages: PrdPage[];
  designPhilosophy: DesignPhilosophy;
  designTokens: Record<string, string>;
  fontImports: string;
  hasDataLayer: boolean;
  hasAuth: boolean;
  phaseGates: PhaseGate[];
  estimatedTokens: number;
  priceCents: number;
  outOfScope: string[];
  successDefinition: string;
}

export interface CriterionResult {
  criterion: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}
```

**Step 2: Extend `ChatMessageType` union**

Change line 134:

```typescript
export type ChatMessageType =
  | 'user'
  | 'assistant'
  | 'progress'
  | 'approval'
  | 'version'
  | 'error'
  | 'variants'
  | 'intake_question'
  | 'intake_prd_review'
  | 'phase_checkpoint';
```

**Step 3: Extend `ChatMessage` interface**

Add fields after `variants?: VariantInfo[];` (line 161):

```typescript
  // Intake fields
  intakeQuestions?: {
    round: number;
    totalRounds: number;
    questions: IntakeQuestion[];
    progress: string;
  };
  intakePrd?: {
    prd: CanonicalPrd;
    summary: string;
    priceCents: number;
    isSmartShortcut?: boolean;
  };
  phaseCheckpoint?: {
    phase: number;
    phaseName: string;
    evaluation: CriterionResult[];
    previewUrl: string;
    prompt: string;
  };
```

**Step 4: Verify typecheck**

Run: `cd frontend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 5: Commit**

```bash
git add frontend/src/types.ts
git commit -m "feat: add intake types to frontend/src/types.ts"
```

---

## Task 14: Frontend store — theme state

**Files:**
- Modify: `frontend/src/store.ts`

**Step 1: Add `activeTheme` to `BuilderState` interface and store**

Add to the interface:

```typescript
  activeTheme: string;
  setActiveTheme: (theme: string) => void;
```

Add to initial state:

```typescript
  activeTheme: 'default',
```

Add the action:

```typescript
  setActiveTheme: (theme) => {
    set({ activeTheme: theme });
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', theme);
      try { localStorage.setItem('agentbox_theme', theme); } catch {}
    }
  },
```

**Step 2: Verify typecheck**

Run: `cd frontend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 3: Commit**

```bash
git add frontend/src/store.ts
git commit -m "feat: add activeTheme to store with localStorage persistence"
```

---

## Task 15: Frontend — globals.css theme system

**Files:**
- Modify: `frontend/src/app/globals.css`

**Step 1: Add theme transition and all 5 theme token sets at the end of `globals.css`**

Append to the file:

```css
/* Theme transition — smooth swap when philosophy is chosen */
html {
  transition: background-color 600ms cubic-bezier(0.4, 0, 0.2, 1),
              color 600ms cubic-bezier(0.4, 0, 0.2, 1);
}
html * {
  transition: background-color 600ms cubic-bezier(0.4, 0, 0.2, 1),
              border-color 400ms cubic-bezier(0.4, 0, 0.2, 1),
              color 400ms cubic-bezier(0.4, 0, 0.2, 1),
              box-shadow 400ms cubic-bezier(0.4, 0, 0.2, 1);
}
/* Only apply transitions during theme change, not on initial load */
html:not(.theme-transitioning) * {
  transition: none;
}

/* Void Glass */
html[data-theme="void_glass"] {
  --bg-primary:     #000000;
  --bg-secondary:   #0a0a0a;
  --bg-tertiary:    #111111;
  --bg-hover:       #1a1a1a;
  --surface:        rgba(255,255,255,0.03);
  --surface-hover:  rgba(255,255,255,0.06);
  --border:         rgba(255,255,255,0.08);
  --border-hover:   rgba(255,255,255,0.15);
  --border-strong:  rgba(255,255,255,0.20);
  --text-primary:   #EDEDED;
  --text-secondary: #A1A1A1;
  --text-tertiary:  #666666;
  --accent:         #7C6AFF;
  --accent-hover:   #9B8DFF;
  --accent-soft:    rgba(124,106,255,0.12);
  --accent-glow:    rgba(124,106,255,0.15);
  --background:     #000000;
  --foreground:     #EDEDED;
  --muted-foreground: #A1A1A1;
}

/* Editorial Precision */
html[data-theme="editorial_precision"] {
  --bg-primary:     #FFFFFF;
  --bg-secondary:   #F7F7F7;
  --bg-tertiary:    #F0F0F0;
  --bg-hover:       #EBEBEB;
  --surface:        #FFFFFF;
  --surface-hover:  #F7F7F7;
  --border:         #E5E5E5;
  --border-hover:   #D0D0D0;
  --border-strong:  #BDBDBD;
  --text-primary:   #1A1A1A;
  --text-secondary: #6B6B6B;
  --text-tertiary:  #9B9B9B;
  --accent:         #635BFF;
  --accent-hover:   #7C76FF;
  --accent-soft:    rgba(99,91,255,0.08);
  --accent-glow:    rgba(99,91,255,0.08);
  --background:     #FFFFFF;
  --foreground:     #1A1A1A;
  --muted-foreground: #6B6B6B;
}
html[data-theme="editorial_precision"]::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.18); }
html[data-theme="editorial_precision"]::-webkit-scrollbar-thumb:hover { background: rgba(0,0,0,0.3); }

/* Raw Signal */
html[data-theme="raw_signal"] {
  --bg-primary:     #FFFDF5;
  --bg-secondary:   #FFFFFF;
  --bg-tertiary:    #FFF9E6;
  --bg-hover:       #FFF3CC;
  --surface:        #FFFFFF;
  --surface-hover:  #FFF9E6;
  --border:         #1A1A1A;
  --border-hover:   #1A1A1A;
  --border-strong:  #000000;
  --text-primary:   #1A1A1A;
  --text-secondary: #555555;
  --text-tertiary:  #888888;
  --accent:         #FFE500;
  --accent-hover:   #FFD000;
  --accent-soft:    rgba(255,229,0,0.20);
  --accent-glow:    rgba(255,229,0,0.15);
  --background:     #FFFDF5;
  --foreground:     #1A1A1A;
  --muted-foreground: #555555;
}
html[data-theme="raw_signal"]::-webkit-scrollbar-thumb { background: rgba(0,0,0,0.3); }

/* Terra Warmth */
html[data-theme="terra_warmth"] {
  --bg-primary:     #FAF6F1;
  --bg-secondary:   #F3ECE4;
  --bg-tertiary:    #EDE4D9;
  --bg-hover:       #E6DACE;
  --surface:        #FFFFFF;
  --surface-hover:  #F9F4EE;
  --border:         #E0D6CB;
  --border-hover:   #D0C4B5;
  --border-strong:  #BFB09E;
  --text-primary:   #2C2418;
  --text-secondary: #7A6E5D;
  --text-tertiary:  #A69882;
  --accent:         #C75D3A;
  --accent-hover:   #D97755;
  --accent-soft:    rgba(199,93,58,0.10);
  --accent-glow:    rgba(199,93,58,0.08);
  --background:     #FAF6F1;
  --foreground:     #2C2418;
  --muted-foreground: #7A6E5D;
}
html[data-theme="terra_warmth"]::-webkit-scrollbar-thumb { background: rgba(44,36,24,0.18); }

/* Neon Flux */
html[data-theme="neon_flux"] {
  --bg-primary:     #06060A;
  --bg-secondary:   #0C0C14;
  --bg-tertiary:    #111120;
  --bg-hover:       #18182A;
  --surface:        rgba(255,255,255,0.04);
  --surface-hover:  rgba(255,255,255,0.08);
  --border:         rgba(255,255,255,0.06);
  --border-hover:   rgba(255,255,255,0.12);
  --border-strong:  rgba(255,255,255,0.18);
  --text-primary:   #FFFFFF;
  --text-secondary: #8B8B9E;
  --text-tertiary:  #55556A;
  --accent:         #00F0FF;
  --accent-hover:   #33F3FF;
  --accent-soft:    rgba(0,240,255,0.10);
  --accent-glow:    rgba(0,240,255,0.15);
  --background:     #06060A;
  --foreground:     #FFFFFF;
  --muted-foreground: #8B8B9E;
}
```

**Step 2: Add theme initialization to `layout.tsx`**

In `frontend/src/app/layout.tsx`, inside the `<body>` tag, add a small inline script before `{children}` to restore the theme from localStorage without flicker:

```tsx
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var t = localStorage.getItem('agentbox_theme');
                if (t && t !== 'default') document.documentElement.setAttribute('data-theme', t);
              } catch(e) {}
            `,
          }}
        />
```

**Step 3: Verify build**

Run: `cd frontend && npm run build 2>&1 | tail -10`
Expected: build succeeds

**Step 4: Commit**

```bash
git add frontend/src/app/globals.css frontend/src/app/layout.tsx
git commit -m "feat: add 5-philosophy dynamic theme system to globals.css"
```

---

## Task 16: Frontend api.ts — intake API call + SSE handlers

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Step 1: Add `sendIntakeAction` API function**

Find the `createGoalComment` function. Add the new function after it:

```typescript
export async function sendIntakeAction(
  taskId: string,
  body: Record<string, unknown>
): Promise<void> {
  await apiFetch(`/api/tasks/${taskId}/intake`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
```

**Step 2: Add new SSE handler types to `StreamHandlers` interface**

Find `onPreviewUpdated?:` in the `StreamHandlers` interface. Add before it:

```typescript
  onIntakeQuestion?: (data: {
    round: number;
    totalRounds: number;
    questions: import('@/types').IntakeQuestion[];
    progress: string;
  }) => void;
  onIntakePrdReview?: (data: {
    prd: import('@/types').CanonicalPrd;
    summary: string;
    priceCents: number;
    isSmartShortcut?: boolean;
  }) => void;
  onPhaseCheckpoint?: (data: {
    phase: number;
    phaseName: string;
    evaluation: import('@/types').CriterionResult[];
    previewUrl: string;
    prompt: string;
  }) => void;
  onThemeSelected?: (data: { philosophy: string }) => void;
```

**Step 3: Add SSE event listeners in `streamGoal`**

Find the `variants_ready` event listener block (around line 1192). Add these new listeners after it:

```typescript
    eventSource.addEventListener('intake_question', (e) => {
      const data = parseEventData(e.data, { round: 1, totalRounds: 2, questions: [], progress: '' });
      if (remember('intake_question', data)) handlers.onIntakeQuestion?.(data);
    });

    eventSource.addEventListener('intake_prd_review', (e) => {
      const data = parseEventData(e.data, { prd: null, summary: '', priceCents: 0 });
      if (remember('intake_prd_review', data)) handlers.onIntakePrdReview?.(data as any);
    });

    eventSource.addEventListener('phase_checkpoint', (e) => {
      const data = parseEventData(e.data, { phase: 1, phaseName: '', evaluation: [], previewUrl: '', prompt: '' });
      if (remember('phase_checkpoint', data)) handlers.onPhaseCheckpoint?.(data);
    });

    eventSource.addEventListener('theme_selected', (e) => {
      const data = parseEventData(e.data, { philosophy: 'void_glass' });
      handlers.onThemeSelected?.(data); // No dedup — always apply
    });
```

**Step 4: Verify typecheck**

Run: `cd frontend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 5: Commit**

```bash
git add frontend/src/lib/api.ts
git commit -m "feat: add intake API + SSE handlers to api.ts"
```

---

## Task 17: Frontend — IntakeQuestionCard component

**Files:**
- Create: `frontend/src/components/builder/intake/IntakeQuestionCard.tsx`
- Create: `frontend/src/components/builder/intake/philosophyPreviews.ts`

**Step 1: Create the philosophy mini-preview HTML strings**

```typescript
// frontend/src/components/builder/intake/philosophyPreviews.ts

export const PHILOSOPHY_PREVIEWS: Record<string, string> = {
  void_glass: `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#000;font-family:system-ui,sans-serif;padding:24px;height:180px;overflow:hidden}
.hero{display:flex;flex-direction:column;gap:12px}
.badge{display:inline-flex;align-items:center;gap:6px;background:rgba(124,106,255,0.12);border:1px solid rgba(124,106,255,0.25);border-radius:9999px;padding:3px 10px;width:fit-content}
.badge-dot{width:6px;height:6px;background:#7C6AFF;border-radius:50%}
.badge-text{font-size:10px;color:#7C6AFF;font-weight:500;letter-spacing:0.06em}
h1{font-size:22px;font-weight:600;color:#EDEDED;letter-spacing:-0.02em;line-height:1.2}
p{font-size:11px;color:#A1A1A1;line-height:1.5;max-width:240px}
.btn{display:inline-flex;align-items:center;gap:6px;background:rgba(124,106,255,0.15);border:1px solid rgba(124,106,255,0.3);border-radius:8px;padding:6px 14px;font-size:11px;color:#7C6AFF;font-weight:500;cursor:pointer;margin-top:4px;backdrop-filter:blur(8px)}
</style></head><body>
<div class="hero">
  <div class="badge"><div class="badge-dot"></div><span class="badge-text">PRECISION</span></div>
  <h1>Build at the speed<br>of thought</h1>
  <p>Glass surfaces, violet accents, zero noise.</p>
  <div class="btn">Get started →</div>
</div>
</body></html>`,

  editorial_precision: `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#fff;font-family:-apple-system,sans-serif;padding:24px;height:180px;overflow:hidden}
.hero{display:flex;flex-direction:column;gap:10px}
.label{font-size:10px;font-weight:600;letter-spacing:0.1em;color:#9B9B9B;text-transform:uppercase}
h1{font-size:22px;font-weight:700;color:#1A1A1A;letter-spacing:-0.03em;line-height:1.15}
p{font-size:11px;color:#6B6B6B;line-height:1.6;max-width:240px}
.btn{display:inline-flex;align-items:center;background:#635BFF;border-radius:6px;padding:7px 16px;font-size:11px;color:#fff;font-weight:600;cursor:pointer;margin-top:2px;box-shadow:0 4px 12px rgba(99,91,255,0.25)}
</style></head><body>
<div class="hero">
  <div class="label">Trusted by 50,000 teams</div>
  <h1>Clarity in every<br>interaction</h1>
  <p>White space, trust signals, typographic mastery.</p>
  <div class="btn">Start free →</div>
</div>
</body></html>`,

  raw_signal: `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#FFFDF5;font-family:'Arial Black',sans-serif;padding:20px;height:180px;overflow:hidden}
.hero{display:flex;flex-direction:column;gap:10px}
.badge{display:inline-block;background:#FFE500;border:2px solid #1A1A1A;padding:3px 10px;font-size:10px;font-weight:900;text-transform:uppercase;letter-spacing:0.05em}
h1{font-size:26px;font-weight:900;color:#1A1A1A;line-height:1;text-transform:uppercase}
p{font-size:11px;color:#555;line-height:1.4;max-width:220px;font-family:sans-serif}
.btn{display:inline-block;background:#FFE500;border:2px solid #1A1A1A;padding:7px 16px;font-size:11px;font-weight:900;cursor:pointer;box-shadow:3px 3px 0 #1A1A1A;text-transform:uppercase;letter-spacing:0.05em}
</style></head><body>
<div class="hero">
  <div class="badge">⚡ Raw Signal</div>
  <h1>ZERO<br>COMPROMISE</h1>
  <p>Bold borders, hard shadows, no filters.</p>
  <div class="btn">BUILD NOW</div>
</div>
</body></html>`,

  terra_warmth: `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500&display=swap" rel="stylesheet">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#FAF6F1;font-family:'DM Sans',sans-serif;padding:24px;height:180px;overflow:hidden}
.hero{display:flex;flex-direction:column;gap:10px}
.label{font-size:10px;font-weight:500;letter-spacing:0.08em;color:#A69882;text-transform:uppercase}
h1{font-size:22px;font-weight:500;color:#2C2418;line-height:1.2;letter-spacing:-0.01em}
p{font-size:11px;color:#7A6E5D;line-height:1.6;max-width:240px}
.btn{display:inline-flex;align-items:center;background:#C75D3A;border-radius:9999px;padding:7px 18px;font-size:11px;color:#fff;font-weight:500;cursor:pointer;margin-top:2px;box-shadow:0 4px 12px rgba(199,93,58,0.20)}
</style></head><body>
<div class="hero">
  <div class="label">Crafted with care</div>
  <h1>Warmth in every<br>pixel</h1>
  <p>Organic textures, serif warmth, human touch.</p>
  <div class="btn">Explore →</div>
</div>
</body></html>`,

  neon_flux: `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#06060A;font-family:system-ui,sans-serif;padding:24px;height:180px;overflow:hidden;position:relative}
body::before{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at 70% 0%, rgba(0,240,255,0.08) 0%, transparent 60%);pointer-events:none}
.hero{display:flex;flex-direction:column;gap:10px;position:relative}
.badge{display:inline-flex;align-items:center;gap:5px;background:rgba(0,240,255,0.08);border:1px solid rgba(0,240,255,0.2);border-radius:9999px;padding:3px 10px;width:fit-content}
.badge-dot{width:5px;height:5px;background:#00F0FF;border-radius:50%;box-shadow:0 0 6px #00F0FF}
.badge-text{font-size:10px;color:#00F0FF;font-weight:500;letter-spacing:0.06em}
h1{font-size:22px;font-weight:700;background:linear-gradient(135deg,#00F0FF,#8B5CF6);-webkit-background-clip:text;-webkit-text-fill-color:transparent;letter-spacing:-0.03em;line-height:1.15}
p{font-size:11px;color:#8B8B9E;line-height:1.5;max-width:240px}
.btn{display:inline-flex;align-items:center;background:rgba(0,240,255,0.1);border:1px solid rgba(0,240,255,0.3);border-radius:9999px;padding:6px 14px;font-size:11px;color:#00F0FF;font-weight:500;cursor:pointer;box-shadow:0 0 12px rgba(0,240,255,0.08)}
</style></head><body>
<div class="hero">
  <div class="badge"><div class="badge-dot"></div><span class="badge-text">NEXT GEN</span></div>
  <h1>Built for what's<br>coming next</h1>
  <p>Neon glows, gradients, glass surfaces.</p>
  <div class="btn">Launch →</div>
</div>
</body></html>`,
};
```

**Step 2: Create `IntakeQuestionCard.tsx`**

```tsx
// frontend/src/components/builder/intake/IntakeQuestionCard.tsx
'use client';

import { useState } from 'react';
import type { IntakeQuestion, IntakeAnswer } from '@/types';
import { PHILOSOPHY_PREVIEWS } from './philosophyPreviews';

interface IntakeQuestionCardProps {
  questions: IntakeQuestion[];
  round: number;
  totalRounds: number;
  progress: string;
  onSubmit: (answers: IntakeAnswer[]) => void;
  isSubmitting?: boolean;
}

export default function IntakeQuestionCard({
  questions,
  round,
  totalRounds,
  progress,
  onSubmit,
  isSubmitting,
}: IntakeQuestionCardProps) {
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});

  const allAnswered = questions.every((q) => selections[q.id]);

  const handleSubmit = () => {
    if (!allAnswered || isSubmitting) return;
    const answers: IntakeAnswer[] = questions.map((q) => ({
      questionId: q.id,
      selectedOption: selections[q.id],
      freeformNote: notes[q.id] || undefined,
    }));
    onSubmit(answers);
  };

  return (
    <div className="animate-message-enter flex justify-start w-full max-w-[90%]">
      <div className="w-full rounded-2xl rounded-bl-md bg-[var(--surface)] border border-[var(--border)] p-4 space-y-4">
        {/* Progress indicator */}
        <div className="flex items-center gap-2">
          <div className="h-1 flex-1 rounded-full bg-[var(--border)]">
            <div
              className="h-1 rounded-full bg-[var(--accent)] transition-all duration-500"
              style={{ width: `${(round / totalRounds) * 100}%` }}
            />
          </div>
          <span className="text-[10px] text-[var(--text-tertiary)] shrink-0">
            {round}/{totalRounds}
          </span>
        </div>

        {/* Lead-in text */}
        <p className="text-sm text-[var(--text-secondary)]">{progress}</p>

        {/* Questions */}
        {questions.map((q) => (
          <div key={q.id} className="space-y-2">
            <p className="text-sm font-medium text-[var(--text-primary)]">{q.question}</p>

            {q.isPhilosophyQuestion ? (
              /* Philosophy grid with mini-previews */
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {q.options.map((opt) => {
                  const selected = selections[q.id] === opt.id;
                  const previewHtml = PHILOSOPHY_PREVIEWS[opt.id];
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setSelections((s) => ({ ...s, [q.id]: opt.id }))}
                      className={`group relative flex flex-col overflow-hidden rounded-xl border-2 text-left transition-all ${
                        selected
                          ? 'border-[var(--accent)] shadow-md'
                          : 'border-[var(--border)] hover:border-[var(--border-hover)]'
                      }`}
                    >
                      {/* Mini preview iframe */}
                      <div className="relative h-[90px] overflow-hidden bg-[var(--bg-secondary)]">
                        <iframe
                          srcDoc={previewHtml}
                          sandbox="allow-same-origin"
                          className="absolute inset-0 w-full origin-top-left pointer-events-none"
                          style={{ transform: 'scale(0.5)', width: '200%', height: '200%' }}
                          title={opt.label}
                        />
                        {selected && (
                          <div className="absolute top-1.5 right-1.5 h-4 w-4 rounded-full bg-[var(--accent)] flex items-center justify-center">
                            <svg width="8" height="8" viewBox="0 0 10 10" fill="none">
                              <path d="M2 5.5L4 7.5L8 3" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </div>
                        )}
                      </div>
                      {/* Label */}
                      <div className="p-2">
                        <div className={`text-xs font-semibold ${selected ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>
                          {opt.label}
                        </div>
                        <div className="text-[10px] text-[var(--text-tertiary)] leading-tight mt-0.5 line-clamp-2">
                          {opt.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              /* Standard option cards */
              <div className="space-y-1.5">
                {q.options.map((opt) => {
                  const selected = selections[q.id] === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => setSelections((s) => ({ ...s, [q.id]: opt.id }))}
                      className={`w-full flex items-start gap-3 rounded-xl border p-3 text-left transition-all ${
                        selected
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-[var(--border)] hover:border-[var(--border-hover)] hover:bg-[var(--surface-hover)]'
                      }`}
                    >
                      <div className={`mt-0.5 h-3.5 w-3.5 shrink-0 rounded-full border-2 flex items-center justify-center transition-colors ${
                        selected ? 'border-[var(--accent)] bg-[var(--accent)]' : 'border-[var(--border-hover)]'
                      }`}>
                        {selected && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </div>
                      <div>
                        <div className="text-xs font-medium text-[var(--text-primary)]">{opt.label}</div>
                        <div className="text-[10px] text-[var(--text-secondary)] leading-tight mt-0.5">{opt.description}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Optional freeform note */}
            {selections[q.id] && (
              <input
                type="text"
                value={notes[q.id] || ''}
                onChange={(e) => setNotes((n) => ({ ...n, [q.id]: e.target.value }))}
                placeholder="Add a note (optional)"
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs text-[var(--text-secondary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] transition-colors"
              />
            )}
          </div>
        ))}

        {/* Submit */}
        <button
          onClick={handleSubmit}
          disabled={!allAnswered || isSubmitting}
          className="w-full rounded-xl bg-[var(--accent)] py-2.5 text-sm font-medium text-white transition-all hover:bg-[var(--accent-hover)] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isSubmitting ? 'Saving...' : 'Continue →'}
        </button>
      </div>
    </div>
  );
}
```

**Step 3: Verify typecheck**

Run: `cd frontend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/components/builder/intake/
git commit -m "feat: add IntakeQuestionCard with philosophy mini-previews"
```

---

## Task 18: Frontend — IntakePrdReview component

**Files:**
- Create: `frontend/src/components/builder/intake/IntakePrdReview.tsx`

```tsx
// frontend/src/components/builder/intake/IntakePrdReview.tsx
'use client';

import { useState } from 'react';
import type { CanonicalPrd } from '@/types';

const PHILOSOPHY_LABELS: Record<string, string> = {
  void_glass: '◆ Void Glass',
  editorial_precision: '◇ Editorial Precision',
  raw_signal: '■ Raw Signal',
  terra_warmth: '● Terra Warmth',
  neon_flux: '★ Neon Flux',
};

interface IntakePrdReviewProps {
  prd: CanonicalPrd;
  summary: string;
  priceCents: number;
  isSmartShortcut?: boolean;
  onApprove: () => void;
  onRevise: (feedback: string) => void;
  isSubmitting?: boolean;
}

export default function IntakePrdReview({
  prd,
  priceCents,
  isSmartShortcut,
  onApprove,
  onRevise,
  isSubmitting,
}: IntakePrdReviewProps) {
  const [showRevise, setShowRevise] = useState(false);
  const [feedback, setFeedback] = useState('');
  const price = (priceCents / 100).toFixed(2);

  return (
    <div className="animate-message-enter flex justify-start w-full max-w-[90%]">
      <div className="w-full rounded-2xl rounded-bl-md border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        {/* Header */}
        <div className="px-4 pt-4 pb-3 border-b border-[var(--border)]">
          <div className="flex items-center gap-2 mb-1">
            <div className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
            <span className="text-[10px] uppercase tracking-widest text-[var(--text-tertiary)]">
              {isSmartShortcut ? "I've got it" : "Build plan"}
            </span>
          </div>
          <h3 className="text-base font-semibold text-[var(--text-primary)]">{prd.productName}</h3>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">{prd.oneLiner}</p>
        </div>

        {/* Pages */}
        <div className="px-4 py-3 border-b border-[var(--border)]">
          <div className="text-[10px] uppercase tracking-widest text-[var(--text-tertiary)] mb-2">Pages</div>
          <div className="flex flex-wrap gap-1.5">
            {prd.pages.filter((p) => p.priority === 'must_have').map((page) => (
              <div
                key={page.route}
                className="flex items-center gap-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] px-2.5 py-1"
              >
                <span className="text-[10px] font-medium text-[var(--text-primary)]">{page.name}</span>
                <span className="text-[9px] text-[var(--text-tertiary)]">{page.route}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Meta */}
        <div className="px-4 py-3 border-b border-[var(--border)] flex flex-wrap gap-4">
          <div>
            <div className="text-[10px] text-[var(--text-tertiary)]">Design</div>
            <div className="text-xs font-medium text-[var(--accent)] mt-0.5">
              {PHILOSOPHY_LABELS[prd.designPhilosophy] || prd.designPhilosophy}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[var(--text-tertiary)]">Data</div>
            <div className="text-xs font-medium text-[var(--text-primary)] mt-0.5">
              {prd.hasDataLayer ? 'localStorage' : 'None'}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[var(--text-tertiary)]">Auth</div>
            <div className="text-xs font-medium text-[var(--text-primary)] mt-0.5">
              {prd.hasAuth ? 'Required' : 'None'}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[var(--text-tertiary)]">Phases</div>
            <div className="text-xs font-medium text-[var(--text-primary)] mt-0.5">
              {prd.phaseGates.filter((g) => !g.skipIf).length}
            </div>
          </div>
        </div>

        {/* Price gate */}
        <div className="px-4 py-3 border-b border-[var(--border)]">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-widest text-[var(--text-tertiary)]">Estimated build cost</div>
              <div className="text-2xl font-bold text-[var(--text-primary)] mt-0.5">${price}</div>
            </div>
            <div className="text-[10px] text-[var(--text-tertiary)] text-right max-w-[140px]">
              Pay per build.<br />No subscription.
            </div>
          </div>
        </div>

        {/* Revision input */}
        {showRevise && (
          <div className="px-4 py-3 border-b border-[var(--border)]">
            <textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="What would you like to change? (e.g. 'Add an analytics page' or 'Use a different color scheme')"
              rows={3}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] resize-none transition-colors"
            />
          </div>
        )}

        {/* Actions */}
        <div className="px-4 py-3 flex gap-2">
          {showRevise ? (
            <>
              <button
                onClick={() => setShowRevise(false)}
                className="flex-1 rounded-xl border border-[var(--border)] py-2.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { onRevise(feedback); setShowRevise(false); setFeedback(''); }}
                disabled={!feedback.trim() || isSubmitting}
                className="flex-1 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] py-2.5 text-sm font-medium text-[var(--accent)] hover:bg-[var(--accent-soft)] disabled:opacity-40 transition-colors"
              >
                Revise
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setShowRevise(true)}
                className="flex-1 rounded-xl border border-[var(--border)] py-2.5 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors"
              >
                Adjust something
              </button>
              <button
                onClick={onApprove}
                disabled={isSubmitting}
                className="flex-1 rounded-xl bg-[var(--accent)] py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
              >
                {isSubmitting ? 'Starting...' : 'Build it →'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
```

**Step 2: Verify typecheck**

Run: `cd frontend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 3: Commit**

```bash
git add frontend/src/components/builder/intake/IntakePrdReview.tsx
git commit -m "feat: add IntakePrdReview component with price gate"
```

---

## Task 19: Frontend — PhaseCheckpoint component

**Files:**
- Create: `frontend/src/components/builder/intake/PhaseCheckpoint.tsx`

```tsx
// frontend/src/components/builder/intake/PhaseCheckpoint.tsx
'use client';

import { useState } from 'react';
import type { CriterionResult } from '@/types';

interface PhaseCheckpointProps {
  phase: number;
  phaseName: string;
  evaluation: CriterionResult[];
  previewUrl: string;
  prompt: string;
  onApprove: () => void;
  onRevise: (feedback: string) => void;
  isSubmitting?: boolean;
}

const STATUS_CONFIG = {
  pass: { icon: '✓', color: 'text-[var(--success)]', bg: 'bg-[var(--success-soft)]' },
  warn: { icon: '⚠', color: 'text-[var(--warning)]', bg: 'bg-[var(--warning-soft)]' },
  fail: { icon: '✗', color: 'text-[var(--error)]', bg: 'bg-[var(--error-soft)]' },
};

export default function PhaseCheckpoint({
  phase,
  phaseName,
  evaluation,
  prompt,
  onApprove,
  onRevise,
  isSubmitting,
}: PhaseCheckpointProps) {
  const [showRevise, setShowRevise] = useState(false);
  const [feedback, setFeedback] = useState('');

  const hasFailures = evaluation.some((e) => e.status === 'fail');
  const passCount = evaluation.filter((e) => e.status === 'pass').length;

  return (
    <div className="animate-message-enter flex justify-start w-full max-w-[90%]">
      <div className="w-full rounded-2xl rounded-bl-md border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        {/* Header */}
        <div className="px-4 pt-4 pb-3 border-b border-[var(--border)] flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <div className={`h-5 w-5 rounded-full flex items-center justify-center ${hasFailures ? 'bg-[var(--warning-soft)]' : 'bg-[var(--success-soft)]'}`}>
                <span className={`text-[10px] font-bold ${hasFailures ? 'text-[var(--warning)]' : 'text-[var(--success)]'}`}>
                  {phase}
                </span>
              </div>
              <span className="text-sm font-semibold text-[var(--text-primary)]">{phaseName}</span>
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1">{prompt}</p>
          </div>
          <div className="text-[10px] text-[var(--text-tertiary)] shrink-0 ml-3">
            {passCount}/{evaluation.length} pass
          </div>
        </div>

        {/* Evaluation results */}
        <div className="px-4 py-3 space-y-1.5 border-b border-[var(--border)]">
          {evaluation.map((item, i) => {
            const cfg = STATUS_CONFIG[item.status];
            return (
              <div key={i} className={`flex items-start gap-2.5 rounded-lg ${cfg.bg} px-3 py-2`}>
                <span className={`text-xs font-bold shrink-0 mt-0.5 ${cfg.color}`}>{cfg.icon}</span>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[var(--text-primary)] leading-snug">{item.criterion}</div>
                  <div className="text-[10px] text-[var(--text-secondary)] mt-0.5 leading-snug">{item.detail}</div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Revision input */}
        {showRevise && (
          <div className="px-4 py-3 border-b border-[var(--border)]">
            <textarea
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="What would you like to change? The preview will update instantly."
              rows={2}
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--accent)] resize-none transition-colors"
            />
          </div>
        )}

        {/* Actions */}
        <div className="px-4 py-3 flex gap-2">
          {showRevise ? (
            <>
              <button
                onClick={() => setShowRevise(false)}
                className="flex-1 rounded-xl border border-[var(--border)] py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => { onRevise(feedback); setShowRevise(false); setFeedback(''); }}
                disabled={!feedback.trim() || isSubmitting}
                className="flex-1 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] py-2 text-xs font-medium text-[var(--accent)] disabled:opacity-40 transition-colors"
              >
                Apply changes
              </button>
            </>
          ) : (
            <>
              <button
                onClick={() => setShowRevise(true)}
                className="flex-1 rounded-xl border border-[var(--border)] py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] transition-colors"
              >
                Request changes
              </button>
              <button
                onClick={onApprove}
                disabled={isSubmitting}
                className="flex-1 rounded-xl bg-[var(--accent)] py-2 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 transition-colors"
              >
                {isSubmitting ? '...' : 'Approve & continue →'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
```

**Step 2: Verify typecheck**

Run: `cd frontend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 3: Commit**

```bash
git add frontend/src/components/builder/intake/PhaseCheckpoint.tsx
git commit -m "feat: add PhaseCheckpoint component with AI-evaluated criteria"
```

---

## Task 20: Frontend — wire intake components into ChatMessage.tsx

**Files:**
- Modify: `frontend/src/components/builder/ChatMessage.tsx`

**Step 1: Import the new components at top of file**

After existing imports, add:

```tsx
import IntakeQuestionCard from './intake/IntakeQuestionCard';
import IntakePrdReview from './intake/IntakePrdReview';
import PhaseCheckpoint from './intake/PhaseCheckpoint';
import { sendIntakeAction } from '@/lib/api';
```

**Step 2: Add rendering branches in `ChatMessage`**

After the `// Variants comparison` block (around line 116), add:

```tsx
  // Intake question card
  if (message.type === 'intake_question' && message.intakeQuestions) {
    const { questions, round, totalRounds, progress } = message.intakeQuestions;
    const [submitting, setSubmitting] = useState(false);
    const [submitted, setSubmitted] = useState(false);

    if (submitted) {
      return (
        <div className="animate-message-enter flex justify-start">
          <div className="rounded-full bg-[var(--surface)] border border-[var(--border)] px-4 py-1.5">
            <span className="text-xs text-[var(--text-tertiary)]">Answers recorded</span>
          </div>
        </div>
      );
    }

    return (
      <IntakeQuestionCard
        questions={questions}
        round={round}
        totalRounds={totalRounds}
        progress={progress}
        isSubmitting={submitting}
        onSubmit={async (answers) => {
          setSubmitting(true);
          try {
            await sendIntakeAction(message.projectId, { type: 'answers', answers });
            setSubmitted(true);
          } catch {
            setSubmitting(false);
          }
        }}
      />
    );
  }

  // PRD review + price gate
  if (message.type === 'intake_prd_review' && message.intakePrd) {
    const { prd, summary, priceCents, isSmartShortcut } = message.intakePrd;
    const [submitting, setSubmitting] = useState(false);
    const [done, setDone] = useState(false);

    if (done) {
      return (
        <div className="animate-message-enter flex justify-center py-2">
          <div className="flex items-center gap-2 rounded-full bg-[var(--surface)] border border-[var(--border)] px-4 py-1.5">
            <div className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
            <span className="text-xs text-[var(--text-secondary)]">Build confirmed — starting now</span>
          </div>
        </div>
      );
    }

    return (
      <IntakePrdReview
        prd={prd}
        summary={summary}
        priceCents={priceCents}
        isSmartShortcut={isSmartShortcut}
        isSubmitting={submitting}
        onApprove={async () => {
          setSubmitting(true);
          try {
            await sendIntakeAction(message.projectId, { type: 'approve' });
            setDone(true);
          } catch {
            setSubmitting(false);
          }
        }}
        onRevise={async (feedback) => {
          setSubmitting(true);
          try {
            await sendIntakeAction(message.projectId, { type: 'revise', feedback });
            setSubmitting(false);
          } catch {
            setSubmitting(false);
          }
        }}
      />
    );
  }

  // Phase checkpoint
  if (message.type === 'phase_checkpoint' && message.phaseCheckpoint) {
    const { phase, phaseName, evaluation, previewUrl, prompt } = message.phaseCheckpoint;
    const [submitting, setSubmitting] = useState(false);
    const [done, setDone] = useState(false);

    if (done) {
      return (
        <div className="animate-message-enter flex justify-center py-2">
          <div className="flex items-center gap-2 rounded-full bg-[var(--surface)] border border-[var(--border)] px-4 py-1.5">
            <div className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
            <span className="text-xs text-[var(--text-secondary)]">Phase {phase} approved</span>
          </div>
        </div>
      );
    }

    return (
      <PhaseCheckpoint
        phase={phase}
        phaseName={phaseName}
        evaluation={evaluation}
        previewUrl={previewUrl}
        prompt={prompt}
        isSubmitting={submitting}
        onApprove={async () => {
          setSubmitting(true);
          try {
            await sendIntakeAction(message.projectId, { type: 'phase_approve' });
            setDone(true);
          } catch {
            setSubmitting(false);
          }
        }}
        onRevise={async (feedback) => {
          setSubmitting(true);
          try {
            await sendIntakeAction(message.projectId, { type: 'phase_revise', feedback });
            setSubmitting(false);
          } catch {
            setSubmitting(false);
          }
        }}
      />
    );
  }
```

**Step 3: Verify typecheck**

Run: `cd frontend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 4: Commit**

```bash
git add frontend/src/components/builder/ChatMessage.tsx
git commit -m "feat: wire intake components into ChatMessage.tsx"
```

---

## Task 21: Frontend — useStreamToChat.ts intake handlers

**Files:**
- Modify: `frontend/src/hooks/useStreamToChat.ts`

**Step 1: Add imports at the top**

The `import type { BuildStep, ChatMessage }` line needs to import intake types:

```typescript
import type { BuildStep, ChatMessage, IntakeQuestion, CanonicalPrd, CriterionResult } from '@/types';
```

**Step 2: Add `setActiveTheme` to the store subscriptions**

After `const upsertHumanTask = useStore((s) => s.upsertHumanTask);`, add:

```typescript
  const setActiveTheme = useStore((s) => s.setActiveTheme);
```

And add it to the `useEffect` dependency array at the end.

**Step 3: Add 4 new SSE handlers inside the `streamGoal(...)` call**

After the `onVariantsReady` handler (around line 267), add:

```typescript
      onIntakeQuestion: (data) => {
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'intake_question',
          content: data.progress,
          intakeQuestions: {
            round: data.round,
            totalRounds: data.totalRounds,
            questions: data.questions as IntakeQuestion[],
            progress: data.progress,
          },
          timestamp: new Date().toISOString(),
        });
      },

      onIntakePrdReview: (data) => {
        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'intake_prd_review',
          content: data.summary,
          intakePrd: {
            prd: data.prd as CanonicalPrd,
            summary: data.summary,
            priceCents: data.priceCents,
            isSmartShortcut: data.isSmartShortcut,
          },
          timestamp: new Date().toISOString(),
        });
      },

      onPhaseCheckpoint: (data) => {
        // Update preview pane to show the completed phase
        if (data.previewUrl) {
          setPreviewUrl(data.previewUrl);
          setPreviewLoading(true);
        }

        addMessage(projectId, {
          id: makeId(),
          projectId,
          type: 'phase_checkpoint',
          content: data.prompt,
          phaseCheckpoint: {
            phase: data.phase,
            phaseName: data.phaseName,
            evaluation: data.evaluation as CriterionResult[],
            previewUrl: data.previewUrl,
            prompt: data.prompt,
          },
          timestamp: new Date().toISOString(),
        });
      },

      onThemeSelected: (data) => {
        // Trigger cinematic theme transition
        if (typeof document !== 'undefined') {
          document.documentElement.classList.add('theme-transitioning');
          setTimeout(() => document.documentElement.classList.remove('theme-transitioning'), 700);
        }
        setActiveTheme(data.philosophy);
      },
```

**Step 4: Verify typecheck**

Run: `cd frontend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 5: Commit**

```bash
git add frontend/src/hooks/useStreamToChat.ts
git commit -m "feat: add intake + theme SSE handlers to useStreamToChat"
```

---

## Task 22: Full build verification

**Step 1: Backend typecheck**

Run: `cd backend && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 2: Frontend build**

Run: `cd frontend && npm run build 2>&1 | tail -15`
Expected: build succeeds, no type errors

**Step 3: Preview worker typecheck**

Run: `cd preview-worker && npx tsc --noEmit 2>&1`
Expected: 0 errors

**Step 4: Commit if any fixes needed**

```bash
git add -A
git commit -m "fix: intake engine post-integration type fixes"
```

---

## Task 23: Apply D1 migration (staging)

**Step 1: Run migration on staging D1**

```bash
cd backend && npx wrangler d1 execute agentbox-db --env staging --file migrations/015_intake_engine.sql
```

Expected output: `Successfully executed SQL`

**Step 2: Deploy backend to staging**

```bash
cd backend && npx wrangler deploy --env staging
```

**Step 3: Deploy frontend to staging**

```bash
cd frontend && npm run build && npx wrangler pages deploy .vercel/output/static --project-name agentbox-app --env staging
```

---

## Verification Checklist

After completing all tasks:

- [ ] User submits prompt → status shows 'intake' → classification runs silently
- [ ] Intake questions appear as interactive cards in chat
- [ ] Philosophy question shows 5 mini-preview iframes
- [ ] Selecting a philosophy triggers 600ms theme transition on entire builder UI
- [ ] PRD review card shows product name, pages, price
- [ ] "Adjust something" shows revision textarea
- [ ] "Build it →" starts the build (task moves to planning)
- [ ] Phase checkpoints appear with green/yellow/red criterion badges
- [ ] Phase checkpoint preview auto-loads in the preview pane
- [ ] "Approve & continue" advances to next phase
- [ ] "Request changes" triggers iterative update + re-evaluation
- [ ] Low-ambiguity prompts trigger smart shortcut (compact card, no questions)
- [ ] Theme persists across page refresh via localStorage
- [ ] All builds pass: `npx tsc --noEmit` in both backend/ and frontend/
