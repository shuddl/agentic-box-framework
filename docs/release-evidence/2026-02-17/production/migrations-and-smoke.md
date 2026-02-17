# Production Runtime V2 Rollout + Smoke Evidence (2026-02-17)

## Runtime V2 Migration + Deploy (Executed)

- [x] Applied migration:
  - `wrangler d1 execute agentbox-core --file=./migrations/009_runtime_v2.sql --remote`
- [x] Migration bookmark recorded:
  - `00000004-00000006-00005015-ae4a7318e36fb6d9f854a46794ce27be`
- [x] Deployed production worker:
  - URL: `https://agentbox-engine.spencer-1d4.workers.dev`
  - Version ID: `b7f63feb-51fd-4ede-98f8-23f5f88df551`
- [x] Health check:
  - `GET /api/health` returned `{"status":"ok","version":"1.1.0"}`
- [x] Runtime parity baseline query:
  - `SELECT COUNT(*) AS mismatches FROM runtime_parity_checks ...` => `0`
- [x] Runtime v2 table baseline query:
  - `state_rows=0`, `event_rows=0`

## Evidence Artifacts

- Rollout log:
  - `docs/release-evidence/2026-02-17/production/runtime-v2-20260217T211933Z/rollout.log`
- Deployment history snapshot:
  - `docs/release-evidence/2026-02-17/deployments-list.txt`

## Authenticated Smoke + Alert Path (Deferred)

Use when auth validation track is resumed:

```bash
RUN_ID=smoke_<timestamp> CLERK_BEARER_TOKEN=<token> OPS_TRIGGER_TOKEN=<token> ./scripts/smoke-prod-auth.sh
```

Pending evidence:

- [ ] Authenticated smoke artifacts (`manifest.json`, SSE, comment/replan, secrets, human-tasks).
- [ ] Synthetic alert proof (`synthetic-failure.json` + Slack evidence link).

Reason for deferral:
- Auth is intentionally sequenced after runtime/persistence rollout for paid pilot V1.

## Result

- [x] Production runtime v2 migration and deployment complete.
- [x] Production parity baseline is clean (`mismatches=0`).
- [ ] Production authenticated smoke and alert evidence still pending.
