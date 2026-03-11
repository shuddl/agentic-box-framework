'use client';

// Billing page — per-build pricing model.
//
// Assumptions:
// - GET /api/user/builds returns { builds: UserBuild[], hostedApps: HostedApp[] }
// - POST /api/user/builds/:taskId/cancel-hosting cancels hosting for a deployed app.
// - Build costs are stored in cents; displayed as dollars.
// - Hosting is $23/mo per deployed app (2300 cents).
// - Auth is enforced by middleware (Clerk); unauthenticated users are
//   redirected to /sign-in before reaching this page.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  getUserBuilds,
  cancelHosting,
  getBillingAccess,
  openBillingPortal,
  isApiError,
  type UserBuild,
  type HostedApp,
  type BillingAccess,
} from '@/lib/api';

function formatCents(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function StatusBadge({ status }: { status: string }) {
  const colorMap: Record<string, string> = {
    paid: 'bg-[#22c55e22] text-[#22c55e]',
    refunded: 'bg-yellow-500/10 text-yellow-400',
    building: 'bg-blue-500/10 text-blue-400',
    active: 'bg-[#22c55e22] text-[#22c55e]',
    inactive: 'bg-zinc-800 text-zinc-400',
  };
  return (
    <span
      className={`font-mono text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 rounded ${
        colorMap[status] ?? 'bg-zinc-800 text-zinc-400'
      }`}
    >
      {status}
    </span>
  );
}

// ── Pricing explainer ─────────────────────────────────────────────────────

function PricingExplainer() {
  return (
    <div className="mb-10 rounded-lg border border-zinc-800 bg-zinc-900 p-6">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-400 mb-4">
        How Pricing Works
      </h2>
      <div className="space-y-4">
        <div className="flex items-start gap-4">
          <span className="font-mono text-lg text-[#22c55e] shrink-0 w-6">1</span>
          <div>
            <p className="text-sm text-zinc-200 font-medium">You describe what you want to build</p>
            <p className="text-xs text-zinc-500 mt-0.5">We estimate the work and show you the price before anything starts.</p>
          </div>
        </div>
        <div className="flex items-start gap-4">
          <span className="font-mono text-lg text-[#22c55e] shrink-0 w-6">2</span>
          <div>
            <p className="text-sm text-zinc-200 font-medium">You agree to the price and pay</p>
            <p className="text-xs text-zinc-500 mt-0.5">Priced at $0.0012 per estimated token. A typical app costs $24 - $180.</p>
          </div>
        </div>
        <div className="flex items-start gap-4">
          <span className="font-mono text-lg text-[#22c55e] shrink-0 w-6">3</span>
          <div>
            <p className="text-sm text-zinc-200 font-medium">We build it, you deploy it</p>
            <p className="text-xs text-zinc-500 mt-0.5">$23/mo hosting per deployed app. Cancel anytime. Failed builds are refunded.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Builds table ────────────────────────────────────────────────────────────

function BuildsSection({ builds }: { builds: UserBuild[] }) {
  return (
    <section className="mb-10">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-400 mb-4">
        Your Builds
      </h2>

      {builds.length === 0 ? (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-8 text-center">
          <p className="text-sm text-zinc-500">No builds yet</p>
          <p className="text-xs text-zinc-600 mt-1">
            Your build history will appear here after your first project.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 overflow-hidden">
          {/* Header */}
          <div className="grid grid-cols-[1fr_140px_100px_90px] gap-4 px-4 py-2.5 border-b border-zinc-800">
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
              Project
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
              Date
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500 text-right">
              Cost
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500 text-right">
              Status
            </span>
          </div>

          {/* Rows */}
          {builds.map((build) => (
            <div
              key={build.taskId}
              className="grid grid-cols-[1fr_140px_100px_90px] gap-4 px-4 py-3 border-b border-zinc-800/50 last:border-b-0 hover:bg-zinc-800/30 transition-colors"
            >
              <span className="text-sm text-zinc-200 truncate">{build.projectName}</span>
              <span className="text-sm text-zinc-400 font-mono">
                {new Date(build.date).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
              <span
                className={`text-sm font-mono text-right ${
                  build.status === 'refunded' ? 'text-zinc-500 line-through' : 'text-zinc-200'
                }`}
              >
                {formatCents(build.costCents)}
              </span>
              <span className="text-right">
                <StatusBadge status={build.status} />
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ── Hosted apps section ─────────────────────────────────────────────────────

function HostedAppsSection({
  apps,
  onCancel,
  cancellingId,
}: {
  apps: HostedApp[];
  onCancel: (taskId: string) => void;
  cancellingId: string | null;
}) {
  return (
    <section className="mb-10">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-400 mb-4">
        Hosted Apps
      </h2>

      {apps.length === 0 ? (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-8 text-center">
          <p className="text-sm text-zinc-500">No hosted apps</p>
          <p className="text-xs text-zinc-600 mt-1">
            Deploy an app to see hosting details here.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {apps.map((app) => (
            <div
              key={app.taskId}
              className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-sm text-zinc-200 truncate">{app.appName}</span>
                <StatusBadge status={app.status} />
              </div>

              <div className="flex items-center gap-4 shrink-0">
                <span className="font-mono text-sm text-zinc-300">
                  {formatCents(app.monthlyCostCents)}
                  <span className="text-zinc-500">/mo</span>
                </span>

                {app.status === 'active' && (
                  <button
                    onClick={() => onCancel(app.taskId)}
                    disabled={cancellingId === app.taskId}
                    className="font-mono text-[11px] uppercase tracking-[0.1em] px-3 py-1.5 rounded border border-zinc-700 text-zinc-400 hover:text-red-400 hover:border-red-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {cancellingId === app.taskId ? 'Cancelling...' : 'Cancel'}
                  </button>
                )}
              </div>
            </div>
          ))}

          {/* Monthly total */}
          {apps.filter((a) => a.status === 'active').length > 0 && (
            <div className="flex items-center justify-between px-4 py-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-500">
                Monthly hosting total
              </span>
              <span className="font-mono text-sm font-semibold text-[#22c55e]">
                {formatCents(
                  apps
                    .filter((a) => a.status === 'active')
                    .reduce((sum, a) => sum + a.monthlyCostCents, 0)
                )}
                /mo
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function BillingPage() {
  const [builds, setBuilds] = useState<UserBuild[]>([]);
  const [hostedApps, setHostedApps] = useState<HostedApp[]>([]);
  const [billingAccess, setBillingAccess] = useState<BillingAccess | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [portalLoading, setPortalLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([getUserBuilds(), getBillingAccess()])
      .then(([buildsData, access]) => {
        setBuilds(buildsData.builds);
        setHostedApps(buildsData.hostedApps);
        setBillingAccess(access);
        setLoading(false);
        console.log('[billing] loaded billing data', {
          buildCount: buildsData.builds.length,
          hostedCount: buildsData.hostedApps.length,
          access,
        });
      })
      .catch((err) => {
        console.error('[billing] page_load_error', err);
        if (isApiError(err) && err.status === 401) {
          setError('Please sign in to view billing information.');
        } else {
          setError('Failed to load billing data. Please try refreshing.');
        }
        setLoading(false);
      });
  }, []);

  const handleCancelHosting = async (taskId: string) => {
    setCancellingId(taskId);
    setError(null);

    try {
      await cancelHosting(taskId);
      console.log('[billing] hosting_cancelled', { taskId });
      // Update local state — mark the app as inactive
      setHostedApps((prev) =>
        prev.map((app) => (app.taskId === taskId ? { ...app, status: 'inactive' as const } : app))
      );
    } catch (err) {
      const message = isApiError(err)
        ? err.message
        : 'Failed to cancel hosting. Please try again.';
      console.error('[billing] cancel_hosting_error', { taskId, error: err });
      setError(message);
    } finally {
      setCancellingId(null);
    }
  };

  const handleOpenPortal = async () => {
    setPortalLoading(true);
    try {
      const { url } = await openBillingPortal();
      console.log('[billing] portal_redirect', { url });
      window.location.href = url;
    } catch (err) {
      const message = isApiError(err) ? err.message : 'Failed to open billing portal.';
      console.error('[billing] portal_error', err);
      setError(message);
      setPortalLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0a0a] p-6 md:p-8">
      <div className="max-w-5xl mx-auto">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 mb-6">
          <Link
            href="/"
            className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            Home
          </Link>
          <span className="text-zinc-600 text-xs">/</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-zinc-200">
            Billing
          </span>
        </div>

        <h1 className="text-2xl font-bold text-white mb-1">Billing</h1>
        <p className="text-sm text-zinc-400 mb-4">
          Pay per build. No subscriptions. Failed builds are refunded automatically.
        </p>

        {/* Internal bypass badge */}
        {billingAccess?.hasInternalBypass && (
          <div className="mb-6 flex items-center gap-2 p-3 rounded-lg bg-yellow-500/5 border border-yellow-600/30">
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 rounded bg-yellow-500/20 text-yellow-400">
              Dev
            </span>
            <span className="text-xs text-yellow-400/80">
              Development billing bypass active for this account.
              {billingAccess.accessReason === 'admin_override' ? ' (Admin override)' : ''}
            </span>
          </div>
        )}

        {/* Paid user indicator */}
        {billingAccess && !billingAccess.hasInternalBypass && billingAccess.hasPaidAccess && (
          <div className="mb-6 flex items-center gap-2 p-3 rounded-lg bg-[#22c55e08] border border-[#22c55e30]">
            <span className="font-mono text-[10px] uppercase tracking-[0.1em] px-2 py-0.5 rounded bg-[#22c55e22] text-[#22c55e]">
              Active
            </span>
            <span className="text-xs text-zinc-400">
              Pay per build
            </span>
          </div>
        )}

        {/* Pricing explainer */}
        <PricingExplainer />

        {/* Manage payments button */}
        <div className="mb-6 flex justify-end">
          <button
            onClick={handleOpenPortal}
            disabled={portalLoading}
            className="font-mono text-[11px] uppercase tracking-[0.1em] px-4 py-2 rounded border border-zinc-700 text-zinc-400 hover:text-zinc-200 hover:border-zinc-500 transition-colors disabled:opacity-50"
          >
            {portalLoading ? 'Opening...' : 'Manage Payment Methods'}
          </button>
        </div>

        {/* Loading state */}
        {loading && (
          <div className="space-y-4">
            <div className="h-32 rounded-lg bg-zinc-900 border border-zinc-800 animate-pulse" />
            <div className="h-24 rounded-lg bg-zinc-900 border border-zinc-800 animate-pulse" />
          </div>
        )}

        {/* Error banner */}
        {error && (
          <div className="mb-6 p-4 rounded-lg bg-zinc-900 border border-red-900 text-red-400 text-sm">
            {error}
          </div>
        )}

        {/* Content */}
        {!loading && (
          <>
            <BuildsSection builds={builds} />
            <HostedAppsSection
              apps={hostedApps}
              onCancel={handleCancelHosting}
              cancellingId={cancellingId}
            />
          </>
        )}

        {/* Footer */}
        <p className="mt-8 text-xs text-zinc-500 text-center">
          Questions?{' '}
          <a
            href="mailto:support@box.j--a.net"
            className="text-zinc-400 hover:text-zinc-200 underline transition-colors"
          >
            Contact support
          </a>
        </p>
      </div>
    </div>
  );
}
