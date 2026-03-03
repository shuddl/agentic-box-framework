# Consultative Intake Flow — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the existing build-focused intake with a consultative discovery conversation that understands the user's problem, generates a user-friendly proposal and a hidden technical spec in parallel, supports iterative refinement, and includes PDF download with the completed build.

**Architecture:** The intake now has three acts — discovery questions (problem/context focused), AI synthesis + assumption declaration, then parallel generation of a `UserFacingProposal` (shown) and `CanonicalPrd` (hidden). The user refines the proposal conversationally before approving. On approval they pay (150× token cost), build runs, and on completion a PDF of their proposal is downloadable.

**Tech Stack:** TypeScript, Cloudflare Workers Durable Objects, D1, Stripe, Next.js 14, Zustand, React

---

## Context for the Implementer

The backend lives in `backend/src/orchestrator/TaskOrchestrator.ts` (~5700 lines). The intake flow starts at `runIntake()` (line 2502). The frontend intake cards are in `frontend/src/components/builder/intake/`.

Key current problems this plan fixes:
- `PRICE_PER_TOKEN_CENTS` has an erroneous `* 100` making all prices 100× too high (countdown timer showed $1,800 instead of $18)
- The intake asks build-focused questions (design style, auth, payments) instead of discovery questions (what problem, who are the users)
- The "smart shortcut" skips all conversation for clear requests — every user should go through discovery
- Stripe secrets are not configured (only the wrangler comment exists, no values)
- The frontend `IntakePrdReview.tsx` shows technical details and token counts to non-technical users

**Do not touch** the `runPrdStudioIntake()`, `runGrowthLabIntake()`, `runOperateIntake()`, or `runPitchDeckIntake()` flows — they have their own intake paths and are out of scope.

---

## Task 1: Fix the Pricing Bug

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:240`

**Step 1: Read the current constant**

Line 240 currently reads:
```typescript
const PRICE_PER_TOKEN_CENTS = 0.0008 * 150 * 100;
```
The comment says "converted to cents" but `0.0008` is already in cents per token. The `* 100` is a bug making every build 100× too expensive.

**Step 2: Fix the constant**

Replace line 240 with:
```typescript
/** Price per token in cents: actual API cost (0.0008¢) × 150× markup */
const PRICE_PER_TOKEN_CENTS = 0.0008 * 150; // = 0.12 cents/token
```

**Step 3: Verify the math**

Check that a typical 15,000-token build now prices at ~$18 (not $1,800):
- `15000 * 0.12 = 1800 cents = $18.00` ✓

**Step 4: Type-check**

```bash
cd backend && npx tsc --noEmit
```
Expected: no errors

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "fix: correct pricing — remove erroneous ×100 from PRICE_PER_TOKEN_CENTS"
```

---

## Task 2: Configure Stripe Secrets

**Files:**
- Modify: `frontend/.env.local`
- Run: `wrangler secret put` commands

**Step 1: Add Stripe publishable key to frontend**

In `frontend/.env.local`, add after the existing Clerk lines:
```
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_YOUR_KEY_HERE
```
The user must supply the actual Stripe keys from their Stripe dashboard.

**Step 2: Add backend Stripe secrets via wrangler**

```bash
cd backend
npx wrangler secret put STRIPE_SECRET_KEY
# Enter: sk_live_... when prompted

npx wrangler secret put STRIPE_PUBLISHABLE_KEY
# Enter: pk_live_... when prompted

npx wrangler secret put STRIPE_WEBHOOK_SECRET
# Enter: whsec_... when prompted (from Stripe webhook dashboard)
```

**Step 3: Verify secrets are set**

```bash
npx wrangler secret list
```
Expected output includes: `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`

**Step 4: Register the webhook endpoint in Stripe dashboard**

In Stripe dashboard → Webhooks → Add endpoint:
- URL: `https://api.box.j--a.net/stripe/webhook`
- Events to listen for: `charge.refunded`, `payment_intent.succeeded`

**Step 5: Commit**

```bash
git add frontend/.env.local
git commit -m "config: add Stripe publishable key to frontend env"
```
Note: Do NOT commit the secret key — it stays in wrangler secrets only.

---

## Task 3: Add payment_intent.succeeded to Webhook Handler

**Files:**
- Modify: `backend/src/index.ts:969-995`

The current webhook only handles `charge.refunded`. It needs to also handle `payment_intent.succeeded` to mark payments as confirmed when Stripe async-confirms them.

**Step 1: Read the current webhook handler**

```typescript
// lines 969-995 in index.ts
async function handleStripeWebhook(request: Request, env: Env): Promise<Response> {
  // ... existing code only handles charge.refunded
  if (event.type === 'charge.refunded') {
    // ...
  }
  return new Response('ok');
}
```

**Step 2: Add payment_intent.succeeded handler**

After the existing `charge.refunded` block (before `return new Response('ok')`), add:

```typescript
  if (event.type === 'payment_intent.succeeded') {
    const pi = (event.data.object as { id?: string }).id;
    if (pi) {
      await env.DB.prepare(
        'UPDATE build_payments SET status = ?, updated_at = ? WHERE stripe_payment_intent_id = ? AND status = ?'
      ).bind('succeeded', new Date().toISOString(), pi, 'pending').run();
    }
  }
```

