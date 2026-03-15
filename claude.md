---
name: "AgentBox Vertical Slice & FE/BE Parity"
description: "Enforce frontend/backend parity, vertical slices, assumption-making, and live-UI consistency for the AgentBox product."
applyTo: "**"
---

# AgentBox Development Rules

You must follow these rules for **all work** in this repository. These are non-negotiable.

---

## 1. Frontend / Backend Parity

Every backend change (API endpoint, model, migration, job, event, error code) **must** have a corresponding frontend surface:

- If a UI exists for the affected area, **update it** to use the new data or behavior.
- If no UI exists, **scaffold a minimal but functional UI** (page, component, or admin view) that exposes the new capability.
- It is **never acceptable** to leave a backend-only feature with no UI surface.

When touching backend code:

- Search for related frontend usage and update it.
- If none exists, create a minimal placeholder (e.g., feature toggle, settings panel, debug/admin screen) so the feature is visible and testable from the UI.

## 2. Vertical Slices

Always work in vertical slices. One feature = API + UI + wiring + types + basic validation + error handling.

- Do **not** propose or implement backend-only tickets unless the prompt explicitly says `"backend-only infrastructure"`.
- When implementing a feature, always propose **both backend and frontend changes**.
- Prefer co-located feature code under `features/<feature-name>/` when adding new capabilities.

When I say "implement X feature", respond with:

1. A short plan listing **backend tasks** and **frontend tasks**.
2. The files you will create or modify.
3. Any product assumptions you're making.

## 3. Shared Contracts & Types

- Never hand-code request/response types on the frontend that duplicate backend definitions.
- Always derive types from the shared contract definitions when available (e.g., Zod schemas, OpenAPI, TypeScript interfaces in `shared/`).
- When adding a new endpoint, also update or create the corresponding typed client/SDK.

## 4. Assumption-Making (Never Stall)

When product requirements are ambiguous:

- Make a **reasonable, conservative assumption** that would be acceptable in production.
- Document it under an `Assumptions` section in code comments and, if relevant, in the PR description.
- Design the implementation so the assumption can be changed with minimal code edits (e.g., config value, feature flag, copy change).
- Do **NOT** leave TODOs that block end-to-end functionality if you can reasonably decide.

If you're missing details, **make a decision, document it, and move forward** instead of leaving the feature half-wired.

## 5. Pull Request Expectations

Any PR with backend changes **must** include:

- At least one frontend file change, **or** a written justification titled `No-UI Justification` in the PR description.
- Updated mocks/types/SDKs for any new or changed endpoints.
- Assumptions documented in code comments or the PR description.

## 6. Error Handling Parity

Whenever you add a new error code or validation rule on the backend:

- Also update frontend error rendering and copy to handle it.
- The UI must never show a raw error code the user can't understand.

## 7. Data Migrations & UI Tolerance

- Migrations must be forward-compatible.
- The UI must tolerate both old and new data shapes during rollout.
- Design API changes in two steps when possible: (1) add new fields (additive), (2) switch behavior. This way the UI never hard-crashes during migration.

## 8. Observability

For every new feature, include:

- At least one log line that clearly identifies the feature (action + result).
- At least one place in the UI (can be admin-only) where you can verify the feature is working.

## 9. Performance Awareness

- When composing multiple backend calls in a UI flow, minimize round trips.
- Explain your choice in comments when a UI action triggers more than one backend call.

## 10. Design Consistency

- Always reuse existing UI components before creating new ones.
- Only create new components if no close match exists, and place them in the shared design system.
- Match the existing dark theme (background `#0a0a0a`, accent `#22c55e`) and component patterns.

## 11. Security By Default

- All new endpoints must have auth/authorization checks.
- The frontend must reflect allowed actions based on permissions.
- Do **not** expose a capability in the UI unless you also enforce permissions in the backend.
- Never expose secrets, API keys, or internal IDs to the client.

## 12. Feature Flags

- New features that are not fully ready for all users must be guarded by a shared feature flag used in **both** frontend and backend.
- Feature flags should be evaluated from a common source so frontend and backend stay in sync.

## 13. Project Structure

- All new feature work should live under feature folders: `features/<feature-name>/`.
- Shared contracts live under `features/<feature-name>/shared/`.
- When you add a backend file under a feature's `backend/` folder, ensure there is a sibling `frontend/` file updated or created.
- Backend API source lives in `backend/src/`.
- Frontend source lives in `frontend/` (SPA) or `landing/` (static pages).

## 14. Testing

- Every new endpoint should have at minimum one happy-path test.
- Every new UI component should have basic rendering verification.
- Test files live alongside the code they test (co-located).

## 15. Message Discipline

Every single message you send must begin with:

1. **Goal:** One sentence stating what you are doing right now.
2. **Files:** The exact file paths you are reading or modifying.

No exceptions. State your goal and files before any other output.

## 16. ICP Alignment (Non-Negotiable)

Every product decision must serve the ICP defined in [`docs/icp.md`](docs/icp.md).

- **Target user:** Non-technical small business owners with zero programming knowledge
- **Language:** No technical jargon in any user-facing surface. See `docs/icp.md` "Language Rules" for the full never-say list.
- **Features:** Must be advanced AND intuitive. Include capabilities automatically based on what the business needs — don't make users configure or "add" features.
- **Ecosystem:** AgentBox = Portals (apps) + AI Agents + Workflows. Multi-agent chains are a core feature, not an add-on.
- **Three phases:** Build / Grow / Operate — all included automatically, no tier-gating.
- **Pricing:** $29/build, $9/mo hosting, free first build, $99-199 done-for-you.

When in doubt, read `docs/icp.md` and ask: "Would Maria the nail salon owner understand this?"
