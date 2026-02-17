# Production Migration + Authenticated Smoke Evidence (2026-02-17)

## Migration Execution

- [ ] Run migration:
  - `wrangler d1 execute agentbox-core --file=./migrations/008_agent_os_runtime.sql --remote`
- [ ] Record command output + bookmark.

## Authenticated Smoke (Access JWT)

Use:

```bash
CF_ACCESS_JWT=<jwt> OPS_TRIGGER_TOKEN=<token> API_BASE=<worker-url> ./scripts/smoke-prod-authenticated.sh
```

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

## Alert Path Evidence

- [ ] Cloudflare-side alert event recorded
- [ ] Slack webhook proof captured (message screenshot or payload log)

## Result

- [ ] Production smoke run complete
- [ ] Production synthetic alert path validated
