/**
 * DatabaseProvisioner — creates a dedicated D1 database for a generated app.
 *
 * Uses the Cloudflare REST API to provision a new D1 database scoped to this task.
 * The database ID is stored in the tasks table for use by DataServiceGenerator.
 *
 * Assumptions:
 * - CF_ACCOUNT_ID and CF_API_TOKEN are in env
 * - D1 creation via REST API: POST /accounts/{account_id}/d1/database
 * - Each app gets one database named 'agentbox-{taskId}'
 */
export class DatabaseProvisioner {
  constructor(
    private env: { CF_ACCOUNT_ID: string; CF_API_TOKEN: string },
    private db: D1Database
  ) {}

  async provision(taskId: string): Promise<{ dbId: string; dbName: string }> {
    const dbName = `agentbox-${taskId}`;

    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${this.env.CF_ACCOUNT_ID}/d1/database`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.env.CF_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: dbName }),
      }
    );

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`D1 provisioning failed: ${err}`);
    }

    const { result } = await res.json<{ result: { uuid: string; name: string } }>();

    // Persist to tasks table
    await this.db
      .prepare(
        'UPDATE tasks SET per_app_db_id = ?, per_app_db_name = ?, per_app_db_provisioned_at = ? WHERE id = ?'
      )
      .bind(result.uuid, result.name, new Date().toISOString(), taskId)
      .run();

    console.log(`[DatabaseProvisioner] Provisioned D1 db ${result.uuid} for task ${taskId}`);

    return { dbId: result.uuid, dbName: result.name };
  }
}
