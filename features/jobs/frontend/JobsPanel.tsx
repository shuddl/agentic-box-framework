'use client';

/**
 * JobsPanel — admin view for the background job queue.
 *
 * Assumptions:
 *   - Only admin users reach this panel (access control enforced by the parent page/route).
 *   - GET /api/admin/jobs/stats returns { pending, running, completed, failed } as numbers.
 *   - GET /api/admin/jobs returns an array of job objects (see JobRow below).
 *   - Both endpoints are NOT yet wired in index.ts; the panel mocks them with static data
 *     and degrades gracefully when the fetch fails.
 *   - Auth token lives in sessionStorage key "agentbox_token" (matches existing api.ts pattern).
 *   - Auto-refresh interval is 30 seconds.
 *
 * TODO: Register GET /api/admin/jobs/stats in backend/src/index.ts (calls getJobStats from job-queue.ts).
 * TODO: Register GET /api/admin/jobs       in backend/src/index.ts (calls listJobs from job-queue.ts).
 */

import { useState, useEffect, useCallback } from 'react';

// ---------------------------------------------------------------------------
// Types (mirrors Job interface in job-queue.ts — kept local to avoid bundling backend)
// ---------------------------------------------------------------------------

type JobStatus = 'pending' | 'running' | 'completed' | 'failed';

interface JobRow {
  id: string;
  type: string;
  userId: string;
  status: JobStatus;
  createdAt: string;   // ISO string
  ranAt: string | null;
  error: string | null;
}

interface JobStats {
  pending: number;
  running: number;
  completed: number;
  failed: number;
}

// ---------------------------------------------------------------------------
// Static fallbacks (used while endpoints are not yet wired)
// ---------------------------------------------------------------------------

const MOCK_STATS: JobStats = { pending: 0, running: 0, completed: 0, failed: 0 };
const MOCK_JOBS: JobRow[] = [];

const REFRESH_INTERVAL_MS = 30_000;

// ---------------------------------------------------------------------------
// Auth helper (matches pattern in features/email/frontend/EmailSettings.tsx)
// ---------------------------------------------------------------------------

function getAuthHeader(): Record<string, string> {
  const token =
    typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('agentbox_token')
      : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

const STATUS_COLORS: Record<JobStatus, string> = {
  pending: 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/30',
  running: 'bg-blue-500/20 text-blue-300 border border-blue-500/30',
  completed: 'bg-green-500/20 text-green-300 border border-green-500/30',
  failed: 'bg-red-500/20 text-red-300 border border-red-500/30',
};

function StatusPill({ status, count }: { status: JobStatus; count: number }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] uppercase tracking-wide ${STATUS_COLORS[status]}`}
    >
      {status}: {count}
    </span>
  );
}

function HealthBadge({ stats }: { stats: JobStats }) {
  if (stats.failed > 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-red-500/20 border border-red-500/30 px-2 py-0.5 font-mono text-[11px] text-red-300">
        {stats.failed} job{stats.failed !== 1 ? 's' : ''} failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-green-500/20 border border-green-500/30 px-2 py-0.5 font-mono text-[11px] text-green-300">
      Queue healthy
    </span>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function JobsPanel() {
  const [stats, setStats] = useState<JobStats>(MOCK_STATS);
  const [jobs, setJobs] = useState<JobRow[]>(MOCK_JOBS);
  const [loading, setLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const fetchData = useCallback(async () => {
    const headers = { ...getAuthHeader(), 'Content-Type': 'application/json' };

    // Fetch stats — degrade to zeros if endpoint not yet registered
    try {
      const res = await fetch('/api/admin/jobs/stats', { headers });
      if (res.ok) {
        const data = (await res.json()) as JobStats;
        setStats(data);
      }
    } catch {
      // Endpoint not wired yet — keep mock zeros
    }

    // Fetch recent jobs — degrade to empty list if endpoint not yet registered
    try {
      const res = await fetch('/api/admin/jobs', { headers });
      if (res.ok) {
        const data = (await res.json()) as JobRow[];
        setJobs(data);
      }
    } catch {
      // Endpoint not wired yet — keep empty list
    }

    setLastRefreshed(new Date());
    setLoading(false);
  }, []);

  // Initial load
  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // Auto-refresh every 30 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      void fetchData();
    }, REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [fetchData]);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div className="rounded-lg bg-[#111] border border-[var(--border,#222)] font-mono text-[11px] text-gray-300">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[var(--border,#222)] px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="text-[13px] font-semibold text-white">Background Jobs</span>
          <HealthBadge stats={stats} />
        </div>
        <div className="flex items-center gap-2 text-gray-500">
          {lastRefreshed && (
            <span>Last updated {lastRefreshed.toLocaleTimeString()}</span>
          )}
          <button
            onClick={() => void fetchData()}
            className="rounded px-2 py-0.5 text-[11px] bg-white/5 hover:bg-white/10 transition-colors"
            aria-label="Refresh job queue"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Stats row */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border,#222)] px-4 py-3">
        {(['pending', 'running', 'completed', 'failed'] as JobStatus[]).map((s) => (
          <StatusPill key={s} status={s} count={stats[s]} />
        ))}
      </div>

      {/* Jobs table */}
      <div className="overflow-x-auto">
        {loading ? (
          <div className="px-4 py-6 text-center text-gray-500">Loading...</div>
        ) : jobs.length === 0 ? (
          <div className="px-4 py-6 text-center text-gray-500">No jobs yet</div>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-[var(--border,#222)] text-gray-500 text-left">
                <th className="px-4 py-2 font-normal">Type</th>
                <th className="px-4 py-2 font-normal">User</th>
                <th className="px-4 py-2 font-normal">Status</th>
                <th className="px-4 py-2 font-normal">Created</th>
                <th className="px-4 py-2 font-normal">Ran At</th>
                <th className="px-4 py-2 font-normal">Error</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr
                  key={job.id}
                  className="border-b border-[var(--border,#222)] last:border-0 hover:bg-white/[0.02] transition-colors"
                >
                  <td className="px-4 py-2 text-[#22c55e]">{job.type}</td>
                  <td className="px-4 py-2 text-gray-400 truncate max-w-[120px]">{job.userId}</td>
                  <td className="px-4 py-2">
                    <span className={`rounded px-1.5 py-0.5 ${STATUS_COLORS[job.status]}`}>
                      {job.status}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-gray-400">
                    {new Date(job.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2 text-gray-400">
                    {job.ranAt ? new Date(job.ranAt).toLocaleString() : '—'}
                  </td>
                  <td className="px-4 py-2 text-red-400 truncate max-w-[200px]" title={job.error ?? ''}>
                    {job.error ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
