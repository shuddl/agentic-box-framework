/**
 * Background job queue service backed by D1.
 *
 * Assumptions:
 *   - D1 is the persistence layer (no external queue broker required at this scale).
 *   - Jobs are polled from a Cloudflare Cron Trigger calling processNextBatch().
 *   - Retry back-off is a flat 5 minutes per attempt (adjustable via runAt override).
 *   - `crypto.randomUUID()` is available in the Workers runtime (V8 global).
 */

import type { AppEnv } from '../../../backend/src/env';
import { sendNotification } from '../../email/backend/email-service';
import { verifyPendingDomains } from '../../custom-domains/backend/dns-verifier';

// D1Database is a global type in the Workers runtime — no package import needed.
// We reference it directly to avoid a hard dependency on @cloudflare/workers-types
// at module-resolution time when this file is compiled from the root tsconfig.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D1Database = any;

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type JobType =
  | 'build_cleanup'         // delete expired previews from R2
  | 'cost_report'           // compute monthly cost summary per user
  | 'stale_task_reaper'     // cancel tasks stuck in 'running' > 24h
  | 'email_digest'          // send daily summary emails
  | 'domain_verification';  // verify pending custom domain DNS records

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
  env: AppEnv,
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
      await executeJob(job, db, env);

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
 */
export async function executeJob(job: Job, db: D1Database, env: AppEnv): Promise<void> {
  switch (job.type) {
    case 'stale_task_reaper':
      await executeStaleTaskReaper(db);
      break;

    case 'build_cleanup':
      await executeBuildCleanup(db, env);
      break;

    case 'cost_report':
      await executeCostReport(db);
      break;

    case 'email_digest':
      await executeEmailDigest(db, env);
      break;

    case 'domain_verification':
      await executeDomainVerification(db);
      break;

    default: {
      const exhaustive: never = job.type;
      throw new Error(`[job-queue] Unknown job type: ${exhaustive}`);
    }
  }
}

// ---------------------------------------------------------------------------
// stale_task_reaper — cancel tasks stuck in 'running' for over 24 hours
// ---------------------------------------------------------------------------

async function executeStaleTaskReaper(db: D1Database): Promise<void> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { results } = (await db
    .prepare(
      `SELECT id, user_id, title FROM tasks
       WHERE status = 'running' AND updated_at < ?`,
    )
    .bind(cutoff)
    .all()) as { results: Array<{ id: string; user_id: string; title: string }> };

  const staleTasks = results ?? [];

  if (staleTasks.length === 0) {
    console.log('[job-queue] stale_task_reaper: no stale tasks found');
    return;
  }

  const now = isoNow();
  const errorMessage = 'Task automatically cancelled — exceeded 24-hour execution limit';

  for (const task of staleTasks) {
    await db
      .prepare(
        `UPDATE tasks
         SET status = 'failed', error_message = ?, updated_at = ?, completed_at = ?
         WHERE id = ? AND status = 'running'`,
      )
      .bind(errorMessage, now, now, task.id)
      .run();

    console.log(`[job-queue] stale_task_reaper: cancelled task id=${task.id} user=${task.user_id}`);
  }

  console.log(`[job-queue] stale_task_reaper: cancelled ${staleTasks.length} stale task(s)`);
}

// ---------------------------------------------------------------------------
// build_cleanup — delete expired previews from R2 and remove DB rows
// ---------------------------------------------------------------------------

async function executeBuildCleanup(db: D1Database, env: AppEnv): Promise<void> {
  const now = isoNow();

  // Previews don't have an expires_at column, so clean up previews for
  // failed/cancelled tasks older than 7 days, and completed tasks older than 90 days.
  const { results } = (await db
    .prepare(
      `SELECT p.id, p.r2_prefix, p.task_id
       FROM previews p
       INNER JOIN tasks t ON p.task_id = t.id
       WHERE (t.status = 'failed' AND t.updated_at < datetime(?, '-7 days'))
          OR (t.status = 'completed' AND t.updated_at < datetime(?, '-90 days'))`,
    )
    .bind(now, now)
    .all()) as { results: Array<{ id: string; r2_prefix: string | null; task_id: string }> };

  const expiredPreviews = results ?? [];

  if (expiredPreviews.length === 0) {
    console.log('[job-queue] build_cleanup: no expired previews found');
    return;
  }

  let deletedCount = 0;

  for (const preview of expiredPreviews) {
    // Delete R2 objects if the preview has an r2_prefix
    if (preview.r2_prefix && env.WORKSPACES) {
      try {
        // List and delete all objects under the prefix
        const listed = await env.WORKSPACES.list({ prefix: preview.r2_prefix });
        for (const obj of listed.objects) {
          await env.WORKSPACES.delete(obj.key);
        }
      } catch (r2Err) {
        console.error(`[job-queue] build_cleanup: R2 delete failed for prefix=${preview.r2_prefix}`, r2Err);
        // Continue with DB cleanup even if R2 fails — orphaned objects are less harmful than orphaned rows
      }
    }

    // Remove the preview row from the database
    await db
      .prepare('DELETE FROM previews WHERE id = ?')
      .bind(preview.id)
      .run();

    deletedCount++;
  }

  console.log(`[job-queue] build_cleanup: deleted ${deletedCount} expired preview(s)`);
}

