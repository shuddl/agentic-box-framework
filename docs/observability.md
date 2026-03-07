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

## Stage 2 MVP Metrics

Persisted in `operational_metrics` from Stage 2 route handlers:

- `stage2.render.idempotent_hit`
- `stage2.render.created`
- `stage2.render.completed`
- `stage2.publish.idempotent_hit`
- `stage2.publish.created`
- `stage2.publish.completed`
- `stage2.error.publish_invalid_render`

Required dimensions:

- `userId`
- `renderId` or `publishJobId` when present
- `sessionId` or `productId` when present
- `status`
- `idempotencyKey` (create operations)

Suggested alerting for MVP:

- `stage2.error.publish_invalid_render` > 5 in 15m
- `stage2.render.created` to `stage2.render.completed` ratio < 0.95 over 1h
- `stage2.publish.created` to `stage2.publish.completed` ratio < 0.98 over 1h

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
