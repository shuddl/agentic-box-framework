# Staging Migration + Authenticated Smoke Evidence (2026-02-17)

## Migration Execution

- [ ] Run migration:
  - `wrangler d1 execute agentbox-core-staging --file=./migrations/008_agent_os_runtime.sql --env staging --remote`
- [ ] Record command output + bookmark.

## Authenticated Smoke (optional if staging Access enabled)

- [ ] If Access enforced in staging, run:
  - `CF_ACCESS_JWT=<jwt> OPS_TRIGGER_TOKEN=<token> API_BASE=<staging-url> ./scripts/smoke-prod-authenticated.sh`
- [ ] If staging bypass remains enabled, document bypass rationale and run equivalent API checks.

Capture and attach:

- [ ] `POST /api/tasks` success response
- [ ] SSE stream first status payload
- [ ] Comment/replan responses
- [ ] Secret status response
- [ ] Secret audit response (`GET /api/secrets/audit`)
- [ ] Graph decomposition response (`POST /api/tasks/:id/graph/decompose`)
- [ ] Memory/message/coordinator/cost responses (`/memory`, `/messages`, `/coordinator`, `/costs`)
- [ ] Human task list (and completion response if present)
- [ ] Synthetic alert response (`log_only` or `runtime_error`) with authenticated request

## Result

- [ ] Staging evidence captured for migration and smoke scope
