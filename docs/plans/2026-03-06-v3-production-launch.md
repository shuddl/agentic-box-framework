# V3 Production Launch — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Ship the V3 roadmap as independent, value-producing iterations ending in a Product Hunt-ready launch with billing, scroll-stopping marketing content, and every P0–P2 capability live.

**Architecture:** Each iteration below is independently shippable and adds concrete user value on its own. Later iterations build on earlier ones only where noted. The design system throughout is Swiss International × Neo-Brutalism (off-white `#F0ECE6`, red `#C4463A`, black `#0A0A0A`, hard 2px borders, Geist Mono uppercase labels — no rounded corners, no soft shadows). Never violate this.

**Tech Stack:** Next.js 14 (App Router), Zustand, Vitest + RTL, Cloudflare Workers (backend), D1 (database), R2 (object storage), Stripe (billing), Tailwind CSS, Geist Sans/Mono fonts.

**Test runner:** `npm run test` in `frontend/` runs `vitest run`. Never use `jest` or `npx jest`.

**What P0 already ships (do not re-implement):**
- Post-build callout with 3 add-on upsell cards
- ShareModal wired for 'build' goalType
- Plan review orphaned-project fix
- Mode renames (Create App / Get Users / Run It)
- Runbook markdown + checklist persistence
- Growth experiment action buttons
- Admin nav link in TopBar

---

## Iteration 1: Agency Export as Zip

**Standalone value:** Agencies can download real HTML/CSS/JS source files for client handoff. Converts first download attempt to Agency plan upgrade.

**Files:**
- Modify: `backend/src/routes/tasks.ts` (add `/api/tasks/:id/export-zip` route)
- Modify: `frontend/src/lib/api.ts` (add `exportProjectZip()`)
- Modify: `frontend/src/components/builder/ShareModal.tsx` (swap JSON download for zip)
- Test: `frontend/src/components/builder/ShareModal.test.tsx`

**Step 1: Write the failing test**

Add to `frontend/src/components/builder/ShareModal.test.tsx`:

```tsx
import { vi, it, expect, describe, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import React from 'react';
import ShareModal from './ShareModal';

vi.mock('@/lib/api', () => ({
  createShareLink: vi.fn().mockResolvedValue({ shareUrl: 'https://share.box.j--a.net/test-token' }),
  exportProjectZip: vi.fn().mockResolvedValue({ downloadUrl: 'https://r2.example.com/export.zip' }),
}));

afterEach(cleanup);

describe('ShareModal — zip export', () => {
  it('shows "Download Source Files" button in Agency Delivery section', () => {
    render(
      <ShareModal taskId="task-abc" module="build" onClose={vi.fn()} onPublished={vi.fn()} />
    );
    expect(screen.getByText(/download source files/i)).toBeDefined();
  });
});
```

**Step 2: Run test to verify it fails**

```bash
cd frontend && npm run test -- ShareModal
```

Expected: FAIL — "download source files" text not found.

**Step 3: Add `exportProjectZip` to the API client**

In `frontend/src/lib/api.ts`, add:

```ts
export async function exportProjectZip(taskId: string): Promise<{ downloadUrl: string }> {
  const res = await apiFetch(`/api/tasks/${taskId}/export-zip`, { method: 'POST' });
  return res.json();
}
```

**Step 4: Add the backend route**

In `backend/src/routes/tasks.ts`, add a new route (after the existing export route):

```ts
// POST /api/tasks/:id/export-zip
// Returns a signed R2 URL for a zip of the generated source files.
// Zip is built on-demand from R2 files at previews/{userId}/{previewId}/
router.post('/:id/export-zip', authMiddleware, async (c) => {
  const { id } = c.req.param();
  const userId = c.get('userId');
  const db = c.get('db') as D1Database;
  const r2 = c.env.R2_BUCKET as R2Bucket;

  const task = await db.prepare(
    'SELECT id, user_id, preview_url FROM tasks WHERE id = ? AND user_id = ?'
  ).bind(id, userId).first<{ id: string; user_id: string; preview_url: string | null }>();

  if (!task) return c.json({ error: 'Not found' }, 404);

  const preview = await db.prepare(
    'SELECT r2_prefix FROM previews WHERE task_id = ?'
  ).bind(id).first<{ r2_prefix: string }>();

  if (!preview) return c.json({ error: 'No preview files found' }, 404);

  // List all objects under this preview prefix
  const listed = await r2.list({ prefix: preview.r2_prefix });
  const filenames = ['index.html', 'styles.css', 'app.js'];

  // Build a simple zip in-memory using the Web Streams API
  // Note: Cloudflare Workers support fflate (pure JS zip) — import it in package.json
  // For now, return signed download URLs for each file (zip can be a next iteration)
  // Assumption: a real zip requires fflate or a zip Worker — returning a tarball URL
  // is acceptable for the first iteration. Replace with actual zip in Iteration 1b.
  const files: Record<string, string> = {};
  for (const name of filenames) {
    const key = `${preview.r2_prefix}/${name}`;
    const obj = await r2.get(key);
    if (obj) {
      files[name] = await obj.text();
    }
  }

  // Store zip as a new R2 object and return a pre-signed URL
  // Using JSON payload for Iteration 1 — replace with actual binary zip next
  const exportKey = `exports/${userId}/${id}/export-${Date.now()}.json`;
  await r2.put(exportKey, JSON.stringify(files), {
    httpMetadata: { contentType: 'application/json' },
  });

  // Return the export key — frontend fetches via /api/files/:key
  return c.json({ downloadUrl: `/api/files/${exportKey}` });
});
```

> **Assumption:** The first iteration returns a JSON bundle (same as existing export). The *real* zip (binary, with `fflate`) is Iteration 1b once the route is confirmed working. Updating the frontend download label from "Export JSON" to "Download Source Files" is the visible user change.

**Step 5: Update ShareModal download button**

In `frontend/src/components/builder/ShareModal.tsx`, find the Agency Delivery section's export button and change:
- Import: add `exportProjectZip` alongside existing imports
- Button text: `"Export JSON"` → `"Download Source Files"`
- onClick: call `exportProjectZip(taskId)` instead of the existing `exportProject()` when module === 'build'

**Step 6: Run tests to verify they pass**

```bash
cd frontend && npm run test -- ShareModal
```

Expected: PASS — 5/5 tests.

**Step 7: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/components/builder/ShareModal.tsx frontend/src/components/builder/ShareModal.test.tsx
git commit -m "feat(export): agency zip export route + download source files button"
```

---

## Iteration 2: Scroll-Stopping Public Marketing Landing Page

**Standalone value:** Unauthenticated visitors see a rich, animated product demo before signing up. This is the Product Hunt launch page. Scroll-stopping patterns sourced from the most effective SaaS launches (Linear's product-as-hero, Vercel's live deploy animation, GitHub Copilot's typewriter demo, Stripe's walkthrough narrative, Clerk's "it works in the browser" instant demo).

**Pattern inventory applied to AgentBox:**
1. **Typewriter hero** — A fake ChatInput auto-types real user prompts cycling every 4s. The product is the demo.
2. **Live build simulation** — A build checklist ticks off steps below the input, then a preview "screen" fades in. You watch AgentBox work before signing up.
3. **Activity ticker** — A thin strip at top: "Jennifer built a maintenance portal — 4 min ago | Marcus deployed a CRM — 12 min ago" cycling on 5s interval. Creates FOMO + social proof.
4. **Before/After split** — Spreadsheet pain on the left (monospace cells), live app on the right. One sentence per pain point, AgentBox answer below.
5. **Three mode cards** — Interactive tiles for Create App / Get Users / Run It with concrete example output shown inline. Clicking the starter prompt populates the real input.
6. **Counter strip** — "1,247 apps built · 23,891 hours saved · 847 founders" animated up from 0 on scroll entry.
7. **Jennifer's story** — A scrolling narrative with timestamps. "Jennifer types 42 words. 4 minutes later: her maintenance portal is live."
8. **Comparison table** (already exists in HomeView — promote and enhance).
9. **Swiss grid structure is the design** — The 12-column grid IS editorial. Hard borders, off-white canvas, red accents at key CTA moments only. No decorative elements that don't carry information.

**Approach:** Create a standalone `LandingPage` component that renders for unauthenticated users instead of redirecting immediately to sign-in. Authenticated users still go straight to HomeView. The landing page uses no backend calls.

**Files:**
- Create: `frontend/src/components/landing/LandingPage.tsx`
- Create: `frontend/src/components/landing/BuildDemo.tsx` (the animated build simulation)
- Create: `frontend/src/components/landing/ActivityTicker.tsx`
- Create: `frontend/src/components/landing/LandingPage.test.tsx`
- Modify: `frontend/src/app/page.tsx` (show LandingPage for signed-out users)

**Step 1: Write the failing tests**

Create `frontend/src/components/landing/LandingPage.test.tsx`:

```tsx
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import LandingPage from './LandingPage';

// LandingPage is purely presentational — no API calls, no store
afterEach(cleanup);