// ---------------------------------------------------------------------------
// cost_report — aggregate monthly cost data per user into cost_summaries
// ---------------------------------------------------------------------------

async function executeCostReport(db: D1Database): Promise<void> {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const monthStart = `${year}-${String(month).padStart(2, '0')}-01T00:00:00.000Z`;

  // Aggregate cost_cents and token_count per user for the current month
  const { results } = (await db
    .prepare(
      `SELECT user_id,
              SUM(cost_cents) as total_cost_cents,
              SUM(token_count) as total_tokens,
              COUNT(*) as event_count
       FROM task_cost_events
       WHERE created_at >= ?
       GROUP BY user_id`,
    )
    .bind(monthStart)
    .all()) as {
    results: Array<{
      user_id: string;
      total_cost_cents: number;
      total_tokens: number;
      event_count: number;
    }>;
  };

  const summaries = results ?? [];

  if (summaries.length === 0) {
    console.log('[job-queue] cost_report: no cost events for current month');
    return;
  }

  const period = `${year}-${String(month).padStart(2, '0')}`;
  const reportedAt = isoNow();

  // Upsert per-user monthly summary into the task_cost_events-adjacent summary
  // We store the aggregated report as a job_queue completed record payload
  // for retrieval by the billing UI.
  for (const summary of summaries) {
    // Also update the tasks table with the latest aggregated cost for this user
    // so the billing UI can query efficiently
    await db
      .prepare(
        `INSERT INTO job_queue
           (id, type, payload_json, user_id, status, priority, run_at, retry_count, max_retries, created_at)
         VALUES (?, 'cost_report', ?, ?, 'completed', 0, ?, 0, 0, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        JSON.stringify({
          period,
          total_cost_cents: summary.total_cost_cents,
          total_tokens: summary.total_tokens,
          event_count: summary.event_count,
          reported_at: reportedAt,
        }),
        summary.user_id,
        reportedAt,
        reportedAt,
      )
      .run();

    console.log(
      `[job-queue] cost_report: user=${summary.user_id} period=${period} cost=$${(summary.total_cost_cents / 100).toFixed(2)} tokens=${summary.total_tokens}`,
    );
  }

  console.log(`[job-queue] cost_report: generated reports for ${summaries.length} user(s)`);
}

// ---------------------------------------------------------------------------
// email_digest — send daily summary emails to opted-in users
// ---------------------------------------------------------------------------

async function executeEmailDigest(db: D1Database, env: AppEnv): Promise<void> {
  // Find users who have opted in to daily_summary
  const { results: optedInUsers } = (await db
    .prepare(
      `SELECT user_id FROM user_notification_preferences
       WHERE daily_summary = 1`,
    )
    .all()) as { results: Array<{ user_id: string }> };

  const users = optedInUsers ?? [];

  if (users.length === 0) {
    console.log('[job-queue] email_digest: no users opted in to daily summary');
    return;
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  let sentCount = 0;

  for (const user of users) {
    // Get user's recent activity
    const { results: recentTasks } = (await db
      .prepare(
        `SELECT id, title, status FROM tasks
         WHERE user_id = ? AND updated_at >= ?
         ORDER BY updated_at DESC
         LIMIT 10`,
      )
      .bind(user.user_id, since)
      .all()) as { results: Array<{ id: string; title: string; status: string }> };

    const tasks = recentTasks ?? [];

    // Skip users with no recent activity
    if (tasks.length === 0) {
      console.log(`[job-queue] email_digest: no recent activity for user=${user.user_id}, skipping`);
      continue;
    }

    // Look up user's email from the most recent email_events record
    const emailRow = (await db
      .prepare(
        `SELECT recipient FROM email_events
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .bind(user.user_id)
      .first()) as { recipient: string } | null;

    if (!emailRow) {
      console.log(`[job-queue] email_digest: no email on file for user=${user.user_id}, skipping`);
      continue;
    }

    try {
      await sendNotification(env, db, {
        userId: user.user_id,
        type: 'daily_summary',
        recipientEmail: emailRow.recipient,
      });
      sentCount++;
    } catch (emailErr) {
      console.error(`[job-queue] email_digest: failed to send to user=${user.user_id}`, emailErr);
    }
  }

  console.log(`[job-queue] email_digest: sent ${sentCount} digest(s) to ${users.length} opted-in user(s)`);
}

// ---------------------------------------------------------------------------
// domain_verification — check pending custom domain DNS records
// ---------------------------------------------------------------------------

async function executeDomainVerification(db: D1Database): Promise<void> {
  try {
    const results = await verifyPendingDomains(db);
    const total = results.verified.length + results.failed.length + results.pending.length;

    if (total === 0) {
      console.log('[job-queue] domain_verification: no pending domains');
      return;
    }

    console.log(
      `[job-queue] domain_verification: verified=${results.verified.length} failed=${results.failed.length} pending=${results.pending.length}`,
    );
  } catch (err) {
    // If custom_domains table doesn't exist yet, gracefully skip
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('no such table')) {
      console.log('[job-queue] domain_verification: custom_domains table not found, skipping');
      return;
    }
    throw err;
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