**Step 3: Type-check**

```bash
cd backend && npx tsc --noEmit
```
Expected: no errors

**Step 4: Commit**

```bash
git add backend/src/index.ts
git commit -m "feat: handle payment_intent.succeeded in Stripe webhook"
```

---

## Task 4: Add UserFacingProposal Type and Update IntakeState

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (near line 103, after CanonicalPrd interface)

**Step 1: Add the UserFacingProposal interface**

After the `CanonicalPrd` interface (around line 118), add:

```typescript
interface UserFacingProposal {
  productName: string;
  theIdea: string;           // One paragraph: what it is, the problem, who it's for
  whoItsFor: string;         // Target user description
  whatItDoes: string[];      // Feature list as "You can..." / "Your users can..." sentences
  notIncluded: Array<{ item: string; reason: string }>;  // Out of scope with brief reason
  howWeWillBuildIt: string[]; // Phases as outcome sentences (no technical language)
  whatSuccessLooksLike: string; // Plain-language success definition
  ourAssumptions: string[];  // Explicit list so user can correct gaps
  priceCents: number;
}
```

**Step 2: Add fields to IntakeState interface**

In the `IntakeState` interface (line 149), add two new fields after `prdRevisions`:

```typescript
  userFacingProposal?: UserFacingProposal;
  proposalRevisions: number;
```

**Step 3: Update IntakeState initializer in runIntake()**

At line ~2505 where the intake state is initialized, add the new field:
```typescript
const intake: IntakeState = this.state.intakeState ?? {
  status: 'in_progress',
  answers: [],
  prdApproved: false,
  prdRevisions: 0,
  proposalRevisions: 0,   // ADD THIS
  currentPhase: 0,
  phaseApprovals: {},
  agreedPriceCents: 0,
};
```

**Step 4: Type-check**

```bash
cd backend && npx tsc --noEmit
```
Expected: no errors (may show errors for unimplemented fields — those get fixed in later tasks)

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add UserFacingProposal type and proposalRevisions to IntakeState"
```

---

## Task 5: Add generateConsultationQuestions() Method

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add after `generateIntakeQuestions()` at line 1875)

This replaces the build-focused question generation with discovery questions about the problem and business context. Keep `generateIntakeQuestions()` — it is still used by the pitch deck flow.

**Step 1: Add the new method after line 1875**

```typescript
  /**
   * Generates discovery questions focused on problem and business context.
   * Used in the consultative intake flow for general app builds.
   * These are NOT build questions — no design philosophy, no technical features.
   */
  private async generateConsultationQuestions(
    instruction: string,
    previousAnswers: IntakeAnswer[],
    round: number
  ): Promise<IntakeQuestion[]> {
    const answeredIds = previousAnswers.map((a) => a.questionId);
    const answeredContext = previousAnswers.length > 0
      ? `\nWHAT WE KNOW SO FAR:\n${previousAnswers
          .map((a) => `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (${a.freeformNote})` : ''}`)
          .join('\n')}`
      : '';

    const roundGuidance = round === 1
      ? 'Round 1: Focus on the PROBLEM and the PEOPLE. What pain does this solve? Who experiences it? How do they deal with it today?'
      : 'Round 2: Focus on CONTEXT and GOALS. Is this for personal use, a team, or customers? What does success look like? Any constraints?';

    const response = await this.claude(
      `You are a product consultant helping someone figure out what to build. Ask discovery questions — not build questions.

USER'S IDEA: "${instruction}"
${answeredContext}

${roundGuidance}

Generate 2-3 short, plain-English questions. Do NOT ask about:
- Design style or visual preferences
- Technical features (auth, payments, APIs)
- Database or storage needs
- Deployment or hosting

DO ask about:
- The problem being solved
- Who the users are and what they need
- How they currently handle this pain
- Business model (personal tool vs. product for others)
- What success looks like
- Any constraints or priorities

IMPORTANT: Assume the user is non-technical. Use plain, friendly language.

Respond ONLY with a JSON array (no markdown):
[
  {
    "id": "unique_snake_case_id",
    "resolves": "what this helps us understand",
    "question": "Plain English question?",
    "isPhilosophyQuestion": false,
    "type": "freeform",
    "options": []
  }
]

For questions where options make sense, use type "single_choice" and include 2-4 options.
For open-ended questions, use type "freeform" with empty options array.
Never include a design_philosophy question here.`,
      1200
    );

    let raw: unknown;
    try {
      const text = response.text.trim();
      const start = text.indexOf('[');
      const end = text.lastIndexOf(']');
      raw = start >= 0 && end > start ? JSON.parse(text.slice(start, end + 1)) : [];
    } catch {
      raw = [];
    }

    if (!Array.isArray(raw)) return [];
    return (raw as IntakeQuestion[]).filter((q) => !answeredIds.includes(q.id));
  }
```

**Step 2: Type-check**