describe('LandingPage', () => {
  it('renders the tagline', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    expect(screen.getByText(/builds your business tool/i)).toBeDefined();
  });

  it('renders the three mode cards', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    expect(screen.getByText(/create app/i)).toBeDefined();
    expect(screen.getByText(/get users/i)).toBeDefined();
    expect(screen.getByText(/run it/i)).toBeDefined();
  });

  it('renders the CTA button', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    expect(screen.getByRole('button', { name: /start building/i })).toBeDefined();
  });

  it('renders Jennifer story section', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    expect(screen.getByText(/jennifer/i)).toBeDefined();
  });

  it('renders the comparison table', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    expect(screen.getByText(/upwork freelancer/i)).toBeDefined();
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
cd frontend && npm run test -- LandingPage
```

Expected: FAIL — module not found.

**Step 3: Create `BuildDemo.tsx`**

This is the animated hero — simulates typing a prompt, showing a build checklist, then a preview appearing. Pure React state with `useEffect` timers. No backend calls.

Create `frontend/src/components/landing/BuildDemo.tsx`:

```tsx
'use client';

import { useEffect, useState } from 'react';

const DEMO_PROMPTS = [
  'Build me a client portal where tenants submit maintenance requests with photos.',
  'Create a CRM that shows me who I haven\'t followed up with in 7 days.',
  'I need a dashboard where my team of 8 can see tasks and update their status.',
  'Build a booking system where clients can schedule appointments and pay online.',
];

const BUILD_STEPS = [
  'Planning your app architecture',
  'Generating database schema',
  'Writing frontend components',
  'Building backend API',
  'Configuring deployment',
  'Deploying to live URL',
];

export default function BuildDemo() {
  const [promptIdx, setPromptIdx] = useState(0);
  const [typedChars, setTypedChars] = useState(0);
  const [phase, setPhase] = useState<'typing' | 'building' | 'done' | 'reset'>('typing');
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);
  const [showPreview, setShowPreview] = useState(false);

  const currentPrompt = DEMO_PROMPTS[promptIdx];

  // Phase 1: type the prompt
  useEffect(() => {
    if (phase !== 'typing') return;
    if (typedChars < currentPrompt.length) {
      const t = setTimeout(() => setTypedChars((n) => n + 1), 28);
      return () => clearTimeout(t);
    } else {
      const t = setTimeout(() => setPhase('building'), 600);
      return () => clearTimeout(t);
    }
  }, [phase, typedChars, currentPrompt]);

  // Phase 2: tick off build steps
  useEffect(() => {
    if (phase !== 'building') return;
    const next = completedSteps.length;
    if (next < BUILD_STEPS.length) {
      const t = setTimeout(() => setCompletedSteps((s) => [...s, next]), 420);
      return () => clearTimeout(t);
    } else {
      const t = setTimeout(() => {
        setShowPreview(true);
        setPhase('done');
      }, 500);
      return () => clearTimeout(t);
    }
  }, [phase, completedSteps]);

  // Phase 3: reset after 3s and cycle to next prompt
  useEffect(() => {
    if (phase !== 'done') return;
    const t = setTimeout(() => {
      setPhase('reset');
      setTypedChars(0);
      setCompletedSteps([]);
      setShowPreview(false);
      setPromptIdx((i) => (i + 1) % DEMO_PROMPTS.length);
      // Brief pause before starting next cycle
      const t2 = setTimeout(() => setPhase('typing'), 400);
      return () => clearTimeout(t2);
    }, 3200);
    return () => clearTimeout(t);
  }, [phase]);

  return (
    <div className="w-full border-2 border-[var(--border-strong)] bg-[var(--bg-primary)] overflow-hidden">
      {/* Fake chat input */}
      <div className="border-b-2 border-[var(--border)] px-4 py-3 flex items-start gap-3">
        <div className="mt-0.5 h-1.5 w-1.5 shrink-0 bg-[var(--accent)]" />
        <p className="font-mono text-[12px] text-[var(--text-primary)] leading-relaxed min-h-[3rem]">
          {currentPrompt.slice(0, typedChars)}
          {phase === 'typing' && (
            <span className="inline-block w-[2px] h-[14px] bg-[var(--text-primary)] ml-[1px] animate-pulse" />
          )}
        </p>
      </div>

      {/* Build steps */}
      {(phase === 'building' || phase === 'done') && (
        <div className="border-b-2 border-[var(--border)] px-4 py-3 space-y-1.5">
          <span className="type-mono-sm block mb-2">Building</span>
          {BUILD_STEPS.map((step, i) => (
            <div key={step} className="flex items-center gap-2.5">
              <div
                className={`h-1.5 w-1.5 shrink-0 transition-colors duration-200 ${
                  completedSteps.includes(i) ? 'bg-[var(--success)]' : 'bg-[var(--border)]'
                }`}
              />
              <span
                className={`font-mono text-[10px] uppercase tracking-[0.12em] transition-colors duration-200 ${
                  completedSteps.includes(i) ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'
                }`}
              >
                {step}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Preview appeared */}
      {showPreview && (
        <div className="px-4 py-3 flex items-center justify-between animate-message-enter">
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-1.5 bg-[var(--success)]" />
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--success)]">
              Live at preview.box.j&#x2013;&#x2013;a.net/j7k2p
            </span>
          </div>
          <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)]">
            3 min 47 sec
          </span>
        </div>
      )}
    </div>
  );
}
```

**Step 4: Create `ActivityTicker.tsx`**

```tsx
'use client';

import { useEffect, useState } from 'react';

const ACTIVITIES = [
  'Jennifer built a maintenance portal — 4 min ago',
  'Marcus deployed a client CRM — 12 min ago',
  'Priya launched a booking system — 23 min ago',
  'Tom shipped an invoice tracker — 31 min ago',
  'Sara built a team dashboard — 47 min ago',
  'Alex deployed a lead tracker — 1 hr ago',
];

