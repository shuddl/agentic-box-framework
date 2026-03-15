# AgentBox — Ideal Customer Profile (ICP)

Every product decision, UI label, feature scope, and marketing message must serve this person.

---

## Who They Are

**Non-technical small business owners and solo operators** who run real businesses but have zero programming knowledge and no interest in learning it.

### Demographics

- Solo founders, owner-operators, practice managers, independent professionals
- 1–20 employees (often just themselves + a few staff)
- Revenue: $50K–$2M/year
- Age: 28–55
- Tech comfort: uses iPhone, Instagram, Square/Stripe, maybe Canva — but has never written a line of code
- Hires contractors on Upwork/Fiverr when they need "tech stuff" and often gets burned

### Example Businesses

| Business | Owner | Pain |
|----------|-------|------|
| Nail salon | Maria, owner/operator | Manages bookings via text, loses track of client preferences, can't send automated follow-ups |
| Doctor's office | Dr. Patel, small practice | Needs patient portal, scheduling, follow-up reminders, AR/AP tracking — pays $800/mo for bloated EMR software |
| Personal trainer | Jake, independent | Tracks clients in a spreadsheet, sends workout plans via email, invoices manually |
| Property manager | Jennifer, 12 units | Maintenance requests via phone calls, tenant communication scattered across text/email/voicemail |
| Wedding planner | Sarah, solo | Juggles 8+ vendor relationships per event, timeline coordination is manual, client portals are just shared Google Docs |
| Consulting firm | Marcus, 3 employees | Client deliverables, time tracking, invoicing, and follow-ups are all in different tools |
| Dog grooming | Lisa, 2 locations | Can't sync schedules across locations, no automated rebooking reminders, loyalty tracking is a punch card |

### What They All Share

1. **They run their business on their phone** — if it doesn't work on mobile, it doesn't exist
2. **They describe what they need in plain English** — "I need a way for my clients to book appointments and pay online"
3. **They don't know what's possible** — they've never heard of "CRUD apps" or "APIs" — they just know something is broken in their workflow
4. **They're drowning in repetitive tasks** — follow-ups, scheduling, invoicing, reminders, data entry
5. **They've been burned by expensive custom development** — $5,000 quoted for a simple booking page
6. **They want it to just work** — no configuration, no setup wizards, no "integrations" page

---

## What They Need (In Their Words)

> "I need something that books appointments for me and reminds clients to show up."

> "Can you build me a portal where my tenants can submit maintenance requests with photos?"

> "I want my clients to be able to see their upcoming sessions, pay their balance, and message me — all in one place."

> "I need something that follows up with leads who filled out my form but never booked."

> "I spend 2 hours every morning copying data from emails into my spreadsheet. Can something just do that?"

They never say: "Build me a SaaS dashboard" or "I need a CRUD app with REST endpoints."

---

## The Ecosystem Vision

AgentBox isn't just an app builder. It's a **business operations ecosystem** where:

1. **Portals** — Custom-built web apps for their clients, patients, tenants, or customers (scheduling, payments, intake forms, status tracking)
2. **Agents** — AI workers that handle ongoing tasks automatically (follow-up emails, appointment reminders, invoice collection, data entry, lead qualification)
3. **Workflows** — Multi-agent chains where agents coordinate to handle complex business processes

### Example: Doctor's Office (Multi-Agent Chain)

Dr. Patel says: *"I need to manage my small practice — appointments, patient communication, and billing."*

AgentBox automatically builds and connects:

| Component | Type | What It Does |
|-----------|------|-------------|
| Patient Portal | Portal (app) | Patients book appointments, fill intake forms, view visit history, pay bills |
| Scheduling Portal | Portal (app) | Staff view/manage daily schedule, handle walk-ins, reschedule |
| Appointment Agent | AI Agent | Sends reminders 48h + 24h before appointments, handles cancellation/rebooking via text |
| Follow-Up Agent | AI Agent | Sends post-visit care instructions, satisfaction surveys, rebooking prompts |
| AR Agent | AI Agent | Tracks outstanding balances, sends payment reminders at 7/14/30 days, flags overdue accounts |
| No-Show Agent | AI Agent | Detects no-shows, sends rebooking link, updates patient record, alerts front desk |

The user doesn't configure any of this. They describe their business, and AgentBox figures out what they need.

### Example: Personal Trainer

Jake says: *"I need to manage my training clients — scheduling, workout plans, and payments."*