```bash
cd backend && npx tsc --noEmit
```

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add generateConsultationQuestions — problem/context discovery"
```

---

## Task 6: Add generateSynthesisMessage() Method

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add after `generateConsultationQuestions`)

This generates the transition message that AgentBox sends before generating the proposal — the moment where it shows the user it understood them and signals what's coming.

**Step 1: Add the method**

```typescript
  /**
   * Generates a natural transition message summarising what AgentBox learned
   * and signalling that it is about to generate the detailed proposal.
   * This is shown to the user in the chat as an assistant message.
   */
  private async generateSynthesisMessage(
    instruction: string,
    answers: IntakeAnswer[]
  ): Promise<string> {
    const answeredContext = answers
      .map((a) => `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (${a.freeformNote})` : ''}`)
      .join('\n');

    const response = await this.claude(
      `You are a product consultant who just finished a discovery conversation.

ORIGINAL IDEA: "${instruction}"
WHAT YOU LEARNED:
${answeredContext || '(no additional context)'}

Write a SHORT (2-4 sentences) transition message to the user. It should:
1. Briefly reflect back what you understood (show you listened)
2. Mention 1-2 assumptions you'll make to fill any gaps
3. Signal that you are about to generate their plan

Tone: warm, confident, non-technical. No jargon. No bullet points. Plain prose.
End with something like "Give me a moment to put this together." or "Let me build your plan now."

Respond with ONLY the message text — no JSON, no markdown, no quotes around it.`,
      400
    );

    return response.text.trim();
  }
```

**Step 2: Type-check**

```bash
cd backend && npx tsc --noEmit
```

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add generateSynthesisMessage for intake transition"
```

---

## Task 7: Add generateUserFacingProposal() Method

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add after `generateSynthesisMessage`)

**Step 1: Add the method**

```typescript
  /**
   * Generates the user-facing proposal — plain English, no technical details.
   * Runs in parallel with generateCanonicalPrd() and is shown to the user.
   * The CanonicalPrd is hidden; this proposal is what the user approves.
   */
  private async generateUserFacingProposal(
    instruction: string,
    answers: IntakeAnswer[],
    priceCents: number
  ): Promise<UserFacingProposal> {
    const answeredContext = answers
      .map((a) => `- ${a.questionId}: ${a.selectedOption}${a.freeformNote ? ` (${a.freeformNote})` : ''}`)
      .join('\n');

    const response = await this.claude(
      `You are writing a clear, friendly project proposal for a non-technical founder.

THEIR IDEA: "${instruction}"
WHAT THEY TOLD US:
${answeredContext || '(no additional context provided)'}

Generate a proposal with these exact sections. Write in plain English — no code, no technical terms, no jargon.
Every feature in "whatItDoes" must start with "You can" or "Your users can".
Every phase in "howWeWillBuildIt" must describe an OUTCOME the user can see or use, not a technical step.

Respond ONLY with valid JSON (no markdown):
{
  "productName": "2-4 word name, title case",
  "theIdea": "One paragraph (3-5 sentences): what this is, the problem it solves, and who it is for. Plain language, no jargon.",
  "whoItsFor": "1-2 sentences describing the person who will use this and what situation they are in.",
  "whatItDoes": [
    "You can do X",
    "Your users can do Y",
    "You can track Z"
  ],
  "notIncluded": [
    { "item": "Name of thing not included", "reason": "Brief plain-language reason why" }
  ],
  "howWeWillBuildIt": [
    "First, you will have a working home page and the core layout — you can see and navigate the whole app.",
    "Then, the main workflow will be live — you can actually use the core feature.",
    "Next, your data will save between sessions so nothing gets lost.",
    "Finally, we will polish the details — smooth animations, clean edges, and any last tweaks."
  ],
  "whatSuccessLooksLike": "One sentence: what does 'done' mean for this project in plain language.",
  "ourAssumptions": [
    "Plain English assumption we made to fill a gap"
  ]
}

RULES:
- productName: 2-4 words, title case
- whatItDoes: 4-8 items, all starting with "You can" or "Your users can"
- notIncluded: 2-4 items that set realistic expectations
- howWeWillBuildIt: 3-5 phases described as outcomes
- ourAssumptions: 2-4 things inferred from context that the user should confirm
- NEVER mention: HTML, CSS, JavaScript, API, database, localStorage, component, endpoint, deploy, server`,
      2500
    );

    const raw = this.parseJsonObject(response.text, 'user-facing proposal') as Record<string, unknown>;

    return {
      productName: (raw.productName as string) || 'Your Project',
      theIdea: (raw.theIdea as string) || '',
      whoItsFor: (raw.whoItsFor as string) || '',
      whatItDoes: (raw.whatItDoes as string[]) || [],
      notIncluded: (raw.notIncluded as Array<{ item: string; reason: string }>) || [],
      howWeWillBuildIt: (raw.howWeWillBuildIt as string[]) || [],
      whatSuccessLooksLike: (raw.whatSuccessLooksLike as string) || '',
      ourAssumptions: (raw.ourAssumptions as string[]) || [],
      priceCents,
    };
  }
```

**Step 2: Type-check**

```bash
cd backend && npx tsc --noEmit
```

**Step 3: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add generateUserFacingProposal — plain-language proposal for non-technical users"
```

---

## Task 8: Refactor runIntake() — Consultative Flow

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:2502-2660`

This is the central change. Replace the general-app intake path (lines 2538-2655) with the new consultative flow. **Do not touch** the pitch deck, PRD studio, growth lab, or operate branches.

**Step 1: Replace the general-app intake path**

The section to replace starts at the smart shortcut check (line 2539) and ends at the closing of the `while (round <= maxRounds)` loop and the PRD revision loop (around line 2655). Replace everything from line 2539 through the closing of the general-app flow with:

```typescript
    // ── Consultative intake for general app builds ──────────────────────────
    // Always runs discovery — no smart shortcut for unambiguous requests.
    // Act 1: Discovery questions (problem + context, not build decisions)
    let round = 1;
    const maxRounds = 2;

    while (round <= maxRounds) {
      const questions = await this.generateConsultationQuestions(
        this.state.instruction,
        intake.answers,
        round
      );
      if (questions.length === 0) break;

      this.broadcast('intake_question', {
        round,
        totalRounds: maxRounds,
        questions,
        progress: round === 1
          ? `Let me ask a couple of quick questions so I can build exactly what you need.`
          : `One more thing before I put your plan together:`,
      });

      await this.waitForIntakeAction(['answers']);
      round++;

      // If we have 2+ answers and understand the context, we can move on
      if (intake.answers.length >= 2) break;
    }

    // Act 2: Synthesis — signal transition to user
    const synthesisMessage = await this.generateSynthesisMessage(
      this.state.instruction,
      intake.answers
    );
    this.broadcast('output', { message: synthesisMessage });
    await this.persist();

    // Act 3: Generate user-facing proposal and canonical PRD in parallel
    // The proposal is shown to the user; the PRD is hidden and used by the build engine.
    const [proposal, prd] = await Promise.all([
      this.generateUserFacingProposal(
        this.state.instruction,
        intake.answers,
        0 // priceCents filled in below from PRD
      ),
      this.generateCanonicalPrd(classification, intake.answers),
    ]);

    // Sync price from PRD into proposal
    proposal.priceCents = prd.priceCents;
    intake.userFacingProposal = proposal;
    intake.canonicalPrd = prd;
    await this.persist();

    // Proposal revision loop — user can request changes before approving
    let proposalAction = '';
    while (proposalAction !== 'approve') {
      this.broadcast('intake_prd_review', {
        proposal,
        priceCents: prd.priceCents,
      });

      proposalAction = await this.waitForIntakeAction(['approve', 'revise']);

      if (proposalAction === 'revise') {
        // User sent revision feedback — it arrives as intake.pendingRevisionNote
        const revisionNote = (intake as IntakeState & { pendingRevisionNote?: string }).pendingRevisionNote || '';
        intake.proposalRevisions = (intake.proposalRevisions || 0) + 1;

        // Regenerate both documents with the revision note incorporated as a new answer
        intake.answers.push({
          questionId: `revision_${intake.proposalRevisions}`,
          selectedOption: revisionNote,
        });

        const [revisedProposal, revisedPrd] = await Promise.all([
          this.generateUserFacingProposal(this.state.instruction, intake.answers, 0),
          this.generateCanonicalPrd(classification, intake.answers),
        ]);

        revisedProposal.priceCents = revisedPrd.priceCents;
        Object.assign(proposal, revisedProposal);
        intake.canonicalPrd = revisedPrd;
        await this.persist();
      }
    }
    // ── End consultative intake ──────────────────────────────────────────────
```

**Step 2: Update handleIntake() to capture revision note**

In `handleIntake()` (line ~3229), find the `if (actionType === 'revise')` block and update it to store the revision note on the intake state:

```typescript
    if (actionType === 'revise') {
      const revisionNote = (body.note as string | undefined) || '';
      // Store revision note so runIntake() can pick it up
      (this.state.intakeState as IntakeState & { pendingRevisionNote?: string }).pendingRevisionNote = revisionNote;
      if (this.intakeResolver) {
        this.intakeResolver({ type: 'revise' });
      }
      return new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
    }
```

**Step 3: Type-check**

```bash
cd backend && npx tsc --noEmit
```
Fix any type errors that arise.

**Step 4: Deploy and smoke test**

```bash
cd backend && npx wrangler deploy
```

Then create a test task via curl (get a fresh JWT from Clerk first):
```bash
CLERK_SK="sk_live_UG3w9WXC8baSCDWB62zqyEMBg0Ai7DRSP6tZJsrzal"
SESSION_ID="sess_3AEJxgOWLArY7KdF83kqDi47BMC"
JWT=$(curl -s -X POST "https://api.clerk.com/v1/sessions/${SESSION_ID}/tokens" \
  -H "Authorization: Bearer ${CLERK_SK}" \
  -H "Content-Type: application/json" | python3 -c "import sys,json; print(json.load(sys.stdin)['jwt'])")

curl -s -X POST "https://api.box.j--a.net/api/tasks" \
  -H "Authorization: Bearer $JWT" \
  -H "Content-Type: application/json" \
  -d '{"instruction":"I need something to help me keep track of my clients", "goalType":"build"}'
```

Expected: task created, status `planning`. Check DO diag after 30s — should show `hasResolver: true` with `allowedActions: ["answers"]`.

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: replace intake with consultative flow — discovery first, proposal second"
```

---

## Task 9: Add PDF Generation Endpoint

**Files:**
- Modify: `backend/src/index.ts` (add route + handler)
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add `/proposal-pdf` DO handler)

