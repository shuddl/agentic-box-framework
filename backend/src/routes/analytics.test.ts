import { describe, it, expect, vi } from 'vitest';
import {
  handleAnalyticsEvents,
  handleAnalyticsFunnel,
  handleAnalyticsRetention,
  handleAnalyticsErrors,
  ANALYTICS_FUNNEL_STEPS,
} from './analytics';

function makeRequest(opts: { body?: unknown; url?: string } = {}) {
  const url = opts.url || 'http://localhost/api/analytics/events';
  return new Request(url, {
    method: 'POST',
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeEnv() {
  return {
    DB: {
      prepare: vi.fn().mockReturnValue({
        bind: vi.fn().mockReturnValue({
          all: vi.fn().mockResolvedValue({ results: [] }),
          run: vi.fn().mockResolvedValue({ success: true }),
          first: vi.fn().mockResolvedValue(null),
        }),
      }),
    },
    ALLOWED_ORIGINS: '',
  } as unknown as import('../env').AppEnv;
}

const ctx = { userId: 'user-1' };

describe('handleAnalyticsEvents', () => {
  it('rejects a request with no events', async () => {
    const res = await handleAnalyticsEvents(makeRequest({ body: { events: [] } }), makeEnv(), ctx);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/events/i);
  });

  it('rejects a request with missing events array', async () => {
    const res = await handleAnalyticsEvents(makeRequest({ body: {} }), makeEnv(), ctx);
    expect(res.status).toBe(400);
  });

  it('accepts valid events and returns accepted count', async () => {
    const env = makeEnv();
    const events = [
      { name: 'goal_created', properties: { plan: 'pro' } },
      { name: 'goal_completed', properties: {} },
    ];
    const res = await handleAnalyticsEvents(makeRequest({ body: { events } }), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { accepted: number };
    expect(body.accepted).toBe(2);
  });

  it('caps events at 50', async () => {
    const env = makeEnv();
    const events = Array.from({ length: 60 }, (_, i) => ({ name: `event_${i}` }));
    const res = await handleAnalyticsEvents(makeRequest({ body: { events } }), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { accepted: number };
    expect(body.accepted).toBe(50);
  });
});

describe('handleAnalyticsFunnel', () => {
  it('returns funnel steps with counts', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({ count: 5 }),
      }),
    });

    const url = 'http://localhost/api/analytics/funnel?from=2024-01-01&to=2024-12-31';
    const res = await handleAnalyticsFunnel(new Request(url), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { steps: Array<{ name: string; count: number }> };
    expect(body.steps).toHaveLength(ANALYTICS_FUNNEL_STEPS.length);
    expect(body.steps[0].count).toBe(5);
  });

  it('rejects invalid date window (from > to)', async () => {
    const env = makeEnv();
    const url = 'http://localhost/api/analytics/funnel?from=2025-01-01&to=2024-01-01';
    const res = await handleAnalyticsFunnel(new Request(url), env, ctx);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/from/i);
  });
});

describe('handleAnalyticsRetention', () => {
  it('returns retention metrics', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({ count: 10, first_seen: '2024-01-01T00:00:00Z' }),
      }),
    });

    const url = 'http://localhost/api/analytics/retention?from=2024-01-01&to=2024-12-31';
    const res = await handleAnalyticsRetention(new Request(url), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { retentionRatio: number; windowDays: number };
    expect(body.windowDays).toBe(7);
    expect(typeof body.retentionRatio).toBe('number');
  });

  it('respects custom windowDays parameter', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({ count: 0, first_seen: null }),
      }),
    });

    const url = 'http://localhost/api/analytics/retention?from=2024-01-01&to=2024-12-31&windowDays=14';
    const res = await handleAnalyticsRetention(new Request(url), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { windowDays: number };
    expect(body.windowDays).toBe(14);
  });
});

describe('handleAnalyticsErrors', () => {
  it('returns error aggregations', async () => {
    const env = makeEnv();
    const prepMock = vi.fn();

    // First call: grouped error rows
    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        all: vi.fn().mockResolvedValue({
          results: [{ event_name: 'error_build_failed', count: 3 }],
        }),
      }),
    });

    // Second call: total count
    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({ count: 3 }),
      }),
    });

    env.DB.prepare = prepMock;

    const url = 'http://localhost/api/analytics/errors?from=2024-01-01&to=2024-12-31';
    const res = await handleAnalyticsErrors(new Request(url), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { total: number; byEvent: Array<{ name: string; count: number }> };
    expect(body.total).toBe(3);
    expect(body.byEvent).toHaveLength(1);
    expect(body.byEvent[0].name).toBe('error_build_failed');
  });
});

describe('ANALYTICS_FUNNEL_STEPS', () => {
  it('exports the expected step names', () => {
    expect(ANALYTICS_FUNNEL_STEPS).toContain('goal_created');
    expect(ANALYTICS_FUNNEL_STEPS).toContain('goal_completed');
    expect(ANALYTICS_FUNNEL_STEPS.length).toBe(5);
  });
});
