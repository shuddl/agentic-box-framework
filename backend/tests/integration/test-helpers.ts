/**
 * Shared test utilities for integration tests.
 *
 * Provides lightweight mocks for Cloudflare D1, R2, and DurableObject bindings
 * so that handler functions can be called directly without a running Worker.
 *
 * Assumptions:
 * - The D1 mock does NOT parse SQL. It stores rows by table name inferred from
 *   simple INSERT/SELECT/UPDATE/DELETE patterns. Complex joins or subqueries
 *   are not supported — tests should verify contract shapes, not SQL semantics.
 * - The R2 mock stores blobs in a Map<string, { body: string; metadata: object }>.
 */

import type { AppEnv } from '../../src/env';

// ---------------------------------------------------------------------------
// SQL tracking
// ---------------------------------------------------------------------------

export interface SqlRecord {
  sql: string;
  bindings: unknown[];
}

// ---------------------------------------------------------------------------
// Mock D1 — in-memory table store
// ---------------------------------------------------------------------------

interface D1Row {
  [key: string]: unknown;
}

interface MockD1Internals {
  /** Raw table data: tableName -> array of row objects. */
  tables: Map<string, D1Row[]>;
  /** Every SQL statement executed (for assertion). */
  sqlLog: SqlRecord[];
  /** Insert a row directly into a table (test helper, bypasses SQL). */
  seed(table: string, rows: D1Row[]): void;
}

/**
 * Create a mock D1Database that stores rows in memory.
 *
 * The mock recognises simple SQL patterns:
 * - INSERT INTO <table> (...) VALUES (...)
 * - SELECT ... FROM <table> WHERE <col> = ?
 * - UPDATE <table> SET ... WHERE <col> = ?
 * - DELETE FROM <table> WHERE <col> = ?
 *
 * It also supports INSERT ... ON CONFLICT ... DO UPDATE (upsert) for the
 * onboarding_completions flow.
 *
 * Anything more complex falls through to returning empty results.
 */
