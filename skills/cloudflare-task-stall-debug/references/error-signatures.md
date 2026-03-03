# Error Signatures

Use this table after running:

- `scripts/capture_worker_tail.py`
- `scripts/probe_task_runtime.py`

## Signature Map

| Signature | Likely Cause | Next Command |
|---|---|---|
| `timeout: command not found` | Shell workflow depends on GNU `timeout` (common on macOS). | Use `python3 scripts/capture_worker_tail.py --worker agentbox-engine --seconds 30 --out /tmp/tail.jsonl` |
| `no_events=true` from tail summary | Worker received no matching traffic during capture window, wrong worker target, or tail auth issue. | Re-run tail + trigger stream wake: `python3 scripts/capture_worker_tail.py ...` in one shell, then `python3 scripts/probe_task_runtime.py --task-id <id> --sse-wake --duration-seconds 60` in another. |
| `classification=likely_stalled` and `status=executing`, `checkpointState=running`, static `tokensUsed/currentStep` | Durable Object execution likely stuck or waiting on upstream call without visible progress. | Capture longer tail (`--seconds 60`) and correlate with probe timestamps; then inspect latest `executionLog`/DO exceptions. |
| `sse_wake.connected=true` but no step/tokens movement | Stream path is reachable, but execution loop is not progressing. | Run probe for 180s and tail in parallel; inspect for repeated retry loops or missing persist/broadcast events. |
| `classification=auth_or_permission_error` with `401/403` | Missing or invalid bearer token for `/api/tasks/:id`. | `export AGENTBOX_BEARER_TOKEN='<token>'` then rerun probe. |

## Correlation Tips

1. Compare `probe_task_runtime.py` sample timestamps with tail log timestamps.
2. If probe shows progress but tail is empty, your tail target/filters are wrong.
3. If both are flat for 180+ seconds in `executing/running`, treat as an actual stall and escalate with captured artifacts (`tail.jsonl` + probe summary JSON).
