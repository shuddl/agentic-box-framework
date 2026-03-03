---
name: social-media
description: Run cross-channel social distribution loops with channel-native creative variants, scheduling, attribution, and experiment-driven optimization.
---

# SKILL: Social Media

## Purpose
Convert a single narrative into repeatable, channel-specific distribution that drives measurable business outcomes.

## When to Load
Use when tasks mention launch distribution, social growth loops, campaign cadence, channel experimentation, or conversion-linked content scheduling.

## Prerequisites
- Defined conversion goal and attribution event.
- Approved brand voice and compliance constraints.
- Channel access credentials and posting permissions.
- Analytics destination for post-level performance events.

## Architecture Pattern
Create one campaign brief, produce channel variants, schedule with experiment windows, then reallocate by outcome.

```sql
CREATE TABLE IF NOT EXISTS social_posts (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL,
  channel TEXT NOT NULL,
  variant TEXT NOT NULL,
  scheduled_for DATETIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  cta_url TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS social_metrics (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL,
  impressions INTEGER NOT NULL DEFAULT 0,
  engagements INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  conversions INTEGER NOT NULL DEFAULT 0,
  measured_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

```ts
export function buildChannelVariants(coreMessage: string) {
  return {
    linkedin: {
      format: 'hook + insight + CTA',
      body: `${coreMessage}\n\nWhat changed, why it matters, and what to do next.`,
    },
    x: {
      format: 'thread',
      body: `${coreMessage}\n1/ Problem\n2/ Framework\n3/ Playbook\n4/ CTA`,
    },
    reddit: {
      format: 'problem-solution narrative',
      body: `Context, constraints, what we tried, results, open questions.`,
    },
  };
}
```

```ts
export function scorePost(m: { impressions: number; engagements: number; clicks: number; conversions: number }) {
  const engagementRate = m.impressions > 0 ? m.engagements / m.impressions : 0;
  const clickRate = m.impressions > 0 ? m.clicks / m.impressions : 0;
  const conversionRate = m.clicks > 0 ? m.conversions / m.clicks : 0;
  return engagementRate * 0.25 + clickRate * 0.35 + conversionRate * 0.4;
}
```

## Anti-Patterns
- Posting identical copy to every channel.
- Scheduling without a hypothesis or test window.
- Optimizing for vanity metrics only (likes/follows) with no conversion view.
- Ignoring comments/replies that reveal objections.
- Shipping unreviewed content that violates brand or compliance rules.

## Quality Gate
- [ ] Every post is tied to one campaign objective and one explicit CTA.
- [ ] Each channel has native formatting and tone adaptation.
- [ ] Attribution links are unique per channel/variant.
- [ ] Performance review includes engagement, click, and conversion quality.
- [ ] Weekly experiments produce clear winner/loser decisions.
- [ ] Archived learnings are stored for reuse in future campaigns.

## Reference Examples
- Duolingo channel-native tone adaptation.
- Linear launch threads for product-led narrative clarity.
- Vercel release announcements for developer-audience precision.

## Iteration Protocol
1. If reach is low, test hooks and timing before changing CTA.
2. If clicks are low, tighten creative-to-offer alignment.
3. If clicks are high but conversions are low, fix landing page message match.
4. If one channel underperforms 2 cycles in a row, reallocate cadence to top channels.
5. Escalate when platform policy or account restrictions block campaign execution.
