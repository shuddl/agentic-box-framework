/**
 * SmokeTestPanel — Admin UI for triggering and viewing smoke tests.
 *
 * Sends POST /api/admin/smoke-test and renders the results in a table
 * matching the project's dark theme (bg #0a0a0a, accent #22c55e).
 *
 * Assumptions:
 *   - Auth token is read from sessionStorage (same pattern as AdminDashboard).
 *   - Only visible to admins (the backend enforces ADMIN_USER_IDS).
 *   - Single round trip: one POST, full report returned.
 */

import { useState } from 'react';
import type { SmokeTestReport, SmokeTestResult } from '../shared/types';

// ---------------------------------------------------------------------------
// Auth helper (mirrors AdminDashboard pattern)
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
// Status styling
// ---------------------------------------------------------------------------

function statusBadge(status: SmokeTestResult['status']) {
  const styles: Record<string, string> = {
    pass: 'bg-[#22c55e] text-black',
    fail: 'bg-red-500 text-white',
    skip: 'bg-yellow-500 text-black',
  };
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-xs font-mono ${styles[status]}`}>
      {status.toUpperCase()}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function SmokeTestPanel() {
  const [report, setReport] = useState<SmokeTestReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runTest = async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = { 'Content-Type': 'application/json', ...getAuthHeaders() };
      const res = await fetch('/api/admin/smoke-test', { method: 'POST', headers });
      if (res.status === 403) {
        setError('Access denied. Your account does not have admin privileges.');
        return;
      }
      if (!res.ok) {
        setError(`API error: ${res.status}`);
        return;
      }
      const data = (await res.json()) as SmokeTestReport;
      setReport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-gray-400 font-mono text-xs uppercase tracking-wider">
          Smoke Test
        </h3>
        <button
          onClick={runTest}
          disabled={loading}
          className="px-3 py-1.5 text-xs font-mono border border-[#22c55e] text-[#22c55e] rounded hover:bg-[#22c55e]/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {loading ? 'Running...' : 'Run Smoke Test'}
        </button>
      </div>

      {error && (
        <div className="bg-[#111] border border-red-800 rounded-lg p-4">
          <p className="text-red-400 font-mono text-sm">{error}</p>
        </div>
      )}

      {report && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-[#111] border border-[var(--border,#333)] rounded-lg p-3 text-center">
              <div className="text-[#22c55e] font-mono text-xl font-bold">{report.passCount}</div>
              <div className="text-gray-500 font-mono text-xs">Passed</div>
            </div>
            <div className="bg-[#111] border border-[var(--border,#333)] rounded-lg p-3 text-center">
              <div className={`font-mono text-xl font-bold ${report.failCount > 0 ? 'text-red-400' : 'text-gray-500'}`}>
                {report.failCount}
              </div>
              <div className="text-gray-500 font-mono text-xs">Failed</div>
            </div>
            <div className="bg-[#111] border border-[var(--border,#333)] rounded-lg p-3 text-center">
              <div className={`font-mono text-xl font-bold ${report.skipCount > 0 ? 'text-yellow-400' : 'text-gray-500'}`}>
                {report.skipCount}
              </div>
              <div className="text-gray-500 font-mono text-xs">Skipped</div>
            </div>
          </div>

          {/* Metadata */}
          <div className="text-gray-600 font-mono text-xs">
            Target: {report.target} &middot; {report.timestamp} &middot; {report.totalDurationMs}ms total
          </div>

          {/* Results table */}
          <div className="bg-[#111] border border-[var(--border,#333)] rounded-lg overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border,#333)]">
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Check</th>
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Status</th>
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Endpoint</th>
                  <th className="text-right text-gray-500 font-mono text-xs p-3">Duration</th>
                  <th className="text-left text-gray-500 font-mono text-xs p-3">Detail</th>
                </tr>
              </thead>
              <tbody>
                {report.results.map((r) => (
                  <tr
                    key={`${r.name}-${r.endpoint}`}
                    className="border-b border-[var(--border,#1a1a1a)] last:border-0 hover:bg-[#161616] transition-colors"
                  >
                    <td className="p-3 font-mono text-xs text-gray-300">{r.name}</td>
                    <td className="p-3">{statusBadge(r.status)}</td>
                    <td className="p-3 font-mono text-xs text-gray-500">{r.endpoint}</td>
                    <td className="p-3 text-right font-mono text-xs text-gray-400">
                      {r.status === 'skip' ? '-' : `${r.durationMs}ms`}
                    </td>
                    <td className="p-3 font-mono text-xs text-gray-600">
                      {r.error ?? (r.statusCode ? `HTTP ${r.statusCode}` : '')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {!report && !error && !loading && (
        <div className="bg-[#111] border border-[var(--border,#333)] rounded-lg p-8 text-center">
          <p className="text-gray-600 font-mono text-xs">
            Click "Run Smoke Test" to verify the deployment is healthy.
          </p>
        </div>
      )}
    </div>
  );
}