export function createMockD1(): { db: D1Database; internals: MockD1Internals } {
  const tables = new Map<string, D1Row[]>();
  const sqlLog: SqlRecord[] = [];

  function getTable(name: string): D1Row[] {
    if (!tables.has(name)) tables.set(name, []);
    return tables.get(name)!;
  }

  function seed(table: string, rows: D1Row[]) {
    const existing = getTable(table);
    existing.push(...rows);
  }

  function buildStatement(sql: string) {
    let boundValues: unknown[] = [];

    const stmt = {
      bind(...args: unknown[]) {
        boundValues = args;
        return stmt;
      },

      async first<T = D1Row>(columnName?: string): Promise<T | null> {
        sqlLog.push({ sql, bindings: [...boundValues] });
        const rows = executeSelect(sql, boundValues);
        if (rows.length === 0) return null;
        if (columnName) return (rows[0] as Record<string, unknown>)[columnName as string] as T;
        return rows[0] as T;
      },

      async all<T = D1Row>(): Promise<{ results: T[]; success: boolean; meta: object }> {
        sqlLog.push({ sql, bindings: [...boundValues] });
        const rows = executeSelect(sql, boundValues);
        return { results: rows as T[], success: true, meta: {} };
      },

      async run(): Promise<{ success: boolean; meta: { changes: number; last_row_id: number } }> {
        sqlLog.push({ sql, bindings: [...boundValues] });
        const changes = executeMutation(sql, boundValues);
        return { success: true, meta: { changes, last_row_id: 0 } };
      },

      async raw<T = unknown[]>(): Promise<T[]> {
        sqlLog.push({ sql, bindings: [...boundValues] });
        return [] as T[];
      },
    };

    return stmt;
  }

  // ---- Minimal SQL pattern matching ----

  function extractTableName(sql: string, keyword: 'FROM' | 'INTO' | 'UPDATE' | 'DELETE FROM'): string | null {
    // eslint-disable-next-line no-useless-escape
    const regex = new RegExp(`${keyword}\\s+[\\["\`]?(\\w+)[\\]"\`]?`, 'i');
    const match = sql.match(regex);
    return match ? match[1] : null;
  }

  function extractWhereColumn(sql: string): string | null {
    const match = sql.match(/WHERE\s+(\w+)\s*=\s*\?/i);
    return match ? match[1] : null;
  }

  function executeSelect(sql: string, bindings: unknown[]): D1Row[] {
    const normalised = sql.replace(/\s+/g, ' ').trim();

    // COUNT(*) queries
    if (/SELECT\s+COUNT\s*\(\s*\*\s*\)\s+as\s+(\w+)/i.test(normalised)) {
      const countAlias = normalised.match(/COUNT\s*\(\s*\*\s*\)\s+as\s+(\w+)/i)![1];
      const table = extractTableName(normalised, 'FROM');
      if (!table) return [{ [countAlias]: 0 }];
      const rows = getTable(table);
      const whereCol = extractWhereColumn(normalised);
      if (whereCol && bindings.length > 0) {
        const filtered = rows.filter((r) => r[whereCol] === bindings[0]);
        return [{ [countAlias]: filtered.length }];
      }
      return [{ [countAlias]: rows.length }];
    }

    const table = extractTableName(normalised, 'FROM');
    if (!table) return [];

    const rows = getTable(table);
    const whereCol = extractWhereColumn(normalised);

    if (whereCol && bindings.length > 0) {
      const firstBinding = bindings[0];
      const filtered = rows.filter((r) => r[whereCol] === firstBinding);

      // Handle second WHERE condition (AND col2 = ?)
      const andMatch = normalised.match(/AND\s+(\w+)\s*=\s*\?/i);
      if (andMatch && bindings.length > 1) {
        const col2 = andMatch[1];
        const val2 = bindings[1];
        return filtered.filter((r) => r[col2] === val2);
      }

      // LIMIT support
      const limitMatch = normalised.match(/LIMIT\s+(\d+|\?)/i);
      if (limitMatch) {
        const limitVal = limitMatch[1] === '?'
          ? Number(bindings[bindings.length - 1])
          : Number(limitMatch[1]);
        return filtered.slice(0, limitVal);
      }

      return filtered;
    }

    // No WHERE — return all rows (with optional limit)
    const limitMatch = normalised.match(/LIMIT\s+(\d+|\?)/i);
    if (limitMatch) {
      const limitVal = limitMatch[1] === '?'
        ? Number(bindings[bindings.length - 1])
        : Number(limitMatch[1]);
      return rows.slice(0, limitVal);
    }

    return [...rows];
  }

  function executeMutation(sql: string, bindings: unknown[]): number {
    const normalised = sql.replace(/\s+/g, ' ').trim();

    // INSERT
    if (/^INSERT\s+INTO/i.test(normalised)) {
      const table = extractTableName(normalised, 'INTO');
      if (!table) return 0;

      // Extract column names from INSERT INTO table (col1, col2, ...)
      const colsMatch = normalised.match(/INTO\s+\w+\s*\(([^)]+)\)/i);
      if (!colsMatch) return 0;
      const cols = colsMatch[1].split(',').map((c) => c.trim());

      const row: D1Row = {};
      cols.forEach((col, i) => {
        row[col] = i < bindings.length ? bindings[i] : null;
      });

      // ON CONFLICT ... DO UPDATE — upsert semantics
      if (/ON\s+CONFLICT/i.test(normalised)) {
        const conflictColMatch = normalised.match(/ON\s+CONFLICT\s*\(\s*(\w+)\s*\)/i);
        if (conflictColMatch) {
          const conflictCol = conflictColMatch[1];
          const tableRows = getTable(table);
          const existingIdx = tableRows.findIndex((r) => r[conflictCol] === row[conflictCol]);
          if (existingIdx >= 0) {
            // Merge — new values overwrite
            tableRows[existingIdx] = { ...tableRows[existingIdx], ...row };
            return 1;
          }
        }
      }

      getTable(table).push(row);
      return 1;
    }

    // UPDATE
    if (/^UPDATE/i.test(normalised)) {
      const table = extractTableName(normalised, 'UPDATE');
      if (!table) return 0;
      const rows = getTable(table);
      const whereCol = extractWhereColumn(normalised);

      // Extract SET assignments: SET col1 = ?, col2 = ?
      const setMatch = normalised.match(/SET\s+([\s\S]+?)(?:\s+WHERE|\s*$)/i);
      if (!setMatch) return 0;

      // Parse simple SET a = ?, b = ? patterns (not subqueries)
      const setPairs = setMatch[1].split(',')
        .map((p) => p.trim())
        .filter((p) => /^\w+\s*=\s*\?$/.test(p));

      let changes = 0;
      const whereBindingIdx = setPairs.length; // bindings after SET ? values

      for (const row of rows) {
        if (whereCol && bindings.length > whereBindingIdx) {
          // Check second WHERE column (AND)
          const andMatch = normalised.match(/AND\s+(\w+)\s*=\s*\?/i);
          const matchesWhere = row[whereCol] === bindings[whereBindingIdx];
          const matchesAnd = andMatch && bindings.length > whereBindingIdx + 1
            ? row[andMatch[1]] === bindings[whereBindingIdx + 1]
            : true;

          if (matchesWhere && matchesAnd) {
            setPairs.forEach((pair, i) => {
              const col = pair.split('=')[0].trim();
              row[col] = bindings[i];
            });
            changes++;
          }
        }
      }
      return changes;
    }

    // DELETE
    if (/^DELETE\s+FROM/i.test(normalised)) {
      const table = extractTableName(normalised, 'DELETE FROM');
      if (!table) return 0;
      const rows = getTable(table);
      const whereCol = extractWhereColumn(normalised);
      if (!whereCol || bindings.length === 0) return 0;
      const before = rows.length;
      const remaining = rows.filter((r) => r[whereCol] !== bindings[0]);
      tables.set(table, remaining);
      return before - remaining.length;
    }

    return 0;
  }

  const db = {
    prepare(sql: string) {
      return buildStatement(sql);
    },
    batch: async (stmts: ReturnType<typeof buildStatement>[]) => {
      return Promise.all(stmts.map((s) => s.run()));
    },
    dump: async () => new ArrayBuffer(0),
    exec: async () => ({ count: 0, duration: 0 }),
  } as unknown as D1Database;

  return { db, internals: { tables, sqlLog, seed } };
}

