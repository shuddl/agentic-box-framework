/**
 * Subscription service — M3 Payments vertical slice.
 *
 * Handles Free / Pro / Team plan management via Stripe Subscriptions.
 *
 * Assumptions:
 *   - Plan price IDs are configured via env vars STRIPE_PRICE_PRO and STRIPE_PRICE_TEAM.
 *     If not set, checkout sessions will throw a clear error at runtime.
 *   - "Free" plan users never touch Stripe; a local row is upserted immediately.
 *   - Stripe Customer is created lazily on first checkout attempt.
 *   - The billing portal return URL is the /billing page on the frontend domain.
 *   - D1 is typed as `any` here to avoid a hard dependency on @cloudflare/workers-types
 *     at module-resolution time; the runtime type is always D1Database.
 *   - Stripe API version matches the existing stripe-service.ts to keep the bundle consistent.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D1 = any;

import Stripe from 'stripe';

// ---------------------------------------------------------------------------
// Plan catalogue
// ---------------------------------------------------------------------------

export const PLANS = {
  free: { name: 'Free', price: 0, features: ['3 builds / month', 'No automation agents', 'Community support'] },
  pro: { name: 'Pro', price: 49, features: ['Unlimited builds', 'Up to 10 automation agents', 'Marketplace selling', 'Custom domain', 'Priority support'] },
  team: { name: 'Team', price: 149, features: ['Unlimited builds', 'Unlimited agents', '5 seats', 'Shared workspaces', 'Dedicated support'] },
} as const;

export type PlanId = keyof typeof PLANS;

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
  STRIPE_PRICE_PRO?: string;
  STRIPE_PRICE_TEAM?: string;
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
// createCheckoutSession
// ---------------------------------------------------------------------------

/**
 * Creates a Stripe Checkout Session for upgrading to Pro or Team.
 * Returns { url } — the frontend redirects the browser to this URL.
 *
 * If the user already has a Stripe customer_id, it is reused so Stripe can
 * recognise returning customers and prefill their payment details.
 */
export async function createCheckoutSession(
  env: SubscriptionEnv,
  db: D1,
  userId: string,
  plan: 'pro' | 'team'
): Promise<{ url: string }> {
  if (!env.STRIPE_SECRET_KEY) {
    throw new Error('STRIPE_SECRET_KEY is not configured');
  }

  const priceId = plan === 'pro' ? env.STRIPE_PRICE_PRO : env.STRIPE_PRICE_TEAM;
  if (!priceId) {
    throw new Error(
      `STRIPE_PRICE_${plan.toUpperCase()} env var is not configured — set it in wrangler.toml`
    );
  }

  const stripe = new Stripe(env.STRIPE_SECRET_KEY, {
    apiVersion: '2025-02-24.acacia',
    httpClient: Stripe.createFetchHttpClient(),
  });

  // Reuse existing Stripe customer to preserve payment methods
  const sub = await getOrCreateSubscription(db, userId);
  let customerId: string | undefined = sub.stripe_customer_id ?? undefined;

  if (!customerId) {
    const customer = await stripe.customers.create({
      metadata: { userId },
    });
    customerId = customer.id;
    // Persist immediately so concurrent requests don't create duplicates
    await db
      .prepare('UPDATE subscriptions SET stripe_customer_id = ?, updated_at = ? WHERE user_id = ?')
      .bind(customerId, new Date().toISOString(), userId)
      .run();
    console.log('stripe_customer_created', { userId, customerId });
  }

  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    payment_method_types: ['card'],
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: 'https://box.j--a.net/billing?success=true',
    cancel_url: 'https://box.j--a.net/billing?canceled=true',
    metadata: { userId, plan },
  });

  console.log('checkout_session_created', { userId, plan, sessionId: session.id });

  if (!session.url) throw new Error('Stripe did not return a checkout URL');
  return { url: session.url };
}

// ---------------------------------------------------------------------------
// createBillingPortalSession
// ---------------------------------------------------------------------------

/**
 * Creates a Stripe Customer Portal session for managing/canceling subscriptions.
 * The user must already have a Stripe customer_id (they must have gone through checkout).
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
    throw new Error('No billing account found. Please upgrade to a paid plan first.');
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
// handleSubscriptionWebhook
// ---------------------------------------------------------------------------

/**
 * Processes Stripe subscription lifecycle events and syncs plan/status to D1.
 *
 * Handled events:
 *   customer.subscription.created  — initial subscription (after checkout)
 *   customer.subscription.updated  — plan change, renewal, cancellation flag
 *   customer.subscription.deleted  — hard cancel; downgrades user to free
 */
