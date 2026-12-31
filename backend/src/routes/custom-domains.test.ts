import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  handleSetCustomDomain,
  handleGetCustomDomain,
  handleDeleteCustomDomain,
} from './custom-domains';

// Minimal D1 stub — records are kept in-memory per test.
function makeDb() {
  const rows: Record<string, unknown>[] = [];

  const makeStmt = (sql: string, bindings: unknown[] = []) => ({
    bind: (...args: unknown[]) => makeStmt(sql, args),
    first: async <T>() => {
      if (sql.startsWith('SELECT id FROM previews')) {
        return { id: 'preview-1' } as T;
      }
      if (sql.startsWith('SELECT id, task_id')) {
        return rows[0] as T ?? null;
      }
      if (sql.startsWith('SELECT domain FROM custom_domains')) {
        return rows[0] ? { domain: (rows[0] as { domain: string }).domain } as T : null;
      }
      return null;
    },
    run: async () => {
      if (sql.startsWith('DELETE')) rows.length = 0;
      if (sql.startsWith('INSERT')) {
        rows.push({
          id: bindings[0],
          task_id: bindings[1],
          domain: bindings[2],
          preview_id: bindings[3],
          dns_instructions: bindings[4],
          created_at: bindings[5],
          status: 'pending_verification',
          verified_at: null,
        });
      }
      return { success: true };
    },
  });

  return {
    prepare: (sql: string) => makeStmt(sql),
    batch: async (stmts: { run: () => Promise<unknown> }[]) => {
      for (const s of stmts) await s.run();
      return [];
    },
  };
}

function makeEnv() {
  return { DB: makeDb() } as unknown as import('../env').AppEnv;
}

function makeRequest(body: unknown = {}) {
  return new Request('http://localhost', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('handleSetCustomDomain', () => {
  it('rejects missing domain', async () => {
    const res = await handleSetCustomDomain(makeRequest({}), 'task-1', makeEnv(), { userId: 'u1' });
    expect(res.status).toBe(400);
    const body = await res.json() as { error: string };
    expect(body.error).toMatch(/missing/i);
  });

  it('rejects invalid domain format', async () => {
    const res = await handleSetCustomDomain(makeRequest({ domain: 'notadomain' }), 'task-1', makeEnv(), { userId: 'u1' });
    expect(res.status).toBe(400);
    const body = await res.json() as { error: string };
    expect(body.error).toMatch(/invalid domain/i);
  });

  it('accepts a valid subdomain and returns pending_verification', async () => {
    const res = await handleSetCustomDomain(
      makeRequest({ domain: 'app.example.com' }),
      'task-1',
      makeEnv(),
      { userId: 'u1' }
    );
    expect(res.status).toBe(201);
    const body = await res.json() as { domain: string; status: string; dnsInstructions: unknown[] };
    expect(body.domain).toBe('app.example.com');
    expect(body.status).toBe('pending_verification');
    expect(body.dnsInstructions).toHaveLength(1);
    expect(body.dnsInstructions[0]).toMatchObject({ type: 'CNAME', value: 'preview.box.spencers.app' });
  });
});

describe('handleGetCustomDomain', () => {
  it('returns null fields when no domain configured', async () => {
    const env = makeEnv();
    // Override DB to return null row
    (env.DB as unknown as { prepare: (s: string) => unknown }).prepare = (_sql: string) => ({
      bind: () => ({ first: async () => null }),
    });
    const res = await handleGetCustomDomain(new Request('http://localhost'), 'task-1', env, { userId: 'u1' });
    expect(res.status).toBe(200);
    const body = await res.json() as { domain: null };
    expect(body.domain).toBeNull();
  });
});

describe('handleDeleteCustomDomain', () => {
  it('returns 404 when no domain exists', async () => {
    const env = makeEnv();
    (env.DB as unknown as { prepare: (s: string) => unknown }).prepare = (_sql: string) => ({
      bind: () => ({ first: async () => null, run: async () => ({}) }),
    });
    const res = await handleDeleteCustomDomain(new Request('http://localhost'), 'task-1', env, { userId: 'u1' });
    expect(res.status).toBe(404);
  });
});