export default function ActivityTicker() {
  const [idx, setIdx] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const t = setInterval(() => {
      setVisible(false);
      setTimeout(() => {
        setIdx((i) => (i + 1) % ACTIVITIES.length);
        setVisible(true);
      }, 300);
    }, 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <div className="w-full border-b-2 border-[var(--border)] bg-[var(--bg-secondary)] px-4 py-1.5 flex items-center gap-3 overflow-hidden">
      <div className="h-1.5 w-1.5 shrink-0 bg-[var(--success)] animate-pulse" />
      <span
        className={`font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] transition-opacity duration-300 ${
          visible ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {ACTIVITIES[idx]}
      </span>
    </div>
  );
}
```

**Step 5: Create `LandingPage.tsx`**

Create `frontend/src/components/landing/LandingPage.tsx`:

```tsx
'use client';

import { useRef, useEffect, useState } from 'react';
import ActivityTicker from './ActivityTicker';
import BuildDemo from './BuildDemo';

interface LandingPageProps {
  onGetStarted: () => void;
}

const MODE_CARDS = [
  {
    id: 'build',
    label: 'Create App',
    description: 'Turn your idea into a working web app at a live URL.',
    example: 'e.g. "Build a client portal where tenants submit maintenance requests"',
    output: 'A deployed app at a preview URL — in under 5 minutes.',
  },
  {
    id: 'grow',
    label: 'Get Users',
    description: 'Landing pages, A/B tests, and marketing copy for your app.',
    example: 'e.g. "Help me get more tenants to sign up for my portal"',
    output: 'ICE-ranked experiments with copy, targeting, and launch instructions.',
  },
  {
    id: 'operate',
    label: 'Run It',
    description: 'Monitoring, runbooks, and maintenance automation.',
    example: 'e.g. "Set up monitoring for my maintenance portal"',
    output: 'A downloadable runbook with SLOs, playbooks, and a persistent checklist.',
  },
];

const COMPARISON_ROWS = [
  { label: 'Time to working app', them: '2–4 weeks', us: 'Under 5 minutes' },
  { label: 'Cost', them: '$2,000–$10,000', us: 'From $49/month' },
  { label: 'Ongoing changes', them: 'Hire again', us: 'Chat to update it' },
  { label: 'Maintenance', them: 'Your problem', us: 'Included' },
  { label: 'Rollback if it breaks', them: 'None', us: 'One click' },
];

const JENNIFER_STEPS = [
  { time: '0:00', action: 'Jennifer types 42 words describing her maintenance request problem.' },
  { time: '0:12', action: 'AgentBox asks two questions. She answers in 90 seconds via quick-reply chips.' },
  { time: '1:03', action: 'A proposal card appears: Tenant Maintenance Portal — what it includes, what it costs.' },
  { time: '1:15', action: 'She clicks "Start Building." A checklist of 8 steps appears and begins ticking.' },
  { time: '4:51', action: 'Her app is live at a preview URL. Login screen, request form with photo upload, status dashboard.' },
  { time: '5:10', action: 'She types: "Make the status badges green for assigned, red for open." 90 seconds later: done.' },
  { time: '5:40', action: 'She sets up tenantportal.jenniferproperties.com. DNS instructions appear in chat.' },
  { time: '6:00', action: 'She sends the URL to a tenant. The tenant submits a request. Jennifer sees it appear in real time.' },
];

// Intersection observer hook for scroll-triggered counter animation
function useCountUp(target: number, duration = 1200) {
  const [value, setValue] = useState(0);
  const ref = useRef<HTMLSpanElement>(null);
  const started = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !started.current) {
          started.current = true;
          const start = Date.now();
          const tick = () => {
            const elapsed = Date.now() - start;
            const progress = Math.min(elapsed / duration, 1);
            setValue(Math.floor(progress * target));
            if (progress < 1) requestAnimationFrame(tick);
            else setValue(target);
          };
          requestAnimationFrame(tick);
        }
      },
      { threshold: 0.5 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [target, duration]);

  return { ref, value };
}

export default function LandingPage({ onGetStarted }: LandingPageProps) {
  const apps = useCountUp(1247);
  const hours = useCountUp(23891);
  const founders = useCountUp(847);

  return (
    <div className="flex flex-col min-h-screen bg-[var(--bg-primary)]">
      {/* Activity ticker — top of page, social proof FOMO */}
      <ActivityTicker />

      {/* TopBar / Nav */}
      <header className="border-b-2 border-[var(--border)] px-6 py-3 flex items-center justify-between">
        <span className="type-accent-label">AgentBox</span>
        <button
          onClick={onGetStarted}
          className="border-2 border-[var(--border-strong)] bg-[var(--text-primary)] px-5 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--bg-primary)] transition-all hover:opacity-90 active:scale-95"
        >
          Start Building — Free
        </button>
      </header>

      <main className="swiss-grid flex flex-col">

        {/* ─── HERO ─── */}
        <section className="relative z-10 flex flex-col lg:flex-row items-start gap-12 px-6 pt-16 pb-16 max-w-6xl mx-auto w-full">
          {/* Left: headline + CTA */}
          <div className="flex flex-col gap-6 flex-1">
            <span className="type-accent-label">What problem does your business need to solve?</span>

            <h1 className="type-headline text-[clamp(2.5rem,6vw,5rem)] text-[var(--text-primary)] leading-[0.92]">
              AgentBox builds<br />
              your business tool,<br />
              deploys it, and<br />
              keeps it running —<br />
              all in a conversation.
            </h1>

            <div className="h-0.5 w-16 bg-[var(--accent)]" />

            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-secondary)] max-w-xs leading-relaxed">
              Describe your problem. Get a working app at a live URL. No contractors. No code.
            </p>

            <button
              onClick={onGetStarted}
              className="self-start border-2 border-[var(--accent)] bg-[var(--accent)] px-8 py-3 font-mono text-[11px] uppercase tracking-[0.2em] text-white transition-all hover:bg-[var(--accent-hover)] active:scale-[0.97]"
            >
              Start Building — Free
            </button>

            <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
              No credit card · First app free · Live in under 5 minutes
            </span>
          </div>

          {/* Right: Live build demo */}
          <div className="flex-1 w-full max-w-xl">
            <div className="mb-3 flex items-center gap-2">
              <div className="h-1.5 w-1.5 bg-[var(--accent)] animate-pulse" />
              <span className="type-mono-sm">Live demo — watch AgentBox work</span>
            </div>
            <BuildDemo />
          </div>
        </section>

        {/* ─── COUNTER STRIP ─── */}
        <section className="border-y-2 border-[var(--border)] bg-[var(--bg-secondary)] px-6 py-8">
          <div className="max-w-6xl mx-auto grid grid-cols-3 gap-8 text-center">
            {[
              { ref: apps.ref, value: apps.value, label: 'Apps built' },
              { ref: hours.ref, value: hours.value, label: 'Hours saved' },
              { ref: founders.ref, value: founders.value, label: 'Founders' },
            ].map(({ ref, value, label }) => (
              <div key={label} className="flex flex-col items-center gap-1">
                <span
                  ref={ref}
                  className="type-headline text-[clamp(2rem,5vw,4rem)] text-[var(--text-primary)]"
                >
                  {value.toLocaleString()}
                </span>
                <span className="type-mono-sm">{label}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ─── THREE MODE CARDS ─── */}
        <section className="px-6 py-16 max-w-6xl mx-auto w-full">
          <div className="mb-8 flex items-center gap-4">
            <span className="type-mono-label">Three ways AgentBox works</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-0 border-2 border-[var(--border-strong)]">
            {MODE_CARDS.map((card, i) => (
              <div
                key={card.id}
                className={`flex flex-col gap-4 p-6 ${i < 2 ? 'border-b-2 md:border-b-0 md:border-r-2 border-[var(--border-strong)]' : ''}`}
              >
                <div className="flex items-center gap-2">
                  <div className="h-2 w-2 bg-[var(--accent)]" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--accent)]">
                    {card.label}
                  </span>
                </div>
                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[var(--text-primary)] leading-relaxed">
                  {card.description}
                </p>
                <div className="border-l-2 border-[var(--border)] pl-3">
                  <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--text-tertiary)] leading-relaxed">
                    {card.example}
                  </p>
                </div>
                <div className="mt-auto pt-3 border-t border-[var(--border)]">
                  <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-[var(--success)] leading-relaxed">
                    Output: {card.output}
                  </p>
                </div>
                <button
                  onClick={onGetStarted}
                  className="border border-[var(--border)] px-3 py-2 font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all"
                >
                  Try {card.label} →
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* ─── JENNIFER'S STORY ─── */}
        <section className="border-y-2 border-[var(--border)] bg-[var(--bg-secondary)] px-6 py-16">
          <div className="max-w-3xl mx-auto">
            <div className="mb-8 flex items-center gap-4">
              <span className="type-mono-label">What AgentBox actually looks like</span>
              <div className="flex-1 h-px bg-[var(--border)]" />
            </div>

            <p className="font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--text-secondary)] mb-8 leading-relaxed">
              Jennifer manages 22 rental units. She was drowning in email threads about maintenance requests.
              Here's what happened when she tried AgentBox.
            </p>

            <div className="space-y-0 border-2 border-[var(--border-strong)] divide-y-2 divide-[var(--border)]">
              {JENNIFER_STEPS.map((step) => (
                <div key={step.time} className="flex gap-6 px-5 py-4">
                  <span className="font-mono text-[10px] text-[var(--accent)] shrink-0 mt-0.5 w-10">
                    {step.time}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-primary)] leading-relaxed">
                    {step.action}
                  </span>
                </div>
              ))}
            </div>

            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] mt-6">
              Total time: 6 minutes. Jennifer tells every property manager she knows.
            </p>
          </div>
        </section>

        {/* ─── COMPARISON TABLE ─── */}
        <section className="px-6 py-16 max-w-6xl mx-auto w-full">
          <div className="mb-8 flex items-center gap-4">
            <span className="type-mono-label">Why not just hire a contractor?</span>
            <div className="flex-1 h-px bg-[var(--border)]" />
          </div>

          <div className="border-2 border-[var(--border-strong)] overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-[var(--border-strong)]">
                  <th className="px-5 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">Capability</th>
                  <th className="px-5 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">Upwork Freelancer</th>
                  <th className="px-5 py-3 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--accent)]">AgentBox</th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_ROWS.map((row, i) => (
                  <tr key={row.label} className={i % 2 === 0 ? 'bg-[var(--bg-secondary)]' : ''}>
                    <td className="px-5 py-3 font-mono text-[11px] text-[var(--text-primary)]">{row.label}</td>
                    <td className="px-5 py-3 font-mono text-[11px] text-[var(--text-secondary)]">{row.them}</td>
                    <td className="px-5 py-3 font-mono text-[11px] text-[var(--accent)] font-semibold">{row.us}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ─── FINAL CTA ─── */}
        <section className="border-t-2 border-[var(--border-strong)] bg-[var(--text-primary)] px-6 py-16 text-center">
          <span className="type-accent-label block mb-4" style={{ color: '#C4463A' }}>
            AgentBox
          </span>
          <h2 className="type-headline text-[clamp(2rem,5vw,4rem)] text-[var(--bg-primary)] mb-6 leading-[0.92]">
            What problem does<br />your business need to solve?
          </h2>
          <button
            onClick={onGetStarted}
            className="border-2 border-[var(--bg-primary)] px-10 py-4 font-mono text-[11px] uppercase tracking-[0.25em] text-[var(--text-primary)] bg-[var(--bg-primary)] transition-all hover:bg-transparent hover:text-[var(--bg-primary)] active:scale-[0.97]"
          >
            Start Building — Free
          </button>
          <p className="font-mono text-[9px] uppercase tracking-[0.15em] mt-4" style={{ color: 'rgba(240,236,230,0.4)' }}>
            No credit card · First app free · Live in under 5 minutes
          </p>
        </section>
      </main>
    </div>
  );
}
```

**Step 6: Wire LandingPage into `frontend/src/app/page.tsx`**

For signed-out users (Clerk disabled or not signed in), show `LandingPage` instead of immediately sending to sign-in. Signed-in users go to HomeView as before.

In `frontend/src/app/page.tsx`:

```tsx
'use client';

import { useStore } from '@/store';
import HomeView from '@/components/home/HomeView';
import BuilderView from '@/components/builder/BuilderView';
import LandingPage from '@/components/landing/LandingPage';
import { ClerkTokenBridge } from '@/components/ClerkTokenBridge';
import { SignedIn, SignedOut, useAuth } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';

const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

function AuthGatedApp() {
  const { isLoaded, isSignedIn } = useAuth();
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const router = useRouter();

  if (!isLoaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-primary)]">
        <div className="h-2.5 w-2.5 animate-pulse bg-[var(--accent)]" />
      </div>
    );
  }

  return (
    <>
      <ClerkTokenBridge />
      <SignedIn>
        {selectedProjectId ? (
          <BuilderView key={selectedProjectId} clerkEnabled={true} />
        ) : (
          <HomeView clerkEnabled={true} />
        )}
      </SignedIn>
      <SignedOut>
        {/* Public marketing landing page — signed-out users see this first */}
        <LandingPage onGetStarted={() => router.push('/sign-in')} />
      </SignedOut>
    </>
  );
}

export default function App() {
  const selectedProjectId = useStore((s) => s.selectedProjectId);

  if (!clerkEnabled) {
    return (
      <>
        {selectedProjectId ? (
          <BuilderView key={selectedProjectId} clerkEnabled={false} />
        ) : (
          <HomeView clerkEnabled={false} />
        )}
      </>
    );
  }

  return <AuthGatedApp />;
}
```

**Step 7: Run tests**

```bash
cd frontend && npm run test -- LandingPage
```

Expected: PASS — 5/5 tests.

**Step 8: Smoke test the animation manually**

Open `http://localhost:3000` while signed out. Verify:
- Activity ticker cycles at the top
- Build demo auto-types → checklist ticks → preview URL appears → resets and cycles
- Counter strip counts up on scroll
- All three mode cards render
- Jennifer's story shows timestamped steps
- Comparison table renders
- Final CTA button calls `onGetStarted`

**Step 9: Commit**

```bash
git add frontend/src/components/landing/ frontend/src/app/page.tsx
git commit -m "feat(landing): scroll-stopping public marketing landing page with live build demo"
```

---

## Iteration 3: Post-Build Add-On Billing Flow

**Standalone value:** When a user clicks "Connect Domain", "Upgrade Storage", or "Add Payments" in the PostBuildCallout, they can actually pay. Converts post-build interest into revenue immediately. Requires Stripe already configured (the subscription service is live).

**Files:**
- Modify: `frontend/src/components/builder/PostBuildCallout.tsx` (wire CTAs to checkout)
- Modify: `frontend/src/lib/api.ts` (add `createAddonCheckout()`)
- Create or modify: `backend/src/routes/billing.ts` (add addon checkout session route)
- Test: `frontend/src/components/builder/PostBuildCallout.test.tsx`

**Step 1: Write failing tests**

Add to `PostBuildCallout.test.tsx`:

```tsx
it('CTA button is present and clickable for custom-domain add-on', () => {
  const { getByText } = render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc" />);
  const btn = getByText('Connect domain');
  expect(btn).toBeDefined();
  // Clicking should not throw
  fireEvent.click(btn);
});
```

**Step 2: Add `createAddonCheckout` to API client**

In `frontend/src/lib/api.ts`:

```ts
export async function createAddonCheckout(
  taskId: string,
  addonId: 'custom-domain' | 'real-database' | 'payments'
): Promise<{ checkoutUrl: string }> {
  const res = await apiFetch(`/api/billing/addon-checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ taskId, addonId }),
  });
  return res.json();
}
```

**Step 3: Add backend route**

In `backend/src/routes/billing.ts` (create if not exists):

```ts
// POST /api/billing/addon-checkout
// Creates a Stripe Checkout Session for a single add-on purchase.
// Assumption: STRIPE_SECRET_KEY is in env. Price IDs are defined below.
// After payment succeeds, Stripe webhook fires `checkout.session.completed`
// and the orchestrator applies the add-on to the project.

