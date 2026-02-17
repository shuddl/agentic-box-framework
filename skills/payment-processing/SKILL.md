---
name: payment-processing
description: Implement secure, auditable payment flows for subscriptions, milestone billing, and outcome-based payouts with idempotent webhooks and reconciliation.
---

# SKILL: Payment Processing

## Purpose
Ship reliable billing that preserves financial correctness under retries, partial failures, disputes, and state transitions.

## When to Load
Use when tasks involve checkout, subscriptions, usage billing, escrow/milestones, payout flows, or finance reconciliation.

## Prerequisites
- Payment provider account and webhook signing secret.
- Server-authoritative billing tables in D1.
- Access control for billing admin actions.
- Load `testing-automation` for webhook and state-machine regression coverage.

## Architecture Pattern
Treat provider webhooks as authoritative state transitions with idempotent ingestion.

```sql
CREATE TABLE IF NOT EXISTS billing_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  provider_customer_id TEXT NOT NULL,
  status TEXT NOT NULL,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS billing_events (
  id TEXT PRIMARY KEY,
  provider_event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  processed_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider_event_id)
);
```

```ts
export async function handleBillingWebhook(request: Request, env: Env) {
  const signature = request.headers.get('stripe-signature') || '';
  const rawBody = await request.text();
  const event = verifyStripeSignature(rawBody, signature, env.STRIPE_WEBHOOK_SECRET);

  await env.DB.prepare(
    `INSERT INTO billing_events (id, provider_event_id, event_type, payload_json)
     VALUES (?, ?, ?, ?)`
  )
    .bind(`be_${crypto.randomUUID().slice(0, 12)}`, event.id, event.type, rawBody)
    .run();

  await applyBillingTransition(env, event);
  await env.DB.prepare('UPDATE billing_events SET processed_at = ? WHERE provider_event_id = ?')
    .bind(new Date().toISOString(), event.id)
    .run();

  return new Response(JSON.stringify({ received: true }), { status: 200 });
}
```

```ts
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  trialing: ['active', 'canceled'],
  active: ['past_due', 'canceled'],
  past_due: ['active', 'canceled'],
  canceled: [],
};
```

## Anti-Patterns
- Trusting client-reported payment success without webhook confirmation.
- Processing webhook retries without idempotency checks.
- Allowing illegal billing state transitions.
- Deploying checkout without reconciliation reporting.
- Ignoring refund/dispute workflows in entitlement logic.

## Quality Gate
- [ ] All webhook handlers are signature-verified and idempotent.
- [ ] Billing state transitions are validated against explicit transition map.
- [ ] Entitlements are granted/revoked from server-side billing state only.
- [ ] Reconciliation report matches provider totals within accepted tolerance.
- [ ] Refund, dispute, and cancellation flows are covered by automated tests.
- [ ] Audit events are retained for compliance and incident review.

## Reference Examples
- Stripe Billing webhook reliability patterns.
- RevenueCat entitlement synchronization model.
- AWS Well-Architected financial transaction resilience guidance.

## Iteration Protocol
1. If entitlement mismatches occur, reconcile by replaying webhook timeline from source.
2. If duplicate charges appear, inspect idempotency and retry handling first.
3. If revenue metrics drift, compare internal ledger with provider exports.
4. If checkout conversion drops, inspect payment method failures by region/device.
5. Escalate when legal/compliance or payout risk thresholds are exceeded.
