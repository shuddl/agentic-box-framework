/**
 * Tests for structured-metrics.ts
 *
 * Uses a lightweight D1 mock to verify SQL logic without a real database.
 * Co-located with the module under test per project conventions.
 */

import { describe, it, expect, vi } from 'vitest';
import {
  recordMetric,
  queryMetrics,
  queryMetricTimeSeries,
} from './structured-metrics';

// ---------------------------------------------------------------------------
// D1 mock factory
// ---------------------------------------------------------------------------

interface MockBound {
  run: ReturnType<typeof vi.fn>;
  all: ReturnType<typeof vi.fn>;
  first: ReturnType<typeof vi.fn>;
}

function createMockDB(overrides?: {
  runResult?: unknown;
  allResult?: { results: Array<Record<string, unknown>> };
  firstResult?: Record<string, unknown> | null;
  shouldThrow?: Error;
}) {
  const bound: MockBound = {
    run: vi.fn().mockResolvedValue(overrides?.runResult ?? {}),
    all: vi.fn().mockResolvedValue(
      overrides?.allResult ?? { results: [] },
    ),
    first: vi.fn().mockResolvedValue(overrides?.firstResult ?? null),
  };

  if (overrides?.shouldThrow) {
    bound.run.mockRejectedValue(overrides.shouldThrow);
    bound.all.mockRejectedValue(overrides.shouldThrow);
    bound.first.mockRejectedValue(overrides.shouldThrow);
  }

  const bind = vi.fn().mockReturnValue(bound);
  const prepare = vi.fn().mockReturnValue({ bind });

  return { db: { prepare } as any, prepare, bind, bound };
}

// ---------------------------------------------------------------------------
// recordMetric
// ---------------------------------------------------------------------------

