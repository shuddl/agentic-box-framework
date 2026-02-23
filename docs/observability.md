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
- `node_started`
- `node_evaluated`
- `node_failed_quality_gate`
- `node_retried`
- `runtime_policy_violation`

## Metrics Baseline

Persisted in `operational_metrics`:

- `comment_queue_count`
- `replan_apply_requested`
- `secrets_missing_block_count`
- `sandbox_reconcile_count`
- `synthetic_failure_triggered`
- `node_quality_gate_failed`
- `runtime_policy_violation_count`
- `runtime_policy_upsert_count`

Use these to derive:

- `checkpoint_wait_ms`
- `replan_apply_ms`
- `stream_reconnect_count` (frontend event telemetry)
- `provider_retry_count`
- `provider_circuit_open`
- `analytics_funnel_conversion_rate`
- `analytics_error_rate`

Suggested launch thresholds:

- `provider_circuit_open`: `0` per 15m window
- `request_error` events: `< 3` per 15m window
- `secrets_missing_block_count`: `< 5` per hour
- `analytics_error_rate`: `< 2%` of analytics events in 1h
- `checkpoint_wait_ms` p95: `< 120000`
- `runtime_policy_violation_count`: `0` per 15m window
- `node_quality_gate_failed`: `< 10%` of evaluated nodes per 1h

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
5. Confirm runtime parity status:
   - `SELECT * FROM runtime_parity_checks WHERE parity_state = 'mismatch' ORDER BY checked_at DESC LIMIT 20;`
   - `SELECT * FROM runtime_task_state_v2 WHERE task_id = '<task_id>';`

## Pilot Sev Definitions

- `Sev-1`: User-impacting outage or data-loss risk across active pilot workflows.
- `Sev-2`: Major degradation with workaround (workflow can still complete).
- `Sev-3`: Localized issue with low blast radius.
