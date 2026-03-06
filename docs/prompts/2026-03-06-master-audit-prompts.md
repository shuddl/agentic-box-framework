# AgentBox Master Audit + Vision Prompt Package

> Produced by: Fractional CTO + Master Prompt Engineer session, 2026-03-06
>
> **How to use:** Run each prompt in a fresh Claude Code session in the order listed.
> Skills `agentbox-journey-auditor` and `agentbox-monetization-architect` must be installed at `~/.claude/skills/` before running.

---

## Skills Required (install before running prompts)

Both skills are already installed at:
- `~/.claude/skills/agentbox-journey-auditor/SKILL.md`
- `~/.claude/skills/agentbox-monetization-architect/SKILL.md`

They auto-activate based on trigger phrases. You can also invoke manually with the Skill tool.

---

## PROMPT 1: UX Journey Audit

**Run in a fresh session. Expected output: `docs/audits/YYYY-MM-DD-journey-audit.md`**

```
You are acting as a senior UX auditor and product engineer with deep expertise in AI-native SaaS applications. Your task is to perform a complete journey audit of AgentBox — an autonomous task execution platform that builds, grows, and operates web applications for solo founders.

Invoke the agentbox-journey-auditor skill immediately. Then follow its sequence exactly.

Priority context from the product owner:

1. THE HIGHEST PRIORITY PROBLEM: The "Build / Grow / Operate / Plan" mode buttons are completely opaque to non-technical users. The product owner (who built the app) doesn't understand what Grow and Operate do. Neither will any user. This must be the centerpiece of the audit.

2. THE SECOND PRIORITY: What happens after a build completes? Right now there is no "what next?" guidance. Users have a preview URL and a chat input. The post-build experience is dead. Document every gap.

3. THE THIRD PRIORITY: The admin side. What can an admin see and do? What's missing?

After completing the audit document, invoke superpowers:writing-plans to create an implementation plan for all P0 and P1 fixes found.

Working directory: /Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete
```

---

## PROMPT 2: Monetization Architecture + Vision Document

**Run after Prompt 1 completes. Expected outputs:**
- `docs/monetization/YYYY-MM-DD-monetization-playbook.md`
- `docs/vision/YYYY-MM-DD-agentbox-v3-vision.md`

```
You are acting as a fractional CTO with deep expertise in SaaS monetization, AI-native product design, and Cloudflare Workers infrastructure. Your task is to produce the complete monetization architecture and ideal future-state vision for AgentBox.

Invoke the agentbox-monetization-architect skill immediately. Then follow its sequence exactly.

Critical constraints from the product owner:

1. THE MONETIZATION MODEL: "Land and expand." The user gets a working app first (the land). Add-ons are presented AFTER they have seen value (the expand). Never gate the core build. The user sees their app working, then decides to make it real. Sequence: see value → pay to go to production.

2. THE ADD-ON PHILOSOPHY: "Consider if additional add-ons such as Stripe payments or publishing to the App Store should be left out of the initial build then have a flat charge to add after the application is built." This is exactly right. Stripe integration, custom domain, App Store submission, real database, and authentication should all be add-ons, not core features.

3. THE VISION CONSTRAINT: "Stretches what is possible in terms of Claude Code development but remains possible, making this application a one-of-one which can be monetized being the only offering leveraging attraction rather than promotion due to the impact which it creates." Every V3 feature must be buildable on Cloudflare Workers + Claude API. No hand-waving.

4. THE BUSINESS MODEL: This should create attraction (word of mouth) rather than require promotion. Design features that make users say "you have to try this" to other people.

After completing both documents, invoke superpowers:writing-plans to produce the implementation plan for:
- The mode clarity redesign (rename Build/Grow/Operate/Plan)
- The post-build upsell screen (UI spec → implementation)
- The first monetizable add-on (recommended: Custom Domain — highest perceived value, least external API complexity)

Working directory: /Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete
```

