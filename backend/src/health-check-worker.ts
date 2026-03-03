import type { AppEnv } from './env';

// ---------------------------------------------------------------------------
// Weekly digest — called every Monday at 09:00 UTC via cron "0 9 * * 1"
//
// Assumptions:
//   - The platform uses Clerk for auth; there is no guaranteed `users` table
//     with an `email` column. We attempt the query and skip gracefully if the
//     table does not exist so the cron never crashes the worker.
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

    // --- Skip email if Resend key is not configured --------------------------
    if (!env.RESEND_API_KEY) {
      console.log(
        `weekly_digest_skip taskId=${task.task_id} reason=no_resend_key views=${views} errors=${errorCount} uptime=${uptimePct}`
      );
      continue;
    }

    // --- Resolve user email (Clerk is the auth system; users table optional) -
    let userEmail: string | null = null;
    try {
      const userRow = await env.DB.prepare(
        'SELECT email FROM users WHERE id = ?'
      ).bind(task.user_id).first<{ email: string }>();
      userEmail = userRow?.email ?? null;
    } catch {
      // users table does not exist — skip email for this task
    }

    if (!userEmail) {
      console.log(
        `weekly_digest_skip taskId=${task.task_id} reason=no_user_email views=${views} errors=${errorCount} uptime=${uptimePct}`
      );
      continue;
    }

    // --- Send digest via Resend ----------------------------------------------
    const appTitle = task.title ?? task.task_id;
    const html = `
      <h2>Weekly summary for ${appTitle}</h2>
      <ul>
        <li>Page views this week: <strong>${views.toLocaleString()}</strong></li>
        <li>API errors: <strong>${errorCount}</strong></li>
        <li>Uptime: <strong>${uptimePct}%</strong></li>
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

async function checkEndpoint(env: AppEnv, taskId: string, url: string) {
  const start = Date.now();
  let statusCode = 0;
  try {
    const resp = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.timeout(10000),
    });
    statusCode = resp.status;
  } catch {
    statusCode = 0;
  }
  const latencyMs = Date.now() - start;

  await env.DB.prepare(
    'INSERT INTO health_checks (id, task_id, endpoint, status_code, latency_ms, checked_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).bind(crypto.randomUUID(), taskId, url, statusCode, latencyMs, new Date().toISOString()).run();
}