The PDF is delivered as a beautifully formatted HTML document that the browser can print to PDF. No third-party service required — this works natively in Cloudflare Workers.

**Step 1: Add the route in index.ts**

After the existing `/files` routes (around line 163), add:

```typescript
        if (path.match(/^\/api\/tasks\/[\w-]+\/proposal-pdf$/) && request.method === 'GET') {
          return handleGetProposalPdf(request, path.split('/')[3], env, requestContext);
        }
```

**Step 2: Add the handler function in index.ts**

After `handleGetTaskFile()`, add:

```typescript
async function handleGetProposalPdf(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const task = await env.DB.prepare(
    'SELECT id, status FROM tasks WHERE id = ? AND user_id = ?'
  ).bind(taskId, requestContext.userId).first<{ id: string; status: string }>();

  if (!task) return json(request, env, { error: 'Task not found' }, 404);
  if (task.status !== 'completed') {
    return json(request, env, { error: 'PDF available after build completes' }, 400);
  }

  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  const resp = await orchestrator.fetch(
    new Request('https://internal/proposal-pdf', {
      method: 'GET',
      headers: { 'x-task-id': taskId },
    })
  );

  if (!resp.ok) return json(request, env, { error: 'Proposal not available' }, 404);

  const html = await resp.text();
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': 'inline; filename="your-plan.html"',
    },
  });
}
```

