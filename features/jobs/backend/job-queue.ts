/**
 * Background job queue service backed by D1.
 *
 * Assumptions:
 *   - D1 is the persistence layer (no external queue broker required at this scale).
 *   - Jobs are polled from a Cloudflare Cron Trigger calling processNextBatch().
 *   - Retry back-off is a flat 5 minutes per attempt (adjustable via runAt override).
 *   - executeJob implementations are stubs; real work is wired in follow-up tasks.
 *   - `crypto.randomUUID()` is available in the Workers runtime (V8 global).
 */

// D1Database is a global type in the Workers runtime — no package import needed.
// We reference it directly to avoid a hard dependency on @cloudflare/workers-types
// at module-resolution time when this file is compiled from the root tsconfig.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D1Database = any;

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type JobType =
  | 'build_cleanup'      // delete expired previews from R2
  | 'cost_report'        // compute monthly cost summary per user
  | 'stale_task_reaper'  // cancel tasks stuck in 'running' > 24h
  | 'email_digest';      // send daily summary emails

export interface Job {
  id: string;
  type: JobType;
  payload: Record<string, unknown>;
  userId: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  priority: number;
  runAt: Date;
  ranAt: Date | null;
  completedAt: Date | null;
  error: string | null;
  retryCount: number;
  maxRetries: number;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// Row shape returned by D1 (snake_case, dates as ISO strings)
// ---------------------------------------------------------------------------

interface JobRow {
  id: string;
  type: string;
  payload_json: string;
  user_id: string;
  status: string;
  priority: number;
  run_at: string;
  ran_at: string | null;
  completed_at: string | null;
  error: string | null;
  retry_count: number;
  max_retries: number;
  created_at: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function rowToJob(row: JobRow): Job {
  return {
    id: row.id,
    type: row.type as JobType,
    payload: JSON.parse(row.payload_json) as Record<string, unknown>,
    userId: row.user_id,
    status: row.status as Job['status'],
    priority: row.priority,
    runAt: new Date(row.run_at),
    ranAt: row.ran_at ? new Date(row.ran_at) : null,
    completedAt: row.completed_at ? new Date(row.completed_at) : null,
    error: row.error,
    retryCount: row.retry_count,
    maxRetries: row.max_retries,
    createdAt: new Date(row.created_at),
  };
}

function isoNow(): string {
  return new Date().toISOString();
}

function isoMinutesFromNow(minutes: number): string {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}

// ---------------------------------------------------------------------------
// enqueue
// ---------------------------------------------------------------------------

/**
 * Enqueue a new background job.
 *
 * @returns The generated job id.
 */
export async function enqueue(
  db: D1Database,
  type: JobType,
  payload: Record<string, unknown>,
  userId: string,
  options?: {
    runAt?: Date;
    priority?: number;
    maxRetries?: number;
  },
): Promise<string> {
  const id = crypto.randomUUID();
  const runAt = (options?.runAt ?? new Date()).toISOString();
  const priority = options?.priority ?? 0;
  const maxRetries = options?.maxRetries ?? 3;

  await db
    .prepare(
      `INSERT INTO job_queue
         (id, type, payload_json, user_id, status, priority, run_at, retry_count, max_retries, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?, ?, 0, ?, ?)`,
    )
    .bind(id, type, JSON.stringify(payload), userId, priority, runAt, maxRetries, isoNow())
    .run();

  console.log(`[job-queue] enqueued job id=${id} type=${type} userId=${userId} runAt=${runAt}`);
  return id;
}

// ---------------------------------------------------------------------------
// processNextBatch
// ---------------------------------------------------------------------------

/**
 * Claim and execute up to `batchSize` pending jobs.
 *
 * Called from a Cloudflare Cron Trigger (wrangler.toml scheduled events).
 */
export async function processNextBatch(
  db: D1Database,
  batchSize = 10,
): Promise<{ processed: number; failed: number }> {
  // Fetch next batch of eligible jobs
  const { results } = (await db
    .prepare(
      `SELECT * FROM job_queue
       WHERE status = 'pending' AND run_at <= CURRENT_TIMESTAMP
       ORDER BY priority DESC, run_at ASC
       LIMIT ?`,
    )
    .bind(batchSize)
    .all()) as { results: JobRow[] };

  let processed = 0;
  let failed = 0;

  for (const row of results ?? []) {
    const job = rowToJob(row);

    // Mark as running
    await db
      .prepare(`UPDATE job_queue SET status = 'running', ran_at = ? WHERE id = ?`)
      .bind(isoNow(), job.id)
      .run();

    try {
      await executeJob(job);

      // Mark as completed
      await db
        .prepare(`UPDATE job_queue SET status = 'completed', completed_at = ? WHERE id = ?`)
        .bind(isoNow(), job.id)
        .run();

      console.log(`[job-queue] completed job id=${job.id} type=${job.type}`);
      processed++;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);
      const nextRetryCount = job.retryCount + 1;

      if (nextRetryCount <= job.maxRetries) {
        // Retry with flat 5-minute back-off
        await db
          .prepare(
            `UPDATE job_queue
             SET status = 'pending', retry_count = ?, run_at = ?, error = ?
             WHERE id = ?`,
          )
          .bind(nextRetryCount, isoMinutesFromNow(5), errorMsg, job.id)
          .run();

        console.warn(
          `[job-queue] retrying job id=${job.id} type=${job.type} attempt=${nextRetryCount}/${job.maxRetries} error=${errorMsg}`,
        );
      } else {
        // Exhaust retries — mark permanently failed
        await db
          .prepare(`UPDATE job_queue SET status = 'failed', error = ? WHERE id = ?`)
          .bind(errorMsg, job.id)
          .run();

        console.error(
          `[job-queue] permanently failed job id=${job.id} type=${job.type} error=${errorMsg}`,
        );
        failed++;
      }
    }
  }

