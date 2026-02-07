# AgentBox Development Rules & Workflow

This document defines the development workflow, enforcement mechanisms, and hidden-footgun mitigations for building AgentBox as a production business product.

---

## Table of Contents

1. [Core Principle: Vertical Slices](#1-core-principle-vertical-slices)
2. [Copilot Custom Instructions](#2-copilot-custom-instructions)
3. [Prompt Patterns](#3-prompt-patterns)
4. [Project Structure](#4-project-structure)
5. [Workflow Guardrails](#5-workflow-guardrails)
6. [Assumption-Making Rules](#6-assumption-making-rules)
7. [Hidden Footguns](#7-hidden-footguns)
8. [Rollout Checklist](#8-rollout-checklist)

---

## 1. Core Principle: Vertical Slices

Every feature is implemented as a **vertical slice**: backend + frontend + wiring + types + validation + error handling, all in one pass.

No backend-only or frontend-only changes are allowed unless explicitly marked as infrastructure work. The live UI must always reflect backend capabilities.

---

## 2. Copilot Custom Instructions

Hard rules are encoded in [`.github/copilot-instructions.md`](../.github/copilot-instructions.md). These rules are automatically applied to every Copilot interaction in this repo.

Key rules enforced:
- FE/BE parity on every change
- Assumption-making instead of stalling
- Shared contracts for types
- Security, observability, and error handling as defaults
- Feature flags for partial rollout

---

## 3. Prompt Patterns

Use these patterns when working with Copilot to build features.

### Pattern A: New Feature (Vertical Slice)

```
Implement a vertical slice for '[feature name]'.
Requirements:
- Create/extend backend endpoints, models, and validations.
- Create/extend frontend components/pages so the feature is fully usable end-to-end.
- If product details are missing, make explicit assumptions and document them in comments under an 'Assumptions' section.
- Return a plan first (backend tasks + frontend tasks), then implement step by step.
```

### Pattern B: Backend-First Change

```
I am changing the backend to support [behavior].
- Identify all frontend areas impacted by this change.
- Propose the minimal UI updates needed to keep the live UI consistent.
- If the UI doesn't exist, scaffold a simple page/component that surfaces the new capability.
- Use feature flags if behavior is not ready for all users.
```

### Pattern C: Keep Live UI In Sync

```
Whenever you add or modify backend endpoints, you must also:
- Update any typed client/SDK.
- Update frontend calls and types.
- Add or update a UI element that demonstrates the feature (can be an admin panel if needed).
Do not propose backend-only changes.
```

### Pattern D: Infrastructure-Only (Rare Exception)

```
This is backend-only infrastructure work. No frontend changes are needed.
Implement [description] and add a 'No-UI Justification' note explaining why this has no frontend surface.
```

---

## 4. Project Structure

```
agentbox/
├── .github/
│   ├── copilot-instructions.md     # Hard rules for AI agents
│   ├── PULL_REQUEST_TEMPLATE.md    # PR checklist enforcing parity
│   └── workflows/
│       └── fe-be-parity.yml        # CI check for FE/BE pairing
├── backend/
│   ├── src/
│   │   ├── index.ts                # API routes + preview serving
│   │   └── orchestrator/
│   │       └── TaskOrchestrator.ts  # Durable Object + build_frontend
│   ├── migrations/                 # D1 schema migrations
│   ├── wrangler.toml
│   └── package.json
├── frontend/                       # Main SPA / Next.js app
├── landing/                        # Static landing page
├── features/                       # Vertical slice feature folders
│   ├── <feature-name>/
│   │   ├── backend/
│   │   ├── frontend/
│   │   └── shared/                 # Types, contracts, feature flags
│   └── README.md
├── scripts/
│   └── check-fe-be-parity.sh       # CI lint for FE/BE drift
├── docs/
│   └── DEVELOPMENT_RULES.md        # This file
└── README.md
```

### When to Use What

| Code type | Location |
|-----------|----------|
| New product feature | `features/<name>/backend/`, `features/<name>/frontend/`, `features/<name>/shared/` |
| Core API infrastructure | `backend/src/` |
| Global UI shell/layout | `frontend/` |
| Landing/marketing | `landing/` |
| Shared utilities | `backend/src/shared/` or `frontend/lib/` |

---

## 5. Workflow Guardrails

### 5.1 PR Template

Every PR must fill out the checklist in [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md), confirming:
- FE/BE pairing
- Updated types/SDKs
- Documented assumptions
- Error handling parity
- Auth/security checks

### 5.2 CI Parity Check

The [`scripts/check-fe-be-parity.sh`](../scripts/check-fe-be-parity.sh) script runs in CI on every PR. It fails if:
- A `features/*/backend/` folder has changes but `features/*/frontend/` does not.
- `backend/src/` has changes but no `frontend/` or `landing/` files were touched (unless a `No-UI Justification` exists in the PR body).

### 5.3 Feature Flags

New features that are not fully ready for all users must use a shared feature flag:
- Define flags in `features/<name>/shared/flags.ts` or a global `shared/feature-flags.ts`.
- Evaluate the same flag in both backend and frontend.
- This makes partial rollouts safe and testable.

---

## 6. Assumption-Making Rules

When product requirements are ambiguous:

1. **Decide:** Make a reasonable, conservative assumption that would be acceptable in production.
2. **Document:** Add an `Assumptions` comment block in the code and, if relevant, in the PR description.
3. **Design for change:** Implement so the assumption can be changed with minimal edits (config value, flag, copy string).
4. **Never stall:** Do NOT leave TODOs that block end-to-end functionality if you can reasonably decide.

**Goal:** The live display is always functional, even if imperfect.

---

## 7. Hidden Footguns

These are the issues that founders commonly skip and later regret. Each is addressed by rules in the copilot instructions and PR template.

### 7.1 Data Migrations and UI State

**Problem:** Schema migrations break the running UI.

**Rule:** Migrations must be forward-compatible. Design changes in two steps:
1. Add new fields (additive, backward-compatible)
2. Switch behavior (once UI can handle both shapes)

The UI must tolerate both old and new data shapes during rollout.

### 7.2 Error Handling Parity

**Problem:** Backend adds new error codes but the UI shows a raw error.

**Rule:** Whenever you add a new error code or validation rule, also update frontend error rendering and user-facing copy.

### 7.3 Observability as Part of the Slice

**Problem:** Features ship with no way to verify they work.

**Rule:** Every new feature includes:
- At least one log line identifying the feature (action + result)
- At least one place in the UI (can be admin-only) where you can see it working

### 7.4 Performance and Latency

**Problem:** AI chains multiple heavy API calls into one UI action without thought.

**Rule:** When composing multiple backend calls in a UI flow, minimize round trips and explain the choice in comments.

### 7.5 Design Consistency / UX Debt

**Problem:** AI creates subtly different variations of the same component.

**Rule:** Always reuse existing components. Only create new ones if no close match exists, and place them in the design system. Follow the established dark theme (`#0a0a0a` bg, `#22c55e` accent).

### 7.6 Security by Default

**Problem:** UI exposes actions the user isn't authorized to perform.

**Rule:** All new endpoints must have auth/authorization checks. The frontend must reflect the allowed actions. Never expose a capability in the UI without enforcing permissions on the backend.

---

## 8. Rollout Checklist

When shipping a new feature, confirm:

- [ ] Vertical slice complete: backend + frontend + types + wiring
- [ ] Shared types/contracts updated (no hand-coded duplicates)
- [ ] Error states handled in both backend and frontend
- [ ] Feature flag in place (if partial rollout needed)
- [ ] Migration is additive and forward-compatible
- [ ] At least one log line for observability
- [ ] At least one UI surface to verify the feature works
- [ ] Auth/permissions enforced on both sides
- [ ] Existing components reused where possible
- [ ] Assumptions documented in code and PR
- [ ] CI parity check passes
- [ ] PR checklist completed
