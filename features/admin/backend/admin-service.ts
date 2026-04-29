/**
 * M7 Admin Service — backend/admin-service.ts
 *
 * Provides admin authorization and data-access helpers for /api/admin/* routes.
 *
 * Assumptions:
 *   - ADMIN_USER_IDS is a comma-separated list of Clerk user IDs set as a Wrangler secret.
 *     Example: ADMIN_USER_IDS="user_abc123,user_def456"
 *   - If ADMIN_USER_IDS is unset or empty, admin access is DENIED for all users (safe default).
 *   - The `tasks` table is the primary source for user, task, and build counts.
 *   - The `subscriptions` table tracks plan state; active paid = status='active' AND plan != 'free'.
 *   - Revenue proxy: SUM(cost_cents) from tasks until a dedicated payments table is added.
 *   - Pagination uses LIMIT + OFFSET. Default page size is 20.
 *   - D1Database is typed as `any` here; results are cast to concrete row types.
 */

import type {
  AdminStats,
  AdminUserRow,
  AdminUsersResult,
  AdminTaskRow,
  AdminTasksResult,
} from '../shared/types';

// Re-export so existing consumers that import from this file keep working.
export type { AdminStats, AdminUserRow, AdminUsersResult, AdminTaskRow, AdminTasksResult };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D1Database = any;

// ---------------------------------------------------------------------------
// Authorization
// ---------------------------------------------------------------------------

/**
 * Returns true if the given userId is in the comma-separated ADMIN_USER_IDS env var.
 * Safe default: returns false when the env var is absent or empty.
 */
export function isAdmin(env: { ADMIN_USER_IDS?: string; ADMIN_USER_ID?: string }, userId: string): boolean {
  const raw = env.ADMIN_USER_IDS ?? '';
  if (raw.trim()) {
    return raw.split(',').map((s: string) => s.trim()).filter(Boolean).includes(userId);
  }
  if (env.ADMIN_USER_ID) {
    return userId === env.ADMIN_USER_ID;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

/**
 * Returns platform-level aggregate metrics for the admin dashboard.
 * Each query is independent so we run them in parallel via Promise.all.
 */
export async function getAdminStats(db: D1Database): Promise<AdminStats> {
  const [
    totalUsersRow,
    totalTasksRow,
    tasksTodayRow,
    totalBuildsRow,
    activeSubsRow,
    revenueRow,
    totalAppsRow,
    publishedAppsRow,
    activeLastWeekRow,
  ] = (await Promise.all([
    // Distinct users who have ever created a task
    db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM tasks').first(),
    // Total task rows
    db.prepare('SELECT COUNT(*) AS n FROM tasks').first(),
    // Tasks created today (UTC)
    db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE date(created_at) = date('now')").first(),
    // "Builds" = tasks that completed successfully
    db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status = 'complete'").first(),
    // Paid active subscriptions (graceful fallback if table absent)
    db
      .prepare("SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'active' AND plan != 'free'")
      .first()
      .catch(() => ({ n: 0 })),
    // Revenue proxy: sum of cost_cents across all tasks
    db.prepare('SELECT COALESCE(SUM(cost_cents), 0) AS n FROM tasks').first(),
    // Total apps (tasks with a preview)
    db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE active_preview_id IS NOT NULL").first().catch(() => ({ n: 0 })),
    // Published apps (completed tasks with preview)
    db.prepare("SELECT COUNT(*) AS n FROM tasks WHERE status = 'complete' AND active_preview_id IS NOT NULL").first().catch(() => ({ n: 0 })),
    // Active users in last 7 days
    db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM tasks WHERE created_at >= datetime('now', '-7 days')").first().catch(() => ({ n: 0 })),
  ])) as Array<{ n: number } | null>;

  return {
    totalUsers: (totalUsersRow?.n ?? 0) as number,
    totalTasks: (totalTasksRow?.n ?? 0) as number,
    tasksToday: (tasksTodayRow?.n ?? 0) as number,
    totalBuilds: (totalBuildsRow?.n ?? 0) as number,
    activeSubscriptions: (activeSubsRow?.n ?? 0) as number,
    totalRevenueCents: (revenueRow?.n ?? 0) as number,
    totalApps: (totalAppsRow?.n ?? 0) as number,
    publishedApps: (publishedAppsRow?.n ?? 0) as number,
    activeLastWeek: (activeLastWeekRow?.n ?? 0) as number,
  };
}

// ---------------------------------------------------------------------------
// User list
// ---------------------------------------------------------------------------

/**
 * Lists all users ordered by most recently active, with their task count and plan.
 * Performs a LEFT JOIN to subscriptions to include plan info (falls back to 'free').
 */
export async function listAdminUsers(
  db: D1Database,
  options: { limit: number; offset: number }
): Promise<AdminUsersResult> {
  const { limit, offset } = options;

  const [rowsResult, countResult] = (await Promise.all([
    db
      .prepare(
        `SELECT
           t.user_id                         AS userId,
           COUNT(t.id)                        AS taskCount,
           COALESCE(s.plan, 'free')           AS plan,
           MAX(t.created_at)                  AS createdAt
         FROM tasks t
         LEFT JOIN subscriptions s ON s.user_id = t.user_id
         GROUP BY t.user_id
         ORDER BY createdAt DESC
         LIMIT ? OFFSET ?`
      )
      .bind(limit, offset)
      .all(),
    db.prepare('SELECT COUNT(DISTINCT user_id) AS n FROM tasks').first(),
  ])) as [{ results: AdminUserRow[] }, { n: number } | null];

  return {
    users: rowsResult.results ?? [],
    total: countResult?.n ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Task list
// ---------------------------------------------------------------------------

/**
 * Lists all tasks across all users, with optional status filter.
 * Ordered by created_at DESC (newest first).
 */
export async function listAdminTasks(
  db: D1Database,
  options: { limit: number; offset: number; status?: string }
): Promise<AdminTasksResult> {
  const { limit, offset, status } = options;

  const hasStatusFilter = typeof status === 'string' && status.trim().length > 0;

  const [rowsResult, countResult] = (await Promise.all([
    hasStatusFilter
      ? db
          .prepare(
            `SELECT id, user_id AS userId, status, goal_type AS goalType, created_at AS createdAt
             FROM tasks
             WHERE status = ?
             ORDER BY created_at DESC
             LIMIT ? OFFSET ?`
          )
          .bind(status, limit, offset)
          .all()
      : db
          .prepare(
            `SELECT id, user_id AS userId, status, goal_type AS goalType, created_at AS createdAt
             FROM tasks
             ORDER BY created_at DESC
             LIMIT ? OFFSET ?`
          )
          .bind(limit, offset)
          .all(),
    hasStatusFilter
      ? db.prepare('SELECT COUNT(*) AS n FROM tasks WHERE status = ?').bind(status).first()
      : db.prepare('SELECT COUNT(*) AS n FROM tasks').first(),
  ])) as [{ results: AdminTaskRow[] }, { n: number } | null];

  return {
    tasks: rowsResult.results ?? [],
    total: countResult?.n ?? 0,
  };
}
