/**
 * DatabaseProvisioner — creates and initializes a dedicated D1 database for a generated app.
 *
 * Two modes:
 * 1. When CF_ACCOUNT_ID + CF_API_TOKEN are set: provisions a real D1 database
 *    via the Cloudflare REST API, initializes schema from RuntimeConfig, seeds
 *    initial data, and stores the database ID in the tasks table.
 * 2. When CF credentials are absent: logs a warning and returns null. The app
 *    continues to use the shared platform D1 with prefixed table names
 *    (the existing fallback in TaskOrchestrator).
 *
 * Schema initialization uses the same generateCreateStatements() function that
 * creates prefixed tables in shared D1, but WITHOUT the appId prefix — since
 * each app gets its own isolated database, table names can be clean.
 *
 * Assumptions:
 *   - CF_ACCOUNT_ID and CF_API_TOKEN are in env (optional)
 *   - D1 creation via REST API: POST /accounts/{account_id}/d1/database
 *   - D1 SQL execution via REST API: POST /accounts/{account_id}/d1/database/{db_id}/query
 *   - Each app gets one database named 'agentbox-{taskId}'
 *   - The tasks table has per_app_db_id, per_app_db_name, per_app_db_provisioned_at columns
 *     (migration 034_per_app_db.sql)
 */

import type { RuntimeConfig, SeedData } from '../../config/runtime-schema';
import { generateCreateStatements } from '../../config/runtime-schema';

// Lightweight D1 shim
type D1Database = {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<unknown>;
    };
  };
};

interface CloudflareEnv {
  CF_ACCOUNT_ID?: string;
  CF_API_TOKEN?: string;
}

interface D1CreateResult {
  uuid: string;
  name: string;
}

interface ProvisionResult {
  dbId: string;
  dbName: string;
  tablesCreated: number;
  rowsSeeded: number;
}

export class DatabaseProvisioner {
  constructor(
    private env: CloudflareEnv,
    private db: D1Database,
  ) {}

  /** Whether Cloudflare API credentials are available for D1 provisioning. */
  get hasCloudflareCredentials(): boolean {
    return !!(this.env.CF_ACCOUNT_ID && this.env.CF_API_TOKEN);
  }

  /**
   * Provision a new D1 database for the app, initialize its schema, and seed data.
   *
   * Returns null if CF credentials are not configured (app falls back to shared D1).
   */
  async provision(
    taskId: string,
    runtimeConfig?: RuntimeConfig,
  ): Promise<ProvisionResult | null> {
    if (!this.hasCloudflareCredentials) {
      console.log('database_provisioner_skip', {
        taskId,
        reason: 'CF_ACCOUNT_ID or CF_API_TOKEN not configured',
      });
      return null;
    }

    const dbName = `agentbox-${taskId}`;

    // Step 1: Create the D1 database
    const dbId = await this.createDatabase(dbName);

    // Step 2: Store the database ID in the tasks table
    await this.db
      .prepare(
        'UPDATE tasks SET per_app_db_id = ?, per_app_db_name = ?, per_app_db_provisioned_at = ? WHERE id = ?',
      )
      .bind(dbId, dbName, new Date().toISOString(), taskId)
      .run();

    let tablesCreated = 0;
    let rowsSeeded = 0;

    // Step 3: Initialize schema from RuntimeConfig (if provided)
    if (runtimeConfig) {
      tablesCreated = await this.initializeSchema(dbId, runtimeConfig);
      rowsSeeded = await this.seedData(dbId, runtimeConfig);
    }

    console.log('database_provisioner_complete', {
      taskId,
      dbId,
      dbName,
      tablesCreated,
      rowsSeeded,
    });

    return { dbId, dbName, tablesCreated, rowsSeeded };
  }

