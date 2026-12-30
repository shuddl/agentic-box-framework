# AgentBox Factory v2

**Date:** 2026-12-30
**Status:** Concept. This is the product to build.
**Supersedes as ambition:** the single-app builder in `docs/PRD.md` and the V3 vision. Those documents describe one tool built in a conversation. This document describes a factory that releases two finished products every day, shows the standing of every product, and keeps each live site running with almost no human maintenance.

The source operating pattern is the DRAMATIC internal operating platform: a small human team, agents that own repeatable execution, explicit escalation, an approval queue, an immutable audit log, and a cockpit that shows what is happening right now. AgentBox Factory applies that pattern to product release. The output is a live website, a demand page, a way to get paid, and a standing record.

---

## 1. The product

AgentBox Factory finds a demand gap, builds the site that captures it, puts the site on a real URL, starts the demand motion, watches the site, and decides whether to scale it, remix it, or kill it.

A product is finished only when all of these are true:

- The site loads on a public URL and the primary action works.
- The offer is specific: who pays, what they get, what it costs.
- A demand page exists and can collect a signal: visit, signup, reply, or payment.
- Tracking records visits, the primary action, and revenue.
- A standing record shows stage, health, money, owner, and the next action.
- A rollback point exists.
- The quality gate has passed. A failed gate blocks release.

Two products release every calendar day. A release is a product that passed the gate and is live. A draft, a preview, or a half-built app does not count.

The factory also produces a second output on every run: a training record. The brief, the evidence, the build, the gate scores, the launch result, and the kill or scale decision are stored so the next run starts from what already worked.

---

## 2. Who uses it

The operator opens one screen in the morning. That screen is the Standing Wall.

The operator does four things:

1. Reads the overnight standing: what released, what failed a gate, what made money, what needs a human.
2. Approves or rejects the taste gates. Taste, legal commitment, spend above the limit, and a public claim stay human.
3. Starts, kills, or remixes a product when the standing recommends it.
4. Leaves. The factory continues.

The customer of a released product is whoever the offer names. They never see AgentBox. They see a finished site that loads, explains the offer, and lets them act.

---

## 3. The Standing Wall

The Standing Wall is the home screen. It replaces the empty project list as the first thing the operator sees.

Every product is a row. Every row shows:

| Field | What it means |
| --- | --- |
| Name | The product and the demand gap it serves |
| Slot | Morning release or afternoon release, and the date |
| Stage | Scout, Prove, Build, Gate, Release, Demand, Operate, Scale, Kill |
| Standing | One sentence: what is true right now |
| Health | Up, degraded, or down, with the last check time |
| Money | Revenue today, revenue to date, cost to date |
| Demand | Visits, primary actions, signups, replies |
| Gate | Pass, fail, or waiting on a human |
| Next action | The single next thing the system or the human will do |
| Owner | Factory, or the human who must decide |

The wall has four bands, always in this order:

1. **Needs a human.** Approvals, failed gates, spend, legal, taste.
2. **Releasing today.** The two slots, with a clock and the current stage.
3. **Live products.** Health, money, demand, and the operate action in flight.
4. **Killed and remixed.** What died, why, and what was reused.

Nothing on the wall is decorative. If a number cannot be measured yet, the row says the measurement is missing and names the check that will fill it.

A product cockpit opens from a row. Left side: the standing, the gate, the money, the audit trail. Right side: the live site. The operator can open the public URL, roll back, or send one instruction. The conversation stays. The standing is what the operator trusts.

---

## 4. The daily machine

The day has two release slots. Slot A releases by 12:00. Slot B releases by 18:00. Times are Pacific.

Each slot runs the same nine stages. A stage cannot start until the previous stage has written its record.

### Stage 1 — Scout

The scout reads the current portfolio, killed products, and open demand gaps. It proposes one gap for the slot.

The proposal names:

- The buyer
- The painful job
- The evidence the gap is real: search demand, competitor price, a public complaint, a broken incumbent, or a short-lived event
- Why the gap can be served by a website
- The offer and the price
- The kill condition, including a date if the demand is temporary

A gap with no evidence does not enter a slot.

### Stage 2 — Prove

Before a full build, the factory publishes a demand page for the gap. The page states the offer, the price, and one action.

Prove succeeds when the page is live, tracked, and has a defined signal threshold for the first 72 hours. Prove fails when the page cannot be published or the offer cannot be stated in one sentence. A failed prove returns the slot to Scout. The slot does not consume the day's release on a failed prove. The factory picks the next gap and continues.

### Stage 3 — Build

The factory builds the product site from the proven offer.

The build produces:

- The public site
- The primary action: buy, book, request, or subscribe
- Persistence for that action
- The demand page, updated to point at the live product
- A version checkpoint

The operator sees the site assemble in the cockpit. The standing row moves from Build to Gate only when the checkpoint is stored.

