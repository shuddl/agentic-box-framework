# IM0 — Detection & Pricing Rails: Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Claude detects what integrations an app needs during intake, shows the user a clear cost breakdown with line items in the proposal, and collects approval before building. No actual integration code ships — just the rails.

**Architecture:** Upgrade `classifyRequest()` from boolean flags to a structured integration manifest. Create a single-source-of-truth pricing config. Update the proposal generator to include integration line items. Update the frontend proposal UI to render add-on rows with prices. Gate everything behind `INTEGRATIONS_ENABLED` feature flag (both frontend and backend).

**Tech Stack:** TypeScript, Cloudflare Workers (backend), Next.js (frontend), Zustand (store), CSS custom properties (styling)

**Design doc:** `docs/plans/2026-03-02-integration-add-ons-design.md`

---

## Task 1: Create integration pricing config (backend)

**Files:**
- Create: `backend/src/config/integration-pricing.ts`

**Step 1: Create the pricing config file**

```typescript
// backend/src/config/integration-pricing.ts

export type IntegrationType =
  | 'database'
  | 'auth_basic'
  | 'auth_social'
  | 'payments'
  | 'email_basic'
  | 'email_custom_domain'
  | 'file_storage_basic'
  | 'file_storage_extended'
  | 'sms'
  | 'external_api';

export interface IntegrationDef {
  type: IntegrationType;
  label: string;
  description: string;
  monthlyCents: number;
  requiresUserKey: boolean;
  agentboxInfra: boolean;
  keyInstructions?: string;
}

export const INTEGRATION_CATALOG: Record<IntegrationType, IntegrationDef> = {
  database: {
    type: 'database',
    label: 'Cloud Database',
    description: 'Your data saved permanently on the server — accessible from any device, survives browser clears.',
    monthlyCents: 1900,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  auth_basic: {
    type: 'auth_basic',
    label: 'Login (Email/Password)',
    description: 'Lock your app so only people you invite can access it.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  auth_social: {
    type: 'auth_social',
    label: 'Login (Google/GitHub)',
    description: 'Let users sign in with their Google or GitHub account.',
    monthlyCents: 900,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  payments: {
    type: 'payments',
    label: 'Payments (Stripe)',
    description: 'Accept credit card payments. Stripe transaction fees (2.9% + 30¢) apply separately.',
    monthlyCents: 2900,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Go to dashboard.stripe.com → Developers → API keys. Copy your Publishable key and Secret key.',
  },
  email_basic: {
    type: 'email_basic',
    label: 'Email Notifications',
    description: 'Get emailed when things happen in your app (form submissions, status changes). Up to 100/day.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  email_custom_domain: {
    type: 'email_custom_domain',
    label: 'Custom Email Domain',
    description: 'Emails come from your domain (notifications@yourcompany.com) instead of noreply@agentbox.app.',
    monthlyCents: 1900,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Sign up at resend.com, add your domain, and copy your API key from the dashboard.',
  },
  file_storage_basic: {
    type: 'file_storage_basic',
    label: 'File Uploads (1 GB)',
    description: 'Upload images, documents, and files through your app.',
    monthlyCents: 0,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  file_storage_extended: {
    type: 'file_storage_extended',
    label: 'File Uploads (10 GB)',
    description: 'Extended storage for apps with heavy file usage.',
    monthlyCents: 900,
    requiresUserKey: false,
    agentboxInfra: true,
  },
  sms: {
    type: 'sms',
    label: 'SMS & Voice (Twilio)',
    description: 'Send text messages or make calls from your app. Twilio usage fees apply separately.',
    monthlyCents: 1900,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Sign up at twilio.com → Console → Account SID and Auth Token on the dashboard.',
  },
  external_api: {
    type: 'external_api',
    label: 'External API Connector',
    description: 'Connect your app to a third-party service (Google Sheets, Airtable, weather data, etc.).',
    monthlyCents: 900,
    requiresUserKey: true,
    agentboxInfra: false,
    keyInstructions: 'Depends on the service — I will walk you through it when we get there.',
  },
};

/**
 * Given detected integration types, calculate total monthly add-on cost in cents.
 */
export function calculateAddOnTotal(types: IntegrationType[]): number {
  return types.reduce((sum, t) => sum + (INTEGRATION_CATALOG[t]?.monthlyCents ?? 0), 0);
}

/**
 * Format cents as "$X.XX/mo" or "Included" for zero-cost items.
 */
export function formatAddOnPrice(cents: number): string {
  if (cents === 0) return 'Included';
  return `+$${(cents / 100).toFixed(0)}/mo`;
}
```

**Step 2: Verify TypeScript compiles**

Run: `cd backend && npx tsc --noEmit --pretty 2>&1 | grep integration-pricing || echo "No errors in new file"`

