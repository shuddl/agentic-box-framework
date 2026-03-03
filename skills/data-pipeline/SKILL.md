---
name: data-pipeline
description: Build reliable ingestion, transformation, and analytics-ready aggregates with schema versioning, observability, and reconciliation.
---

# SKILL: Data Pipeline

## Purpose
Turn raw product and operations events into trustworthy decision surfaces for progress, cost, reliability, and growth.

## When to Load
Use when implementing analytics ingestion, ETL/ELT jobs, operational metrics dashboards, cost reporting, or event-driven alerting.

## Prerequisites
- Versioned event schema contract.
- Durable ingestion destination (D1/R2) with dedup support.
- Scheduled execution mechanism for aggregation/backfill.
- Monitoring for freshness, latency, and failure rates.

## Architecture Pattern
Ingest immutable events first, transform into materialized aggregates second, and expose read APIs third.

```sql
CREATE TABLE IF NOT EXISTS pipeline_events (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  event_name TEXT NOT NULL,
  schema_version INTEGER NOT NULL,
  dedup_key TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  occurred_at DATETIME NOT NULL,
  ingested_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(dedup_key)
);

CREATE TABLE IF NOT EXISTS daily_goal_metrics (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL,
  metric_date DATE NOT NULL,
  token_count INTEGER NOT NULL DEFAULT 0,
  cost_cents INTEGER NOT NULL DEFAULT 0,
  escalation_count INTEGER NOT NULL DEFAULT 0,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(task_id, metric_date)
);
```

```ts
export async function ingestEvent(env: Env, event: InboundEvent) {
  await env.DB.prepare(
    `INSERT INTO pipeline_events (id, source, event_name, schema_version, dedup_key, payload_json, occurred_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      `pe_${crypto.randomUUID().slice(0, 12)}`,
      event.source,
      event.eventName,
      event.schemaVersion,
      event.dedupKey,
      JSON.stringify(event.payload),
      event.occurredAt
    )
    .run();
}
```

```ts
export async function aggregateDailyMetrics(env: Env, dateIso: string) {
  await env.DB.prepare(
    `INSERT INTO daily_goal_metrics (id, task_id, metric_date, token_count, cost_cents, escalation_count)
     SELECT
       'dgm_' || substr(hex(randomblob(8)), 1, 12),
       t.task_id,
       t.metric_date,
       t.token_count,
       t.cost_cents,
       COALESCE((
         SELECT COUNT(*)
         FROM coordinator_events ce
         WHERE ce.task_id = t.task_id
           AND ce.event_type = 'escalation'
           AND date(ce.created_at) = date(?)
       ), 0)
     FROM (
       SELECT
         task_id,
         date(created_at) AS metric_date,
         COALESCE(SUM(token_count), 0) AS token_count,
         COALESCE(SUM(cost_cents), 0) AS cost_cents
       FROM task_cost_events
       WHERE date(created_at) = date(?)
       GROUP BY task_id, date(created_at)
     ) t
     ON CONFLICT(task_id, metric_date) DO UPDATE SET
       token_count = excluded.token_count,
       cost_cents = excluded.cost_cents,
       escalation_count = excluded.escalation_count,
       updated_at = CURRENT_TIMESTAMP`
  )
    .bind(dateIso, dateIso)
    .run();
}
```

## Anti-Patterns
- Mutating raw events after ingestion.
- Using unversioned payloads in long-lived pipelines.
- Aggregating without dedup protection.
- Exposing dashboard numbers with no traceability to raw events.
- Running backfills without bounds or impact controls.

## Quality Gate
- [ ] Event schemas are versioned and backward-compatible.
- [ ] Ingestion is idempotent via deterministic dedup keys.
- [ ] Freshness and failure SLOs are measured and alerting-backed.
- [ ] Aggregates are reproducible from immutable source events.
- [ ] Backfill jobs are scoped, observable, and resumable.
- [ ] Dashboard/API metrics include lineage to raw event sources.

## Reference Examples
- dbt-style transformation layering principles.
- Stripe Sigma reporting lineage discipline.
- PostHog event model consistency practices.

## Iteration Protocol
1. If counts drift, verify dedup key logic and replay bounded event windows.
2. If freshness degrades, inspect queue lag and job concurrency limits.
3. If schema changes break consumers, add compatibility transforms before rollout.
4. If backfill is too costly, chunk by date/task and checkpoint progress.
5. Escalate when data correctness cannot be proven from source events.