export async function handleSubscriptionWebhook(db: D1, event: {
  type: string;
  data: { object: Record<string, unknown> };
}): Promise<void> {
  const obj = event.data.object;

  if (
    event.type === 'customer.subscription.created' ||
    event.type === 'customer.subscription.updated'
  ) {
    const stripeSubId = obj.id as string;
    const customerId = obj.customer as string;
    const status = obj.status as string; // active | trialing | past_due | canceled | ...
    const cancelAtPeriodEnd = obj.cancel_at_period_end ? 1 : 0;
    const currentPeriodEnd = obj.current_period_end
      ? new Date((obj.current_period_end as number) * 1000).toISOString()
      : null;

    // Determine plan from the first line item's price ID
    // Assumption: single price per subscription (one plan at a time).
    const items = (obj.items as { data?: Array<{ price?: { id?: string } }> })?.data ?? [];
    const priceId = items[0]?.price?.id ?? null;

    // We don't have STRIPE_PRICE_* values here (no env in webhook handler).
    // Instead, store the raw status/period and let the metadata carry the plan.
    // On checkout, we embedded plan in session metadata which Stripe copies to the subscription.
    const metadataPlan = (obj.metadata as Record<string, string> | undefined)?.plan ?? null;
    const plan: PlanId = metadataPlan === 'pro' || metadataPlan === 'team' ? metadataPlan : 'free';

    const now = new Date().toISOString();

    // Upsert by stripe_customer_id
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
    const existing: { id: string; user_id: string } | null = await db
      .prepare('SELECT id, user_id FROM subscriptions WHERE stripe_customer_id = ?')
      .bind(customerId)
      .first() as { id: string; user_id: string } | null;

    if (existing) {
      await db
        .prepare(
          `UPDATE subscriptions
           SET stripe_subscription_id = ?,
               plan = ?,
               status = ?,
               current_period_end = ?,
               cancel_at_period_end = ?,
               updated_at = ?
           WHERE stripe_customer_id = ?`
        )
        .bind(
          stripeSubId,
          plan,
          normalizeStatus(status),
          currentPeriodEnd,
          cancelAtPeriodEnd,
          now,
          customerId
        )
        .run();

      console.log('subscription_synced', {
        event: event.type,
        userId: existing.user_id,
        plan,
        status,
        priceId,
      });
    } else {
      // Unknown customer — log and skip (possible race condition on first checkout)
      console.warn('subscription_webhook_unknown_customer', { customerId, event: event.type });
    }
  }

  if (event.type === 'customer.subscription.deleted') {
    const customerId = obj.customer as string;
    const now = new Date().toISOString();

    await db
      .prepare(
        `UPDATE subscriptions
         SET plan = 'free',
             status = 'canceled',
             stripe_subscription_id = NULL,
             current_period_end = NULL,
             cancel_at_period_end = 0,
             updated_at = ?
         WHERE stripe_customer_id = ?`
      )
      .bind(now, customerId)
      .run();

    console.log('subscription_canceled_downgraded_to_free', { customerId });
  }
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

// ---------------------------------------------------------------------------
// requirePlan — throws a typed error if user's plan doesn't meet minimum
// ---------------------------------------------------------------------------

const PLAN_RANK: Record<PlanId, number> = { free: 0, pro: 1, team: 2 };

/**
 * Throws if the user's subscription doesn't meet the minimum plan requirement.
 * Call this at the start of any plan-gated handler.
 *
 * Error strings are documented in frontend/src/components/UpgradeModal.tsx
 * so the UI can show contextual copy for each error.
 */
export function requirePlan(
  minimumPlan: PlanId,
  sub: Pick<SubscriptionRow, 'plan' | 'status'>
): void {
  if (sub.status === 'past_due') {
    throw Object.assign(new Error('SUBSCRIPTION_PAST_DUE'), { code: 'SUBSCRIPTION_PAST_DUE', status: 402 });
  }
  if (sub.status === 'canceled') {
    throw Object.assign(new Error('SUBSCRIPTION_CANCELED'), { code: 'SUBSCRIPTION_CANCELED', status: 402 });
  }
  if (PLAN_RANK[sub.plan] < PLAN_RANK[minimumPlan]) {
    throw Object.assign(
      new Error(`${minimumPlan.toUpperCase()}_REQUIRED`),
      { code: `${minimumPlan.toUpperCase()}_REQUIRED`, status: 403 }
    );
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type SubscriptionStatus = SubscriptionRow['status'];

function normalizeStatus(stripeStatus: string): SubscriptionStatus {
  const map: Record<string, SubscriptionStatus> = {
    active: 'active',
    trialing: 'trialing',
    past_due: 'past_due',
    canceled: 'canceled',
    unpaid: 'past_due',
    incomplete: 'past_due',
    incomplete_expired: 'canceled',
    paused: 'past_due',
  };
  return map[stripeStatus] ?? 'active';
}