**Step 3: Commit**

```bash
git add backend/src/config/integration-pricing.ts
git commit -m "feat(im0): add integration pricing catalog — single source of truth"
```

---

## Task 2: Upgrade Classification interface and classifyRequest() (backend)

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (lines 141–154 for Classification, lines 1706–1787 for classifyRequest)

**Step 1: Add IntegrationManifestItem type and update Classification interface**

At the top of TaskOrchestrator.ts, add the import:

```typescript
import { IntegrationType, INTEGRATION_CATALOG, calculateAddOnTotal } from '../config/integration-pricing';
```

Update the Classification interface (lines 141–154) — add `integrations` field while keeping existing boolean flags for backwards compatibility:

```typescript
interface IntegrationManifestItem {
  type: IntegrationType;
  reason: string;
}

interface Classification {
  appType: string;
  complexity: 'simple' | 'medium' | 'complex';
  hasDataLayer: boolean;
  hasAuth: boolean;
  hasPayments: boolean;
  hasExternalApis: boolean;
  ambiguityScore: number;
  missingRequirements: string[];
  estimatedTokens: number;
  priceCents: number;
  suggestedPhilosophy: DesignPhilosophy;
  buildType?: 'general' | 'pitch_deck' | 'prd_studio' | 'growth_lab' | 'deploy_operate';
  integrations: IntegrationManifestItem[];
  addOnMonthlyCents: number;
}
```

**Step 2: Update classifyRequest() to populate integrations from boolean flags**

After the existing classification parsing (line ~1779), add integration manifest derivation. This keeps the existing Claude prompt unchanged and derives integrations from the boolean flags Claude already returns:

```typescript
// ── Derive integration manifest from classification flags ──
const integrations: IntegrationManifestItem[] = [];

if (parsed.hasDataLayer) {
  integrations.push({ type: 'database', reason: 'App stores and manages data' });
}
if (parsed.hasAuth) {
  integrations.push({ type: 'auth_basic', reason: 'App needs login or access control' });
}
if (parsed.hasPayments) {
  integrations.push({ type: 'payments', reason: 'App processes payments or transactions' });
}
if (parsed.hasExternalApis) {
  integrations.push({ type: 'external_api', reason: 'App connects to third-party services' });
}
// File storage and email are detected during plan phase, not classification.
// They get added later if the canonical PRD references uploads or notifications.

parsed.integrations = integrations;
parsed.addOnMonthlyCents = calculateAddOnTotal(integrations.map(i => i.type));

// Always include basic email and file storage when data layer is present
if (parsed.hasDataLayer) {
  if (!integrations.find(i => i.type === 'email_basic')) {
    integrations.push({ type: 'email_basic', reason: 'Notifications for data changes' });
  }
  if (!integrations.find(i => i.type === 'file_storage_basic')) {
    integrations.push({ type: 'file_storage_basic', reason: 'Basic file upload support' });
  }
  // Recalculate (email_basic and file_storage_basic are $0 so total won't change)
  parsed.addOnMonthlyCents = calculateAddOnTotal(integrations.map(i => i.type));
}
```

Also update the fallback object (line ~1753) to include `integrations: []` and `addOnMonthlyCents: 0`.

**Step 3: Verify TypeScript compiles**

Run: `cd backend && npx tsc --noEmit --pretty 2>&1 | grep -E "error TS" | head -20`
Expected: No NEW errors (pre-existing errors from previous sessions are acceptable).

**Step 4: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts backend/src/config/integration-pricing.ts
git commit -m "feat(im0): upgrade classifyRequest to return integration manifest"
```

---

## Task 3: Update proposal to include integration line items (backend)

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (generateUserFacingProposal ~lines 2026–2094, UserFacingProposal type)

**Step 1: Update UserFacingProposal type**

Find the `UserFacingProposal` interface and add integration fields:

```typescript
interface IntegrationLineItem {
  type: string;
  label: string;
  description: string;
  monthlyCents: number;
  included: boolean;
  requiresUserKey: boolean;
}

// Add to UserFacingProposal interface:
interface UserFacingProposal {
  // ... existing fields ...
  integrations?: IntegrationLineItem[];
  addOnMonthlyCents?: number;
  basePriceCents: number;
  totalMonthlyCents: number;
}
```

**Step 2: Update generateUserFacingProposal() to include integration data**

After the proposal is parsed from Claude's response, inject integration line items from the classification:

```typescript
// After parsing the proposal, inject integration data
const classification = this.state!.intakeState?.classification;
const integrationsEnabled = this.appEnv.INTEGRATIONS_ENABLED !== 'false';

