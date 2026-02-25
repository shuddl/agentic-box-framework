import type { AppEnv } from './env';

export default {
  async scheduled(event: ScheduledEvent, env: AppEnv, ctx: ExecutionContext) {
    const tasks = await env.DB.prepare(
      `SELECT id, preview_url FROM tasks WHERE preview_url IS NOT NULL AND status IN ('completed', 'operating') LIMIT 50`
    ).all();

    for (const task of (tasks.results ?? []) as Array<{ id: string; preview_url: string }>) {
      ctx.waitUntil(checkEndpoint(env, task.id, task.preview_url));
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
