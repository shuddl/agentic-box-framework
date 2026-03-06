# Build Engine Quality — Plan A Design

**Date:** 2026-03-05
**Scope:** Core execution engine improvements — multi-pass build, never-fail iterative update, planMode wiring.
**Out of scope:** Background job handlers, automation agent schemas, operate bridge (Plan B).

---

## Problem Statement

The current `build_frontend` handler makes one Claude call at 16,000 tokens. This produces working apps but with consistent failure modes: multi-page apps collapse to a single view, complex data models get generic UIs, and the token budget forces truncation on apps with five or more files. The iterative update concatenates all files into a single 12K-token prompt, silently corrupts apps when context is truncated, and has no recovery path. The planMode button in ChatInput tracks state but is never wired to anything.

The business constraint: a failed build triggers a full refund. The build cannot fail.

---

## Design

### 1. Multi-Pass build_frontend Pipeline

The existing `build_frontend` handler is replaced with a five-pass internal pipeline. The plan step name, SSE event names, and R2 write behavior are unchanged — only the internals of the handler change.

**Pass 1 — Architect** (claude-opus-4-6, ~2K tokens output)

Send the PRD, pages spec, runtime config, and design tokens. Claude returns a file manifest only — no code:

```json
[
  {
    "path": "index.html",
    "purpose": "App shell, loads router, renders nav",
    "exports": [],
    "dependencies": ["styles.css", "router.js"],
    "roughLineCount": 60
  }
]
```

The manifest includes a dependency graph. This drives all downstream passes.

**Pass 2 — Builder** (claude-opus-4-6, up to full context per file, Promise.all() in topological waves)

Sort the manifest into dependency layers using a topological sort (leaf files first — no dependencies — then files that depend on those, and so on). For each layer, fire all files concurrently via Promise.all(). Each file's prompt receives:

- The full manifest (so it knows what it can import)
- The actual content of its direct dependencies (already generated in prior waves)
- The file's `purpose` and `exports` from the manifest
- The PRD and runtime config

This eliminates the primary cause of broken apps: import name mismatches between files that were generated without seeing each other. Each file gets its full context window — no shared token budget.

Maximum 6 concurrent subrequests (Cloudflare DO limit). Files beyond 6 in a single wave are batched into sub-waves of 6.

Each file completion emits a `step_progress` SSE sub-event: `{ subStep: 'building', file: 'app.js', completed: 3, total: 6 }`.

**Pass 3 — Programmatic Structural Validator** (no Claude call, deterministic)

Read all generated files and verify:
- Every `import` / `require` resolves to a file that was generated
- Every route referenced in nav elements has a corresponding handler
- Every API call matches an endpoint in the runtime config
- No function is called before it is defined in the same file

Returns `{ valid: boolean, issues: { file, type, detail }[] }`. This check is fast, free, and cannot be fooled by confident-sounding but wrong code.

**Pass 4 — Targeted Repair** (claude-opus-4-6, concurrent Promise.all(), max 2 iterations)

For each file that failed validation, re-prompt with:
- The specific validation errors for that file
- The full content of its dependencies
- The file's current (broken) content

Regenerate only the broken files. Re-run the validator. If issues remain after two repair iterations, escalate to Attempt 2 (see Never-Fail Cascade below).

**Pass 5 — Gemini Holistic Review** (gemini-2.0-flash, non-blocking, 10s timeout)

After the validator passes, send all file contents to Gemini. Its 1M token context window receives the entire app at once — something Claude at 16K could not do. Ask for a JSON array of high-confidence quality issues the structural validator cannot catch: missing empty states, forms with no error handling, navigation flows with no way back, mobile layout breaks, PRD features with no UI surface.

Apply fixes via the same targeted repair wave (Pass 4 mechanism). If the Gemini call fails, times out, or returns unparseable output, log and continue — the build ships from the Pass 3-validated output. Gemini is additive; it never gates the build.

SSE: a single `step_progress` sub-event `{ subStep: 'quality_review' }` fires when Gemini starts.

---