describe('recordMetric', () => {
  it('inserts a metric row with default value 1', async () => {
    const { db, prepare, bind, bound } = createMockDB();

    await recordMetric(db, 'page_view');

    expect(prepare).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO platform_metrics'),
    );
    // bind args: event_name, value, dimensions_json, created_at
    expect(bind).toHaveBeenCalledWith(
      'page_view',
      1,
      '{}',
      expect.any(String),
    );
    expect(bound.run).toHaveBeenCalled();
  });

  it('passes explicit value and dimensions', async () => {
    const { db, bind } = createMockDB();

    await recordMetric(db, 'api_latency', 42, { path: '/health', status: 200 });

    expect(bind).toHaveBeenCalledWith(
      'api_latency',
      42,
      JSON.stringify({ path: '/health', status: 200 }),
      expect.any(String),
    );
  });

  it('does not throw on DB error (fire-and-forget)', async () => {
    const { db } = createMockDB({
      shouldThrow: new Error('D1 write failed'),
    });

    // Should resolve without throwing
    await expect(recordMetric(db, 'some_event')).resolves.toBeUndefined();
  });

  it('logs a warning on DB error', async () => {
    const { db } = createMockDB({
      shouldThrow: new Error('D1 write failed'),
    });
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await recordMetric(db, 'failing_event');

    expect(warnSpy).toHaveBeenCalledWith(
      'structured_metric_write_failed',
      expect.objectContaining({ event: 'failing_event' }),
    );
    warnSpy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// queryMetrics
// ---------------------------------------------------------------------------

describe('queryMetrics', () => {
  it('returns aggregated results from the DB', async () => {
    const { db } = createMockDB({
      allResult: {
        results: [
          { event: 'page_view', count: 150, totalValue: 150, lastSeen: '2026-03-14T10:00:00Z' },
          { event: 'api_call', count: 42, totalValue: 84, lastSeen: '2026-03-14T09:00:00Z' },
        ],
      },
    });

    const result = await queryMetrics(db);

    expect(result).toHaveLength(2);
    expect(result[0]).toEqual({
      event: 'page_view',
      count: 150,
      totalValue: 150,
      lastSeen: '2026-03-14T10:00:00Z',
    });
    expect(result[1]).toEqual({
      event: 'api_call',
      count: 42,
      totalValue: 84,
      lastSeen: '2026-03-14T09:00:00Z',
    });
  });

  it('returns empty array when no metrics exist', async () => {
    const { db } = createMockDB({ allResult: { results: [] } });

    const result = await queryMetrics(db);

    expect(result).toEqual([]);
  });

  it('respects eventFilter parameter', async () => {
    const { db, prepare, bind } = createMockDB({
      allResult: {
        results: [
          { event: 'page_view', count: 10, totalValue: 10, lastSeen: '2026-03-14T10:00:00Z' },
        ],
      },
    });

    await queryMetrics(db, { eventFilter: 'page_view' });

    // The SQL should contain event_name filter
    const sql = prepare.mock.calls[0][0] as string;
    expect(sql).toContain('event_name = ?');
    // bind should include the event filter
    const bindArgs = bind.mock.calls[0];
    expect(bindArgs).toContain('page_view');
  });

  it('uses default 7-day window and 100 limit when no options given', async () => {
    const { db, bind } = createMockDB({ allResult: { results: [] } });

    await queryMetrics(db);

    const bindArgs = bind.mock.calls[0];
    // First arg is the since date, last arg is limit (100)
    expect(bindArgs[bindArgs.length - 1]).toBe(100);
    // Since date should be roughly 7 days ago (ISO string)
    const sinceDate = new Date(bindArgs[0] as string);
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    expect(Math.abs(sinceDate.getTime() - sevenDaysAgo)).toBeLessThan(5000);
  });

  it('respects custom since and limit', async () => {
    const { db, bind } = createMockDB({ allResult: { results: [] } });
    const customSince = '2026-01-01T00:00:00Z';

    await queryMetrics(db, { since: customSince, limit: 10 });

    const bindArgs = bind.mock.calls[0];
    expect(bindArgs[0]).toBe(customSince);
    expect(bindArgs[bindArgs.length - 1]).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// queryMetricTimeSeries
// ---------------------------------------------------------------------------

describe('queryMetricTimeSeries', () => {
  it('returns daily buckets for a specific event', async () => {
    const { db } = createMockDB({
      allResult: {
        results: [
          { date: '2026-03-12', count: 5, totalValue: 10 },
          { date: '2026-03-13', count: 12, totalValue: 24 },
          { date: '2026-03-14', count: 8, totalValue: 16 },
        ],
      },
    });

    const result = await queryMetricTimeSeries(db, 'page_view', 7);

    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({ date: '2026-03-12', count: 5, totalValue: 10 });
    expect(result[2]).toEqual({ date: '2026-03-14', count: 8, totalValue: 16 });
  });

  it('returns empty array when no data exists for event', async () => {
    const { db } = createMockDB({ allResult: { results: [] } });

    const result = await queryMetricTimeSeries(db, 'nonexistent_event');

    expect(result).toEqual([]);
  });

  it('defaults to 30-day window', async () => {
    const { db, bind } = createMockDB({ allResult: { results: [] } });

    await queryMetricTimeSeries(db, 'test_event');

    const bindArgs = bind.mock.calls[0];
    // First arg is event name, second is since date
    expect(bindArgs[0]).toBe('test_event');
    const sinceDate = new Date(bindArgs[1] as string);
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    expect(Math.abs(sinceDate.getTime() - thirtyDaysAgo)).toBeLessThan(5000);
  });

  it('passes custom days parameter', async () => {
    const { db, bind } = createMockDB({ allResult: { results: [] } });

    await queryMetricTimeSeries(db, 'test_event', 14);

    const bindArgs = bind.mock.calls[0];
    const sinceDate = new Date(bindArgs[1] as string);
    const fourteenDaysAgo = Date.now() - 14 * 24 * 60 * 60 * 1000;
    expect(Math.abs(sinceDate.getTime() - fourteenDaysAgo)).toBeLessThan(5000);
  });

  it('handles missing dimensions gracefully', async () => {
    const { db } = createMockDB({
      allResult: {
        results: [
          { date: '2026-03-14', count: 1, totalValue: 1 },
        ],
      },
    });

    const result = await queryMetricTimeSeries(db, 'minimal_event', 1);

    expect(result).toEqual([{ date: '2026-03-14', count: 1, totalValue: 1 }]);
  });
});
