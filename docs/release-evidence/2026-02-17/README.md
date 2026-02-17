# Release Evidence - 2026-02-17

Scope: Agent OS runtime primitives (graph decomposition, memory bus, coordinator events, cost center telemetry, collaboration controls, secret audit) and authenticated smoke automation.

## Required

- `staging/`:
  - migration transcript (`008_agent_os_runtime.sql`)
  - authenticated smoke output
  - dashboard and alert validation snippets
- `production/`:
  - migration transcript (`008_agent_os_runtime.sql`)
  - authenticated smoke output (`scripts/smoke-prod-authenticated.sh`)
  - synthetic alert output (with Slack proof)

## Notes

- This folder is intentionally created before production auth evidence is captured.
- Fill `production/migrations-and-smoke.md` after running with valid Access JWT + ops token.
