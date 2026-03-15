/**
 * Analytics route handlers.
 *
 * Extracted from backend/src/index.ts — handles event ingestion, funnel
 * analysis, retention metrics, and error aggregation.
 */

import type { AppEnv } from '../env';
import { json, readJsonBody, resolveAnalyticsWindow } from '../utils/response';

export const ANALYTICS_FUNNEL_STEPS = [
  'goal_created',
  'goal_stream_connected',
  'deliverable_preview_opened',
  'human_task_completed',
  'goal_completed',
] as const;

interface RequestContext {
  userId: string;
}

export async function handleAnalyticsEvents(
  request: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ events?: Array<{ name?: string; properties?: Record<string, unknown> }> }>(request);
  const events = Array.isArray(body.events) ? body.events.slice(0, 50) : [];
  if (events.length === 0) return json(request, env, { error: 'events array is required' }, 400);

  const now = new Date().toISOString();
  for (const event of events) {
    const name = (event.name || '').trim();
    if (!name) continue;
    await env.DB.prepare(
      'INSERT INTO analytics_events (id, user_id, event_name, properties_json, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(
        `aev_${crypto.randomUUID().slice(0, 12)}`,
        requestContext.userId,
        name.slice(0, 120),
        JSON.stringify(event.properties || {}),
        now
      )
      .run();
  }

  return json(request, env, { accepted: events.length });
}

export async function handleAnalyticsFunnel(
  request: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const window = resolveAnalyticsWindow(request);
  if (!window.ok) return json(request, env, { error: window.error }, 400);

  const steps: Array<{ name: string; count: number }> = [];
  for (const step of ANALYTICS_FUNNEL_STEPS) {
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS count
       FROM analytics_events
       WHERE user_id = ? AND event_name = ? AND created_at >= ? AND created_at <= ?`
    )
      .bind(requestContext.userId, step, window.from, window.to)
      .first<{ count: number }>();
    steps.push({ name: step, count: Number(row?.count || 0) });
  }

  return json(request, env, {
    from: window.from,
    to: window.to,
    steps,
  });
}

export async function handleAnalyticsRetention(
  request: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const window = resolveAnalyticsWindow(request);
  if (!window.ok) return json(request, env, { error: window.error }, 400);

  const params = new URL(request.url).searchParams;
  const rawDays = parseInt(params.get('windowDays') || '7', 10);
  const windowDays = Number.isNaN(rawDays) ? 7 : Math.min(Math.max(rawDays, 1), 60);
  const returnedAfter = new Date(new Date(window.from).getTime() + windowDays * 24 * 60 * 60 * 1000).toISOString();

  const firstSeen = await env.DB.prepare(
    `SELECT MIN(created_at) AS first_seen
     FROM analytics_events
     WHERE user_id = ?`
  )
    .bind(requestContext.userId)
    .first<{ first_seen: string | null }>();

  const activityInRange = await env.DB.prepare(
    `SELECT COUNT(*) AS count
     FROM analytics_events
     WHERE user_id = ? AND created_at >= ? AND created_at <= ?`
  )
    .bind(requestContext.userId, window.from, window.to)
    .first<{ count: number }>();

  const returned = await env.DB.prepare(
    `SELECT COUNT(*) AS count
     FROM analytics_events
     WHERE user_id = ? AND created_at >= ? AND created_at <= ?`
  )
    .bind(requestContext.userId, returnedAfter, window.to)
    .first<{ count: number }>();

  const activeCount = Number(activityInRange?.count || 0);
  const returnedCount = Number(returned?.count || 0);
  const retentionRatio = activeCount > 0 ? Number((returnedCount / activeCount).toFixed(4)) : 0;

  return json(request, env, {
    from: window.from,
    to: window.to,
    windowDays,
    firstSeenAt: firstSeen?.first_seen || null,
    activeEventCount: activeCount,
    returnedEventCount: returnedCount,
    retentionRatio,
  });
}

export async function handleAnalyticsErrors(
  request: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const window = resolveAnalyticsWindow(request);
  if (!window.ok) return json(request, env, { error: window.error }, 400);

  const rows = await env.DB.prepare(
    `SELECT event_name, COUNT(*) AS count
     FROM analytics_events
     WHERE user_id = ?
       AND created_at >= ?
       AND created_at <= ?
       AND (event_name LIKE 'error_%' OR event_name LIKE '%_error' OR event_name = 'request_error')
     GROUP BY event_name
     ORDER BY count DESC
     LIMIT 30`
  )
    .bind(requestContext.userId, window.from, window.to)
    .all<{ event_name: string; count: number }>();

  const totals = await env.DB.prepare(
    `SELECT COUNT(*) AS count
     FROM analytics_events
     WHERE user_id = ?
       AND created_at >= ?
       AND created_at <= ?
       AND (event_name LIKE 'error_%' OR event_name LIKE '%_error' OR event_name = 'request_error')`
  )
    .bind(requestContext.userId, window.from, window.to)
    .first<{ count: number }>();

  return json(request, env, {
    from: window.from,
    to: window.to,
    total: Number(totals?.count || 0),
    byEvent: rows.results.map((row) => ({
      name: row.event_name,
      count: Number(row.count || 0),
    })),
  });
}