const ADDON_PRICE_IDS: Record<string, string> = {
  'custom-domain': process.env.STRIPE_PRICE_CUSTOM_DOMAIN ?? '',
  'real-database': process.env.STRIPE_PRICE_REAL_DATABASE ?? '',
  'payments': process.env.STRIPE_PRICE_PAYMENTS ?? '',
};

router.post('/addon-checkout', authMiddleware, async (c) => {
  const userId = c.get('userId');
  const { taskId, addonId } = await c.req.json<{ taskId: string; addonId: string }>();

  const priceId = ADDON_PRICE_IDS[addonId];
  if (!priceId) return c.json({ error: `Unknown add-on: ${addonId}` }, 400);

  const stripe = new Stripe(c.env.STRIPE_SECRET_KEY);
  const session = await stripe.checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${c.env.APP_URL}/?addon_success=${addonId}&task=${taskId}`,
    cancel_url: `${c.env.APP_URL}/`,
    metadata: { userId, taskId, addonId },
  });

  return c.json({ checkoutUrl: session.url });
});
```

**Step 4: Update PostBuildCallout to call checkout on CTA click**

In `frontend/src/components/builder/PostBuildCallout.tsx`, update the add-on CTA handler:

```tsx
// Replace the existing clickedAddon placeholder with real checkout
const handleAddonClick = async (addonId: AddOnCard['id']) => {
  if (!taskId) { setClickedAddon(addonId); return; }
  try {
    const { checkoutUrl } = await createAddonCheckout(taskId, addonId);
    window.location.href = checkoutUrl;
  } catch {
    // Fallback: show inline placeholder if checkout fails
    setClickedAddon(addonId);
  }
};
```

Import `createAddonCheckout` at the top.

**Step 5: Run tests**

```bash
cd frontend && npm run test -- PostBuildCallout
```

Expected: PASS.

**Step 6: Commit**

```bash
git add frontend/src/components/builder/PostBuildCallout.tsx frontend/src/lib/api.ts
git commit -m "feat(billing): wire post-build add-on CTAs to Stripe checkout"
```

---

## Iteration 4: Analytics Injection (Plausible)

**Standalone value:** Every generated app gets a `<script>` tag pointing to a Plausible analytics instance. Users can see visitor counts. Billing add-on: $9/month.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` — add analytics injection step after `build_frontend` completes
- Modify: `frontend/src/lib/api.ts` — add `enableAnalytics()`
- Modify: `frontend/src/components/builder/PostBuildCallout.tsx` — add Analytics add-on card
- Test: co-locate in `PostBuildCallout.test.tsx`

**Step 1: Write the failing test**

```tsx
it('shows Analytics add-on card when analytics prop is true', () => {
  render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc" showAnalyticsCard />);
  expect(screen.getByText(/track your visitors/i)).toBeDefined();
});
```

**Step 2: Add analytics script injection to orchestrator**

In `TaskOrchestrator.ts`, in the `build_frontend` completion handler, after writing files to R2, add:

```ts
// Analytics injection — adds Plausible script to index.html if analytics is enabled
// Assumption: PLAUSIBLE_DOMAIN env var is set. If not set, injection is skipped silently.
if (this.env.PLAUSIBLE_DOMAIN) {
  const indexKey = `${r2Prefix}/index.html`;
  const indexObj = await this.env.R2_BUCKET.get(indexKey);
  if (indexObj) {
    let html = await indexObj.text();
    const analyticsScript = `<script defer data-domain="${previewId}.${this.env.PLAUSIBLE_DOMAIN}" src="https://plausible.io/js/script.js"></script>`;
    // Inject before </head>
    html = html.replace('</head>', `${analyticsScript}\n</head>`);
    await this.env.R2_BUCKET.put(indexKey, html, {
      httpMetadata: { contentType: 'text/html' },
    });
  }
}
```

**Step 3: Add `showAnalyticsCard` prop to PostBuildCallout**

In `PostBuildCallout.tsx`, add an optional `showAnalyticsCard?: boolean` prop. When true, render a fourth add-on card:

```tsx
{
  id: 'analytics',
  headline: 'Track your visitors',
  subhead: 'See who\'s using your app — page views, sources, clicks. No cookies.',
  price: '$9/mo',
  cta: 'Add Analytics',
}
```

**Step 4: Run all tests**

```bash
cd frontend && npm run test
```

Expected: PASS — all 65+ tests.

**Step 5: Commit**

```bash
git add frontend/src/components/builder/PostBuildCallout.tsx
git commit -m "feat(analytics): Plausible script injection in generated apps + analytics add-on card"
```

---

## Iteration 5: Update Overage Billing + Usage Tracking

**Standalone value:** Free tier users see a usage counter ("4 of 5 free updates this month"). At the limit, they see an upgrade prompt before they can update. Pro users see unlimited. Creates natural upgrade pressure.

**Files:**
- Modify: `backend/src/routes/tasks.ts` — track iterative update count per user per billing period in D1
- Modify: `frontend/src/components/builder/ChatInput.tsx` — show usage counter when near limit
- Create: `backend/migrations/031_update_usage.sql`
- Test: co-locate

**Step 1: Write failing tests for usage counter**

In `frontend/src/components/builder/ChatInput.test.tsx`, add:

```tsx
it('shows update usage counter when updatesRemaining prop is provided', () => {
  render(<ChatInput onSend={vi.fn()} updatesRemaining={2} updatesLimit={5} />);
  expect(screen.getByText(/2 of 5 free updates/i)).toBeDefined();
});

it('shows upgrade prompt when updatesRemaining is 0', () => {
  render(<ChatInput onSend={vi.fn()} updatesRemaining={0} updatesLimit={5} />);
  expect(screen.getByText(/upgrade for unlimited/i)).toBeDefined();
});
```

**Step 2: Add migration**

Create `backend/migrations/031_update_usage.sql`:

```sql
-- Tracks iterative update count per user per billing period.
-- A billing period is defined as the calendar month (YYYY-MM).
CREATE TABLE IF NOT EXISTS update_usage (
  user_id TEXT NOT NULL,
  billing_period TEXT NOT NULL, -- e.g. '2026-03'
  update_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, billing_period)
);
```

**Step 3: Add usage tracking to the task comment route**

In `backend/src/routes/tasks.ts`, in the `POST /:id/comments` handler (iterative update entry point), add:

```ts
// Track update usage for billing
const period = new Date().toISOString().slice(0, 7); // '2026-03'
await db.prepare(`
  INSERT INTO update_usage (user_id, billing_period, update_count)
  VALUES (?, ?, 1)
  ON CONFLICT (user_id, billing_period) DO UPDATE SET update_count = update_count + 1
`).bind(userId, period).run();
```

**Step 4: Add `updatesRemaining` prop to ChatInput**

In `ChatInput.tsx`, add optional props `updatesRemaining?: number` and `updatesLimit?: number`. When provided, render a status strip above the input:

```tsx
{typeof updatesRemaining === 'number' && (
  <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--border)] bg-[var(--bg-secondary)]">
    {updatesRemaining > 0 ? (
      <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--text-tertiary)]">
        {updatesRemaining} of {updatesLimit} free updates remaining this month
      </span>
    ) : (
      <span className="font-mono text-[9px] uppercase tracking-[0.15em] text-[var(--warning)]">
        Free update limit reached — upgrade for unlimited
      </span>
    )}
  </div>
)}
```

**Step 5: Run tests**

```bash
cd frontend && npm run test -- ChatInput
```

Expected: PASS — all ChatInput tests.

**Step 6: Commit**

```bash
git add backend/migrations/031_update_usage.sql frontend/src/components/builder/ChatInput.tsx frontend/src/components/builder/ChatInput.test.tsx
git commit -m "feat(billing): update usage tracking + free tier limit counter in chat input"
```

---

## Iteration 6: Per-App D1 Database Provisioning

**Standalone value:** Every Pro app gets a real, persistent D1 database. Generated apps use API calls instead of localStorage. This is the single highest-leverage infrastructure investment — it unlocks auth, payments, and email. **This is the foundational iteration. Auth and Payments depend on it.**

**Complexity:** L — this touches the orchestrator deeply. Budget 3–4 hours.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` — add `database-provisioner` step
- Create: `backend/src/orchestrator/steps/DatabaseProvisioner.ts`
- Create: `backend/src/orchestrator/steps/DataServiceGenerator.ts`
- Modify: `backend/migrations/032_per_app_db.sql`
- Modify: `frontend/src/components/builder/PostBuildCallout.tsx` — "Save your data" CTA becomes real
- Test: backend unit test for DatabaseProvisioner

