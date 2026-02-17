# Staging Runtime V2 Rollout + Smoke Evidence (2026-02-17)

## Runtime V2 Migration + Deploy (Executed)

- [x] Applied migration:
  - `wrangler d1 execute agentbox-core-staging --file=./migrations/009_runtime_v2.sql --env staging --remote`
- [x] Migration bookmark recorded:
  - `00000004-00000006-00005015-c93cadb6e90b1cd9d237594e99e689d6`
- [x] Deployed staging worker:
  - URL: `https://agentbox-engine-staging.spencer-1d4.workers.dev`
  - Version ID: `caac1bed-a67f-4014-b422-61f3a8cc95f8`
- [x] Health check:
  - `GET /api/health` returned `{"status":"ok","version":"1.1.0"}`
- [x] Runtime parity baseline query:
  - `SELECT COUNT(*) AS mismatches FROM runtime_parity_checks ...` => `0`
- [x] Runtime v2 table baseline query:
  - `state_rows=0`, `event_rows=0`

## Evidence Artifacts

- Rollout log:
  - `docs/release-evidence/2026-02-17/staging/runtime-v2-20260217T211831Z/rollout.log`
- Deployment history snapshot:
  - `docs/release-evidence/2026-02-17/deployments-list.txt`

## Authenticated Smoke + Alert Path (Deferred)

- [ ] Authenticated smoke run (`scripts/smoke-prod-auth.sh`) with bearer/Access token.
- [ ] Synthetic alert validation with `OPS_TRIGGER_TOKEN` + downstream Slack proof.

Reason for deferral:
- Pilot execution sequence is prioritizing runtime/persistence hardening first; auth-complete validation is intentionally scheduled for the final auth track.

## Result

- [x] Staging runtime v2 migration and deployment complete.
- [x] Staging parity baseline is clean (`mismatches=0`).
- [ ] Staging authenticated smoke and alert evidence still pending.
