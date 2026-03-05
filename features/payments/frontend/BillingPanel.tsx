'use client';

/**
 * BillingPanel — M3 Payments vertical slice.
 *
 * Shows the user their current subscription plan and lets them upgrade via Stripe
 * Checkout or manage their subscription via the Stripe Customer Portal.
 *
 * Assumptions:
 *   - Auth token is in sessionStorage under key "agentbox_token", matching api.ts.
 *   - API is served from the same domain origin or proxied — no hardcoded base URL needed.
 *   - "Free" plan users have no stripe_customer_id, so the "Manage billing" button is
 *     only shown when they have an active paid plan.
 *   - Redirects happen via window.location.href — no router dependency needed.
 *   - Design matches dark theme: bg-[#0a0a0a], accent green #22c55e.
 */

import { useState, useEffect, useCallback } from 'react';

// ---------------------------------------------------------------------------
// Types (duplicated from subscription-service.ts to avoid cross-package imports)
// ---------------------------------------------------------------------------

type PlanId = 'free' | 'pro' | 'team';
type SubscriptionStatus = 'active' | 'canceled' | 'past_due' | 'trialing';

interface Subscription {
  id: string;
  user_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan: PlanId;
  status: SubscriptionStatus;
  current_period_end: string | null;
  cancel_at_period_end: number;
}

interface PlanDef {
  name: string;
  price: number;
  features: string[];
}

const PLANS: Record<PlanId, PlanDef> = {
  free: {
    name: 'Free',
    price: 0,
    features: ['3 builds / month', 'No automation agents', 'Community support'],
  },
  pro: {
    name: 'Pro',
    price: 49,
    features: [
      'Unlimited builds',
      'Up to 10 automation agents',
      'Marketplace selling enabled',
      'Custom domain support',
      'Priority support',
    ],
  },
  team: {
    name: 'Team',
    price: 149,
    features: [
      'Unlimited builds',
      'Unlimited agents',
      '5 team seats',
      'Shared workspaces',
      'Admin dashboard',
      'Custom domains',
      'Dedicated support',
    ],
  },
};

// ---------------------------------------------------------------------------
// API helpers
// ---------------------------------------------------------------------------

function getAuthHeader(): Record<string, string> {
  const token =
    typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem('agentbox_token')
      : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function fetchSubscription(): Promise<Subscription> {
  const res = await fetch('/api/billing/subscription', {
    headers: { ...getAuthHeader() },
  });
  if (!res.ok) throw new Error('Failed to load subscription');
  const data = await res.json() as { subscription: Subscription };
  return data.subscription;
}

async function startCheckout(plan: 'pro' | 'team'): Promise<string> {
  const res = await fetch('/api/billing/checkout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
    body: JSON.stringify({ plan }),
  });
  if (!res.ok) {
    const err = await res.json() as { error?: string };
    throw new Error(err.error ?? 'Checkout failed');
  }
  const data = await res.json() as { url: string };
  return data.url;
}

async function startBillingPortal(): Promise<string> {
  const res = await fetch('/api/billing/portal', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeader() },
  });
  if (!res.ok) {
    const err = await res.json() as { error?: string };
    throw new Error(err.error ?? 'Portal session failed');
  }
  const data = await res.json() as { url: string };
  return data.url;
}

// ---------------------------------------------------------------------------
// PlanCard sub-component
// ---------------------------------------------------------------------------

interface PlanCardProps {
  planId: PlanId;
  def: PlanDef;
  isCurrent: boolean;
  onUpgrade: (plan: 'pro' | 'team') => void;
  upgrading: boolean;
}

