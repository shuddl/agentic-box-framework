# Release Notes - 2026-02-17

## Release Metadata

- Date: 2026-02-17
- Release Owner: spencer@prettygood.work
- Rollback Owner: spencer@prettygood.work
- Environments: staging, production

## Scope

- Added runtime v2 persistence primitives:
  - `runtime_task_state_v2`
  - `runtime_task_events_v2`
  - `runtime_parity_checks`
- Added runtime dual-write adapter and parity instrumentation in orchestrator/API paths.
- Added runtime feature flags in worker config:
  - `RUNTIME_V2_DUAL_WRITE`
  - `RUNTIME_V2_READ_MODE`
- Added rollout evidence structure and runbook updates for paid pilot gates.

## Deploy Evidence (This Release)

- Staging migration/deploy log:
  - `docs/release-evidence/2026-02-17/staging/runtime-v2-20260217T211831Z/rollout.log`
- Production migration/deploy log:
  - `docs/release-evidence/2026-02-17/production/runtime-v2-20260217T211933Z/rollout.log`
- Deployment history:
  - `docs/release-evidence/2026-02-17/deployments-list.txt`

## Runtime Rollout Outcome

- Staging worker version: `caac1bed-a67f-4014-b422-61f3a8cc95f8`
- Production worker version: `b7f63feb-51fd-4ede-98f8-23f5f88df551`
- Staging parity mismatch baseline: `0`
- Production parity mismatch baseline: `0`
- Read mode: `shadow` (both envs)
- Dual-write: `true` (both envs)

## Verification

- [x] Backend typecheck passes
- [x] Backend integration tests pass
- [x] Frontend lint passes
- [x] Frontend build passes
- [x] Frontend Playwright E2E suite passes
- [x] Runtime v2 migration applied in staging
- [x] Runtime v2 migration applied in production
- [x] Staging and production health checks pass post-deploy
- [x] Staging and production parity mismatch baseline is zero
- [ ] Staging authenticated smoke captured with `scripts/smoke-prod-auth.sh`
- [ ] Production authenticated smoke captured with `scripts/smoke-prod-auth.sh`
- [ ] Production synthetic alert path validated with Slack evidence

## Known Open Gates

1. `GATE-SMOKE-PROD`: pending auth token-backed smoke run manifest.
2. `GATE-ALERT-PROD`: pending ops token + Slack proof capture.
3. `GATE-WORKFLOW-PASSES`: pilot workflow ledger accumulation in progress.

## Rollback Plan

1. Use `wrangler deployments list` to identify previous stable version.
2. Execute `wrangler rollback <deployment-id>` for impacted environment.
3. Re-run health + parity baseline checks.
4. Re-run authenticated smoke once auth track is resumed.
