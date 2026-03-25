/**
 * agent-billing.ts — M9.3 Per-Agent Billing
 *
 * Manages Stripe SubscriptionItems for per-agent billing add-ons.
 * Each activated agent adds one SubscriptionItem to the user's existing
 * Stripe Subscription. Deactivating removes it.
 *
 * Assumptions:
 *   - User must already have an active Pro subscription (stripe_subscription_id is set).
 *   - Agent plan price IDs are set via env: STRIPE_PRICE_AGENT_LITE, _STANDARD, _POWER.
 *     If not set, activation returns a stub row without a Stripe item (dev mode).
 *   - D1 typed as `any` to avoid hard dependency on @cloudflare/workers-types.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D1 = any;

export type AgentPlanType = 'agent_lite' | 'agent_standard' | 'agent_power';

export const AGENT_PLANS: Record<AgentPlanType, { label: string; priceCents: number; runsPerDay: number; llmAllowed: boolean; description: string }> = {
  agent_lite: {
    label: 'Lite',
    priceCents: 300,
    runsPerDay: 24,
    llmAllowed: false,
    description: 'Runs up to 24×/day. No AI reasoning steps.',
  },
  agent_standard: {
    label: 'Standard',
    priceCents: 500,
    runsPerDay: 48,
    llmAllowed: true,
    description: 'Runs up to 48×/day. AI steps allowed.',
  },
  agent_power: {
    label: 'Power',
    priceCents: 900,
    runsPerDay: 200,
    llmAllowed: true,
    description: 'Runs up to 200×/day. All step types. Priority queue.',
  },
};

export interface AgentSubscriptionRow {
  id: string;
  user_id: string;
  task_id: string;
  job_id: string;
  stripe_item_id: string | null;
  plan_type: AgentPlanType;
  status: 'active' | 'canceled' | 'pending';
  created_at: string;
  updated_at: string;
}

interface EnableParams {
  userId: string;
  taskId: string;
  jobId: string;
  planType: AgentPlanType;
  stripeSubscriptionId: string | null; // null = dev/free mode, skip Stripe
  stripePriceId?: string; // resolved from env by caller
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type StripeClient = any;

export async function enableAgentBilling(
  db: D1,
  stripe: StripeClient | null,
  params: EnableParams
): Promise<AgentSubscriptionRow> {
  const id = `asub_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const now = new Date().toISOString();
  let stripeItemId: string | null = null;
  let status: 'active' | 'pending' = 'active';

  // Determine if Stripe billing can be set up
  const hasStripeConfig = !!(stripe && params.stripeSubscriptionId && params.stripePriceId);

  if (hasStripeConfig) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
      const item = await stripe!.subscriptionItems.create({
        subscription: params.stripeSubscriptionId,
        price: params.stripePriceId,
        quantity: 1,
      });
      stripeItemId = (item as { id: string }).id;
      console.log('agent_billing_item_created', {
        userId: params.userId,
        jobId: params.jobId,
        planType: params.planType,
        stripeItemId,
      });
    } catch (err) {
      // Stripe call failed — set status to pending so it can be retried
      console.error('agent_billing_stripe_error', {
        userId: params.userId,
        jobId: params.jobId,
        planType: params.planType,
        error: err instanceof Error ? err.message : String(err),
      });
      status = 'pending';
    }
  } else {
    // No Stripe config — agent runs in dev/free mode without billing
    // Set status to 'pending' so the system knows billing isn't active
    console.warn('agent_billing_no_stripe', {
      userId: params.userId,
      jobId: params.jobId,
      planType: params.planType,
      reason: !stripe ? 'no_stripe_client' : !params.stripeSubscriptionId ? 'no_subscription_id' : 'no_price_id',
    });
    status = 'pending';
  }

  await db
    .prepare(
      `INSERT OR REPLACE INTO agent_subscriptions
        (id, user_id, task_id, job_id, stripe_item_id, plan_type, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(id, params.userId, params.taskId, params.jobId, stripeItemId, params.planType, status, now, now)
    .run();

  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const row = await db
    .prepare('SELECT * FROM agent_subscriptions WHERE user_id = ? AND task_id = ? AND job_id = ?')
    .bind(params.userId, params.taskId, params.jobId)
    .first() as AgentSubscriptionRow;

  return row;
}

export async function disableAgentBilling(
  db: D1,
  stripe: StripeClient | null,
  params: { userId: string; taskId: string; jobId: string }
): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const row: AgentSubscriptionRow | null = await db
    .prepare('SELECT * FROM agent_subscriptions WHERE user_id = ? AND task_id = ? AND job_id = ?')
    .bind(params.userId, params.taskId, params.jobId)
    .first() as AgentSubscriptionRow | null;

  if (!row) return;

  if (stripe && row.stripe_item_id) {
    await stripe.subscriptionItems.del(row.stripe_item_id, { proration_behavior: 'create_prorations' });
    console.log('agent_billing_item_removed', { userId: params.userId, jobId: params.jobId, stripeItemId: row.stripe_item_id });
  }

  await db
    .prepare(`UPDATE agent_subscriptions SET status = 'canceled', updated_at = ? WHERE user_id = ? AND task_id = ? AND job_id = ?`)
    .bind(new Date().toISOString(), params.userId, params.taskId, params.jobId)
    .run();
}

export async function getAgentSubscription(
  db: D1,
  userId: string,
  taskId: string,
  jobId: string
): Promise<AgentSubscriptionRow | null> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  return db
    .prepare('SELECT * FROM agent_subscriptions WHERE user_id = ? AND task_id = ? AND job_id = ? AND status = ?')
    .bind(userId, taskId, jobId, 'active')
    .first() as Promise<AgentSubscriptionRow | null>;
}

export async function listUserAgentSubscriptions(
  db: D1,
  userId: string
): Promise<AgentSubscriptionRow[]> {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
  const { results } = await db
    .prepare('SELECT * FROM agent_subscriptions WHERE user_id = ? AND status = ? ORDER BY created_at DESC')
    .bind(userId, 'active')
    .all() as { results: AgentSubscriptionRow[] };
  return results;
}
