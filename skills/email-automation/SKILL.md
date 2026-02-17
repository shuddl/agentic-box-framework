---
name: email-automation
description: Build and run measurable email lifecycle automation (capture, nurture, retention, win-back) with idempotent event handling, deliverability controls, and conversion tracking.
---

# SKILL: Email Automation

## Purpose
Ship production-grade email automation flows that convert while preserving deliverability, compliance, and data integrity.

## When to Load
Use this skill when the request includes newsletter onboarding, drips, lifecycle campaigns, win-back programs, transactional follow-ups, or sender reputation recovery.

## Prerequisites
- Verified sending domain with SPF, DKIM, DMARC.
- Provider credentials in secrets (`resend` or equivalent).
- Event storage table for delivery/open/click/bounce/complaint.
- Load `testing-automation` for behavior tests and `deployment` before production rollout.

## Architecture Pattern
Use event-driven automation with idempotent webhook ingestion and explicit stop conditions.

```sql
CREATE TABLE IF NOT EXISTS email_sequences (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  trigger_event TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS email_sequence_steps (
  id TEXT PRIMARY KEY,
  sequence_id TEXT NOT NULL,
  step_order INTEGER NOT NULL,
  delay_minutes INTEGER NOT NULL,
  template_key TEXT NOT NULL,
  exit_on_event TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS email_events (
  id TEXT PRIMARY KEY,
  provider_event_id TEXT NOT NULL,
  contact_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(provider_event_id)
);
```

```ts
export async function handleAutomationTrigger(env: Env, contactId: string, triggerEvent: string) {
  const sequence = await env.DB.prepare(
    `SELECT id FROM email_sequences WHERE trigger_event = ? AND is_active = 1 LIMIT 1`
  )
    .bind(triggerEvent)
    .first<{ id: string }>();
  if (!sequence) return { queued: 0 };

  const steps = await env.DB.prepare(
    `SELECT id, delay_minutes, template_key, exit_on_event
     FROM email_sequence_steps
     WHERE sequence_id = ?
     ORDER BY step_order ASC`
  )
    .bind(sequence.id)
    .all<{ id: string; delay_minutes: number; template_key: string; exit_on_event: string | null }>();

  for (const step of steps.results) {
    await env.QUEUE.send({
      type: 'email_step',
      contactId,
      stepId: step.id,
      templateKey: step.template_key,
      runAt: Date.now() + step.delay_minutes * 60_000,
      exitOnEvent: step.exit_on_event,
    });
  }

  return { queued: steps.results.length };
}
```

```ts
export async function ingestProviderWebhook(env: Env, body: ProviderEvent) {
  await env.DB.prepare(
    `INSERT INTO email_events (id, provider_event_id, contact_id, event_type, payload_json)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(`evt_${crypto.randomUUID().slice(0, 12)}`, body.id, body.contactId, body.type, JSON.stringify(body))
    .run();
  return { accepted: true };
}
```

## Anti-Patterns
- Sending campaigns without unsubscribe links or consent source.
- Triggering sequences without a conversion goal and stop condition.
- Treating webhook deliveries as unique without idempotency key checks.
- Shipping with no bounce/complaint alarm thresholds.
- Reusing one generic email body across all audience segments.

## Quality Gate
- [ ] Every sequence has explicit `trigger`, `goal`, and `exit` conditions.
- [ ] Unsubscribe handling is one-click and honored immediately.
- [ ] Webhook ingestion is idempotent (`UNIQUE(provider_event_id)` or equivalent).
- [ ] Bounce and complaint rates are monitored with alert thresholds.
- [ ] Flow tests cover happy path, unsubscribe, bounce, and retry scenarios.
- [ ] Reporting shows send, open, click, conversion, and revenue attribution.

## Reference Examples
- Morning Brew onboarding sequence structure (short, high-value steps).
- Stripe lifecycle emails for product education pacing.
- Linear-style concise transactional messaging tone.

## Iteration Protocol
1. If conversion is weak, inspect subject line CTR before rewriting full body copy.
2. If deliverability drops, pause non-critical sends and audit SPF/DKIM/DMARC plus list hygiene.
3. If opens are strong but conversion is weak, rewrite CTA and landing alignment first.
4. If metrics conflict across tools, treat provider webhook events as source of truth.
5. Escalate when legal/compliance or provider reputation suspension blocks execution.