### Stage 4 — Gate

The gate is rigid. Every check writes a pass or a fail. A single fail blocks release.

| Check | Pass condition |
| --- | --- |
| Load | The public URL returns the site |
| Primary action | A test run completes the action and the record is stored |
| Mobile | The primary action is usable at a phone width |
| Copy | The offer, price, and action are visible without scrolling past the first screen on desktop |
| Visual | Layout, type, contrast, and spacing pass the factory visual bar |
| Links | No broken internal link on the released pages |
| Tracking | A visit and a primary action both appear in the standing record |
| Money path | If the offer charges, a test payment path is present and labeled as test until live keys are approved |
| Rollback | The previous checkpoint restores the prior live version |
| Claims | No claim on the site lacks a source in the product record |

Visual bar means the site looks like a finished product: one clear headline, one action, consistent type, no placeholder copy, no broken image, no default browser styling, no lorem, no "coming soon" on a released page.

A failed gate creates a repair job. The repair has one attempt in the slot. A second fail moves the product to Needs a human, with the failed checks listed. The slot then starts the next gap if time remains. The day still owes two releases. A missed slot stays visible on the wall as missed, with the reason.

### Stage 5 — Release

Release publishes the gated version to the public URL, writes the release record, and starts demand.

The release record contains the URL, the version, the gate scores, the offer, the price, and the kill condition.

### Stage 6 — Demand

Within the same day, the factory produces the demand kit for the released product:

- The demand page
- A one-page offer
- Three short posts in the product's own voice
- A search title and description
- The tracking links

External posting that spends money or speaks as the company waits in the approval queue until the autonomy ramp allows it. The kit itself is generated on release day either way.

### Stage 7 — Operate

Every live product is checked on a schedule.

The operate loop:

- Loads the public URL
- Runs the primary action in test mode where the product supports it
- Reads errors, traffic, and revenue
- Repairs a failed health check when the repair is inside the product's own files
- Rolls back when the repair fails
- Escalates when rollback fails, money is wrong, or the site is down past the response window

The operator does not babysit a healthy site. The standing row stays quiet until something changes.

### Stage 8 — Judge

At 72 hours, and again at 14 days, the factory judges the product against the kill condition written in Scout.

Outcomes:

- **Scale.** Demand and money cleared the threshold. The factory schedules improvements and more demand.
- **Remix.** The gap is real and the offer is wrong. The factory keeps the evidence and rebuilds the offer.
- **Kill.** The signal missed the threshold. The site stays up only if it still serves existing users. Otherwise it is unpublished. The record stays.

A temporary demand window, including a gap that only exists for two weeks, carries its end date from Scout. On that date the factory judges it. It does not linger because nobody looked.

### Stage 9 — Learn

Every outcome writes a training record: gap, evidence, offer, gate scores, demand, money, decision, and the reason. The next Scout reads those records before proposing a gap. A killed offer is not proposed again unless the evidence changed.

---

## 5. Features

### Factory

- Two release slots per day, with a visible clock and a missed-slot reason
- Scout proposals with evidence, offer, price, and kill condition
- Demand-page prove before the full build
- Checkpointed builds with live preview
- A hard quality gate with named checks
- Automatic repair, rollback, and escalation
- Kill, remix, and scale decisions on a schedule
- Training records that change the next scout

### Standing

- One wall for every product
- A cockpit per product: standing, gate, money, audit, live site
- A human queue with the decision, the recommendation, and the deadline
- An audit trail for every stage change, publish, rollback, spend, and kill
- A morning brief: releases, misses, money, failures, and decisions waiting

### Sites

- Public URL on release
- Primary action that stores a record
- Demand page tied to the product
- Offer, price, and action on the first screen
- Mobile layout for the primary action
- Version history and one-step rollback
- Custom domain when the operator approves it

### Money

- Price on the offer before build
- Payment path on products whose offer charges
- Revenue and cost on the standing row
- Spend limits that escalate before money moves
- A portfolio total: revenue, cost, and products that paid for themselves

### Demand

- Demand kit on release day
- Tracked links
- Signal threshold and judgment dates
- Remix from a failed offer without losing the evidence

### Maintenance

- Scheduled health checks
- Automatic repair inside the product
- Rollback when repair fails
- Human escalation only for down sites, money errors, legal claims, taste, and spend
- No weekly chore list for a healthy product

---

## 6. How little maintenance a live product needs

A healthy product needs no daily human work.

The factory checks it, records the result, and repairs what it can. The operator sees the product only when:

- The site is down and rollback did not restore it
- A payment or revenue number does not match the stored records
- A public claim needs a human source
- Spend would cross the limit
- A judgment date arrived and the decision is scale, remix, or kill
- Taste approval is required before a public demand post

