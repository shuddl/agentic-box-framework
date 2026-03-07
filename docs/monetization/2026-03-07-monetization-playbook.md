# AgentBox Monetization Playbook - 2026-03-07

## 1. Revenue Model Summary

The AgentBox monetization model is built on a "land-and-expand" strategy. The core value proposition—turning an idea into a working, previewable web app—is free to encourage adoption and word-of-mouth. Revenue is generated when a user decides to take their app from a "demo" to a "real business tool" by purchasing modular, high-value add-ons.

*   **Core Loop is Free:** Build, preview, and iterate on an app with chat commands. This is the "land" phase, designed to deliver immediate value and create a "wow" moment.
*   **Monetize Production Features:** Revenue comes from one-time or recurring add-ons that users need to go live, such as custom domains, persistent databases, and payment processing. This is the "expand" phase.
*   **Tiered Subscriptions for Usage:** A multi-tier subscription model (Free, Pro, Team) gates the *scale* of usage (number of builds, number of automation agents) and access to advanced features like marketplace selling and team collaboration.

## 2. Full Add-On Catalogue

### ADD-ON: Custom Domain
*   **Trigger moment:** Post-build, when the user wants to replace the generic preview URL with their own branded domain.
*   **User-facing value prop:** "Make your app professional by running it on your own domain (e.g., `yourbrand.com`)."
*   **Pricing model:** One-time $29 fee (or included in Pro/Team plan).
*   **Already built:** `CustomDomainSettings.tsx` component and API endpoints exist.
*   **Needs to be built:** A polished, non-technical UI flow for adding and verifying domains.
*   **Complexity:** S
*   **Expected conversion:** High
*   **Priority:** P0

### ADD-ON: Production Database
*   **Trigger moment:** When the user realizes their data is not persistent (clears browser cache) or wants to access data from multiple devices.
*   **User-facing value prop:** "Save your app's data permanently and securely in the cloud."
*   **Pricing model:** $19/month.
*   **Already built:** The design is specified in `integration-add-ons-design.md`. D1 is the intended technology.
*   **Needs to be built:** The `database-provisioner` and `data-service-generator` sub-agents.
*   **Complexity:** M
*   **Expected conversion:** High
*   **Priority:** P0