function PlanCard({ planId, def, isCurrent, onUpgrade, upgrading }: PlanCardProps) {
  const isUpgradeable = planId !== 'free' && !isCurrent;
  const accentGreen = '#22c55e';

  return (
    <div
      style={{
        border: `1px solid ${isCurrent ? accentGreen : '#2a2a2a'}`,
        borderRadius: 12,
        padding: '24px',
        backgroundColor: isCurrent ? 'rgba(34,197,94,0.06)' : '#111111',
        flex: 1,
        minWidth: 220,
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        position: 'relative',
      }}
    >
      {isCurrent && (
        <span
          style={{
            position: 'absolute',
            top: 12,
            right: 12,
            fontSize: 11,
            fontWeight: 600,
            color: accentGreen,
            backgroundColor: 'rgba(34,197,94,0.15)',
            padding: '2px 8px',
            borderRadius: 999,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
          }}
        >
          Current
        </span>
      )}

      <div>
        <div style={{ fontSize: 18, fontWeight: 700, color: '#ffffff', marginBottom: 4 }}>
          {def.name}
        </div>
        <div style={{ fontSize: 28, fontWeight: 800, color: isCurrent ? accentGreen : '#ffffff' }}>
          {def.price === 0 ? 'Free' : `$${def.price}/mo`}
        </div>
      </div>

      <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {def.features.map((f) => (
          <li key={f} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#a1a1aa' }}>
            <span style={{ color: accentGreen, fontSize: 16 }}>&#10003;</span>
            {f}
          </li>
        ))}
      </ul>

      {isUpgradeable && (
        <button
          onClick={() => onUpgrade(planId as 'pro' | 'team')}
          disabled={upgrading}
          style={{
            marginTop: 'auto',
            padding: '10px 16px',
            backgroundColor: accentGreen,
            color: '#000000',
            border: 'none',
            borderRadius: 8,
            fontWeight: 700,
            fontSize: 14,
            cursor: upgrading ? 'not-allowed' : 'pointer',
            opacity: upgrading ? 0.7 : 1,
            transition: 'opacity 0.15s',
          }}
        >
          {upgrading ? 'Redirecting...' : `Upgrade to ${def.name}`}
        </button>
      )}

      {isCurrent && planId !== 'free' && (
        <div style={{ marginTop: 'auto', fontSize: 12, color: '#71717a' }}>
          Manage your subscription below
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// BillingPanel (main export)
// ---------------------------------------------------------------------------

export function BillingPanel() {
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [upgrading, setUpgrading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);

  // Read success/canceled query params from Stripe redirect
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('success') === 'true') {
      setNotice('Your plan has been upgraded! It may take a moment to reflect.');
    } else if (params.get('canceled') === 'true') {
      setNotice('Checkout was canceled. Your plan has not changed.');
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const sub = await fetchSubscription();
      setSubscription(sub);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load billing info');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUpgrade = async (plan: 'pro' | 'team') => {
    setUpgrading(true);
    try {
      const url = await startCheckout(plan);
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start checkout');
      setUpgrading(false);
    }
  };

  const handleManageBilling = async () => {
    setPortalLoading(true);
    try {
      const url = await startBillingPortal();
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open billing portal');
      setPortalLoading(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <div
      style={{
        backgroundColor: '#0a0a0a',
        color: '#ffffff',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        padding: '32px',
        borderRadius: 16,
        maxWidth: 860,
      }}
    >
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 4, color: '#ffffff' }}>
        Billing &amp; Plan
      </h2>
      <p style={{ fontSize: 14, color: '#71717a', marginBottom: 24 }}>
        Manage your AgentBox subscription
      </p>

      {/* Notice banner (post-checkout redirect) */}
      {notice && (
        <div
          style={{
            backgroundColor: 'rgba(34,197,94,0.1)',
            border: '1px solid rgba(34,197,94,0.3)',
            borderRadius: 8,
            padding: '12px 16px',
            marginBottom: 20,
            fontSize: 14,
            color: '#22c55e',
          }}
        >
          {notice}
        </div>
      )}

      {/* Error banner */}
      {error && (
        <div
          style={{
            backgroundColor: 'rgba(239,68,68,0.1)',
            border: '1px solid rgba(239,68,68,0.3)',
            borderRadius: 8,
            padding: '12px 16px',
            marginBottom: 20,
            fontSize: 14,
            color: '#f87171',
          }}
        >
          {error}
        </div>
      )}

      {/* Loading state */}
      {loading && (
        <div style={{ color: '#71717a', fontSize: 14 }}>Loading your plan...</div>
      )}

      {/* Plan cards */}
      {!loading && subscription && (
        <>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
            {(Object.entries(PLANS) as [PlanId, PlanDef][]).map(([planId, def]) => (
              <PlanCard
                key={planId}
                planId={planId}
                def={def}
                isCurrent={subscription.plan === planId}
                onUpgrade={handleUpgrade}
                upgrading={upgrading}
              />
            ))}
          </div>

          {/* Manage billing (only for paid plans with a Stripe customer) */}
          {subscription.plan !== 'free' && subscription.stripe_customer_id && (
            <div style={{ marginTop: 24, paddingTop: 24, borderTop: '1px solid #1a1a1a' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600, color: '#e4e4e7' }}>
                    Manage subscription
                  </div>
                  {subscription.current_period_end && (
                    <div style={{ fontSize: 13, color: '#71717a', marginTop: 2 }}>
                      {subscription.cancel_at_period_end
                        ? `Cancels on ${new Date(subscription.current_period_end).toLocaleDateString()}`
                        : `Renews on ${new Date(subscription.current_period_end).toLocaleDateString()}`}
                    </div>
                  )}
                </div>
                <button
                  onClick={handleManageBilling}
                  disabled={portalLoading}
                  style={{
                    padding: '8px 16px',
                    backgroundColor: 'transparent',
                    color: '#22c55e',
                    border: '1px solid #22c55e',
                    borderRadius: 8,
                    fontWeight: 600,
                    fontSize: 14,
                    cursor: portalLoading ? 'not-allowed' : 'pointer',
                    opacity: portalLoading ? 0.7 : 1,
                  }}
                >
                  {portalLoading ? 'Opening...' : 'Manage billing'}
                </button>
              </div>
            </div>
          )}

          {/* Status badge for non-active states */}
          {subscription.status !== 'active' && subscription.status !== 'trialing' && (
            <div
              style={{
                marginTop: 16,
                padding: '10px 14px',
                backgroundColor: 'rgba(239,68,68,0.1)',
                border: '1px solid rgba(239,68,68,0.25)',
                borderRadius: 8,
                fontSize: 13,
                color: '#f87171',
              }}
            >
              Your subscription is{' '}
              <strong>
                {subscription.status === 'past_due'
                  ? 'past due'
                  : subscription.status}
              </strong>
              . Please update your payment method to continue using paid features.
            </div>
          )}
        </>
      )}
    </div>
  );
}
