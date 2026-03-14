/**
 * Observability / logging helper functions.
 *
 * Extracted from backend/src/index.ts to keep the main worker entry
 * focused on routing.  Each function writes structured events to D1
 * tables used by the admin dashboard for operational visibility.
 *
 * Uses a lightweight Env shim so this module compiles without pulling
 * in the full @cloudflare/workers-types dependency.
 */

// Avoid importing @cloudflare/workers-types — keep the module self-contained.
type D1Database = any;

interface Env {
  DB: D1Database;
}

/**
 * Write a numeric metric sample to the `operational_metrics` table.
 */
export async function logMetric(
  env: Env,
  metricName: string,
  metricValue: number,
  dimensions: Record<string, unknown>
): Promise<void> {
  try {
    await env.DB.prepare(
      'INSERT INTO operational_metrics (id, metric_name, metric_value, dimensions_json, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(
        `met_${crypto.randomUUID().slice(0, 12)}`,
        metricName,
        metricValue,
        JSON.stringify(dimensions),
        new Date().toISOString()
      )
      .run();
  } catch (error) {
    console.warn('metric_log_failed', { metricName, error: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * Record a sandbox lifecycle event (create, start, stop, destroy, etc.).
 */
export async function logSandboxEvent(
  env: Env,
  userId: string,
  sandboxId: string | null,
  eventName: string,
  status: string,
  details: Record<string, unknown>
): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO sandbox_lifecycle_events (id, sandbox_id, user_id, event_name, status, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        `sbe_${crypto.randomUUID().slice(0, 12)}`,
        sandboxId,
        userId,
        eventName,
        status,
        JSON.stringify(details),
        new Date().toISOString()
      )
      .run();
  } catch (error) {
    console.warn('sandbox_event_log_failed', { eventName, error: error instanceof Error ? error.message : String(error) });
  }
}

/**
 * Audit-log a secret upsert or deletion for compliance tracking.
 */
export async function logSecretAuditEvent(
  env: Env,
  userId: string,
  provider: string,
  action: 'upserted' | 'deleted',
  metadata: Record<string, unknown>
): Promise<void> {
  try {
    await env.DB.prepare(
      'INSERT INTO secret_audit_events (id, user_id, provider, action, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(
        `sau_${crypto.randomUUID().slice(0, 12)}`,
        userId,
        provider,
        action,
        JSON.stringify(metadata),
        new Date().toISOString()
      )
      .run();
  } catch (error) {
    console.warn('secret_audit_log_failed', { provider, action, error: error instanceof Error ? error.message : String(error) });
  }
}