if (classification?.integrations?.length && integrationsEnabled) {
  proposal.integrations = classification.integrations.map(i => {
    const def = INTEGRATION_CATALOG[i.type];
    return {
      type: i.type,
      label: def?.label ?? i.type,
      description: def?.description ?? i.reason,
      monthlyCents: def?.monthlyCents ?? 0,
      included: (def?.monthlyCents ?? 0) === 0,
      requiresUserKey: def?.requiresUserKey ?? false,
    };
  });
  proposal.addOnMonthlyCents = classification.addOnMonthlyCents;
}
proposal.basePriceCents = proposal.priceCents;
proposal.totalMonthlyCents = (proposal.addOnMonthlyCents ?? 0);
```

**Step 3: Update the broadcast that sends the proposal to the frontend**

Find where `intake_prd_review` is broadcast (should be near lines 2975 and 3006) and ensure the integration data is passed through. The existing broadcast should already pass the full proposal object — verify this.

**Step 4: Verify TypeScript compiles**

Run: `cd backend && npx tsc --noEmit --pretty 2>&1 | grep -E "error TS" | head -20`

**Step 5: Commit**

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(im0): include integration line items in user-facing proposal"
```

---

## Task 4: Add integration types to frontend (frontend)

**Files:**
- Modify: `frontend/src/types.ts`

**Step 1: Add integration types that mirror backend definitions**

```typescript
// Add near the UserFacingProposal type definition:

export interface IntegrationLineItem {
  type: string;
  label: string;
  description: string;
  monthlyCents: number;
  included: boolean;
  requiresUserKey: boolean;
}

// Update UserFacingProposal to include:
export interface UserFacingProposal {
  productName: string;
  theIdea: string;
  whoItsFor: string;
  whatItDoes: string[];
  notIncluded: Array<{ item: string; reason: string }>;
  howWeWillBuildIt: string[];
  whatSuccessLooksLike: string;
  ourAssumptions: string[];
  priceCents: number;
  integrations?: IntegrationLineItem[];
  addOnMonthlyCents?: number;
  basePriceCents?: number;
  totalMonthlyCents?: number;
}
```

**Step 2: Verify frontend builds**

Run: `cd frontend && npx next build 2>&1 | tail -20`
Expected: Build succeeds (type additions are backwards-compatible).

**Step 3: Commit**

```bash
git add frontend/src/types.ts
git commit -m "feat(im0): add IntegrationLineItem type to frontend"
```

---

## Task 5: Update IntakePrdReview to render integration line items (frontend)

**Files:**
- Modify: `frontend/src/components/builder/intake/IntakePrdReview.tsx`

**Step 1: Add integration add-ons section to the proposal UI**

After the existing pricing display (the header showing `formatPrice(priceCents)`), add a section that renders integration line items when they exist:

```tsx
{/* Integration Add-ons */}
{proposal.integrations && proposal.integrations.length > 0 && (
  <div className="border-t-2 border-[var(--border)] px-4 py-3">
    <div className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] mb-2">
      Integrations
    </div>
    <div className="space-y-2">
      {proposal.integrations.map((integration) => (
        <div key={integration.type} className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="font-mono text-[11px] text-[var(--text-primary)]">
              {integration.label}
              {integration.requiresUserKey && (
                <span className="ml-1.5 text-[9px] px-1 py-0.5 bg-[var(--bg-hover)] text-[var(--text-tertiary)] uppercase tracking-wider">
                  Key needed
                </span>
              )}
            </div>
            <div className="font-mono text-[10px] text-[var(--text-tertiary)] mt-0.5 leading-relaxed">
              {integration.description}
            </div>
          </div>
          <div className="shrink-0 font-mono text-[11px] font-semibold">
            {integration.included ? (
              <span className="text-[var(--accent)]">Included</span>
            ) : (
              <span className="text-[var(--text-primary)]">
                +${(integration.monthlyCents / 100).toFixed(0)}/mo
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
    {(proposal.addOnMonthlyCents ?? 0) > 0 && (
      <div className="flex items-center justify-between mt-3 pt-2 border-t border-[var(--border)]">
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
          Monthly add-ons
        </span>
        <span className="font-mono text-xs font-semibold text-[var(--accent)]">
          +${((proposal.addOnMonthlyCents ?? 0) / 100).toFixed(0)}/mo
        </span>
      </div>
    )}
  </div>
)}
```

**Step 2: Update the header pricing to show both build cost and monthly cost**

Update the header price display to distinguish between one-time build cost and monthly add-ons:

```tsx
{/* In the header, replace the single price with: */}
<div className="text-right">
  <span className="font-mono text-xs font-semibold text-[var(--accent)]">
    {formatPrice(priceCents)}
  </span>
  {(proposal.addOnMonthlyCents ?? 0) > 0 && (
    <span className="block font-mono text-[9px] text-[var(--text-tertiary)] mt-0.5">
      + ${((proposal.addOnMonthlyCents ?? 0) / 100).toFixed(0)}/mo add-ons
    </span>
  )}
</div>
```