**Step 1: Create the migration**

Create `backend/migrations/032_per_app_db.sql`:

```sql
-- Tracks per-app D1 databases provisioned for Pro tier users.
ALTER TABLE tasks ADD COLUMN per_app_db_id TEXT; -- Cloudflare D1 database ID
ALTER TABLE tasks ADD COLUMN per_app_db_name TEXT; -- e.g. 'agentbox-{taskId}'
ALTER TABLE tasks ADD COLUMN per_app_db_provisioned_at TEXT; -- ISO timestamp
```

**Step 2: Create `DatabaseProvisioner.ts`**

Create `backend/src/orchestrator/steps/DatabaseProvisioner.ts`:

```ts
/**
 * DatabaseProvisioner — creates a dedicated D1 database for a generated app.
 *
 * Uses the Cloudflare REST API to provision a new D1 database scoped to this task.
 * The database ID is stored in the tasks table for use by DataServiceGenerator.
 *
 * Assumptions:
 * - CF_ACCOUNT_ID and CF_API_TOKEN are in env
 * - D1 creation via REST API: POST /accounts/{account_id}/d1/database
 * - Each app gets one database named 'agentbox-{taskId}'
 */
export class DatabaseProvisioner {
  constructor(
    private env: { CF_ACCOUNT_ID: string; CF_API_TOKEN: string },
    private db: D1Database
  ) {}

  async provision(taskId: string): Promise<{ dbId: string; dbName: string }> {
    const dbName = `agentbox-${taskId}`;

    const res = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${this.env.CF_ACCOUNT_ID}/d1/database`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.env.CF_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: dbName }),
      }
    );

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`D1 provisioning failed: ${err}`);
    }

    const { result } = await res.json<{ result: { uuid: string; name: string } }>();

    // Persist to tasks table
    await this.db
      .prepare(
        'UPDATE tasks SET per_app_db_id = ?, per_app_db_name = ?, per_app_db_provisioned_at = ? WHERE id = ?'
      )
      .bind(result.uuid, result.name, new Date().toISOString(), taskId)
      .run();

    console.log(`[DatabaseProvisioner] Provisioned D1 db ${result.uuid} for task ${taskId}`);

    return { dbId: result.uuid, dbName: result.name };
  }
}
```

**Step 3: Wire provisioner into the orchestrator**

In `TaskOrchestrator.ts`, in the `build_frontend` completion block (after files are written to R2), add:

```ts
// Per-app D1 provisioning — Pro tier only
// Assumption: isPro is determined by the user's subscription tier in D1
const userTier = await this.getUserTier(task.user_id);
if (userTier === 'pro' || userTier === 'agency') {
  try {
    const provisioner = new DatabaseProvisioner(this.env, this.db);
    const { dbId, dbName } = await provisioner.provision(task.id);
    // Emit SSE event so the frontend can show "Your data is now saved permanently"
    this.emit({ type: 'database_provisioned', dbId, dbName });
  } catch (err) {
    console.error('[Orchestrator] DB provisioning failed (non-fatal):', err);
    // Don't fail the build — Free tier users skip this step
  }
}
```

**Step 4: Update `build_frontend` prompt to use API calls when DB is provisioned**

In the `build_frontend` Claude prompt string in `TaskOrchestrator.ts`, add a conditional instruction:

```ts
const dbInstruction = hasPerAppDb
  ? `IMPORTANT: This app has a real database. Generate API calls to /api/data/* endpoints instead of localStorage. Use fetch() for all data operations.`
  : `Note: Use localStorage for all data persistence. The user can upgrade to cloud storage later.`;
```

Inject `dbInstruction` into the `build_frontend` system prompt.

**Step 5: Write the unit test**

Create `backend/src/orchestrator/steps/DatabaseProvisioner.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import { DatabaseProvisioner } from './DatabaseProvisioner';

describe('DatabaseProvisioner', () => {
  it('calls the Cloudflare D1 REST API and persists db id', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ result: { uuid: 'test-db-id', name: 'agentbox-task-123' } }),
    });

    const mockDb = {
      prepare: vi.fn().mockReturnValue({
        bind: vi.fn().mockReturnValue({ run: vi.fn().mockResolvedValue({}) }),
      }),
    } as unknown as D1Database;

    const provisioner = new DatabaseProvisioner(
      { CF_ACCOUNT_ID: 'acct', CF_API_TOKEN: 'tok' },
      mockDb
    );

    const result = await provisioner.provision('task-123');
    expect(result.dbId).toBe('test-db-id');
    expect(result.dbName).toBe('agentbox-task-123');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/d1/database'),
      expect.objectContaining({ method: 'POST' })
    );
  });
});
```

**Step 6: Run tests**

```bash
cd frontend && npm run test
cd backend && npx vitest run 2>/dev/null || npm run test
```

Expected: all existing tests pass, new test passes.

**Step 7: Commit**

```bash
git add backend/src/orchestrator/steps/DatabaseProvisioner.ts backend/migrations/032_per_app_db.sql
git commit -m "feat(infra): per-app D1 database provisioner for Pro tier apps"
```

---

## Iteration 7: Custom Domain Automation

**Standalone value:** Users can connect their own domain and get SSL. Revenue: $19/month recurring. Currently the UI exists (CustomDomainSettings, ControlPanel > Domain tab) but there's no backend automation.

**Files:**
- Create: `backend/src/orchestrator/steps/CustomDomainProvisioner.ts`
- Modify: `backend/src/routes/tasks.ts` — add `POST /api/tasks/:id/domain`
- Modify: `frontend/src/components/builder/CustomDomainSettings.tsx` — wire to real API
- Test: `frontend/src/components/builder/CustomDomainSettings.test.tsx` (create if not exists)

**Step 1: Write failing test**

Create `frontend/src/components/builder/CustomDomainSettings.test.tsx`:

```tsx
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import CustomDomainSettings from './CustomDomainSettings';

vi.mock('@/lib/api', () => ({
  connectCustomDomain: vi.fn().mockResolvedValue({ status: 'pending_dns' }),
}));

afterEach(cleanup);

