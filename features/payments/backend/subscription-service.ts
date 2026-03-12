/**
 * Billing service — per-build pricing model.
 *
 * Provides:
 *   - getOrCreateSubscription: ensures every user has a billing row (used by agent billing)
 *   - createBillingPortalSession: Stripe portal for managing payment methods
 *   - getBillingAccess: single source of truth for billing/feature access
 *
 * Assumptions:
 *   - Per-build pricing: no subscription tiers. Access = any successful build payment or bypass.
 *   - D1 is typed as `any` to avoid @cloudflare/workers-types at module-resolution time.
 *   - Stripe API version matches stripe-service.ts.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D1 = any;

import Stripe from 'stripe';

// ---------------------------------------------------------------------------
// Plan identifiers (kept for type compatibility with billing access checks)
// ---------------------------------------------------------------------------

export type PlanId = 'free' | 'pro' | 'team';

// ---------------------------------------------------------------------------
// Row type (mirrors 028_subscriptions.sql)
// ---------------------------------------------------------------------------

export interface SubscriptionRow {
  id: string;
  user_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan: PlanId;
  status: 'active' | 'canceled' | 'past_due' | 'trialing';
  current_period_end: string | null;
  cancel_at_period_end: number; // 0 | 1
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Env shape (subset consumed here)
// ---------------------------------------------------------------------------

interface SubscriptionEnv {
  STRIPE_SECRET_KEY?: string;
}

// ---------------------------------------------------------------------------
// getOrCreateSubscription
// ---------------------------------------------------------------------------

/**
 * Returns the existing subscription row for a user, or inserts a default free
 * row if none exists. This ensures every authenticated user always has a row.
 */
export async function getOrCreateSubscription(
  db: D1,
  userId: string
): Promise<SubscriptionRow> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const existing: SubscriptionRow | null = await db
    .prepare('SELECT * FROM subscriptions WHERE user_id = ?')
    .bind(userId)
    .first() as SubscriptionRow | null;

  if (existing) return existing;

  // Insert free-tier row
  const id = `sub_free_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO subscriptions
        (id, user_id, stripe_customer_id, stripe_subscription_id, plan, status,
         current_period_end, cancel_at_period_end, created_at, updated_at)
       VALUES (?, ?, NULL, NULL, 'free', 'active', NULL, 0, ?, ?)`
    )
    .bind(id, userId, now, now)
    .run();

  console.log('subscription_created_free', { userId, id });

  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const inserted: SubscriptionRow = (await db
    .prepare('SELECT * FROM subscriptions WHERE user_id = ?')
    .bind(userId)
    .first() as SubscriptionRow)!;
  return inserted;
}

// ---------------------------------------------------------------------------
// createBillingPortalSession
// ---------------------------------------------------------------------------

/**
 * Creates a Stripe Customer Portal session for managing payment methods and invoices.
 * The user must already have a Stripe customer_id (created during build payment).
 */
export async function createBillingPortalSession(
  env: SubscriptionEnv,
  db: D1,
  userId: string
): Promise<{ url: string }> {
  if (!env.STRIPE_SECRET_KEY) {
    throw new Error('STRIPE_SECRET_KEY is not configured');
  }

  const sub = await getOrCreateSubscription(db, userId);
  if (!sub.stripe_customer_id) {
    throw new Error('No billing account found. Complete a paid build first.');
  }

  const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: '2025-02-24.acacia',
    httpClient: Stripe.createFetchHttpClient(),
  });

  const session = await stripe.billingPortal.sessions.create({
    customer: sub.stripe_customer_id,
    return_url: 'https://box.j--a.net/billing',
  });

  console.log('billing_portal_session_created', { userId });
  return { url: session.url };
}


// ---------------------------------------------------------------------------
// getBillingAccess — single source of truth for billing/feature access
// ---------------------------------------------------------------------------

export type AccessReason =
  | 'build_payment'
  | 'internal_dev_bypass'
  | 'admin_override'
  | 'no_payments';

export interface BillingAccess {
  /** User can use paid features (either paid or bypassed). */
  hasPaidAccess: boolean;
  /** User has internal bypass active (not a real subscription). */
  hasInternalBypass: boolean;
  /** Current billing status summary. */
  billingStatus: PlanId;
  /** Human-readable reason for the access decision. */
  accessReason: AccessReason;
  /** Effective plan — may be elevated by bypass. */
  effectivePlan: PlanId;
}

interface BillingAccessEnv {
  ADMIN_USER_IDS?: string;
  ENABLE_INTERNAL_BILLING_BYPASS?: string;
  INTERNAL_BYPASS_USER_IDS?: string;
  ENVIRONMENT?: string;
}

/**
 * Determines billing access for a user. Per-build pricing model:
 * access is granted if the user has completed any build payment or has internal bypass.
 *
 * Bypass rules:
 * - ENABLE_INTERNAL_BILLING_BYPASS must be 'true'
 * - User must be in INTERNAL_BYPASS_USER_IDS (comma-separated) OR in ADMIN_USER_IDS
 * - In production, BOTH the flag AND the user list must match
 * - Anonymous users never get bypass
 */
export async function getBillingAccess(
  db: D1,
  userId: string,
  env: BillingAccessEnv
): Promise<BillingAccess> {
  // Check internal bypass first
  const bypassEnabled = env.ENABLE_INTERNAL_BILLING_BYPASS === 'true';
  const bypassUserIds = (env.INTERNAL_BYPASS_USER_IDS ?? '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);
  const adminUserIds = (env.ADMIN_USER_IDS ?? '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);

  const isAdminUser = adminUserIds.includes(userId);
  const isBypassListed = bypassUserIds.includes(userId) || isAdminUser;
  const hasInternalBypass = bypassEnabled && isBypassListed && !!userId;

  if (hasInternalBypass) {
    console.log('billing_access_internal_bypass', {
      userId,
      reason: isAdminUser ? 'admin_override' : 'internal_dev_bypass',
      environment: env.ENVIRONMENT ?? 'unknown',
    });
    return {
      hasPaidAccess: true,
      hasInternalBypass: true,
      billingStatus: 'free',
      accessReason: isAdminUser ? 'admin_override' : 'internal_dev_bypass',
      effectivePlan: 'pro',
    };
  }

  // Check if user has any successful build payment
  try {
    const payment = await db.prepare(
      'SELECT id FROM build_payments WHERE user_id = ? AND status = ? LIMIT 1'
    ).bind(userId, 'succeeded').first();

    if (payment) {
      return {
        hasPaidAccess: true,
        hasInternalBypass: false,
        billingStatus: 'pro',
        accessReason: 'build_payment',
        effectivePlan: 'pro',
      };
    }

    return {
      hasPaidAccess: false,
      hasInternalBypass: false,
      billingStatus: 'free',
      accessReason: 'no_payments',
      effectivePlan: 'free',
    };
  } catch {
    // DB error (e.g. build_payments table missing) — default to free
    return {
      hasPaidAccess: false,
      hasInternalBypass: false,
      billingStatus: 'free',
      accessReason: 'no_payments',
      effectivePlan: 'free',
    };
  }
}

