/**
 * Structured Metrics Service — backend/src/observability/structured-metrics.ts
 *
 * Provides fire-and-forget metric recording to the `platform_metrics` D1 table
 * and query helpers consumed by the admin dashboard.
 *
 * This is ADDITIVE — the existing `logMetric` in `observability/metrics.ts`
 * is not modified. This module targets a different table (`platform_metrics`)
 * with a simpler schema optimised for high-volume event counting.
 *
 * Assumptions:
 *   - D1 database is bound as `DB` in the worker env.
 *   - The `platform_metrics` table exists (created by migration 040).
 *   - `recordMetric` is called in a fire-and-forget manner; callers should
 *     not await it on the hot path unless they want back-pressure.
 */

// Lightweight D1 shim — avoids importing the full @cloudflare/workers-types.
type D1Database = {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<unknown>;
      all(): Promise<{ results: Array<Record<string, unknown>> }>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
    };
  };
};

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface MetricEvent {
  event: string;
  value?: number;
  dimensions?: Record<string, string | number | boolean>;
}

export interface AggregatedMetric {
  event: string;
  count: number;
  totalValue: number;
  lastSeen: string;
}

export interface TimeSeriesBucket {
  date: string;
  count: number;
  totalValue: number;
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

/**
 * Record a metric event to D1.
 * Fire-and-forget — never throws, never blocks the request.
 */
export async function recordMetric(
  db: D1Database,
  event: string,
  value?: number,
  dimensions?: Record<string, string | number | boolean>,
): Promise<void> {
  try {
    await db
      .prepare(
        'INSERT INTO platform_metrics (event_name, value, dimensions_json, created_at) VALUES (?, ?, ?, ?)',
      )
      .bind(
        event,
        value ?? 1,
        JSON.stringify(dimensions ?? {}),
        new Date().toISOString(),
      )
      .run();
  } catch (err: unknown) {
    // Intentionally swallowed — metric loss is acceptable; request failure is not.
    console.warn('structured_metric_write_failed', {
      event,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

// ---------------------------------------------------------------------------
// Read — aggregated
// ---------------------------------------------------------------------------

/**
 * Query metrics for admin dashboard.
 * Returns aggregated counts per event in the given time window.
 */
export async function queryMetrics(
  db: D1Database,
  options: {
    since?: string; // ISO date string, default 7 days ago
    eventFilter?: string; // optional exact-match event name filter
    limit?: number; // max rows returned, default 100
  } = {},
): Promise<AggregatedMetric[]> {
  const since =
    options.since ?? new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const limit = options.limit ?? 100;

  let sql = `
    SELECT
      event_name  AS event,
      COUNT(*)    AS count,
      SUM(value)  AS totalValue,
      MAX(created_at) AS lastSeen
    FROM platform_metrics
    WHERE created_at >= ?
  `;
  const binds: unknown[] = [since];

  if (options.eventFilter) {
    sql += ' AND event_name = ?';
    binds.push(options.eventFilter);
  }

  sql += ' GROUP BY event_name ORDER BY count DESC LIMIT ?';
  binds.push(limit);

  const result = await db.prepare(sql).bind(...binds).all();

  return (result.results ?? []).map((r) => ({
    event: String(r.event),
    count: Number(r.count),
    totalValue: Number(r.totalValue),
    lastSeen: String(r.lastSeen),
  }));
}

// ---------------------------------------------------------------------------
// Read — time series
// ---------------------------------------------------------------------------

/**
 * Get a time-series for a specific metric (daily buckets).
 */
export async function queryMetricTimeSeries(
  db: D1Database,
  event: string,
  days: number = 30,
): Promise<TimeSeriesBucket[]> {
  const since = new Date(
    Date.now() - days * 24 * 60 * 60 * 1000,
  ).toISOString();

  const result = await db
    .prepare(
      `
      SELECT
        date(created_at) AS date,
        COUNT(*)         AS count,
        SUM(value)       AS totalValue
      FROM platform_metrics
      WHERE event_name = ? AND created_at >= ?
      GROUP BY date(created_at)
      ORDER BY date ASC
    `,
    )
    .bind(event, since)
    .all();

  return (result.results ?? []).map((r) => ({
    date: String(r.date),
    count: Number(r.count),
    totalValue: Number(r.totalValue),
  }));
}
