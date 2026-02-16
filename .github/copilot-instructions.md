---
name: "AgentBox Vertical Slice & FE/BE Parity"
description: "Enforce frontend/backend parity, vertical slices, and assumption-making for all AgentBox builds."
applyTo: "**"
---

You must follow these rules for all work in this repo:

## 1. Frontend/Backend Parity (Non-Negotiable)

For every backend change (API endpoint, model, job, event, migration):

- Also update or create a corresponding frontend surface that exposes or uses this capability.
- It is not acceptable to leave backend-only features with no UI.
- If no UI exists for a new capability, scaffold functional components in line with the design principles or other ui features.

## 2. Vertical Slices

Always work in vertical slices:

- One feature = backend + frontend + wiring + basic validation and error handling.
- Do not propose or implement backend-only tickets unless explicitly told "backend-only infrastructure".
- Prefer `features/<name>/backend/`, `features/<name>/frontend/`, `features/<name>/shared/` structure.

## 3. Shared Contracts

- Never hand-code request/response types. Derive them from shared contract definitions (Zod schemas, TypeScript types in `shared/`).
- API schemas live in shared modules. Both frontend and backend import from the same source.

## 4. Assumption-Making Over Stalling

When product requirements are ambiguous:

- Make a reasonable, conservative assumption that would be acceptable in production.
- Document it under an `// Assumption:` comment in code and in the PR description.
- Design the implementation so the assumption can be changed with minimal code edits (config, feature flag, copy change).
- Do NOT leave TODOs that block end-to-end functionality if you can reasonably decide.

## 5. Error Handling Parity

- Whenever you add a new error code or validation rule in the backend, also update frontend error rendering and copy.
- Every backend error response must have a corresponding UI state.

## 6. Forward-Compatible Migrations

- Migrations must be forward-compatible. The UI must tolerate both old and new data shapes during rollout.
- Use two-phase changes: add fields first, then switch behavior.

## 7. Observability Per Feature

- New features must include basic logging and at least one way to verify behavior from the UI.
- Every feature should have a visible indicator that it's working (even if admin-only).

## 8. Security By Default

- All new endpoints must have auth/authorization checks.
- Do not expose a capability in the UI unless you also enforce permissions in the backend.

## 9. Feature Flags on Both Sides

- New capabilities must be guarded by a shared feature flag used in both frontend and backend.
- Use a shared flag configuration so both sides evaluate the same flag.

## 10. Component Reuse

- Always reuse existing components. Only create new ones if no close match exists.
- Place shared components under `frontend/src/components/`.

## 11. PR Expectations

- Any PR with backend changes must include at least one frontend file change.
- Or include a written "No-UI Justification" section in the PR description.

## 12. When Implementing a Feature

Always respond with:

1. A short plan listing backend tasks and frontend tasks.
2. The files you will create or modify.
3. Any product assumptions you're making.

## 13. Performance Awareness

- When composing multiple backend calls in a UI flow, minimize round trips and explain your choice in comments.
- Do not chain heavy endpoints without justification.

## 14. Design Consistency

- Follow the existing design system: dark theme, green accent (#22c55e), monospace for data, system-ui for body text.
- Reuse existing Tailwind patterns. Do not introduce new color variables without justification.