### 2. Never-Fail Cascade

The pipeline above is Attempt 1. If it exhausts its repair iterations and still cannot produce a clean validator result, escalate:

**Attempt 2 — Re-architect, simpler structure**

Re-run Pass 1 (Architect) with an explicit instruction to produce a simpler file structure: fewer files, less interdependency, flatten the dependency graph. Then re-run Passes 2–5 with the new manifest. The same pipeline, different inputs.

**Attempt 3 — Strip optional features**

Remove optional features (auth, payments, realtime, file uploads) from the PRD and re-run the full pipeline on core functionality only. A working simple app always ships. A working simple app never triggers a refund.

The same pipeline runs on all three attempts. Only the inputs to Pass 1 change. No special-case code paths per attempt.

**Checkpoint:** Before writing to R2 on any build, the previous state (if any) is snapshotted to `_checkpoints/pre-build-{timestamp}/`. If all three attempts fail (effectively impossible — Attempt 3 on core CRUD is always solvable), the user retains their last working version.

---

### 3. Smarter Iterative Update (Never-Fail Cascade)

**Attempt 1 — Full pipeline on affected dependency chain**

Run a change classifier (claude-opus-4-6, ~500 tokens): send the user's instruction + the file manifest (paths and purposes, no file contents). Claude returns the files that need to change.

Expand to the full dependency chain: include all files that transitively depend on the flagged files. Generate this expanded set using the same Pass 2 mechanism (topological order, full dependency context per file). Run the validator. Run Gemini. Write to R2.

Before writing, snapshot current file versions to `_checkpoints/pre-update-{timestamp}/`.

**Attempt 2 — Rebuild with intent in PRD**

Incorporate the user's instruction as a first-class requirement in the PRD. Re-run the full five-pass build pipeline from Pass 1. Treats the update as a new build with a richer spec.

**Attempt 3 — Simplified delivery**

Strip the user's request to its simplest interpretation. If the user asked for "a dashboard with charts," deliver a working dashboard with a table. Functional, not perfect, always ships.

If all three attempts fail (impossible in practice), restore from the pre-update checkpoint. The user retains a working app — no refund owed.

---

### 4. planMode Wiring

**Frontend (2 lines):** Pass `planMode` into `onSend` → `BuilderView.handleSend` → `createGoal()` as `goalType: 'plan_only'`.

**Backend:** In `TaskOrchestrator.execute()`, branch on `goalType === 'plan_only'`: run intake + planning, then stop. Broadcast the plan as a structured `plan_review` SSE event.

**UI:** A `plan_review` chat message type renders the step list as a collapsible list with an "Approve and Build" button. Clicking it re-submits with `goalType: 'build'` and the plan pre-approved, skipping re-planning.

---

## Model Selection

| Pass | Model | Rationale |
|------|-------|-----------|
| Pass 1 — Architect | claude-opus-4-6 | Best structural reasoning for manifest + dependency graph |
| Pass 2 — Builder | claude-opus-4-6 | Best code generation per file, cost trivial vs. refund risk |
| Pass 3 — Validator | None (deterministic) | Free, reliable, cannot be fooled |
| Pass 4 — Repair | claude-opus-4-6 | Best reasoning about what went wrong and how to fix it |
| Pass 5 — Gemini | gemini-2.0-flash | 1M context for holistic app review; non-blocking |
| Classifier (update) | claude-opus-4-6 | Best intent understanding for change routing |

---

## Key Constraints

- No change to plan step names, SSE event schema, or R2 file structure
- No new Durable Object bindings
- No change to the frontend preview rendering pipeline
- Gemini failure must never block a build
- Every build path (all three cascade attempts) uses the same five-pass pipeline — only inputs differ
- The user always receives a working application

---

## Success Criteria

- A user submitting "build me a SaaS for managing freelance invoices" receives a multi-page app with real routes, real CRUD, real auth, and no placeholder content
- An iterative update on a 6-file app does not corrupt files that were not part of the change
- planMode submits a plan for review before any build work begins
- Zero builds result in a broken application delivered to the user