### ADD-ON: Stripe Payments
*   **Trigger moment:** When the user asks to "charge customers", "sell products", or "accept payments".
*   **User-facing value prop:** "Accept credit card payments and subscriptions in your app, powered by Stripe."
*   **Pricing model:** $29/month.
*   **Already built:** The design is specified in `integration-add-ons-design.md`.
*   **Needs to be built:** The `stripe-generator` sub-agent and the API key collection flow.
*   **Complexity:** L
*   **Expected conversion:** Medium (for apps that need it, it's essential)
*   **Priority:** P1

### ADD-ON: User Authentication
*   **Trigger moment:** When the user asks to "add login", "restrict access", or "create user accounts".
*   **User-facing value prop:** "Let users sign up and log in to your app with email and password or Google."
*   **Pricing model:** Basic email/password auth is free. Social login (Google) is a $9/month add-on.
*   **Already built:** The design is specified in `integration-add-ons-design.md`. Clerk is used for auth.
*   **Needs to be built:** The `auth-generator` sub-agent.
*   **Complexity:** M
*   **Expected conversion:** High
*   **Priority:** P1

### ADD-ON: Automation Agents
*   **Trigger moment:** When the user is in the "Agents" workspace and wants to activate a scheduled background job.
*   **User-facing value prop:** "Run tasks automatically in the background, like sending daily reports or syncing data."
*   **Pricing model:** Tiered monthly subscription per agent ($3 Lite / $5 Standard / $9 Power).
*   **Already built:** `AgentsPanel.tsx`, `AgentPricingModal.tsx`, and the backend `agent-billing.ts` service are already implemented.
*   **Needs to be built:** This is largely complete.
*   **Complexity:** XS (to polish the UI)
*   **Expected conversion:** Medium
*   **Priority:** P1

### ADD-ON: Agency Export / White-Label
*   **Trigger moment:** When a user (likely an agency or developer) wants to deliver the app to a client without AgentBox branding.
*   **User-facing value prop:** "Export your app's complete source code for client delivery or self-hosting."
*   **Pricing model:** One-time $199 fee.
*   **Already built:** The `exportProjectZip` function exists in the API. It's triggered from the `ShareModal`.
*   **Needs to be built:** A more discoverable "Export" button and a flow to remove AgentBox branding.
*   **Complexity:** S
*   **Expected conversion:** Low (but high value per conversion)
*   **Priority:** P2

## 3. Tier Architecture

### TIER: Free — $0/month
*   **Includes:** 3 app builds per month, localStorage-only apps, community support.
*   **Does NOT include:** Production Database, Custom Domain, Automation Agents, Payments.
*   **Upgrade trigger:** User tries to build a 4th app, or tries to add a production-level add-on.
*   **Conversion copy:** "Upgrade to Pro to build unlimited apps and unlock production features."

### TIER: Pro — $49/month
*   **Includes:** Unlimited app builds, 10 Automation Agents, Custom Domain support, Production Database for up to 5 apps, Marketplace selling, Priority email support.
*   **Does NOT include:** Unlimited agents, team seats, white-labeling.
*   **Upgrade trigger:** User needs more than 10 agents, or wants to invite team members.
*   **Conversion copy:** "Upgrade to Team for unlimited agents and collaborative workspaces."

### TIER: Team — $149/month
*   **Includes:** Everything in Pro, plus unlimited Automation Agents, 5 team seats, shared workspaces, and a dedicated support channel.
*   **Does NOT include:** Agency export is still a per-project fee.
*   **Upgrade trigger:** Enterprise customers needing more seats or custom terms.
*   **Conversion copy:** "Contact us for enterprise pricing and support."

## 4. Post-Build Upsell Screen Spec

This screen appears immediately after a build successfully completes for the first time.

```
[Post-Build Screen]
Headline: "Your app is live!"
Subhead: "Your app is currently a preview. Make it a real business tool with these add-ons."

Card 1 — [Highest urgency: Custom Domain]
Icon: [Globe Icon]
Name: "Use Your Own Domain"
Value prop: "Look professional and build trust by using your own domain name."
Price: "$29"
CTA: "Add Custom Domain"

Card 2 — [Second urgency: Production Database]
Icon: [Database Icon]
Name: "Save Data Permanently"
Value prop: "Upgrade from browser storage to a secure, persistent cloud database."
Price: "$19/mo"
CTA: "Add Database"

Card 3 — [Third urgency: Payments]
Icon: [Credit Card Icon]
Name: "Accept Payments"
Value prop: "Integrate Stripe to accept credit cards and subscriptions from your users."
Price: "$29/mo"
CTA: "Add Payments"

Secondary action: "I'll do this later" (dismisses the modal and shows the standard BuilderView)
```

## 5. Conversion Flow

*   **Initial Build:** The core build is free. The post-build upsell screen is the primary conversion point for new apps.
*   **Iterative Requests:** When a user types a chat command that implies an add-on (e.g., "charge my users"), Claude should detect this and present the relevant add-on card directly in the chat, asking for approval before proceeding.
*   **Settings/Panels:** The `ControlPanel` and `BillingPanel` should also provide entry points to purchase and configure add-ons.
*   **Upgrade Prompts:** When a user hits a hard limit (e.g., build limit on Free plan), a modal should appear prompting them to upgrade their subscription tier.

## 6. Implementation Priority Order

1.  **P0: Custom Domain & Production Database Add-ons:** These are the most critical features for turning a demo into a real app. The UI for this needs to be built out from the existing backend logic.
2.  **P0: Post-Build Upsell Screen:** Implement the screen specified above. This is the most important conversion point.
3.  **P1: Stripe Payments & User Auth Add-ons:** These are complex but high-value integrations.
4.  **P1: Tiered Subscription Gates:** Implement the logic to enforce the limits of the Free, Pro, and Team plans.
5.  **P2: In-chat Add-on Prompts:** Teach Claude to recognize when a user's request requires an add-on and to present the upsell conversationally.
6.  **P2: Agency Export Flow:** Create a more prominent UI for the existing export functionality.
