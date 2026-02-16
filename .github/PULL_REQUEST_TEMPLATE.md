## Summary

<!-- Briefly describe what this PR does and why. -->

## Changes

<!-- List the key files and areas changed. -->

## Checklist

### Frontend / Backend Parity

- [ ] Backend changes have corresponding frontend updates, **or** I added a `No-UI Justification` section below.
- [ ] New or changed endpoints are wired into at least one user-facing or admin screen.
- [ ] Updated typed client/SDK for any new or changed endpoints.

### Assumptions & Documentation

- [ ] Assumptions are documented in code comments or this PR description.
- [ ] Any ambiguous product requirements were resolved with conservative defaults (documented in an `Assumptions` section).

### Quality

- [ ] Error handling: new error codes/validations have corresponding frontend error rendering.
- [ ] Observability: new features include basic logging and at least one way to verify behavior from the UI.
- [ ] Security: new endpoints have auth/authorization checks; frontend reflects allowed actions.

### Data & Rollout

- [ ] Migrations are forward-compatible; UI tolerates both old and new data shapes during rollout.
- [ ] New capabilities use a shared feature flag in both frontend and backend (if not fully ready for all users).

### Design & Performance

- [ ] Reused existing UI components where possible; new components follow the design system.
- [ ] Minimized backend round trips in any new UI flow; choices explained in comments.

---

## No-UI Justification

<!-- If this PR has backend changes without frontend updates, explain why here. Delete this section if not applicable. -->

## Assumptions

<!-- List any product assumptions made during implementation. Delete this section if not applicable. -->
