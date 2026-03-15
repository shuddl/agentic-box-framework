'use client';

/**
 * AdminDashboard — M7/M8 Admin Control System
 *
 * Shows platform-level metrics and recent user/app/error data for admin users.
 *
 * Assumptions:
 *   - Auth token is resolved via the shared resolveAuthToken approach from api.ts;
 *     we use fetch directly so we can pass x-user-id and Bearer consistently.
 *   - API base is inferred from window.location.origin (same-domain proxy in Next.js).
 *   - Auto-refreshes every 60 seconds to keep metrics current without requiring a page reload.
 *   - If the API returns 403 (admin_required), an "Access Denied" state is shown.
 *   - Backend routes: /api/admin/stats, /api/admin/users, /api/admin/apps, /api/admin/errors.
 *   - Design matches dark theme: bg-[#0a0a0a], accent green #22c55e.
 */

import { useState, useEffect, useCallback } from 'react';
import type {
  AdminStats,
  AdminUserRow,
  AdminAppRow,
  AdminErrorRow,
  AdminMetricRow,
  Tab,
} from '../shared/types';

// ---------------------------------------------------------------------------
// Auth helper — reads Clerk token from sessionStorage if available,
// falls back to x-user-id header only (matching dev mode in api.ts).
// ---------------------------------------------------------------------------

