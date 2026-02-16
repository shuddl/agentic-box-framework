# Observability Baseline

## Logging

Use structured logs with fields:

- `event`
- `taskId`
- `userId`
- `status`
- `error`

Key events:

- `request_error`
- `task_created`
- `task_cancelled`
- `human_task_created`
- `anthropic_retry`
- `synthetic_failure_triggered`
- `sandbox_lifecycle_events`

## Metrics Baseline

Persisted in `operational_metrics`:

- `comment_queue_count`
- `replan_apply_requested`
- `secrets_missing_block_count`
- `sandbox_reconcile_count`
- `synthetic_failure_triggered`

Use these to derive:

- `checkpoint_wait_ms`
- `replan_apply_ms`
- `stream_reconnect_count` (frontend event telemetry)
- `provider_retry_count`
- `provider_circuit_open`

## Real-time Debugging

```bash
cd backend
npm run tail
```

Filter by task ID in logs during incidents.

## Incident Triage

1. Check worker logs for `request_error`
2. Validate D1 row state for task/human_task
3. Confirm R2 object existence for artifacts/previews
4. Verify Cloudflare Access policy and origin allowlist
