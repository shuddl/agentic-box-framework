/**
 * Payments feature — shared types.
 *
 * Single source of truth for billing/subscription shapes used by both
 * backend (subscription-service.ts) and frontend (BillingPanel.tsx).
 */

export type PlanId = 'free' | 'pro' | 'team';
export type SubscriptionStatus = 'active' | 'canceled' | 'past_due' | 'trialing';

export interface Subscription {
  id: string;
  user_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  plan: PlanId;
  status: SubscriptionStatus;
  current_period_end: string | null;
  cancel_at_period_end: number;
}

export interface PlanDef {
  name: string;
  price: number;
  features: string[];
}

export type AgentPlanType = 'agent_lite' | 'agent_standard' | 'agent_power';

export interface AgentPlanDef {
  label: string;
  priceCents: number;
  runsPerDay: number;
  llmAllowed: boolean;
  description: string;
}

export const PLANS: Record<PlanId, PlanDef> = {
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
