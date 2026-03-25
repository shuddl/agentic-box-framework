import type { AppEnv } from './env';
import { recordMetric } from './observability/structured-metrics';

// ---------------------------------------------------------------------------
// Weekly digest — called every Monday at 09:00 UTC via cron "0 9 * * 1"
//
// Assumptions:
//   - The platform uses Clerk for auth; there is no guaranteed `users` table
//     with an `email` column. We attempt the query and fall back to the
//     email_events table (which stores recipient addresses from prior sends).
//   - Email delivery requires the RESEND_API_KEY secret. If it is absent we
//     log the digest data only (infrastructure is ready; email is opt-in).
//   - The per-preview error log table follows the naming convention
//     `<preview_id>_errors`. Missing tables are silently skipped.
//   - We cap at 100 tasks per run. A follow-up can add cursor pagination if
//     the user base grows beyond that threshold.
// ---------------------------------------------------------------------------
export async function sendWeeklyDigests(env: AppEnv): Promise<void> {
  // Fetch all active deployed tasks (up to 100).
  const tasks = await env.DB.prepare(
    `SELECT DISTINCT t.user_id, t.id AS task_id, t.active_preview_id, t.title
     FROM tasks t
     WHERE t.status IN ('completed', 'operating') AND t.active_preview_id IS NOT NULL
     LIMIT 100`
  ).all<{ user_id: string; task_id: string; active_preview_id: string; title: string }>();

  for (const task of (tasks.results ?? [])) {
    // --- Page views this week -----------------------------------------------
    const viewsRow = await env.DB.prepare(
      `SELECT COUNT(*) AS views FROM analytics_events
       WHERE preview_id = ? AND created_at >= datetime('now', '-7 days')`
    ).bind(task.active_preview_id).first<{ views: number }>();
    const views = viewsRow?.views ?? 0;

    // --- Error count this week (table may not exist) -------------------------
    let errorCount = 0;
    try {
      const errRow = await env.DB.prepare(
        `SELECT COUNT(*) AS cnt FROM "${task.active_preview_id}_errors"
         WHERE created_at >= datetime('now', '-7 days')`
      ).first<{ cnt: number }>();
      errorCount = errRow?.cnt ?? 0;
    } catch {
      // table doesn't exist yet — that's fine
    }

    // --- Uptime from health_checks -------------------------------------------
    const healthRow = await env.DB.prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN status_code >= 200 AND status_code < 400 THEN 1 ELSE 0 END) AS healthy
       FROM health_checks WHERE task_id = ? AND checked_at >= datetime('now', '-7 days')`
    ).bind(task.task_id).first<{ total: number; healthy: number }>();
    const uptimePct =
      (healthRow?.total ?? 0) > 0
        ? Math.round(((healthRow?.healthy ?? 0) / healthRow!.total) * 1000) / 10
        : 100;

    // --- Failure breakdown from health_checks --------------------------------
    let failureBreakdown = '';
    try {
      const failures = await env.DB.prepare(
        `SELECT error_reason, COUNT(*) AS cnt
         FROM health_checks
         WHERE task_id = ? AND status_code = 0 AND checked_at >= datetime('now', '-7 days')
         GROUP BY error_reason ORDER BY cnt DESC LIMIT 5`
      ).bind(task.task_id).all<{ error_reason: string | null; cnt: number }>();
      const reasons = (failures.results ?? []).filter(r => r.cnt > 0);
      if (reasons.length > 0) {
        failureBreakdown = reasons
          .map(r => `${r.error_reason ?? 'unknown'}: ${r.cnt}`)
          .join(', ');
      }
    } catch {
      // error_reason column may not exist yet
    }

    // --- Skip email if Resend key is not configured --------------------------
    if (!env.RESEND_API_KEY) {
      console.log(
        `weekly_digest_skip taskId=${task.task_id} reason=no_resend_key views=${views} errors=${errorCount} uptime=${uptimePct}`
      );
      continue;
    }

    // --- Resolve user email --------------------------------------------------
    // Strategy: try users table first, then fall back to email_events table
    // (which stores recipient addresses from prior email sends).
    let userEmail: string | null = null;
    try {
      const userRow = await env.DB.prepare(
        'SELECT email FROM users WHERE id = ?'
      ).bind(task.user_id).first<{ email: string }>();
      userEmail = userRow?.email ?? null;
    } catch {
      // users table does not exist — try fallback
    }

    if (!userEmail) {
      try {
        const emailRow = await env.DB.prepare(
          `SELECT recipient FROM email_events
           WHERE user_id = ? ORDER BY created_at DESC LIMIT 1`
        ).bind(task.user_id).first<{ recipient: string }>();
        userEmail = emailRow?.recipient ?? null;
      } catch {
        // email_events table doesn't exist either
      }
    }

    if (!userEmail) {
      console.log(
        `weekly_digest_skip taskId=${task.task_id} reason=no_user_email views=${views} errors=${errorCount} uptime=${uptimePct}`
      );
      continue;
    }

    // --- Send digest via Resend ----------------------------------------------
    const appTitle = task.title ?? task.task_id;
    const failureSection = failureBreakdown
      ? `<li>Failure reasons: <strong>${failureBreakdown}</strong></li>`
      : '';
    const html = `
      <h2>Weekly summary for ${appTitle}</h2>
      <ul>
        <li>Page views this week: <strong>${views.toLocaleString()}</strong></li>
        <li>API errors: <strong>${errorCount}</strong></li>
        <li>Uptime: <strong>${uptimePct}%</strong></li>
        ${failureSection}
      </ul>
      <p>View your app on <a href="https://box.j--a.net">AgentBox</a></p>
    `;

    await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'AgentBox <digest@box.j--a.net>',
        to: userEmail,
        subject: `Your weekly app summary — ${appTitle}`,
        html,
      }),
    }).catch(() => {
      // Email delivery is non-critical — log but never throw
      console.log(`weekly_digest_send_failed taskId=${task.task_id}`);
    });

    console.log(
      `weekly_digest_sent taskId=${task.task_id} userId=${task.user_id} views=${views} errors=${errorCount} uptime=${uptimePct}`
    );
  }
}

// ---------------------------------------------------------------------------
// Failure reason classification
// ---------------------------------------------------------------------------

type FailureReason = 'timeout' | 'dns_failure' | 'tls_error' | 'connection_refused' | 'network_error';

/**
 * Classify a fetch error into a specific failure reason.
 * Parses the error message to distinguish between different types of failures.
 */
function classifyError(err: unknown): FailureReason {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();

  if (msg.includes('timeout') || msg.includes('aborted') || msg.includes('timed out')) {
    return 'timeout';
  }
  if (msg.includes('dns') || msg.includes('getaddrinfo') || msg.includes('resolve') || msg.includes('notfound')) {
    return 'dns_failure';
  }
  if (msg.includes('ssl') || msg.includes('tls') || msg.includes('certificate') || msg.includes('cert')) {
    return 'tls_error';
  }
  if (msg.includes('refused') || msg.includes('econnrefused')) {
    return 'connection_refused';
  }
  return 'network_error';
}

// ---------------------------------------------------------------------------
// Health check endpoint — called every 5 minutes via cron
// ---------------------------------------------------------------------------

export default {
  async scheduled(event: ScheduledEvent, env: AppEnv, ctx: ExecutionContext) {
    const previews = await env.DB.prepare(
      `SELECT p.id, p.task_id, p.preview_url FROM previews p
       INNER JOIN tasks t ON t.id = p.task_id
       WHERE p.preview_url IS NOT NULL AND p.status = 'live' AND t.status IN ('completed', 'operating')
       LIMIT 50`
    ).all();

    for (const row of (previews.results ?? []) as Array<{ id: string; task_id: string; preview_url: string }>) {
      ctx.waitUntil(checkEndpoint(env, row.task_id, row.preview_url));
    }
  },
};

/**
 * Check a single endpoint and record the result in health_checks.
 *
 * Differentiates failure types:
 *   - status_code > 0: HTTP response received (may be 4xx/5xx)
 *   - status_code = 0 + error_reason: network-level failure with classification
 *
 * Uses a one-retry strategy for transient failures: if the first attempt
 * fails with a timeout or network error, waits 2s and retries once.
 */
async function checkEndpoint(env: AppEnv, taskId: string, url: string) {
  const { statusCode, latencyMs, errorReason } = await attemptCheck(url);

  // Smart retry: for transient failures, try once more after a brief pause
  if (statusCode === 0 && (errorReason === 'timeout' || errorReason === 'network_error')) {
    await new Promise(r => setTimeout(r, 2000));
    const retry = await attemptCheck(url);
    // Use the retry result only if it succeeded
    if (retry.statusCode > 0) {
      await recordCheck(env, taskId, url, retry.statusCode, retry.latencyMs, null);
      return;
    }
    // Both attempts failed — record the retry result with reason
    await recordCheck(env, taskId, url, retry.statusCode, retry.latencyMs, retry.errorReason);
    return;
  }

  await recordCheck(env, taskId, url, statusCode, latencyMs, errorReason);
}

interface CheckResult {
  statusCode: number;
  latencyMs: number;
  errorReason: FailureReason | null;
}

async function attemptCheck(url: string): Promise<CheckResult> {
  const start = Date.now();
  try {
    const resp = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(10000),
    });
    return {
      statusCode: resp.status,
      latencyMs: Date.now() - start,
      errorReason: null,
    };
  } catch (err) {
    return {
      statusCode: 0,
      latencyMs: Date.now() - start,
      errorReason: classifyError(err),
    };
  }
}

async function recordCheck(
  env: AppEnv,
  taskId: string,
  url: string,
  statusCode: number,
  latencyMs: number,
  errorReason: string | null,
) {
  const now = new Date().toISOString();

  try {
    await env.DB.prepare(
      'INSERT INTO health_checks (id, task_id, endpoint, status_code, latency_ms, error_reason, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).bind(crypto.randomUUID(), taskId, url, statusCode, latencyMs, errorReason, now).run();
  } catch {
    // Fallback: error_reason column may not exist yet (migration 043 not applied)
    await env.DB.prepare(
      'INSERT INTO health_checks (id, task_id, endpoint, status_code, latency_ms, checked_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(crypto.randomUUID(), taskId, url, statusCode, latencyMs, now).run();
  }

  // Record metric for health check results
  if (statusCode === 0) {
    void recordMetric(env.DB as any, 'health_check_failed', 1, {
      task_id: taskId,
      error_reason: errorReason ?? 'unknown',
      latency_ms: latencyMs,
    });
  } else if (statusCode >= 500) {
    void recordMetric(env.DB as any, 'health_check_5xx', 1, {
      task_id: taskId,
      status_code: statusCode,
    });
  }
}