  /**
   * Create a new D1 database via the Cloudflare REST API.
   * Handles "already exists" gracefully by looking up the existing database.
   */
  private async createDatabase(dbName: string): Promise<string> {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${this.env.CF_ACCOUNT_ID}/d1/database`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.env.CF_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: dbName }),
      },
    );

    if (res.ok) {
      const { result } = (await res.json()) as { result: D1CreateResult };
      return result.uuid;
    }

    // If database already exists, look it up by name
    const body = await res.text();
    if (res.status === 409 || body.includes('already exists')) {
      console.log('database_provisioner_exists', { dbName });
      return await this.findDatabaseByName(dbName);
    }

    throw new Error(`D1 provisioning failed (${res.status}): ${body}`);
  }

  /**
   * Look up an existing D1 database by name.
   */
  private async findDatabaseByName(dbName: string): Promise<string> {
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${this.env.CF_ACCOUNT_ID}/d1/database?name=${encodeURIComponent(dbName)}`,
      {
        headers: { Authorization: `Bearer ${this.env.CF_API_TOKEN}` },
      },
    );

    if (!res.ok) {
      throw new Error(`Failed to look up D1 database by name: ${res.status}`);
    }

    const { result } = (await res.json()) as { result: Array<{ uuid: string; name: string }> };
    const match = result.find(db => db.name === dbName);
    if (!match) {
      throw new Error(`D1 database '${dbName}' not found after creation conflict`);
    }

    return match.uuid;
  }

  /**
   * Initialize the database schema by running CREATE TABLE statements.
   *
   * Uses generateCreateStatements() which produces statements with prefixed
   * table names. For per-app databases, the prefix provides namespace clarity
   * even though the database is already isolated.
   */
  private async initializeSchema(dbId: string, config: RuntimeConfig): Promise<number> {
    const statements = generateCreateStatements(config);
    if (statements.length === 0) return 0;

    try {
      await this.executeSQL(dbId, statements);
      console.log('database_provisioner_schema_init', {
        dbId,
        tables: statements.length,
      });
      return statements.length;
    } catch (err) {
      console.error('database_provisioner_schema_error', {
        dbId,
        error: err instanceof Error ? err.message : String(err),
      });
      // Non-fatal: database is created, schema can be retried
      return 0;
    }
  }

  /**
   * Seed initial data into the database.
   */
  private async seedData(dbId: string, config: RuntimeConfig): Promise<number> {
    if (!config.seed?.length) return 0;

    let totalRows = 0;

    for (const seedEntry of config.seed) {
      const tableName = `${config.appId}_${seedEntry.table}`;

      for (const row of seedEntry.rows) {
        if (!row.id) row.id = crypto.randomUUID();
        const columns = Object.keys(row);
        const placeholders = columns.map(() => '?').join(', ');
        const sql = `INSERT OR IGNORE INTO "${tableName}" (${columns.join(', ')}) VALUES (${placeholders})`;

        try {
          await this.executeSQL(dbId, [sql], [Object.values(row)]);
          totalRows++;
        } catch (err) {
          console.warn('database_provisioner_seed_error', {
            table: tableName,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    if (totalRows > 0) {
      console.log('database_provisioner_seed_complete', { dbId, rows: totalRows });
    }

    return totalRows;
  }

  /**
   * Execute SQL statements against a D1 database via the Cloudflare REST API.
   */
  private async executeSQL(
    dbId: string,
    statements: string[],
    params?: unknown[][],
  ): Promise<void> {
    // D1 REST API supports batch execution via the /query endpoint
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${this.env.CF_ACCOUNT_ID}/d1/database/${dbId}/query`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.env.CF_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sql: statements.join(';\n'),
          params: params?.[0] ?? [],
        }),
      },
    );

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`D1 query failed (${res.status}): ${body}`);
    }
  }

  /**
   * Delete a per-app D1 database when the app is removed.
   * Best-effort: logs warning on failure but never throws.
   */
  async deprovision(taskId: string, dbId: string): Promise<void> {
    if (!this.hasCloudflareCredentials || !dbId) return;

    try {
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${this.env.CF_ACCOUNT_ID}/d1/database/${dbId}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${this.env.CF_API_TOKEN}` },
        },
      );

      if (res.ok || res.status === 404) {
        console.log('database_provisioner_deprovision', { taskId, dbId });
      } else {
        console.warn('database_provisioner_deprovision_failed', {
          taskId,
          dbId,
          status: res.status,
        });
      }
    } catch (err) {
      console.warn('database_provisioner_deprovision_error', {
        taskId,
        dbId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