function getAuthHeaders(): Record<string, string> {
  const token =
    typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('agentbox_token')
      : null;
  const userId =
    typeof process !== 'undefined'
      ? (process.env.NEXT_PUBLIC_DEV_USER_ID ?? 'owner')
      : 'owner';
  const headers: Record<string, string> = { 'x-user-id': userId };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const STATUS_COLORS: Record<string, string> = {
  complete: 'bg-[#22c55e] text-black',
  published: 'bg-[#22c55e] text-black',
  running: 'bg-blue-500 text-white',
  pending: 'bg-yellow-500 text-black',
  failed: 'bg-red-500 text-white',
  cancelled: 'bg-gray-600 text-white',
};

function statusChip(status: string) {
  const cls = STATUS_COLORS[status.toLowerCase()] ?? 'bg-gray-700 text-white';
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-xs font-mono ${cls}`}>
      {status}
    </span>
  );
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function shortId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}\u2026` : id;
}

// ---------------------------------------------------------------------------
// Stat Card
// ---------------------------------------------------------------------------

interface StatCardProps {
  label: string;
  value: string | number;
}

function StatCard({ label, value }: StatCardProps) {
  return (
    <div className="bg-[#111] border border-[var(--border,#333)] rounded-lg p-4 flex flex-col gap-1">
      <span className="text-gray-400 text-xs font-mono uppercase tracking-wider">{label}</span>
      <span className="text-[#22c55e] font-mono text-2xl font-bold">{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function AdminDashboard() {
  const [tab, setTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [apps, setApps] = useState<AdminAppRow[]>([]);
  const [errors, setErrors] = useState<AdminErrorRow[]>([]);
  const [metrics, setMetrics] = useState<AdminMetricRow[]>([]);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = useCallback(async () => {
    const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() };
    const res = await fetch('/api/admin/stats', { headers });
    if (res.status === 403) {
      setDenied(true);
      return null;
    }
    if (!res.ok) throw new Error(`Stats API error: ${res.status}`);
    return (await res.json()) as AdminStats;
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      const statsData = await fetchStats();
      if (statsData) {
        setStats(statsData);
        setDenied(false);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }, [fetchStats]);

  const fetchUsers = useCallback(async () => {
    const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() };
    const res = await fetch('/api/admin/users', { headers });
    if (!res.ok) return;
    const data = (await res.json()) as { users: AdminUserRow[] };
    setUsers(data.users ?? []);
  }, []);

  const fetchApps = useCallback(async () => {
    const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() };
    const res = await fetch('/api/admin/apps', { headers });
    if (!res.ok) return;
    const data = (await res.json()) as { apps: AdminAppRow[] };
    setApps(data.apps ?? []);
  }, []);

  const fetchErrors = useCallback(async () => {
    const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() };
    const res = await fetch('/api/admin/errors', { headers });
    if (!res.ok) return;
    const data = (await res.json()) as { errors: AdminErrorRow[] };
    setErrors(data.errors ?? []);
  }, []);

  const fetchMetrics = useCallback(async () => {
    setMetricsLoading(true);
    try {
      const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() };
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const res = await fetch(`/api/admin/metrics?since=${encodeURIComponent(since)}`, { headers });
      if (!res.ok) return;
      const data = (await res.json()) as { metrics: AdminMetricRow[] };
      setMetrics(data.metrics ?? []);
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  // Initial load — stats only (fast)
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  // Auto-refresh stats every 60 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      void fetchAll();
    }, 60_000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  // Lazy load tab data on first visit
  // (single round trip per tab, not batched with stats to keep initial load fast)
  useEffect(() => {
    if (tab === 'users' && users.length === 0) void fetchUsers();
    if (tab === 'apps' && apps.length === 0) void fetchApps();
    if (tab === 'errors' && errors.length === 0) void fetchErrors();
    if (tab === 'metrics' && metrics.length === 0) void fetchMetrics();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  // ---------------------------------------------------------------------------
  // Render states
  // ---------------------------------------------------------------------------

  if (denied) {
    return (
      <div className="bg-[#111] border border-red-800 rounded-lg p-8 text-center">
        <p className="text-red-400 font-mono text-lg mb-2">Access Denied</p>
        <p className="text-gray-500 text-sm">
          Your account does not have admin privileges. Contact the platform owner to be added to
          ADMIN_USER_IDS.
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <span className="text-gray-500 font-mono text-sm animate-pulse">Loading admin data\u2026</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-[#111] border border-red-800 rounded-lg p-6">
        <p className="text-red-400 font-mono text-sm">{error}</p>
        <button
          onClick={() => {
            setLoading(true);
            void fetchAll();
          }}
          className="mt-3 text-xs text-gray-400 underline"
        >
          Retry
        </button>
      </div>
    );
  }

  const tabs: Tab[] = ['overview', 'users', 'apps', 'errors', 'metrics'];

  return (
    <div className="space-y-6">
      {/* Tab bar */}
      <div className="flex gap-4 border-b border-[var(--border,#333)]">
        {tabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`pb-2 text-sm capitalize border-b-2 transition-colors ${
              tab === t
                ? 'border-[#22c55e] text-white'
                : 'border-transparent text-gray-500 hover:text-gray-300'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Overview — stats cards */}
      {tab === 'overview' && stats && (
        <section>
          <h2 className="text-gray-400 font-mono text-xs uppercase tracking-wider mb-3">
            Platform Metrics
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatCard label="Total Apps" value={stats.totalApps.toLocaleString()} />
            <StatCard label="Published" value={stats.publishedApps.toLocaleString()} />
            <StatCard label="Total Users" value={stats.totalUsers.toLocaleString()} />
            <StatCard label="Active (7d)" value={stats.activeLastWeek.toLocaleString()} />
          </div>
        </section>
      )}

      {/* Users tab */}
      {tab === 'users' && (
        <section>
          <h2 className="text-gray-400 font-mono text-xs uppercase tracking-wider mb-3">
            Users
          </h2>
          <div className="bg-[#111] border border-[var(--border,#333)] rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border,#333)]">
                  <th className="text-left text-gray-500 font-mono text-xs p-3">User ID</th>
                  <th className="text-right text-gray-500 font-mono text-xs p-3">Apps</th>
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Last Active</th>
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="text-center text-gray-600 py-6 font-mono text-xs">
                      No users found
                    </td>
                  </tr>
                ) : (
                  users.map((u) => (
                    <tr
                      key={u.user_id}
                      className="border-b border-[var(--border,#1a1a1a)] last:border-0 hover:bg-[#161616] transition-colors"
                    >
                      <td className="p-3 font-mono text-xs text-gray-300">{shortId(u.user_id)}</td>
                      <td className="p-3 text-right font-mono text-xs text-white">{u.app_count}</td>
                      <td className="p-3 text-xs text-gray-500">{formatDate(u.last_active)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Apps tab */}
      {tab === 'apps' && (
        <section>
          <h2 className="text-gray-400 font-mono text-xs uppercase tracking-wider mb-3">
            Apps
          </h2>
          <div className="bg-[#111] border border-[var(--border,#333)] rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border,#333)]">
                  <th className="text-left text-gray-500 font-mono text-xs p-3">ID</th>
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Status</th>
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Type</th>
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Preview</th>
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Updated</th>
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {apps.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center text-gray-600 py-6 font-mono text-xs">
                      No apps found
                    </td>
                  </tr>
                ) : (
                  apps.map((a) => (
                    <tr
                      key={a.id}
                      className="border-b border-[var(--border,#1a1a1a)] last:border-0 hover:bg-[#161616] transition-colors"
                    >
                      <td className="p-3 font-mono text-xs text-gray-300">{shortId(a.id)}</td>
                      <td className="p-3">{statusChip(a.status)}</td>
                      <td className="p-3 font-mono text-xs text-gray-400">{a.goal_type ?? '—'}</td>
                      <td className="p-3 text-xs">
                        {a.preview_url ? (
                          <a
                            href={a.preview_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#22c55e] underline font-mono"
                          >
                            view
                          </a>
                        ) : (
                          <span className="text-gray-600">—</span>
                        )}
                      </td>
                      <td className="p-3 text-xs text-gray-500">{formatDate(a.updated_at)}</td>
                      <td className="p-3">
                        {(['failed', 'cancelled'].includes(a.status.toLowerCase())) && (
                          <button
                            onClick={async () => {
                              const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() };
                              await fetch(`/api/admin/apps/${a.id}/retry`, { method: 'POST', headers });
                              void fetchApps();
                            }}
                            className="text-xs px-2 py-1 border border-[#22c55e] text-[#22c55e] font-mono hover:bg-[#22c55e]/10 transition-colors"
                          >
                            Retry
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Errors tab */}
      {tab === 'errors' && (
        <section>
          <h2 className="text-gray-400 font-mono text-xs uppercase tracking-wider mb-3">
            Recent Errors
          </h2>
          {errors.length === 0 ? (
            <p className="text-gray-600 font-mono text-xs py-6 text-center">No errors logged.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {errors.slice(0, 50).map((e, i) => (
                <div
                  // eslint-disable-next-line react/no-array-index-key
                  key={i}
                  className="bg-[#111] border border-[var(--border,#333)] rounded-lg p-4"
                >
                  <div className="text-red-400 font-mono text-xs">{e.message}</div>
                  <div className="text-gray-500 font-mono text-xs mt-1">
                    task: {e.task_id} &middot; {formatDate(e.created_at)}
                  </div>
                  {e.stack && (
                    <pre className="mt-2 text-gray-600 text-xs overflow-x-auto whitespace-pre-wrap break-all">
                      {e.stack.slice(0, 400)}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Metrics tab */}
      {tab === 'metrics' && (
        <section>
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-gray-400 font-mono text-xs uppercase tracking-wider">
              Structured Metrics (last 7 days)
            </h2>
            <button
              onClick={() => void fetchMetrics()}
              className="text-xs text-gray-500 hover:text-[#22c55e] font-mono transition-colors"
            >
              Refresh
            </button>
          </div>
          {metricsLoading ? (
            <div className="flex items-center justify-center py-12">
              <span className="text-gray-500 font-mono text-sm animate-pulse">
                Loading metrics...
              </span>
            </div>
          ) : metrics.length === 0 ? (
            <p className="text-gray-600 font-mono text-xs py-6 text-center">
              No metrics recorded yet. Events will appear here once the platform_metrics table is populated.
            </p>
          ) : (
            <div className="bg-[#111] border border-[var(--border,#333)] rounded-lg overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border,#333)]">
                    <th className="text-left text-gray-500 font-mono text-xs p-3">Event</th>
                    <th className="text-right text-gray-500 font-mono text-xs p-3">Count</th>
                    <th className="text-right text-gray-500 font-mono text-xs p-3">Total Value</th>
                    <th className="text-left text-gray-500 font-mono text-xs p-3">Last Seen</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.map((m) => (
                    <tr
                      key={m.event}
                      className="border-b border-[var(--border,#1a1a1a)] last:border-0 hover:bg-[#161616] transition-colors"
                    >
                      <td className="p-3 font-mono text-xs text-gray-300">{m.event}</td>
                      <td className="p-3 text-right font-mono text-xs text-[#22c55e] font-bold">
                        {m.count.toLocaleString()}
                      </td>
                      <td className="p-3 text-right font-mono text-xs text-white">
                        {m.totalValue.toLocaleString(undefined, {
                          minimumFractionDigits: 0,
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="p-3 text-xs text-gray-500">{formatDate(m.lastSeen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