  console.log(`[job-queue] batch complete processed=${processed} failed=${failed}`);
  return { processed, failed };
}

// ---------------------------------------------------------------------------
// executeJob
// ---------------------------------------------------------------------------

/**
 * Dispatch a job to its handler.
 *
 * All handlers are stubs pending integration with their respective subsystems.
 */
export async function executeJob(job: Job): Promise<void> {
  switch (job.type) {
    case 'stale_task_reaper':
      // TODO: Query tasks WHERE status = 'running' AND updated_at < now() - 24h,
      //       then UPDATE status = 'failed' and emit a failure event per task.
      console.log(`[job-queue] stale_task_reaper: would cancel tasks older than 24h (job=${job.id})`);
      break;

    case 'build_cleanup':
      // TODO: Query previews WHERE expires_at < now(), delete R2 objects via
      //       env.WORKSPACES.delete(), then remove DB rows from `previews`.
      console.log(`[job-queue] build_cleanup: would prune expired previews (job=${job.id})`);
      break;

    case 'cost_report':
      // TODO: Aggregate cost_events per user for the current month, write to
      //       a cost_summaries table, and surface in the billing UI.
      console.log(`[job-queue] cost_report: would aggregate costs (job=${job.id})`);
      break;

    case 'email_digest':
      // TODO: Fetch user activity since last digest, render an HTML email,
      //       and send via the email-service (features/email/backend/email-service.ts).
      console.log(`[job-queue] email_digest: would send daily summary (job=${job.id})`);
      break;

    default: {
      // Exhaustiveness guard — unknown type is a hard error so it surfaces in logs.
      const exhaustive: never = job.type;
      throw new Error(`[job-queue] Unknown job type: ${exhaustive}`);
    }
  }
}

// ---------------------------------------------------------------------------
// listJobs
// ---------------------------------------------------------------------------

/**
 * List jobs with optional filters.
 *
 * Defaults to the 50 most recent jobs across all users.
 */
export async function listJobs(
  db: D1Database,
  options?: {
    userId?: string;
    status?: string;
    limit?: number;
  },
): Promise<Job[]> {
  const limit = options?.limit ?? 50;

  let query = 'SELECT * FROM job_queue';
  const bindings: (string | number)[] = [];
  const conditions: string[] = [];

  if (options?.userId) {
    conditions.push('user_id = ?');
    bindings.push(options.userId);
  }

  if (options?.status) {
    conditions.push('status = ?');
    bindings.push(options.status);
  }

  if (conditions.length > 0) {
    query += ' WHERE ' + conditions.join(' AND ');
  }

  query += ' ORDER BY created_at DESC LIMIT ?';
  bindings.push(limit);

  const { results } = (await db
    .prepare(query)
    .bind(...bindings)
    .all()) as { results: JobRow[] };

  return (results ?? []).map(rowToJob);
}

// ---------------------------------------------------------------------------
// getJobStats
// ---------------------------------------------------------------------------

/**
 * Return a count of jobs grouped by status.
 */
export async function getJobStats(
  db: D1Database,
): Promise<{ pending: number; running: number; completed: number; failed: number }> {
  const { results } = (await db
    .prepare(`SELECT status, COUNT(*) as count FROM job_queue GROUP BY status`)
    .all()) as { results: Array<{ status: string; count: number }> };

  const stats = { pending: 0, running: 0, completed: 0, failed: 0 };

  for (const row of results ?? []) {
    const key = row.status as keyof typeof stats;
    if (key in stats) {
      stats[key] = row.count;
    }
  }

  return stats;
}