**Step 3: Verify frontend builds**

Run: `cd frontend && npx next build 2>&1 | tail -20`
Expected: Build succeeds.

**Step 4: Commit**

```bash
git add frontend/src/components/builder/intake/IntakePrdReview.tsx
git commit -m "feat(im0): render integration line items with prices in proposal UI"
```

---

## Task 6: Add INTEGRATIONS_ENABLED feature flag (backend + frontend)

**Files:**
- Modify: `backend/wrangler.toml` (add env var)
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (check flag)
- Modify: `frontend/.env.local` or `frontend/.env` (add NEXT_PUBLIC var)
- Modify: `preview-worker/wrangler.toml` (if applicable)

**Step 1: Add backend env var**

In `backend/wrangler.toml`, under `[vars]`, add:

```toml
INTEGRATIONS_ENABLED = "false"
```

**Step 2: Add the flag check in classifyRequest()**

At the end of `classifyRequest()`, after deriving the integration manifest, suppress integrations if the flag is off:

```typescript
// Gate integrations behind feature flag
const integrationsEnabled = this.appEnv.INTEGRATIONS_ENABLED !== 'false';
if (!integrationsEnabled) {
  parsed.integrations = [];
  parsed.addOnMonthlyCents = 0;
}
```

**Step 3: Add frontend env var**

In `frontend/.env.local` (or `.env`), add:

```
NEXT_PUBLIC_INTEGRATIONS_ENABLED=false
```

**Step 4: Add frontend flag check in IntakePrdReview**

Wrap the integrations section rendering with a check:

```tsx
const integrationsEnabled = process.env.NEXT_PUBLIC_INTEGRATIONS_ENABLED !== 'false';

// Then in JSX, only render the integrations section if:
{integrationsEnabled && proposal.integrations && proposal.integrations.length > 0 && (
  // ... existing integrations JSX ...
)}
```

**Step 5: Verify both build**

Run backend: `cd backend && npx tsc --noEmit --pretty 2>&1 | grep -E "error TS" | head -20`
Run frontend: `cd frontend && npx next build 2>&1 | tail -20`

**Step 6: Commit**

```bash
git add backend/wrangler.toml backend/src/orchestrator/TaskOrchestrator.ts frontend/.env.local frontend/src/components/builder/intake/IntakePrdReview.tsx
git commit -m "feat(im0): add INTEGRATIONS_ENABLED feature flag — backend + frontend parity"
```

---

## Task 7: Verify end-to-end (no test framework — manual verification steps)

**Step 1: Check TypeScript compilation for both projects**

```bash
cd backend && npx tsc --noEmit --pretty 2>&1 | grep -E "error TS" | head -20
cd ../frontend && npx next build 2>&1 | tail -20
```

**Step 2: Verify pricing config is importable**

```bash
cd backend && node -e "const p = require('./src/config/integration-pricing'); console.log(Object.keys(p.INTEGRATION_CATALOG).length, 'integration types'); console.log(p.calculateAddOnTotal(['database', 'payments']), 'cents for db+payments')"
```

Expected: `10 integration types` and `4800 cents for db+payments`

**Step 3: Verify feature flag defaults**

With `INTEGRATIONS_ENABLED = "false"`:
- classifyRequest() should return `integrations: []` and `addOnMonthlyCents: 0`
- IntakePrdReview should NOT render the integrations section

With `INTEGRATIONS_ENABLED = "true"`:
- classifyRequest() should return detected integrations
- IntakePrdReview should render integration line items with prices

**Step 4: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix(im0): address verification findings"
```

---

## Frontend UI Changes Summary

These are all the frontend changes in this plan:

| File | Change | Task |
|------|--------|------|
| `frontend/src/types.ts` | Add `IntegrationLineItem` interface, update `UserFacingProposal` with integration fields | Task 4 |
| `frontend/src/components/builder/intake/IntakePrdReview.tsx` | Add integrations section with line items, prices, "Key needed" badges, monthly total | Task 5 |
| `frontend/src/components/builder/intake/IntakePrdReview.tsx` | Add feature flag check for `NEXT_PUBLIC_INTEGRATIONS_ENABLED` | Task 6 |
| `frontend/.env.local` | Add `NEXT_PUBLIC_INTEGRATIONS_ENABLED=false` | Task 6 |

**No new components created.** All changes extend existing components — the integrations section is added to the existing `IntakePrdReview` proposal card. This follows the design rule of reusing existing components before creating new ones.

**Future frontend work (IM1+, not in this plan):**
- API key collection input component (secure masked input in chat)
- Integration status badges in TopBar (which integrations are active)
- "Manage add-ons" section in a project settings view
- Database migration progress indicator during localStorage → D1 upgrade