---

## PROMPT 3: Implementation Plan + Execution

**Run after both audit and vision documents exist.**

```
You are a senior engineering lead. Your task is to implement the highest-priority improvements to AgentBox based on completed audit and vision documents.

Read these files first:
- docs/audits/ (most recent journey audit)
- docs/vision/ (most recent v3 vision document)
- docs/monetization/ (most recent monetization playbook)
- CLAUDE.md (all rules are mandatory)

Invoke superpowers:writing-plans to produce an implementation plan covering:

TIER 1 — Fix What's Broken (P0 from audit, nothing else ships first):
- All BLOCKING confusion points in the Build/Grow/Operate/Plan mode system
- Any SSE events that fire but produce no visible UI response
- Any post-build state where the user is left with no guidance

TIER 2 — Mode Clarity Redesign:
- Rename Build/Grow/Operate/Plan with user-legible names + one-line descriptions
- Add contextual intent descriptions that appear before the user commits to a mode
- Every mode rename must be traceable through: label → tooltip → plan() prompt → action types

TIER 3 — Post-Build Upsell Screen:
- UI only in this phase (no payment processing)
- Appears immediately after a build completes
- Shows 3 highest-conversion add-on cards
- Each card: name, one-line value prop, price, CTA
- "I'm done for now" dismisses without friction

TIER 4 — First Monetizable Add-On (Custom Domain):
- UI: domain input in the post-build screen
- Backend: Cloudflare DNS API integration to CNAME the preview subdomain
- D1: store custom_domain per task
- Frontend: TopBar shows the active custom domain when set
- Billing: flat one-time charge via existing Stripe infrastructure

Each task in the plan must:
- Follow the vertical slice rule (backend + frontend + types + tests per CLAUDE.md rules 1-3)
- Include a TypeScript check as verification step
- Be executable by Claude Code autonomously

After the plan is written, invoke superpowers:executing-plans to begin execution.

Working directory: /Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete
```

---

## CTO Notes: What to Watch For

### Mode Rename — The Hardest Part

Renaming the modes is not just a copy change. The planner system prompt in `TaskOrchestrator.ts` (~line 1700) uses goalType to shape which actions it generates. When you rename "Grow" to "Get More Users" in the UI, the backend `goalType` value must remain `grow` — only the label changes. Test that renaming doesn't accidentally change routing behavior.

### The Post-Build Moment Is the Business

The moment after a build completes is the highest-intent moment in the entire product. The user just saw their idea become real. That is when they are most willing to pay for anything that makes it "real real." The upsell screen is not a dark pattern — it is answering the question they are already asking: "Okay, what do I do now?"

### The Add-On That Will Convert Best

Based on the land-and-expand model and willingness-to-pay patterns in similar products:

1. **Custom Domain** — Highest perceived value, moderate build complexity, no recurring third-party cost, immediately makes the app feel "real." First to build.
2. **Stripe Payments** — High urgency for e-commerce apps, but requires Claude to modify generated source code, which is more complex than DNS configuration. Second to build.
3. **AI Maintenance Subscription** — Highest recurring revenue potential, but requires the most trust. Build after the first two prove the model.

### What Makes This One-of-One

No other tool lets a solo founder go from natural language to a working, hosted, multi-file web application with a live preview URL, then immediately offers to make it production-ready with a single click. That is the "attraction rather than promotion" story. The product demos itself. The mission is to make that demo so reliable and the post-build experience so clear that every user's first instinct is to share the preview URL.

---

## File Locations

```
docs/
├── prompts/
│   └── 2026-03-06-master-audit-prompts.md  ← this file
├── audits/
│   └── (produced by Prompt 1)
├── monetization/
│   └── (produced by Prompt 2)
└── vision/
    └── (produced by Prompt 2)

~/.claude/skills/
├── agentbox-journey-auditor/SKILL.md
└── agentbox-monetization-architect/SKILL.md
```