| Component | Type | What It Does |
|-----------|------|-------------|
| Client Portal | Portal | Clients view schedule, access workout plans, track progress, pay monthly |
| Booking System | Portal | Clients book/reschedule sessions, see trainer availability |
| Session Reminder Agent | AI Agent | Sends day-before reminders, asks about goals for the session |
| Progress Agent | AI Agent | Weekly check-in messages, tracks measurement trends, adjusts plan suggestions |
| Billing Agent | AI Agent | Auto-invoices monthly, sends payment reminders, handles failed payments |

---

## Three Lifecycle Phases

Every business that uses AgentBox moves through three phases. All three are included automatically — the user never has to "unlock" or "upgrade" to access them.

### Build
*"Make me the thing."*
- User describes what they need in plain English
- AgentBox generates a complete, deployed web application
- Includes all necessary portals, forms, dashboards, and pages
- Deployed to a live URL immediately — no setup required

### Grow
*"Get me customers."*
- Landing page variants for A/B testing
- SEO-optimized pages
- Social media copy and ad creative
- Email campaign templates
- Lead capture and nurture automation

### Operate
*"Keep it running while I sleep."*
- AI agents handle follow-ups, reminders, scheduling, and billing
- Runbooks for common business processes
- Health monitoring and alerts
- Automated reporting (daily/weekly/monthly)
- Escalation rules (when should the AI hand off to the human?)

---

## Pricing (User-Facing)

Pricing must feel like a no-brainer for someone spending $200/mo on random SaaS tools or $2,000 on a Fiverr developer.

| Tier | Price | What They Get |
|------|-------|--------------|
| First Build | Free | One complete app/portal — fully deployed, no catch |
| Per Build | $29 flat | Each additional app, portal, or major feature |
| Hosting | $9/mo | Keeps their apps live + AI agents running |
| Done For You | $99–$199 | White-glove: we build it for them from a phone call or voice memo |

No per-seat pricing. No "enterprise" tier. No feature gating between tiers.

---

## Language Rules

### Never Say → Say Instead

| Never | Instead |
|-------|---------|
| Deploy | Put it online / Make it live |
| API | Connection / Integration |
| Database | Your data / Your records |
| Schema | Structure / Layout |
| Frontend | What your customers see |
| Backend | What happens behind the scenes |
| Endpoint | Feature / Action |
| CRUD | Create, view, edit, delete |
| Component | Section / Block |
| Repository | Your project |
| Migration | Update |
| Authentication | Sign-in / Login |
| Webhook | Automatic notification |
| Render | Show / Display |
| Configure | Set up / Customize |
| Dashboard (as a product term) | Your command center / Your hub |
| Sprint / Epic / Ticket | Task / Project / Request |
| Technical debt | (never mention) |
| Scalable | Grows with your business |
| Microservice | (never mention) |
| Orchestrator | (never mention — it's internal) |

### Tone

- Speak like a knowledgeable friend who happens to know technology, not a developer
- Use "you" and "your business" — never "users" or "the system"
- Frame everything as a business outcome, not a technical capability
- "Your clients can book online" not "RESTful booking endpoint with calendar integration"

---

## Design Principles for This ICP

1. **Zero configuration** — If the AI can decide, the AI decides. Don't ask the user to pick a database, choose a framework, or configure settings.
2. **Plain English in, working product out** — The input is a sentence. The output is a live URL.
3. **Mobile-first** — These people run their business from their phone. Every screen must work on a 375px viewport.
4. **Show, don't explain** — Instead of describing what AgentBox can do, show it doing it. Live demos, real examples, animated walkthroughs.
5. **Automatic intelligence** — AI agents are included automatically based on what the business needs. The user doesn't "add agents" — they just describe their workflow and agents appear.
6. **No dead ends** — Every screen has a clear next action. The user should never wonder "what do I do now?"
7. **Business language only** — See language rules above. No technical jargon anywhere the user can see.

---

## Success Metrics (How We Know We're Serving This ICP)

1. **Time to first live app**: < 3 minutes from signup
2. **Completion rate**: > 70% of users who start a build get a deployed app
3. **Zero support tickets about "how to use"** — the product should be self-evident
4. **Repeat builds**: Average user creates 2+ apps within 30 days
5. **Agent activation**: > 50% of users have at least one active AI agent within 7 days
6. **Referral rate**: Users recommend to other business owners (NPS > 50)