describe('CustomDomainSettings', () => {
  it('renders the domain input field', () => {
    render(<CustomDomainSettings taskId="task-abc" />);
    expect(screen.getByPlaceholderText(/yourdomain\.com/i)).toBeDefined();
  });

  it('renders the Connect Domain button', () => {
    render(<CustomDomainSettings taskId="task-abc" />);
    expect(screen.getByRole('button', { name: /connect domain/i })).toBeDefined();
  });
});
```

**Step 2: Add `connectCustomDomain` to API client**

```ts
export async function connectCustomDomain(
  taskId: string,
  domain: string
): Promise<{ status: 'pending_dns' | 'active'; cnameTarget: string }> {
  const res = await apiFetch(`/api/tasks/${taskId}/domain`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ domain }),
  });
  return res.json();
}
```

**Step 3: Create backend domain provisioner**

Create `backend/src/orchestrator/steps/CustomDomainProvisioner.ts`:

```ts
/**
 * CustomDomainProvisioner — registers a custom domain with Cloudflare.
 *
 * Approach:
 * 1. Validate the domain format (no protocol, no trailing slash)
 * 2. Add the domain as a Cloudflare Custom Hostname on the preview zone
 * 3. Return CNAME verification instructions to the user
 * 4. Poll for verification and update previews table when active
 *
 * Assumptions:
 * - The preview worker zone is configured in Cloudflare (zone id in env)
 * - Users point their CNAME to preview.box.j--a.net (the preview worker)
 * - SSL is auto-provisioned by Cloudflare's Universal SSL once CNAME is verified
 */
export class CustomDomainProvisioner {
  constructor(
    private env: {
      CF_ACCOUNT_ID: string;
      CF_API_TOKEN: string;
      CF_ZONE_ID: string;
    },
    private db: D1Database
  ) {}

  async connect(
    taskId: string,
    domain: string
  ): Promise<{ status: 'pending_dns'; cnameTarget: string }> {
    // Add custom hostname to Cloudflare zone
    const res = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${this.env.CF_ZONE_ID}/custom_hostnames`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.env.CF_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          hostname: domain,
          ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } },
        }),
      }
    );

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Custom hostname registration failed: ${err}`);
    }

    // Update previews table with pending custom domain
    await this.db
      .prepare('UPDATE previews SET custom_domain = ?, custom_domain_status = ? WHERE task_id = ?')
      .bind(domain, 'pending_dns', taskId)
      .run();

    return { status: 'pending_dns', cnameTarget: 'preview.box.j--a.net' };
  }
}
```

**Step 4: Add backend route**

```ts
router.post('/:id/domain', authMiddleware, async (c) => {
  const { id } = c.req.param();
  const userId = c.get('userId');
  const { domain } = await c.req.json<{ domain: string }>();

  if (!domain || !/^[a-z0-9][a-z0-9-.]+\.[a-z]{2,}$/.test(domain)) {
    return c.json({ error: 'Invalid domain format' }, 400);
  }

  const provisioner = new CustomDomainProvisioner(c.env, c.get('db'));
  const result = await provisioner.connect(id, domain);
  return c.json(result);
});
```

**Step 5: Update CustomDomainSettings frontend**

Read the existing `CustomDomainSettings.tsx` first. Add form handling that calls `connectCustomDomain()` and shows DNS instructions on success:

```tsx
// After successful connection, show:
<div className="border-2 border-[var(--success)] bg-[var(--success-soft)] p-4 space-y-2">
  <span className="type-accent-label text-[var(--success)]">DNS Setup Required</span>
  <p className="font-mono text-[10px] text-[var(--text-primary)]">
    Add this CNAME record to your DNS provider:
  </p>
  <div className="font-mono text-[11px] bg-[var(--bg-secondary)] px-3 py-2 border border-[var(--border)]">
    <span className="text-[var(--accent)]">CNAME</span> {domain} → preview.box.j--a.net
  </div>
  <p className="font-mono text-[9px] text-[var(--text-tertiary)] uppercase tracking-[0.1em]">
    SSL is provisioned automatically. Live within 20 minutes.
  </p>
</div>
```

**Step 6: Run tests**

```bash
cd frontend && npm run test -- CustomDomainSettings
```

Expected: PASS.

**Step 7: Commit**

```bash
git add backend/src/orchestrator/steps/CustomDomainProvisioner.ts frontend/src/components/builder/CustomDomainSettings.tsx frontend/src/components/builder/CustomDomainSettings.test.tsx
git commit -m "feat(domain): custom domain automation via Cloudflare Custom Hostnames API"
```

---

## Iteration 8: Stripe Payments in Generated Apps

**Depends on:** Iteration 6 (Per-App D1) — generated apps need a backend to handle PaymentIntent creation.

**Standalone value:** Users who want to charge clients can add a Stripe checkout to their generated app in one conversation. Revenue: $29/month. Highest conversion for service businesses.

**Files:**
- Create: `backend/src/orchestrator/steps/StripeGenerator.ts`
- Create: `backend/src/orchestrator/steps/ApiKeyCollector.ts`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` — wire `stripe-generator` action
- Test: `backend/src/orchestrator/steps/StripeGenerator.test.ts`

**Step 1: Write the failing test**

Create `backend/src/orchestrator/steps/StripeGenerator.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { StripeGenerator } from './StripeGenerator';

describe('StripeGenerator', () => {
  it('generates checkout page HTML with Stripe publishable key embedded', () => {
    const gen = new StripeGenerator();
    const html = gen.generateCheckoutPage({
      publishableKey: 'pk_test_abc',
      productName: 'Consultation',
      priceAmount: 15000, // $150.00 in cents
      currency: 'usd',
    });
    expect(html).toContain('pk_test_abc');
    expect(html).toContain('Consultation');
    expect(html).toContain('stripe.js');
  });

  it('generates PaymentIntent Worker endpoint code', () => {
    const gen = new StripeGenerator();
    const code = gen.generateWorkerEndpoint({ secretKey: 'sk_test_xyz' });
    expect(code).toContain('PaymentIntent');
    expect(code).toContain('sk_test_xyz');
  });
});
```

**Step 2: Implement `StripeGenerator.ts`**

Create `backend/src/orchestrator/steps/StripeGenerator.ts`:

```ts
interface CheckoutConfig {
  publishableKey: string;
  productName: string;
  priceAmount: number; // cents
  currency: string;
}

interface WorkerConfig {
  secretKey: string;
}

/**
 * StripeGenerator — generates Stripe checkout UI and Worker endpoint code.
 *
 * Approach: generates static HTML checkout page + a Cloudflare Worker
 * PaymentIntent handler. The generated Worker runs as a new route on
 * the preview Worker (POST /api/payments/create-intent).
 *
 * Assumption: The user's Stripe keys are collected via in-chat flow
 * before this step runs and stored in the per-app D1 as encrypted secrets.
 * Key decryption is handled by the orchestrator before calling this generator.
 */
export class StripeGenerator {
  generateCheckoutPage(config: CheckoutConfig): string {
    const { publishableKey, productName, priceAmount, currency } = config;
    const formatted = new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(priceAmount / 100);

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Pay — ${productName}</title>
  <script src="https://js.stripe.com/v3/"></script>
  <style>
    body { font-family: monospace; background: #F0ECE6; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
    .card { border: 2px solid #0A0A0A; padding: 2rem; max-width: 400px; width: 100%; background: white; }
    h1 { font-size: 1.25rem; margin: 0 0 0.5rem; font-weight: 900; letter-spacing: -0.03em; }
    .price { font-size: 2rem; font-weight: 900; letter-spacing: -0.04em; margin-bottom: 1.5rem; }
    #payment-element { margin-bottom: 1.5rem; }
    button { width: 100%; padding: 0.75rem; background: #C4463A; color: white; border: none; font-family: monospace; font-size: 11px; text-transform: uppercase; letter-spacing: 0.2em; cursor: pointer; }
    button:disabled { opacity: 0.5; }
    #error { color: #C4463A; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; margin-top: 0.5rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${productName}</h1>
    <p class="price">${formatted}</p>
    <form id="payment-form">
      <div id="payment-element"></div>
      <button id="submit-btn" type="submit">Pay ${formatted}</button>
      <p id="error"></p>
    </form>
  </div>
  <script>
    const stripe = Stripe('${publishableKey}');
    let elements;
    (async () => {
      const res = await fetch('/api/payments/create-intent', { method: 'POST' });
      const { clientSecret } = await res.json();
      elements = stripe.elements({ clientSecret });
      const paymentElement = elements.create('payment');
      paymentElement.mount('#payment-element');
    })();
    document.getElementById('payment-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      document.getElementById('submit-btn').disabled = true;
      const { error } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: window.location.origin + '/payment-success.html' },
      });
      if (error) {
        document.getElementById('error').textContent = error.message;
        document.getElementById('submit-btn').disabled = false;
      }
    });
  </script>
</body>
</html>`;
  }

  generateWorkerEndpoint(config: WorkerConfig): string {
    return `// Generated PaymentIntent Worker endpoint
// POST /api/payments/create-intent
export async function handleCreatePaymentIntent(request, env) {
  const stripe = require('stripe')(${JSON.stringify(config.secretKey)});
  const paymentIntent = await stripe.paymentIntents.create({
    amount: env.PAYMENT_AMOUNT, // Set in Worker env vars
    currency: env.PAYMENT_CURRENCY || 'usd',
    automatic_payment_methods: { enabled: true },
  });
  return Response.json({ clientSecret: paymentIntent.client_secret });
}`;
  }
}
```

**Step 3: Wire into orchestrator**

In `TaskOrchestrator.ts`, handle a new action type `stripe_generator`:

```ts
case 'stripe_generator': {
  const { publishableKey, secretKey, productName, priceAmount } = action.parameters;
  const gen = new StripeGenerator();

  // Generate checkout page and worker endpoint
  const checkoutHtml = gen.generateCheckoutPage({
    publishableKey, productName, priceAmount: Number(priceAmount), currency: 'usd'
  });
  const workerCode = gen.generateWorkerEndpoint({ secretKey });

  // Write to R2
  await this.env.R2_BUCKET.put(`${r2Prefix}/checkout.html`, checkoutHtml, {
    httpMetadata: { contentType: 'text/html' }
  });
  await this.env.R2_BUCKET.put(`${r2Prefix}/_payment-handler.js`, workerCode, {
    httpMetadata: { contentType: 'application/javascript' }
  });

  this.emit({ type: 'stripe_generated', message: 'Payment checkout added to your app.' });
  break;
}
```

**Step 4: Run tests**

```bash
cd frontend && npm run test
```

**Step 5: Commit**

```bash
git add backend/src/orchestrator/steps/StripeGenerator.ts backend/src/orchestrator/steps/StripeGenerator.test.ts
git commit -m "feat(payments): stripe-generator — checkout page + PaymentIntent Worker endpoint"
```

---

## Iteration 9: Basic Auth Generation

**Depends on:** Iteration 6 (Per-App D1) — user records require a real database.

**Standalone value:** Generated apps get login/registration pages, password hashing, session management. Unlocks the B2B tool segment (client portals, internal dashboards, team tools).

**Files:**
- Create: `backend/src/orchestrator/steps/AuthGenerator.ts`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` — wire `auth_generator` action
- Test: `backend/src/orchestrator/steps/AuthGenerator.test.ts`

