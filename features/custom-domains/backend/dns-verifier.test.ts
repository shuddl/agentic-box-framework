import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  verifyDomain,
  verifyPendingDomains,
  verifySingleDomain,
  CNAME_TARGET,
  MAX_CHECK_ATTEMPTS,
} from './dns-verifier';

// ---------- fetch mock ----------

const originalFetch = globalThis.fetch;
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  fetchMock = vi.fn();
  globalThis.fetch = fetchMock;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  vi.restoreAllMocks();
});

function dnsJsonResponse(answers: Array<{ type: number; data: string }>) {
  return new Response(JSON.stringify({ Answer: answers }), {
    status: 200,
    headers: { 'Content-Type': 'application/dns-json' },
  });
}

// ---------- D1 mock ----------

interface MockRow {
  id: string;
  domain: string;
  status: string;
  check_attempts: number;
  task_id?: string;
  [key: string]: unknown;
}

function makeMockDb(rows: MockRow[] = []) {
  const updates: Array<{ sql: string; bindings: unknown[] }> = [];

  const makeStmt = (sql: string, bindings: unknown[] = []) => ({
    bind: (...args: unknown[]) => makeStmt(sql, args),
    first: async <T>() => {
      if (sql.includes('WHERE task_id')) {
        const taskId = bindings[0];
        const found = rows.find((r) => r.task_id === taskId);
        return (found as T) ?? null;
      }
      return (rows[0] as T) ?? null;
    },
    all: async () => ({ results: rows }),
    run: async () => {
      updates.push({ sql, bindings });
      // Apply side effects so subsequent reads reflect changes
      if (sql.includes("status = 'verified'")) {
        const id = bindings[bindings.length - 1];
        const row = rows.find((r) => r.id === id);
        if (row) {
          row.status = 'verified';
          row.check_attempts = bindings[0] as number;
        }
      }
      if (sql.includes("status = 'failed'")) {
        const id = bindings[bindings.length - 1];
        const row = rows.find((r) => r.id === id);
        if (row) {
          row.status = 'failed';
          row.check_attempts = bindings[0] as number;
        }
      }
      if (sql.includes('SET check_attempts') && !sql.includes('status')) {
        const id = bindings[bindings.length - 1];
        const row = rows.find((r) => r.id === id);
        if (row) row.check_attempts = bindings[0] as number;
      }
      if (sql.includes('SET status = ?')) {
        const id = bindings[bindings.length - 1];
        const row = rows.find((r) => r.id === id);
        if (row) {
          row.status = bindings[0] as string;
          row.check_attempts = bindings[1] as number;
        }
      }
      return { success: true };
    },
  });

  return {
    db: { prepare: (sql: string) => makeStmt(sql) } as unknown as D1Database,
    updates,
  };
}

// ====================================================================
// verifyDomain
// ====================================================================

describe('verifyDomain', () => {
  it('returns verified=true when CNAME matches the target', async () => {
    fetchMock.mockResolvedValueOnce(dnsJsonResponse([{ type: 5, data: CNAME_TARGET }]));

    const result = await verifyDomain('app.example.com');

    expect(result.verified).toBe(true);
    expect(result.cnameTarget).toBe(CNAME_TARGET);
    expect(result.error).toBeNull();
    expect(result.domain).toBe('app.example.com');
  });

  it('returns verified=false when CNAME does not match', async () => {
    fetchMock.mockResolvedValueOnce(
      dnsJsonResponse([{ type: 5, data: 'other.host.com' }])
    );

    const result = await verifyDomain('app.example.com');

    expect(result.verified).toBe(false);
    expect(result.cnameTarget).toBe('other.host.com');
    expect(result.error).toContain('other.host.com');
    expect(result.error).toContain(CNAME_TARGET);
  });

  it('handles missing CNAME record (no Answer entries)', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({}), { status: 200 })
    );

    const result = await verifyDomain('no-cname.example.com');

    expect(result.verified).toBe(false);
    expect(result.cnameTarget).toBeNull();
    expect(result.error).toBe('No CNAME record found');
  });

  it('handles DNS lookup failure (non-200 response)', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 }));

    const result = await verifyDomain('fail.example.com');

    expect(result.verified).toBe(false);
    expect(result.cnameTarget).toBeNull();
    expect(result.error).toContain('503');
  });

  it('normalizes trailing dot in CNAME response', async () => {
    // DNS responses often include trailing dots (e.g. "preview.box.spencers.app.")
    fetchMock.mockResolvedValueOnce(
      dnsJsonResponse([{ type: 5, data: `${CNAME_TARGET}.` }])
    );

    const result = await verifyDomain('dotted.example.com');

    expect(result.verified).toBe(true);
    expect(result.cnameTarget).toBe(CNAME_TARGET);
  });

  it('handles network/fetch error gracefully', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Network timeout'));

    const result = await verifyDomain('error.example.com');

    expect(result.verified).toBe(false);
    expect(result.cnameTarget).toBeNull();
    expect(result.error).toBe('Network timeout');
  });

  it('handles non-Error throw gracefully', async () => {
    fetchMock.mockRejectedValueOnce('unexpected string error');

    const result = await verifyDomain('error2.example.com');

    expect(result.verified).toBe(false);
    expect(result.error).toBe('DNS verification failed');
  });

  it('performs case-insensitive CNAME comparison', async () => {
    fetchMock.mockResolvedValueOnce(
      dnsJsonResponse([{ type: 5, data: 'Preview.Box.Spencers.App' }])
    );

    const result = await verifyDomain('case.example.com');

    expect(result.verified).toBe(true);
  });

  it('ignores non-CNAME answer records', async () => {
    // type 1 = A record, type 28 = AAAA — should be ignored
    fetchMock.mockResolvedValueOnce(
      dnsJsonResponse([
        { type: 1, data: '1.2.3.4' },
        { type: 28, data: '::1' },
      ])
    );

    const result = await verifyDomain('no-cname-records.example.com');

    expect(result.verified).toBe(false);
    expect(result.error).toBe('No CNAME record found');
  });
});