// ---------------------------------------------------------------------------
// Mock R2Bucket
// ---------------------------------------------------------------------------

interface R2Entry {
  body: string;
  httpMetadata?: Record<string, string>;
}

export function createMockR2(): R2Bucket {
  const store = new Map<string, R2Entry>();

  return {
    async put(key: string, value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob | null, options?: R2PutOptions) {
      const body = typeof value === 'string' ? value : '';
      store.set(key, { body, httpMetadata: (options as { httpMetadata?: Record<string, string> })?.httpMetadata });
      return { key, size: body.length, etag: 'mock-etag' } as unknown as R2Object;
    },
    async get(key: string) {
      const entry = store.get(key);
      if (!entry) return null;
      return {
        key,
        body: new ReadableStream(),
        text: async () => entry.body,
        json: async <T>() => JSON.parse(entry.body) as T,
        arrayBuffer: async () => new TextEncoder().encode(entry.body).buffer,
        blob: async () => new Blob([entry.body]),
        size: entry.body.length,
      } as unknown as R2ObjectBody;
    },
    async delete(key: string | string[]) {
      const keys = Array.isArray(key) ? key : [key];
      keys.forEach((k) => store.delete(k));
    },
    async head(key: string) {
      return store.has(key) ? ({ key, size: store.get(key)!.body.length } as unknown as R2Object) : null;
    },
    async list(options?: R2ListOptions) {
      const prefix = options?.prefix ?? '';
      const objects = Array.from(store.keys())
        .filter((k) => k.startsWith(prefix))
        .map((k) => ({ key: k, size: store.get(k)!.body.length }));
      return { objects, truncated: false, cursor: '' } as unknown as R2Objects;
    },
    async createMultipartUpload() {
      throw new Error('createMultipartUpload not implemented in mock');
    },
    async resumeMultipartUpload() {
      throw new Error('resumeMultipartUpload not implemented in mock');
    },
  } as unknown as R2Bucket;
}

// ---------------------------------------------------------------------------
// Mock DurableObjectNamespace
// ---------------------------------------------------------------------------

function createMockDurableObjectNamespace(): DurableObjectNamespace {
  return {
    idFromName(_name: string) {
      return { toString: () => `do-id-${_name}` } as unknown as DurableObjectId;
    },
    idFromString(id: string) {
      return { toString: () => id } as unknown as DurableObjectId;
    },
    newUniqueId() {
      return { toString: () => `do-id-${crypto.randomUUID()}` } as unknown as DurableObjectId;
    },
    get(_id: DurableObjectId) {
      return {
        fetch: async (_input: RequestInfo, _init?: RequestInit) => {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        },
      } as unknown as DurableObjectStub;
    },
    jurisdiction(_jurisdiction: string) {
      return this;
    },
  } as unknown as DurableObjectNamespace;
}

// ---------------------------------------------------------------------------
// createAuthenticatedRequest
// ---------------------------------------------------------------------------

/**
 * Create a mock Request with optional auth headers.
 * When userId is provided, sets the x-user-id header (used by DEV_BYPASS_AUTH).
 */
export function createAuthenticatedRequest(
  method: string,
  path: string,
  body?: unknown,
  userId?: string
): Request {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (userId) {
    headers['x-user-id'] = userId;
  }

  const init: RequestInit = {
    method,
    headers,
  };

  if (body !== undefined && method !== 'GET') {
    init.body = JSON.stringify(body);
  }

  return new Request(`https://test-worker.example.com${path}`, init);
}

// ---------------------------------------------------------------------------
// createMockAppEnv
// ---------------------------------------------------------------------------

/**
 * Create a fully-populated mock AppEnv with all required bindings.
 * Uses DEV_BYPASS_AUTH='true' so auth checks use x-user-id header.
 */
export function createMockAppEnv(overrides?: Partial<AppEnv>): { env: AppEnv; dbInternals: ReturnType<typeof createMockD1>['internals'] } {
  const { db, internals } = createMockD1();
  const r2 = createMockR2();

  const env: AppEnv = {
    DB: db,
    WORKSPACES: r2,
    TASK_ORCHESTRATOR: createMockDurableObjectNamespace(),
    ANTHROPIC_API_KEY: 'test-anthropic-key',
    ENVIRONMENT: 'test',
    DEV_BYPASS_AUTH: 'true',
    ALLOWED_ORIGINS: 'https://test.example.com',
    ENABLE_CLERK_AUTH: undefined,
    REQUIRE_CLOUDFLARE_ACCESS: 'false',
    ADMIN_USER_IDS: 'admin-user-1,admin-user-2',
    ENABLE_INTERNAL_BILLING_BYPASS: 'true',
    INTERNAL_BYPASS_USER_IDS: 'bypass-user-1',
    ...overrides,
  };

  return { env, dbInternals: internals };
}