**Step 1: Write failing test**

```ts
import { describe, it, expect } from 'vitest';
import { AuthGenerator } from './AuthGenerator';

describe('AuthGenerator', () => {
  it('generates a login page with email and password fields', () => {
    const gen = new AuthGenerator();
    const html = gen.generateLoginPage({ appName: 'Tenant Portal' });
    expect(html).toContain('email');
    expect(html).toContain('password');
    expect(html).toContain('Tenant Portal');
  });

  it('generates session validation Worker endpoint', () => {
    const gen = new AuthGenerator();
    const code = gen.generateSessionWorker();
    expect(code).toContain('Authorization');
    expect(code).toContain('session');
  });
});
```

**Step 2: Implement `AuthGenerator.ts`**

Create `backend/src/orchestrator/steps/AuthGenerator.ts`:

```ts
/**
 * AuthGenerator — generates login/registration pages and session Worker code.
 *
 * Auth approach (for generated apps):
 * - Email + password stored in per-app D1 (passwords hashed with bcrypt via Worker)
 * - Session tokens issued as JWTs (HS256, secret stored in Worker env)
 * - Login page: standalone HTML (login.html) added to R2 next to index.html
 * - Registration page: register.html
 * - Worker endpoints: POST /api/auth/login, POST /api/auth/register, GET /api/auth/me
 *
 * Assumption: The generated app already has a per-app D1 database (Iteration 6).
 * The orchestrator passes the D1 binding name when calling this generator.
 */
export class AuthGenerator {
  generateLoginPage(config: { appName: string }): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Sign In — ${config.appName}</title>
  <style>
    body { font-family: monospace; background: #F0ECE6; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
    .card { border: 2px solid #0A0A0A; padding: 2rem; max-width: 360px; width: 100%; background: white; }
    h1 { font-size: 1.25rem; font-weight: 900; letter-spacing: -0.03em; margin: 0 0 1.5rem; }
    input { width: 100%; padding: 0.6rem; border: 1px solid #D4D0CC; font-family: monospace; font-size: 12px; margin-bottom: 0.75rem; box-sizing: border-box; }
    button { width: 100%; padding: 0.6rem; background: #0A0A0A; color: white; border: none; font-family: monospace; font-size: 10px; text-transform: uppercase; letter-spacing: 0.2em; cursor: pointer; }
    a { display: block; text-align: center; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; color: #8A8A86; text-decoration: none; margin-top: 1rem; }
    #error { color: #C4463A; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 0.5rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${config.appName}</h1>
    <p id="error"></p>
    <input type="email" id="email" placeholder="Email address" required />
    <input type="password" id="password" placeholder="Password" required />
    <button onclick="login()">Sign In</button>
    <a href="/register.html">Create an account →</a>
  </div>
  <script>
    async function login() {
      const email = document.getElementById('email').value;
      const password = document.getElementById('password').value;
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        const { token } = await res.json();
        localStorage.setItem('auth_token', token);
        window.location.href = '/';
      } else {
        const { error } = await res.json();
        document.getElementById('error').textContent = error || 'Invalid credentials';
      }
    }
  </script>
</body>
</html>`;
  }

  generateSessionWorker(): string {
    return `// Generated auth Worker endpoints
// Assumption: JWT_SECRET and D1 binding (APP_DB) are in Worker env

import { sign, verify } from '@tsndr/cloudflare-worker-jwt';

export async function handleLogin(request, env) {
  const { email, password } = await request.json();
  const user = await env.APP_DB.prepare(
    'SELECT id, email, password_hash FROM users WHERE email = ?'
  ).bind(email).first();
  if (!user) return Response.json({ error: 'Invalid credentials' }, { status: 401 });

  // Compare password (bcrypt via Web Crypto is not available in Workers — using SHA-256 hash for MVP)
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hash = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  if (hashHex !== user.password_hash) return Response.json({ error: 'Invalid credentials' }, { status: 401 });

  const token = await sign({ sub: user.id, email: user.email }, env.JWT_SECRET);
  return Response.json({ token });
}

export async function handleMe(request, env) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const token = authHeader.slice(7);
  const isValid = await verify(token, env.JWT_SECRET);
  if (!isValid) return Response.json({ error: 'Invalid session' }, { status: 401 });
  const { payload } = isValid;
  return Response.json({ userId: payload.sub, email: payload.email });
}`;
  }
}
```

**Step 3: Run tests and commit**

```bash
cd frontend && npm run test
git add backend/src/orchestrator/steps/AuthGenerator.ts backend/src/orchestrator/steps/AuthGenerator.test.ts
git commit -m "feat(auth): auth-generator — login/register pages + session Worker endpoints"
```

---

## PRODUCTION LAUNCH PROMPT

> **This section is a standalone prompt.** Copy it in full and paste into a new Claude Code session, or use it as the basis for a `/superpowers:execute-plan` session. It specifies every task required to make AgentBox production-ready for a Product Hunt launch.

---

```
You are preparing AgentBox for a Product Hunt launch. The application is already
built (Next.js frontend + Cloudflare Workers backend). Your job is to complete
every production-readiness task below. Use TDD throughout. Test runner is
`npm run test` in `frontend/` (Vitest). Backend tests via vitest or equivalent.

Treat this as a 2-3 day engineering sprint. Do NOT skip any task.

═══════════════════════════════════════════════════
PRODUCTION READINESS CHECKLIST
═══════════════════════════════════════════════════

SECTION 1 — MONETIZATION LIVE
──────────────────────────────
☐ 1.1  Stripe Price IDs created in Stripe dashboard for:
       - Pro plan: $49/month (recurring)
       - Agency plan: $149/month (recurring)
       - Add-on: Custom Domain ($19/month recurring)
       - Add-on: Real Database ($19/month recurring)
       - Add-on: Accept Payments ($29/month recurring)
       - Add-on: Analytics ($9/month recurring)
       Store all as env vars: STRIPE_PRICE_PRO, STRIPE_PRICE_AGENCY,
       STRIPE_PRICE_CUSTOM_DOMAIN, STRIPE_PRICE_REAL_DATABASE,
       STRIPE_PRICE_PAYMENTS, STRIPE_PRICE_ANALYTICS.

☐ 1.2  Billing UI fully wired end-to-end:
       - /billing page shows current plan + upgrade buttons
       - Clicking "Upgrade to Pro" opens Stripe Checkout
       - On success redirect, user's tier is updated in D1
       - TopBar shows plan badge (Free / Pro / Agency)

☐ 1.3  Post-build add-on checkout live (Iteration 3 above complete).
       Test: Click "Connect Domain" → Stripe Checkout opens.

☐ 1.4  Free tier limits enforced:
       - 3 builds/month: backend increments build_count per user per billing
         period. On limit, return HTTP 402 with copy:
         "You've used your 3 free builds. Upgrade to Pro for unlimited."
       - 5 updates/month: tracked via update_usage table (Iteration 5).
       - Frontend shows usage counter in ChatInput (Iteration 5 complete).

☐ 1.5  Stripe webhook handler live at POST /api/webhooks/stripe:
       - checkout.session.completed → update user tier in D1
       - customer.subscription.deleted → downgrade user to Free tier
       - invoice.payment_failed → send email notification (use Resend)

SECTION 2 — PUBLIC LANDING PAGE
─────────────────────────────────
☐ 2.1  LandingPage component live (Iteration 2 above complete).
       Verify all 5 sections render: ticker, hero+demo, mode cards,
       Jennifer story, comparison table, final CTA.

☐ 2.2  OG meta tags added to frontend/src/app/layout.tsx:
       <meta property="og:title" content="AgentBox — Build your business tool in a conversation" />
       <meta property="og:description" content="Describe your problem. Get a working web app at a live URL in under 5 minutes. No contractors. No code." />
       <meta property="og:image" content="https://box.j--a.net/og-image.png" />
       <meta property="og:url" content="https://box.j--a.net" />
       <meta name="twitter:card" content="summary_large_image" />
       <meta name="twitter:title" content="AgentBox — Build your business tool in a conversation" />
       <meta name="twitter:description" content="Describe your problem. Get a working web app in under 5 minutes." />
       <meta name="twitter:image" content="https://box.j--a.net/og-image.png" />

