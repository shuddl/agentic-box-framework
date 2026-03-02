import type { AppEnv } from './env';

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
