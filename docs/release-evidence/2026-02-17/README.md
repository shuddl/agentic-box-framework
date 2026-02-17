# Release Evidence - 2026-02-17

Scope: paid pilot runtime v2 rollout (dual-write + shadow-read baseline), migration/deploy evidence, and pending authenticated smoke closure.

## Required

- `staging/`:
  - migration/deploy transcript (`009_runtime_v2.sql`)
  - runtime parity baseline query output
  - authenticated smoke + alert evidence (pending)
- `production/`:
  - migration/deploy transcript (`009_runtime_v2.sql`)
  - runtime parity baseline query output
  - authenticated smoke + alert evidence (pending)

## Captured

- `staging/runtime-v2-20260217T211831Z/rollout.log`
- `production/runtime-v2-20260217T211933Z/rollout.log`
- `deployments-list.txt`

## Notes

- Runtime rollout is complete in both environments.
- Authenticated smoke and synthetic alert proof remain open and are intentionally sequenced to the final auth track.
