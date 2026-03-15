/**
 * Admin Shared Types — features/admin/shared/types.ts
 *
 * Single source of truth for all type definitions used across the admin
 * feature's backend service and frontend dashboard. Both sides import
 * from this file; neither should define these interfaces inline.
 *
 * When the API contract changes, update the types HERE and let the
 * compiler surface any breakage in backend and frontend simultaneously.
 */

// ---------------------------------------------------------------------------
// Stats
// ---------------------------------------------------------------------------

/**
 * Platform-level aggregate metrics returned by GET /api/admin/stats.
 *
 * Contains fields consumed by both the backend service layer and the
 * frontend dashboard. Fields present in only one consumer are still
 * included here so the contract stays complete.
 */
export interface AdminStats {
  // Backend-originated metrics (from D1 queries)
  totalUsers: number;
  totalTasks: number;
  tasksToday: number;
  totalBuilds: number;
  activeSubscriptions: number;
  totalRevenueCents: number;

  // Frontend-originated metrics (from /api/admin/stats response)
  totalApps: number;
  publishedApps: number;
  activeLastWeek: number;
}

// ---------------------------------------------------------------------------
// User list
// ---------------------------------------------------------------------------

/**
 * A single user row returned by GET /api/admin/users.
 *
 * Includes both camelCase (backend service) and snake_case (API response)
 * field variants so both layers can read from the same shape.
 */
export interface AdminUserRow {
  // Backend service fields (camelCase, from D1 aliased columns)
  userId: string;
  taskCount: number;
  plan: string;
  createdAt: string;

  // Frontend API response fields (snake_case, from /api/admin/users)
  user_id: string;
  app_count: number;
  last_active: string;
}

/** Paginated result wrapper for the admin users endpoint. */
export interface AdminUsersResult {
  users: AdminUserRow[];
  total: number;
}

// ---------------------------------------------------------------------------
// Task list
// ---------------------------------------------------------------------------

/** A single task row returned by GET /api/admin/tasks (backend service). */
export interface AdminTaskRow {
  id: string;
  userId: string;
  status: string;
  goalType: string;
  createdAt: string;
}

/** Paginated result wrapper for the admin tasks endpoint. */
export interface AdminTasksResult {
  tasks: AdminTaskRow[];
  total: number;
}

// ---------------------------------------------------------------------------
// App list (frontend-only endpoint: GET /api/admin/apps)
// ---------------------------------------------------------------------------

/** A single app row returned by GET /api/admin/apps. */
export interface AdminAppRow {
  id: string;
  user_id: string;
  status: string;
  goal_type: string | null;
  created_at: string;
  updated_at: string;
  preview_url: string | null;
}

// ---------------------------------------------------------------------------
// Error list (frontend-only endpoint: GET /api/admin/errors)
// ---------------------------------------------------------------------------

/** A single error row returned by GET /api/admin/errors. */
export interface AdminErrorRow {
  task_id: string;
  message: string;
  stack: string;
  created_at: string;
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Structured metrics (migration 039, GET /api/admin/metrics)
// ---------------------------------------------------------------------------

/** A single aggregated metric row returned by GET /api/admin/metrics. */
export interface AdminMetricRow {
  event: string;
  count: number;
  totalValue: number;
  lastSeen: string;
}

/** A single time-series bucket returned by GET /api/admin/metrics/timeseries. */
export interface AdminMetricTimeSeriesBucket {
  date: string;
  count: number;
  totalValue: number;
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

/** Tab identifiers for the admin dashboard navigation. */
export type Tab = 'overview' | 'users' | 'apps' | 'errors' | 'metrics';
