# Release Notes - 2026-02-16

## Release Metadata

- Date: 2026-02-16
- Version/Tag: worker `e0197d31-abd5-4127-aad1-4680ac64b1c4` (production), `f6a7d968-0abf-41c2-b96c-2497f357c49b` (staging)
- Release Owner: spencer@prettygood.work
- Rollback Owner: spencer@prettygood.work
- Environments: staging, production

## Scope

- Added deliverables history API/UI.
- Added sandbox lifecycle APIs (status/reconcile/teardown).
- Added synthetic failure endpoint for alert-path validation.
- Added analytics ingestion baseline and collaborator role baseline.
- Added launch hardening migration (`006_launch_hardening.sql`).

## Verification

- [x] Staging smoke run complete (with documented limitations)
- [ ] Production smoke run complete (authenticated flows blocked by Access JWT setup)
- [ ] Synthetic alert path validated Cloudflare + Slack end-to-end in production
- [x] CI suites green (lint/build/typecheck/E2E/integration locally)

Evidence links:
- Staging evidence: `docs/release-evidence/2026-02-16/staging/migrations-and-smoke.md`
- Production evidence: `docs/release-evidence/2026-02-16/production/migrations-and-smoke.md`

## Known Risks

1. Production Access config placeholders prevent authenticated smoke completion.
2. Slack alert proof is not yet captured in production.

## Rollback Plan

1. Identify bad deployment ID.
2. Roll back worker deployment.
3. Validate rollback smoke tests.
4. Communicate incident resolution.