**Step 3: Add the DO route in TaskOrchestrator.fetch()**

In the `fetch()` method (around line 450), add before `return new Response('Not found', ...)`:

```typescript
    if (path === '/proposal-pdf' && request.method === 'GET') {
      return this.handleProposalPdf();
    }
```

**Step 4: Add handleProposalPdf() method to TaskOrchestrator**

Add this method (can go near `formatPrdSummary` around line 2425):

```typescript
  private handleProposalPdf(): Response {
    const proposal = this.state?.intakeState?.userFacingProposal;
    if (!proposal) {
      return new Response('Proposal not available', { status: 404 });
    }

    const formatPrice = (cents: number) =>
      new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${proposal.productName} — Project Plan</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Georgia', serif; color: #1a1a1a; background: #fff; padding: 60px; max-width: 800px; margin: 0 auto; line-height: 1.7; }
    h1 { font-size: 2.2rem; font-weight: 700; margin-bottom: 8px; }
    .subtitle { font-size: 1.05rem; color: #555; margin-bottom: 48px; }
    h2 { font-size: 1.1rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #888; margin: 40px 0 12px; }
    p { margin-bottom: 16px; }
    ul { padding-left: 20px; margin-bottom: 16px; }
    li { margin-bottom: 8px; }
    .assumption { color: #555; font-style: italic; }
    .out-of-scope { color: #666; }
    .out-of-scope strong { color: #1a1a1a; font-style: normal; }
    .price-box { border: 2px solid #1a1a1a; padding: 24px 28px; margin: 40px 0; display: inline-block; }
    .price-label { font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.08em; color: #888; margin-bottom: 4px; }
    .price-value { font-size: 2rem; font-weight: 700; }
    .footer { margin-top: 60px; padding-top: 24px; border-top: 1px solid #eee; color: #aaa; font-size: 0.85rem; }
    @media print { body { padding: 40px; } }
  </style>
</head>
<body>
  <h1>${proposal.productName}</h1>
  <p class="subtitle">Project Plan — Generated by AgentBox</p>

  <h2>The Idea</h2>
  <p>${proposal.theIdea}</p>

  <h2>Who It's For</h2>
  <p>${proposal.whoItsFor}</p>

  <h2>What It Does</h2>
  <ul>
    ${proposal.whatItDoes.map(f => `<li>${f}</li>`).join('\n    ')}
  </ul>

  <h2>What's Not Included</h2>
  <ul>
    ${proposal.notIncluded.map(n => `<li class="out-of-scope"><strong>${n.item}</strong> — ${n.reason}</li>`).join('\n    ')}
  </ul>

  <h2>How We'll Build It</h2>
  <ul>
    ${proposal.howWeWillBuildIt.map((p, i) => `<li><strong>Phase ${i + 1}:</strong> ${p}</li>`).join('\n    ')}
  </ul>

  <h2>What Success Looks Like</h2>
  <p>${proposal.whatSuccessLooksLike}</p>

  ${proposal.ourAssumptions.length > 0 ? `
  <h2>Our Assumptions</h2>
  <ul>
    ${proposal.ourAssumptions.map(a => `<li class="assumption">${a}</li>`).join('\n    ')}
  </ul>` : ''}

  <div class="price-box">
    <div class="price-label">Build Cost</div>
    <div class="price-value">${formatPrice(proposal.priceCents)}</div>
  </div>

  <div class="footer">
    Generated by AgentBox · ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
  </div>
</body>
</html>`;

    return new Response(html, {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
```

**Step 5: Type-check and deploy**

```bash
cd backend && npx tsc --noEmit && npx wrangler deploy
```

**Step 6: Commit**

```bash
git add backend/src/index.ts backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add proposal PDF endpoint — styled HTML downloadable after build"
```

---

## Task 10: Rebuild ProposalReview Frontend Component

**Files:**
- Modify: `frontend/src/components/builder/intake/IntakePrdReview.tsx`
- Modify: `frontend/src/hooks/useStreamToChat.ts` (update intake_prd_review handler)

**Step 1: Read current IntakePrdReview.tsx**

Read the file to understand its current props interface and SSE event shape before replacing it.

**Step 2: Replace IntakePrdReview.tsx**

Replace the entire file content with a component that:
- Shows all `UserFacingProposal` sections in plain English
- Has an "Approve & Build" primary button
- Has a "Request changes" secondary button that expands a textarea
- Shows the price prominently
- Does NOT show token counts, technical details, or design philosophy names

```tsx
'use client';

import { useState } from 'react';

interface UserFacingProposal {
  productName: string;
  theIdea: string;
  whoItsFor: string;
  whatItDoes: string[];
  notIncluded: Array<{ item: string; reason: string }>;
  howWeWillBuildIt: string[];
  whatSuccessLooksLike: string;
  ourAssumptions: string[];
  priceCents: number;
}

interface Props {
  proposal: UserFacingProposal;
  priceCents: number;
  onApprove: (paymentIntentId?: string) => void;
  onRevise: (note: string) => void;
  approved?: boolean;
}

function formatPrice(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
}

export function IntakePrdReview({ proposal, priceCents, onApprove, onRevise, approved }: Props) {
  const [showRevise, setShowRevise] = useState(false);
  const [reviseNote, setReviseNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (approved) {
    return (
      <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
        ✓ Plan approved — building now.
      </div>
    );
  }

  async function handleApprove() {
    setSubmitting(true);
    // Payment flow: request payment intent then confirm with Stripe
    // For now, call onApprove without paymentIntentId — payment UI handled by parent
    onApprove();
  }

  function handleReviseSubmit() {
    if (!reviseNote.trim()) return;
    onRevise(reviseNote.trim());
    setReviseNote('');
    setShowRevise(false);
  }

  return (
    <div className="rounded-xl border border-border bg-card p-6 space-y-6 max-w-2xl">
      {/* Header */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">Your Plan</p>
        <h2 className="text-xl font-bold">{proposal.productName}</h2>
      </div>

      {/* The Idea */}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">The Idea</h3>
        <p className="text-sm leading-relaxed">{proposal.theIdea}</p>
      </section>

      {/* Who It's For */}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Who It's For</h3>
        <p className="text-sm leading-relaxed">{proposal.whoItsFor}</p>
      </section>

      {/* What It Does */}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">What It Does</h3>
        <ul className="space-y-1">
          {proposal.whatItDoes.map((item, i) => (
            <li key={i} className="text-sm flex gap-2">
              <span className="text-green-500 mt-0.5">✓</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* What's Not Included */}
      {proposal.notIncluded.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">What's Not Included</h3>
          <ul className="space-y-1">
            {proposal.notIncluded.map((n, i) => (
              <li key={i} className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">{n.item}</span> — {n.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* How We'll Build It */}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">How We'll Build It</h3>
        <ol className="space-y-2">
          {proposal.howWeWillBuildIt.map((phase, i) => (
            <li key={i} className="text-sm flex gap-3">
              <span className="text-muted-foreground font-mono text-xs mt-0.5 w-4 shrink-0">{i + 1}</span>
              <span>{phase}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Success */}
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">What Success Looks Like</h3>
        <p className="text-sm leading-relaxed">{proposal.whatSuccessLooksLike}</p>
      </section>

      {/* Assumptions */}
      {proposal.ourAssumptions.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Our Assumptions</h3>
          <ul className="space-y-1">
            {proposal.ourAssumptions.map((a, i) => (
              <li key={i} className="text-sm text-muted-foreground italic">{a}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Price + Actions */}
      <div className="border-t border-border pt-5 space-y-4">
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-bold">{formatPrice(priceCents)}</span>
          <span className="text-xs text-muted-foreground">to build</span>
        </div>

        {showRevise ? (
          <div className="space-y-2">
            <textarea
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
              rows={3}
              placeholder="What would you like to change? e.g. 'Add a mobile app version' or 'Remove the payments section'"
              value={reviseNote}
              onChange={e => setReviseNote(e.target.value)}
              autoFocus
            />
            <div className="flex gap-2">
              <button
                className="flex-1 rounded-lg bg-foreground text-background text-sm font-medium py-2 disabled:opacity-50"
                onClick={handleReviseSubmit}
                disabled={!reviseNote.trim()}
              >
                Send changes
              </button>
              <button
                className="px-4 rounded-lg border border-border text-sm py-2"
                onClick={() => setShowRevise(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-3">
            <button
              className="flex-1 rounded-lg bg-foreground text-background text-sm font-semibold py-2.5 disabled:opacity-50"
              onClick={handleApprove}
              disabled={submitting}
            >
              {submitting ? 'Processing…' : 'Approve & Build'}
            </button>
            <button
              className="px-4 rounded-lg border border-border text-sm py-2.5"
              onClick={() => setShowRevise(true)}
            >
              Request changes
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
```

**Step 3: Update the SSE handler in useStreamToChat.ts**

Find the `onIntakePrdReview` handler and update it to pass `proposal` instead of `prd`:

```typescript
onIntakePrdReview: (data) => {
  addMessage({
    id: crypto.randomUUID(),
    type: 'intake_prd_review',
    proposal: data.proposal,
    priceCents: data.priceCents,
    approvalStatus: 'pending',
  });
},
```

Also update the ChatMessage type and ChatMessage renderer to use `proposal` instead of `prd`.

**Step 4: Build check**

```bash
cd frontend && npm run build 2>&1 | grep -E "error|Error" | head -20
```
Expected: no TypeScript errors

**Step 5: Commit**

```bash
git add frontend/src/components/builder/intake/IntakePrdReview.tsx \
        frontend/src/hooks/useStreamToChat.ts
git commit -m "feat: rebuild ProposalReview — plain-language, non-technical, user-friendly"
```

---

## Task 11: Add PDF Download Button to Completed Build

**Files:**
- Modify: `frontend/src/hooks/useStreamToChat.ts` (add onComplete handler for PDF)
- Modify: `frontend/src/components/builder/ChatMessage.tsx` (render PDF download in complete message)

**Step 1: Find the onComplete handler in useStreamToChat.ts**

Locate the `onComplete` handler — it currently adds a completion message to chat.

**Step 2: Add PDF download link in completion message**

Update `onComplete` to include a PDF download option:

```typescript
onComplete: (data) => {
  addMessage({
    id: crypto.randomUUID(),
    type: 'complete',
    message: data.message || 'Your build is complete.',
    tokensUsed: data.tokensUsed,
    taskId: data.taskId,  // ADD: so the ChatMessage can build the PDF URL
    hasPdf: true,          // ADD: flag to show download button
  });
},
```

**Step 3: Add PDF download button to the complete message renderer in ChatMessage.tsx**

In the `complete` case of the ChatMessage renderer, add after the completion text:

```tsx
{message.hasPdf && message.taskId && (
  <a
    href={`${process.env.NEXT_PUBLIC_API_URL}/api/tasks/${message.taskId}/proposal-pdf`}
    target="_blank"
    rel="noopener noreferrer"
    className="mt-3 inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm hover:bg-muted transition-colors"
  >
    <span>↓</span>
    Download your plan
  </a>
)}
```

**Step 4: Build check**

```bash
cd frontend && npm run build 2>&1 | grep -E "error|Error" | head -20
```

**Step 5: Commit**

```bash
git add frontend/src/hooks/useStreamToChat.ts \
        frontend/src/components/builder/ChatMessage.tsx
git commit -m "feat: add PDF download button to completed build message"
```

---

## Task 12: Update IntakeQuestionCard for Discovery Questions

**Files:**
- Modify: `frontend/src/components/builder/intake/IntakeQuestionCard.tsx`

The discovery questions use `freeform` type. The current card handles `freeform` already. The main change is removing the special design-philosophy display treatment from the discovery card (philosophy is now chosen internally by the engine, not by the user during discovery).

**Step 1: Read IntakeQuestionCard.tsx**

Read the file. Find where `isPhilosophyQuestion` is handled.

**Step 2: Check if isPhilosophyQuestion still renders in discovery questions**

Since `generateConsultationQuestions()` never emits a `design_philosophy` question, the philosophy picker UI will naturally not appear. Confirm this by checking whether any question with `isPhilosophyQuestion: true` comes through in the new flow.

If the card has a hard-coded philosophy picker section that renders unconditionally, remove that section.

**Step 3: Ensure freeform textarea is prominent**

For discovery questions (which will mostly be `freeform`), the textarea should be large enough for a natural sentence response — set `rows={3}` minimum.

**Step 4: Update the round indicator text**

The progress text `"Round X of Y"` should use friendly language for discovery:
- Round 1: `"Quick question"`
- Round 2: `"One more thing"`

**Step 5: Build check**

```bash
cd frontend && npm run build 2>&1 | grep -E "error|Error" | head -20
```

**Step 6: Commit**

```bash
git add frontend/src/components/builder/intake/IntakeQuestionCard.tsx
git commit -m "feat: update IntakeQuestionCard — friendlier language, freeform-first for discovery"
```

---

## Task 13: Deploy and End-to-End Smoke Test

**Step 1: Deploy backend**

```bash
cd backend && npx wrangler deploy
```

**Step 2: Deploy frontend**

```bash
cd frontend && npm run build && npx wrangler pages deploy out --project-name agentbox-app
```

**Step 3: Full E2E test via curl**

```bash
# Get fresh JWT
CLERK_SK="sk_live_UG3w9WXC8baSCDWB62zqyEMBg0Ai7DRSP6tZJsrzal"
SESSION_ID="sess_3AEJxgOWLArY7KdF83kqDi47BMC"
JWT=$(curl -s -X POST "https://api.clerk.com/v1/sessions/${SESSION_ID}/tokens" \
  -H "Authorization: Bearer ${CLERK_SK}" \
  -H "Content-Type: application/json" | python3 -c "import sys,json; print(json.load(sys.stdin)['jwt'])")

# Create task with vague idea
TASK=$(curl -s -X POST "https://api.box.j--a.net/api/tasks" \
  -H "Authorization: Bearer $JWT" \
  -H "Content-Type: application/json" \
  -d '{"instruction":"I need something to help me keep track of my clients", "goalType":"build"}')
echo $TASK | python3 -m json.tool
TASK_ID=$(echo $TASK | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")

# Wait 30s for classification + first discovery question
sleep 30

# Check diag — expect hasResolver:true, allowedActions:["answers"]
curl -s "https://api.box.j--a.net/api/tasks/$TASK_ID/diag" \
  -H "Authorization: Bearer $JWT" | python3 -m json.tool
```

**Step 4: Answer discovery questions**

```bash
# Submit discovery answers (freeform answers about the problem)
JWT=$(curl -s -X POST "https://api.clerk.com/v1/sessions/${SESSION_ID}/tokens" \
  -H "Authorization: Bearer ${CLERK_SK}" \
  -H "Content-Type: application/json" | python3 -c "import sys,json; print(json.load(sys.stdin)['jwt'])")

curl -s -X POST "https://api.box.j--a.net/api/tasks/$TASK_ID/intake" \
  -H "Authorization: Bearer $JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "answers",
    "answers": [
      { "questionId": "problem_description", "selectedOption": "I forget to follow up with clients and lose track of where conversations ended", "freeformNote": "" },
      { "questionId": "who_are_users", "selectedOption": "Just me — I am a freelance consultant with about 20 clients", "freeformNote": "" }
    ]
  }'
```

**Step 5: Wait for synthesis + proposal, then check it is user-friendly**

```bash
sleep 30
JWT=$(curl -s -X POST "https://api.clerk.com/v1/sessions/${SESSION_ID}/tokens" \
  -H "Authorization: Bearer ${CLERK_SK}" \
  -H "Content-Type: application/json" | python3 -c "import sys,json; print(json.load(sys.stdin)['jwt'])")

# Check task — proposal should be in intakeState.userFacingProposal, price should be sane
curl -s "https://api.box.j--a.net/api/tasks/$TASK_ID" \
  -H "Authorization: Bearer $JWT" | python3 -c "
import sys, json
d = json.load(sys.stdin)
intake = d.get('inputData', {})
print('Status:', d['status'])
print('Price cents:', d.get('canonicalPrd', '?'))
" 2>&1
```

**Step 6: Approve and verify price is ~$18-60 (not $1800)**

```bash
JWT=$(curl -s -X POST "https://api.clerk.com/v1/sessions/${SESSION_ID}/tokens" \
  -H "Authorization: Bearer ${CLERK_SK}" \
  -H "Content-Type: application/json" | python3 -c "import sys,json; print(json.load(sys.stdin)['jwt'])")

RESULT=$(curl -s -X POST "https://api.box.j--a.net/api/tasks/$TASK_ID/intake" \
  -H "Authorization: Bearer $JWT" \
  -H "Content-Type: application/json" \
  -d '{"type":"approve"}')
echo $RESULT | python3 -m json.tool

# agreedPriceCents should be between 1000 ($10) and 15000 ($150) for a simple app
```

**Step 7: Commit smoke test results**

If all checks pass, commit a brief note in the release notes. No code changes needed.

---

## Summary of All Changed Files

| File | Change |
|------|--------|
| `backend/src/orchestrator/TaskOrchestrator.ts` | Fix pricing × 100 bug; add `UserFacingProposal` type; add `generateConsultationQuestions`, `generateSynthesisMessage`, `generateUserFacingProposal`, `handleProposalPdf`; refactor `runIntake()` |
| `backend/src/index.ts` | Add `payment_intent.succeeded` webhook; add `/proposal-pdf` route + `handleGetProposalPdf` |
| `frontend/src/components/builder/intake/IntakePrdReview.tsx` | Full rebuild — user-friendly, no technical terms |
| `frontend/src/components/builder/intake/IntakeQuestionCard.tsx` | Friendlier labels, freeform-first |
| `frontend/src/hooks/useStreamToChat.ts` | Update `intake_prd_review` and `complete` handlers |
| `frontend/src/components/builder/ChatMessage.tsx` | Add PDF download button on complete message |
| `frontend/.env.local` | Add `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` |
| Wrangler secrets | `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET` |