The morning brief is the maintenance surface. If the brief says the portfolio is healthy, the operator can close it.

---

## 7. How the factory surfaces things

The factory surfaces a fact when the fact changes a decision.

- A gate fail surfaces on the wall immediately, with the failed check and the repair attempt.
- A missed slot surfaces with the stage that ran out of time.
- A down site surfaces as degraded or down, with the last successful check.
- Money surfaces as revenue, cost, and whether the product has paid for itself.
- Demand surfaces as the signal against the threshold, not as a raw analytics dump.
- A human decision surfaces with the recommendation, the evidence, and the deadline.
- A kill surfaces with the reason and the pieces that can be reused.

The audit trail is the proof. Every surfaced fact links to the record that produced it.

---

## 8. The interface

The interface is a factory floor.

**Standing Wall.** Dark, dense, readable. Two release clocks at the top. The human queue under them. Live products as rows, not cards fighting for attention. Money and health use one accent. Everything else stays quiet.

**Cockpit.** Standing and audit on the left. The live site on the right, large enough to judge. Gate results sit above the preview. Rollback and the public URL are always visible.

**Slot view.** The nine stages as a single track. The current stage is lit. A blocked stage shows the reason in the same place every time.

**Morning brief.** One page. What released. What missed. What made money. What needs a decision. Nothing else.

Motion is used only to show a stage change, a gate result, or a live preview update. The site the factory ships follows the same visual bar: finished, specific, and calm.

---

## 9. Rigid rules

1. A product that has not passed the gate does not release.
2. A slot with no evidence does not build.
3. A stage writes its record before the next stage starts.
4. A failed check names the check, the evidence, and the next action.
5. A healthy product does not ask for attention.
6. A human decides taste, legal commitment, public company speech, and spend over the limit.
7. Every publish, rollback, kill, and payment path is in the audit trail.
8. A kill condition is written before the build.
9. A missed release stays visible until the reason is recorded.
10. The training record is part of the release. A release without a record is incomplete.
11. Frontend and backend ship together. A standing field that the wall shows is stored by the factory, and a factory record that matters is visible on the wall.
12. The day's target is two gated releases. The wall shows the count.

---

## 10. Money

The factory makes money in three layers. These are the model, not current results.

1. **Released products sell their own offer.** A product that charges keeps its revenue on its standing row.
2. **The factory is the operating system.** An operator pays for the factory that releases, hosts, watches, and judges products.
3. **Scale products earn more demand spend only after they clear judgment.** Money follows evidence.

The portfolio view shows which products paid for themselves. A product that misses its kill condition stops consuming demand spend.

No revenue number is claimed here. The standing wall is where real numbers appear, once tracking and payments are wired.

---

## 11. What exists today, and what v2 changes

Today AgentBox can take a described problem, build a web app, show a preview, and iterate in chat. Grow and Operate exist as modes and are easy to miss. The home screen is a project list. There is no daily release clock, no portfolio standing, no hard gate that blocks release, and no scheduled kill.

Production standing as of this concept, 11:06 AM PT on 2026-12-30:

- `main` contains the Clerk removal.
- The production frontend deploy failed because `FileUploader` declares `USER_ID` twice.
- The production backend deploy failed because R2 is not enabled on the Cloudflare account.
- The live worker is still the April 25 deploy, with Clerk still enabled.
- Quality checks on `main` still fail on lint and type errors.

v2 does not pretend that standing is clean. The first factory screen has to show this kind of truth for every product, including AgentBox itself.

---

## 12. V2 concept

**Name:** AgentBox Factory

**Promise:** Two finished products a day, each one live, gated, tracked, and judged, with the standing of every product on one wall.

**System:**

```
Scout → Prove → Build → Gate → Release → Demand → Operate → Judge → Learn
         ↑                                                      |
         └──────────────── training records ────────────────────┘
```

**Human role:** approve taste, spend, legal, and public speech. Read the morning brief. Kill or scale when the recommendation needs a person.

**Machine role:** everything repeatable, including the checks, the repairs, the demand kit, the standing, and the judgment packet.

**Build order:**

1. Standing Wall and product records, including health, stage, and next action.
2. Release slots and the nine-stage track.
3. The quality gate, wired so a fail blocks release.
4. Operate checks, repair, and rollback surfaced on the wall.
5. Demand kit and judgment dates.
6. Training records feeding the next scout.
7. Payment and portfolio money on the same wall.

Each step ships the screen and the record together. A step is done when the wall shows the truth and a release can be traced from scout to standing.

---

## 13. Day one after this concept

The next build is the Standing Wall.

It shows:

- Today's two slots
- Every existing project as a product row
- Stage, standing sentence, health, and next action
- A human queue for anything blocked
- The current AgentBox production standing, including the failed deploys

That wall is the product becoming visible. The release clock, the gate, and the two-a-day cadence attach to it.