// ====================================================================
// CNAME_TARGET constant
// ====================================================================

describe('CNAME_TARGET', () => {
  it('is preview.box.spencers.app', () => {
    expect(CNAME_TARGET).toBe('preview.box.spencers.app');
  });
});

// ====================================================================
// verifyPendingDomains
// ====================================================================

describe('verifyPendingDomains', () => {
  it('updates verified domains to status verified', async () => {
    fetchMock.mockResolvedValue(dnsJsonResponse([{ type: 5, data: CNAME_TARGET }]));

    const { db } = makeMockDb([
      { id: 'd1', domain: 'good.example.com', status: 'pending_verification', check_attempts: 0 },
    ]);

    const results = await verifyPendingDomains(db);

    expect(results.verified).toEqual(['good.example.com']);
    expect(results.failed).toEqual([]);
    expect(results.pending).toEqual([]);
  });

  it('marks domains as failed after max attempts', async () => {
    fetchMock.mockResolvedValue(
      dnsJsonResponse([{ type: 5, data: 'wrong.host.com' }])
    );

    const { db } = makeMockDb([
      {
        id: 'd2',
        domain: 'bad.example.com',
        status: 'pending_verification',
        check_attempts: MAX_CHECK_ATTEMPTS - 1, // This will be the 10th attempt
      },
    ]);

    const results = await verifyPendingDomains(db);

    expect(results.failed).toEqual(['bad.example.com']);
    expect(results.verified).toEqual([]);
    expect(results.pending).toEqual([]);
  });

  it('keeps domains pending when under max attempts and not verified', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({}), { status: 200 })
    );

    const { db } = makeMockDb([
      {
        id: 'd3',
        domain: 'waiting.example.com',
        status: 'pending_verification',
        check_attempts: 2,
      },
    ]);

    const results = await verifyPendingDomains(db);

    expect(results.pending).toEqual(['waiting.example.com']);
    expect(results.verified).toEqual([]);
    expect(results.failed).toEqual([]);
  });

  it('handles empty pending list', async () => {
    const { db } = makeMockDb([]);

    const results = await verifyPendingDomains(db);

    expect(results.verified).toEqual([]);
    expect(results.failed).toEqual([]);
    expect(results.pending).toEqual([]);
    // fetch should not have been called at all
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('processes multiple domains in a single batch', async () => {
    // First domain: verified. Second domain: not verified, still pending.
    fetchMock
      .mockResolvedValueOnce(dnsJsonResponse([{ type: 5, data: CNAME_TARGET }]))
      .mockResolvedValueOnce(dnsJsonResponse([{ type: 5, data: 'wrong.host.com' }]));

    const { db } = makeMockDb([
      { id: 'd4', domain: 'good.example.com', status: 'pending_verification', check_attempts: 0 },
      { id: 'd5', domain: 'notyet.example.com', status: 'pending_verification', check_attempts: 1 },
    ]);

    const results = await verifyPendingDomains(db);

    expect(results.verified).toEqual(['good.example.com']);
    expect(results.pending).toEqual(['notyet.example.com']);
  });
});

// ====================================================================
// verifySingleDomain
// ====================================================================

describe('verifySingleDomain', () => {
  it('returns not_found when no domain is configured for the task', async () => {
    const { db } = makeMockDb([]);

    const result = await verifySingleDomain(db, 'task-missing');

    expect(result.status).toBe('not_found');
    expect(result.verified).toBe(false);
    expect(result.error).toContain('No custom domain');
  });

  it('verifies a domain and updates status to verified', async () => {
    fetchMock.mockResolvedValueOnce(dnsJsonResponse([{ type: 5, data: CNAME_TARGET }]));

    const { db } = makeMockDb([
      {
        id: 'd6',
        domain: 'myapp.example.com',
        status: 'pending_verification',
        check_attempts: 3,
        task_id: 'task-1',
      },
    ]);

    const result = await verifySingleDomain(db, 'task-1');

    expect(result.verified).toBe(true);
    expect(result.status).toBe('verified');
    expect(result.cnameTarget).toBe(CNAME_TARGET);
  });

  it('returns pending status when verification fails but under max attempts', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({}), { status: 200 })
    );

    const { db } = makeMockDb([
      {
        id: 'd7',
        domain: 'pending.example.com',
        status: 'pending_verification',
        check_attempts: 2,
        task_id: 'task-2',
      },
    ]);

    const result = await verifySingleDomain(db, 'task-2');

    expect(result.verified).toBe(false);
    expect(result.status).toBe('pending_verification');
  });

  it('marks domain as failed when max attempts reached', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({}), { status: 200 })
    );

    const { db } = makeMockDb([
      {
        id: 'd8',
        domain: 'expired.example.com',
        status: 'pending_verification',
        check_attempts: MAX_CHECK_ATTEMPTS - 1,
        task_id: 'task-3',
      },
    ]);

    const result = await verifySingleDomain(db, 'task-3');

    expect(result.verified).toBe(false);
    expect(result.status).toBe('failed');
  });
});