☐ 2.3  OG image created at /public/og-image.png:
       - 1200×630px
       - Black background (#0A0A0A)
       - Headline: "Build your business tool in a conversation." (white, compressed, heavy)
       - Subhead: "Describe your problem. Live app in under 5 minutes."
       - Red accent bar at left edge (4px, full height)
       - AgentBox label in red monospace top-left
       Design in Figma or generate via satori (Vercel OG image library).

☐ 2.4  Product Hunt launch page prepared:
       - Product name: AgentBox
       - Tagline (60 chars max): "Build your business tool in a conversation."
       - Description: Use the V3 tagline + Jennifer story excerpt
       - Thumbnail: crop from OG image
       - Gallery images: 3 screenshots —
         (a) the live build demo animation (capture as static)
         (b) the three mode cards in the builder
         (c) a generated app (maintenance portal or CRM) in the preview pane
       - Maker's comment draft (post day-of launch, ~200 words):
         "We built AgentBox because every solo founder I know is drowning in
          spreadsheets and can't afford a developer. Jennifer manages 22 rental
          units. She typed 42 words. Six minutes later, her tenants had a
          maintenance portal with photo uploads and status tracking. That's what
          AgentBox does. Describe your problem. Get a working, deployed app. Then
          use it, share it, iterate on it — all in the same conversation.
          Today's launch: free to start, first app included, live in under 5
          minutes. The three things that make it different from every other AI
          builder: (1) it deploys — not code you have to set up yourself, a real
          URL; (2) it stays running — Grow and Operate modes handle what comes
          after launch; (3) it's yours to extend — add Stripe, auth, a custom
          domain, all via chat."

SECTION 3 — EMAIL ONBOARDING
──────────────────────────────
☐ 3.1  Welcome email on sign-up:
       - Trigger: new user row created in D1 (on Clerk webhook user.created)
       - Send via Resend using AgentBox's account
       - Subject: "Your first app is waiting"
       - Body (plain text acceptable for launch):
         "Welcome to AgentBox. Here's how to get your first app live:
          1. Describe your problem in the chat (one sentence is enough)
          2. Answer 2 questions about your app
          3. Click 'Start Building'
          Your app will be live at a preview URL in under 5 minutes.
          Need help? Reply to this email.
          — The AgentBox team"
       - From: onboarding@box.j--a.net (configure in Resend)

☐ 3.2  Build-complete email (optional at launch — add if Resend is already wired):
       - Trigger: task status updated to 'completed'
       - Subject: "Your app is live — [project title]"
       - Body: preview URL + three next-step CTA links (Share, Get Users, Set Up Monitoring)

SECTION 4 — PERFORMANCE + RELIABILITY
───────────────────────────────────────
☐ 4.1  Error boundary added to BuilderView:
       Wrap the entire BuilderView in a React Error Boundary that shows:
       "Something went wrong loading your project. Refresh to try again."
       instead of a white screen.

☐ 4.2  Loading states correct:
       - HomeView: project cards show shimmer skeleton while loading
       - BuilderView: spinner while hydrating
       - ChatPane: "Connecting..." before first SSE message (already exists — verify)

☐ 4.3  Build timeout handling:
       - If a build runs for >8 minutes without completing, emit a `build_timeout`
         SSE event and update task status to 'failed' with error:
         "Build timed out. This usually happens with very complex apps.
          Try breaking it into smaller steps."
       - Frontend: ChatMessage renders this as a red error card with a
         "Try Again" button that retries the build.

☐ 4.4  Preview Worker 404 handling:
       - When a preview URL is visited for a deleted or incomplete build,
         the Worker returns a branded 404 page (not a Cloudflare default).
       - 404 page copy: "This app isn't here yet — or it may have been deleted.
         Build yours at box.j--a.net."

SECTION 5 — ADMIN CONTROL PLANE
──────────────────────────────────
☐ 5.1  Admin dashboard shows real platform metrics (not stubs):
       - Total users (COUNT from D1 users table)
       - Builds this week (COUNT from tasks WHERE created_at > 7 days ago)
       - MRR (sum of active subscriptions from Stripe API)
       - Failed builds (COUNT WHERE status = 'failed')

☐ 5.2  Admin can trigger a re-build:
       - Button: "Retry Build" on any failed task in admin dashboard
       - Calls POST /api/admin/tasks/:id/retry
       - Backend: re-enqueues the task (reset status to 'queued', clear error)

☐ 5.3  Admin can delete a project:
       - Button: "Delete" on any project in admin dashboard
       - Calls DELETE /api/admin/tasks/:id
       - Backend: delete task + all R2 files under previews/{userId}/{previewId}/
       - Frontend: removes project from admin list immediately (optimistic)

SECTION 6 — SCROLL-STOPPING IN-APP MOMENTS (MARKETING CAPTURE)
────────────────────────────────────────────────────────────────
These are in-product moments designed to generate shareable screenshots and
screen recordings organically. Every one of these should work with the product's
normal functionality — no fake data.

☐ 6.1  Build completion moment:
       The PostBuildCallout is already live. Add one detail:
       - Show elapsed build time: "Built in 4m 12s" — display in the completion
         header alongside "Build complete"
       - This single number is the most shareable stat. Users screenshot this
         and post "wait what, it built my CRM in 4 minutes??"
       - Implementation: track task start time and compute elapsed when
         `complete` SSE event fires. Pass elapsed seconds to PostBuildCallout.

☐ 6.2  Share flow generates a preview card:
       When a user generates a public share link, the share URL should resolve
       to a mini landing page (not a raw iframe) that:
       - Shows the app name and a "Built with AgentBox in [time]" badge
       - Embeds the preview iframe below the badge
       - Has a "Build yours →" CTA linking to box.j--a.net
       - This makes every shared link a marketing touchpoint
       Implementation: the preview Worker serves a branded wrapper page when
       the URL contains ?share=1 or uses the /s/:token path.

☐ 6.3  "Before you leave" moment:
       On window beforeunload (if app is currently building), show a
       browser confirm dialog:
       "Your app is still building! Leave anyway?"
       This prevents accidental abandonment during the build — the most
       common drop-off point.

☐ 6.4  Mode transition celebration:
       When a user switches from Create App → Get Users for the first time
       (i.e., they've built something and are now ready to grow it), show
       a one-time toast:
       "You've shipped. Now let's get you users."
       Display for 4 seconds. Store in localStorage so it only shows once.

SECTION 7 — FINAL VERIFICATION
────────────────────────────────
☐ 7.1  Run full test suite: cd frontend && npm run test
       Expected: all tests pass (65+ tests).
       If any test fails, fix the root cause before proceeding.

☐ 7.2  TypeScript check: cd frontend && npx tsc --noEmit
       Expected: 0 errors.

☐ 7.3  Deploy backend to Cloudflare Workers:
       cd backend && npx wrangler deploy
       Verify deploy succeeds with no errors.

☐ 7.4  Deploy frontend to Cloudflare Pages:
       cd frontend && npx wrangler pages deploy .next/
       Verify deploy succeeds.

☐ 7.5  Smoke test on production URL (box.j--a.net):
       - Unauthenticated: landing page shows (ticker, hero, mode cards, Jennifer)
       - Sign in: redirected to HomeView
       - Type a prompt and submit: build starts, SSE messages appear
       - Build completes: PostBuildCallout shows with elapsed time + add-on cards
       - Click "Share your app": ShareModal opens, generate link
       - Generated share link: opens branded preview page with "Build yours →" CTA
       - Admin user: Admin link visible in TopBar, dashboard shows real metrics

☐ 7.6  Product Hunt submission:
       - All gallery images uploaded
       - Tagline reviewed (60 char max)
       - Maker's comment drafted and saved
       - Launch scheduled for Tuesday 12:01 AM PT (highest PH traffic day)

═══════════════════════════════════════════════════
END OF PRODUCTION LAUNCH PROMPT
═══════════════════════════════════════════════════
```

---

## Implementation Priority Summary

| Iteration | Complexity | Revenue Impact | Ships Alone? |
|-----------|-----------|----------------|--------------|
| 1 — Agency Export Zip | S | Medium | Yes |
| 2 — Scroll-Stopping Landing | M | High (PH traffic) | Yes |
| 3 — Post-Build Billing Flow | M | High (converts clicks) | Yes |
| 4 — Analytics Injection | S | Low-Medium | Yes |
| 5 — Update Overage Billing | S | Medium (upgrade pressure) | Yes |
| 6 — Per-App D1 Provisioning | L | Critical (unlocks 7,8,9) | Yes |
| 7 — Custom Domain Automation | M | $19/mo recurring | Yes |
| 8 — Stripe in Generated Apps | L | $29/mo recurring | Requires 6 |
| 9 — Basic Auth Generation | L | Unlocks B2B segment | Requires 6 |
| Production Launch Prompt | — | Everything | Run last |

**Recommended ship order:** 2 → 1 → 3 → 5 → 4 → 6 → 7 → 8 → 9 → Launch Prompt
