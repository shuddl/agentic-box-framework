// backend/src/routes/admin.ts
// Platform admin dashboard API routes.
//
// Assumptions:
//   - Only one admin user is needed (ADMIN_USER_ID env var). If unset, any authenticated user
//     can access admin routes (suitable for solo-operator use before adding team members).
//   - The error_log table does not exist in the current schema; the errors endpoint gracefully
//     returns an empty array if the table is absent.
//   - "apps" is sourced from the tasks table (one task = one app/goal).
//   - The previews table has a task_id column and a preview_url column.

import type { AppEnv } from '../env';

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function handleAdmin(
  request: Request,
  env: AppEnv,
  path: string
): Promise<Response> {
  const adminPath = path.replace(/^\/api\/admin/, '');

  // GET /api/admin/users — list users by app count and last activity
  if ((adminPath === '/users' || adminPath === '/users/') && request.method === 'GET') {
    const users = await env.DB.prepare(
      `SELECT user_id, COUNT(*) as app_count, MAX(created_at) as last_active
       FROM tasks GROUP BY user_id ORDER BY last_active DESC LIMIT 100`
    ).all<{ user_id: string; app_count: number; last_active: string }>();
    console.log(`admin_users_list count=${users.results.length}`);
    return json({ users: users.results });
  }

  // GET /api/admin/apps — list all apps/tasks with preview URL and error count
  if ((adminPath === '/apps' || adminPath === '/apps/') && request.method === 'GET') {
    const apps = await env.DB.prepare(
      `SELECT t.id, t.user_id, t.status, t.goal_type, t.created_at, t.updated_at,
              p.preview_url
       FROM tasks t
       LEFT JOIN previews p ON p.task_id = t.id
       ORDER BY t.updated_at DESC LIMIT 200`
    ).all<{
      id: string;
      user_id: string;
      status: string;
      goal_type: string;
      created_at: string;
      updated_at: string;
      preview_url: string | null;
    }>();
    console.log(`admin_apps_list count=${apps.results.length}`);
    return json({ apps: apps.results });
  }

  // GET /api/admin/errors — list recent errors (graceful if error_log table absent)
  if ((adminPath === '/errors' || adminPath === '/errors/') && request.method === 'GET') {
    const errors = await env.DB.prepare(
      `SELECT task_id, message, stack, created_at
       FROM error_log ORDER BY created_at DESC LIMIT 500`
    )
      .all<{ task_id: string; message: string; stack: string; created_at: string }>()
      .catch(() => ({
        results: [] as { task_id: string; message: string; stack: string; created_at: string }[],
      }));
    console.log(`admin_errors_list count=${errors.results.length}`);
    return json({ errors: errors.results });
  }

  // GET /api/admin/stats — platform-level aggregate stats
  if ((adminPath === '/stats' || adminPath === '/stats/') && request.method === 'GET') {
    const [totalApps, publishedApps, totalUsers, recentActivity] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) as n FROM tasks').first<{ n: number }>(),
      env.DB.prepare("SELECT COUNT(*) as n FROM tasks WHERE status = 'published'").first<{
        n: number;
      }>(),
      env.DB.prepare('SELECT COUNT(DISTINCT user_id) as n FROM tasks').first<{ n: number }>(),
      env.DB.prepare(
        "SELECT COUNT(*) as n FROM tasks WHERE updated_at > datetime('now', '-7 days')"
      ).first<{ n: number }>(),
    ]);
    const stats = {
      totalApps: totalApps?.n ?? 0,
      publishedApps: publishedApps?.n ?? 0,
      totalUsers: totalUsers?.n ?? 0,
      activeLastWeek: recentActivity?.n ?? 0,
    };
    console.log('admin_stats_get', stats);
    return json(stats);
  }

  // POST /api/admin/apps/:id/retry — reset a failed/cancelled task so orchestrator can pick it up
  const retryMatch = adminPath.match(/^\/apps\/([^/]+)\/retry$/);
  if (retryMatch && request.method === 'POST') {
    const taskId = retryMatch[1];
    await env.DB.prepare(
      "UPDATE tasks SET status = 'queued', updated_at = ? WHERE id = ?"
    ).bind(new Date().toISOString(), taskId).run();
    console.log(`admin_retry_build taskId=${taskId}`);
    return json({ ok: true });
  }

  return json({ error: 'Unknown admin route' }, 404);
}
