# Release Notes - 2026-02-17

## Release Metadata

- Date: 2026-02-17
- Release Owner: spencer@prettygood.work
- Rollback Owner: spencer@prettygood.work
- Environments: staging, production

## Scope

- Added Agent OS runtime migration (`008_agent_os_runtime.sql`) with:
  - task graphs (`task_graphs`, `task_graph_nodes`)
  - agent memory (`agent_memory_entries`)
  - agent message bus (`agent_messages`)
  - coordinator events (`coordinator_events`)
  - cost telemetry (`task_cost_events`)
  - secret audit trail (`secret_audit_events`)
- Added backend APIs for graph decomposition/retrieval, memory, messaging, coordinator status, cost center, and secret audit.
- Extended collaborator controls with role-aware governance UI actions and preview read/mutation enforcement.
- Upgraded orchestrator with dependency-aware scheduling waves, retry-based stuck-loop detection, coordinator status/escalation events, and cost-event logging.
- Added authenticated smoke automation script: `scripts/smoke-prod-authenticated.sh`.
- Expanded test coverage for new API routes, migration, and UI surfaces.
- Added additive roadmap tracker: `docs/agent-os-additive-roadmap.md`.
- Added missing execution skills:
  - `skills/email-automation/SKILL.md`
  - `skills/seo-optimization/SKILL.md`
  - `skills/social-media/SKILL.md`
  - `skills/payment-processing/SKILL.md`
  - `skills/testing-automation/SKILL.md`
  - `skills/deployment/SKILL.md`
  - `skills/data-pipeline/SKILL.md`

## Verification

- [x] Backend typecheck passes
- [x] Backend integration tests pass
- [x] Frontend lint passes
- [x] Frontend build passes
- [x] Frontend Playwright E2E suite passes
- [ ] Staging authenticated smoke captured in evidence
- [ ] Production authenticated smoke captured in evidence
- [ ] Production synthetic alert path validated with Slack evidence

## Known Risks

1. Production smoke and alert evidence remain blocked by Access JWT + ops token provisioning.
2. Cost model uses estimated token-to-cost conversion and requires calibration against provider billing exports.

## Rollback Plan

1. Roll back worker deployment to last known good version.
2. If migration rollback required, restore D1 from prior backup and replay validated migrations.
3. Re-run smoke scripts and confirm no regressions in founder loop.
