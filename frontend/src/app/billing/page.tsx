'use client';

// Billing & Plan settings page.
//
// Assumptions:
// - Upgrade CTA calls POST /api/billing/checkout to create a Stripe Checkout
//   Session, then redirects the browser to the returned Stripe URL.
// - Only 'pro' and 'team' plans are self-serve; 'business' uses Contact Sales.
// - Page is accessible at /billing; linked from TopBar and HomeView.
// - Auth is enforced by middleware (Clerk); unauthenticated users are
//   redirected to /sign-in before reaching this page.

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getUserPlan, createCheckoutSession, isApiError, type UserPlan } from '@/lib/api';
import PlanSelector from '@features/billing/frontend/PlanSelector';

function BuildProgressBar({ used, max }: { used: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((used / max) * 100)) : 0;
  const isNearLimit = pct >= 67;
  const isAtLimit = pct >= 100;
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between mb-1">
        <span className="font-mono text-[11px] text-[var(--text-muted)] uppercase tracking-[0.1em]">
          Builds this month
        </span>
        <span className={`font-mono text-[11px] ${isAtLimit ? 'text-red-400' : isNearLimit ? 'text-yellow-400' : 'text-[var(--text-muted)]'}`}>
          {used} / {max}
        </span>
      </div>
      <div className="w-full h-1.5 bg-[var(--bg-tertiary,#1a1a1a)] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${
            isAtLimit ? 'bg-red-500' : isNearLimit ? 'bg-yellow-400' : 'bg-[#22c55e]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function BillingPage() {
  const [userPlan, setUserPlan] = useState<UserPlan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState(false);

  useEffect(() => {
    setLoading(true);
    getUserPlan()
      .then((p) => {
        setUserPlan(p);
        setLoading(false);
      })
      .catch((err) => {
        console.error('billing_page_load_error', err);
        setError('Failed to load plan details. Please try refreshing.');
        setLoading(false);
      });
  }, []);

  const handleUpgrade = async (plan: string) => {
    // Assumption: plan values from PlanSelector are 'pro' or 'team'.
    // The backend validates this and returns 400 for invalid values.
    if (plan !== 'pro' && plan !== 'team') {
      setError(`Invalid plan "${plan}". Please select Pro or Team.`);
      return;
    }

    setUpgrading(true);
    setError(null);

    try {
      const { url } = await createCheckoutSession(plan);
      console.log('[billing] checkout_session_created', { plan });
      window.location.href = url;
    } catch (err) {
      const message = isApiError(err)
        ? err.message
        : 'Something went wrong creating your checkout session. Please try again.';
      console.error('[billing] checkout_session_error', { plan, error: err });
      setError(message);
      setUpgrading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-primary,#0a0a0a)] p-6 md:p-8">
      <div className="max-w-5xl mx-auto">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 mb-6">
          <Link
            href="/"
            className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            Home
          </Link>
          <span className="text-[var(--text-muted)] text-xs">/</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-primary)]">
            Billing
          </span>
        </div>

        <h1 className="text-2xl font-bold text-[var(--text-primary)] mb-1">Billing & Plan</h1>
        <p className="text-sm text-[var(--text-muted)] mb-8">
          Manage your subscription and usage limits.
        </p>

        {/* Current plan summary card */}
        {loading ? (
          <div className="mb-8 p-4 rounded-lg bg-[var(--bg-secondary,#111)] border border-[var(--border)] animate-pulse">
            <div className="h-4 w-32 bg-[var(--bg-hover,#1a1a1a)] rounded" />
          </div>
        ) : error ? (
          <div className="mb-8 p-4 rounded-lg bg-[var(--bg-secondary,#111)] border border-red-900 text-red-400 text-sm">
            {error}
          </div>
        ) : userPlan ? (
          <div className="mb-8 p-5 rounded-lg bg-[var(--bg-secondary,#111)] border border-[var(--border)]">
            <div className="flex items-center gap-3 mb-1">
              <span className="text-sm text-[var(--text-muted)]">Current plan</span>
              <span className="font-mono text-sm font-semibold text-[#22c55e] capitalize">
                {userPlan.plan}
              </span>
              <span className={`font-mono text-[9px] uppercase tracking-[0.1em] px-1.5 py-0.5 rounded ${
                userPlan.status === 'active'
                  ? 'bg-[#22c55e22] text-[#22c55e]'
                  : 'bg-[var(--bg-hover,#1a1a1a)] text-[var(--text-muted)]'
              }`}>
                {userPlan.status}
              </span>
            </div>

            {userPlan.plan === 'free' && userPlan.limits.buildsPerMonth > 0 && (
              <BuildProgressBar
                used={userPlan.limits.buildsUsedThisMonth}
                max={userPlan.limits.buildsPerMonth}
              />
            )}

            {userPlan.upgradeCta && (
              <p className="mt-3 text-sm text-[var(--text-muted)]">{userPlan.upgradeCta}</p>
            )}

            {/* Quick-access limits */}
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                Agents:{' '}
                <span className="text-[var(--text-secondary)]">
                  {userPlan.limits.agents === -1 ? 'Unlimited' : userPlan.limits.agents === 0 ? 'None' : userPlan.limits.agents}
                </span>
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                Custom domain:{' '}
                <span className={userPlan.limits.customDomain ? 'text-[#22c55e]' : 'text-[var(--text-secondary)]'}>
                  {userPlan.limits.customDomain ? 'Enabled' : 'Locked'}
                </span>
              </span>
              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                Marketplace:{' '}
                <span className={userPlan.limits.marketplaceSelling ? 'text-[#22c55e]' : 'text-[var(--text-secondary)]'}>
                  {userPlan.limits.marketplaceSelling ? 'Enabled' : 'Locked'}
                </span>
              </span>
            </div>
          </div>
        ) : null}

        {/* Plan selector */}
        <h2 className="font-mono text-[11px] uppercase tracking-[0.15em] text-[var(--text-muted)] mb-4">
          Choose a plan
        </h2>
        <PlanSelector
          currentPlan={userPlan?.plan ?? 'free'}
          onUpgrade={handleUpgrade}
          disabled={upgrading}
        />

        {/* Footer note */}
        <p className="mt-8 text-xs text-[var(--text-muted)] text-center">
          Questions?{' '}
          <a
            href="mailto:support@box.j--a.net"
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline transition-colors"
          >
            Contact support
          </a>
        </p>
      </div>
    </div>
  );
}
