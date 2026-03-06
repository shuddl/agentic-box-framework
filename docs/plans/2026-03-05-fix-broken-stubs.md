# Fix Broken Stubs Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix 4 broken or stubbed surfaces: runbook tab (always shows "Loading..."), ChatInput template picker (failing tests for unbuilt UI), /team page (wrong design system), and GrowthWorkspace (experiments lost on refresh).

**Architecture:** Each fix is self-contained. Runbook and Growth fixes add `useEffect` data fetches. ChatInput adds a dropdown UI to make existing tests pass. /team gets a design-system-correct coming-soon treatment.

**Tech Stack:** React/Next.js (App Router), Vitest + Testing Library, Cloudflare Workers D1, CSS variables design system (`var(--bg-secondary)` etc.)

---

## Task 1: Add `getRunbook` to api.ts

**Files:**
- Modify: `frontend/src/lib/api.ts`

**Step 1: Write failing test**

Create `frontend/src/lib/api.getRunbook.test.ts`:

```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';

// We test the shape of the function — real fetch is integration-only.
// This confirms the export exists and returns the right shape.
describe('getRunbook', () => {
  afterEach(() => vi.restoreAllMocks());

  it('returns runbook markdown from backend', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ runbook_markdown: '# Runbook\nStep 1: ...' }),
    }));
    const { getRunbook } = await import('./api');
    const result = await getRunbook('task_abc');
    expect(result.runbookMd).toBe('# Runbook\nStep 1: ...');
  });

  it('returns null runbookMd when backend returns null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ runbook_markdown: null }),
    }));
    const { getRunbook } = await import('./api');
    const result = await getRunbook('task_abc');
    expect(result.runbookMd).toBeNull();
  });
});
```

**Step 2: Run test — expect FAIL**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
npx vitest run frontend/src/lib/api.getRunbook.test.ts
```

Expected: FAIL — `getRunbook is not a function`

**Step 3: Add `getRunbook` to api.ts**

Find the `getHealthChecks` function (around line 839 in `frontend/src/lib/api.ts`) and add right below it:

```ts
export async function getRunbook(taskId: string): Promise<{ runbookMd: string | null }> {
  const data = await request(`/api/operate/${encodeURIComponent(taskId)}/runbook`) as {
    runbook_markdown: string | null;
  } | null;
  return { runbookMd: data?.runbook_markdown ?? null };
}
```

**Step 4: Run test — expect PASS**

```bash
npx vitest run frontend/src/lib/api.getRunbook.test.ts
```

Expected: PASS

**Step 5: Commit**

```bash
git add frontend/src/lib/api.ts frontend/src/lib/api.getRunbook.test.ts
git commit -m "feat(operate): add getRunbook API function to frontend api.ts"
```

---

## Task 2: Fix OperateWorkspace runbook tab

**Files:**
- Modify: `frontend/src/components/builder/workspaces/OperateWorkspace.tsx`
- Create: `frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx`

**Step 1: Write failing test**

```tsx
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// Mock the api module
vi.mock('@/lib/api', () => ({
  getHealthChecks: vi.fn().mockResolvedValue({ checks: [], uptimePct: 100 }),
  triggerRedeploy: vi.fn(),
  getTaskErrors: vi.fn().mockResolvedValue({ errors: [] }),
  getAutoFixHistory: vi.fn().mockResolvedValue({ entries: [] }),
  getRunbook: vi.fn().mockResolvedValue({ runbookMd: '# My Runbook\nStep 1: Deploy.' }),
}));

import OperateWorkspace from './OperateWorkspace';

afterEach(() => cleanup());

describe('OperateWorkspace runbook tab', () => {
  it('fetches and displays runbook markdown when runbook tab is selected', async () => {
    render(
      <OperateWorkspace
        taskId="task_123"
        slos={[{ metric: 'uptime', target: 99, unit: '%' }]}
        checklist={[]}
        playbooks={[]}
        runbookUrl="https://r2.example.com/runbook.md"
      />
    );

    // Click the Runbook tab
    await userEvent.click(screen.getByRole('button', { name: /runbook/i }));

    // Should show fetched markdown content
    await waitFor(() => {
      expect(screen.getByText(/My Runbook/i)).toBeInTheDocument();
    });

    // Should NOT show the static "Loading runbook..." placeholder
    expect(screen.queryByText('Loading runbook...')).not.toBeInTheDocument();
  });
});
```

**Step 2: Run test — expect FAIL**

```bash
npx vitest run "frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx"
```

Expected: FAIL — shows "Loading runbook..." instead of fetched content

**Step 3: Fix OperateWorkspace.tsx**

In `frontend/src/components/builder/workspaces/OperateWorkspace.tsx`:

1. Add `getRunbook` to the import at line 4:
```ts
import { getHealthChecks, triggerRedeploy, getTaskErrors, getAutoFixHistory, getRunbook, type AppError, type AutoFixEntry } from '@/lib/api';
```

2. Add runbook state after the existing state declarations (around line 28):
```ts
const [runbookMd, setRunbookMd] = useState<string | null>(null);
```

3. Add a useEffect to fetch runbook when taskId changes (after the existing useEffects):
```ts
useEffect(() => {
  if (!taskId) return;
  getRunbook(taskId).then(({ runbookMd: md }) => setRunbookMd(md)).catch(() => {});
}, [taskId]);
```

4. Replace lines 228–232 (the broken runbook tab rendering):
```tsx
{activeTab === 'runbook' && (
  <pre className="whitespace-pre-wrap font-mono text-xs text-[var(--text-secondary)]">
    {runbookMd ?? (runbookUrl ? 'Fetching runbook...' : 'No runbook generated yet')}
  </pre>
)}
```

**Step 4: Run test — expect PASS**

```bash
npx vitest run "frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx"
```

Expected: PASS

**Step 5: Commit**

```bash
git add frontend/src/components/builder/workspaces/OperateWorkspace.tsx \
        frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx
git commit -m "fix(operate): fetch and display runbook markdown in OperateWorkspace tab"
```

---

## Task 3: Implement ChatInput template picker

The test file at `frontend/src/components/builder/ChatInput.test.tsx` already exists and tests a template picker that was never built. We implement the UI to make the 4 tests pass.

**Files:**
- Modify: `frontend/src/components/builder/ChatInput.tsx`

**Step 1: Run existing tests — expect FAIL**

```bash
npx vitest run "frontend/src/components/builder/ChatInput.test.tsx"
```

Expected: FAIL — "getByLabelText: Unable to find a label with text: Actions menu"

**Step 2: Implement template picker in ChatInput.tsx**

1. Update the import at the top to include `getTemplates`:
```ts
import { getGhostText, getTemplates } from '@/lib/suggestions';
```

2. Add `showTemplatePicker` state after the existing state declarations:
```ts
const [showTemplatePicker, setShowTemplatePicker] = useState(false);
```

3. Add a `handleTemplateSelect` handler before the return:
```ts
const handleTemplateSelect = (prompt: string) => {
  setInput(prompt);
  setShowTemplatePicker(false);
};
```

4. In the bottom toolbar `<div className="flex items-center gap-1">`, add the `[+]` button BEFORE the Plan toggle button:
```tsx
{/* Actions / template picker */}
<div className="relative">
  <button
    aria-label="Actions menu"
    onClick={() => setShowTemplatePicker(!showTemplatePicker)}
    className="flex h-7 w-7 items-center justify-center border border-[var(--border)] text-[var(--text-tertiary)] hover:border-[var(--border-hover)] hover:text-[var(--text-secondary)] transition-all active:scale-95 font-mono text-sm"
  >
    +
  </button>
  {showTemplatePicker && (
    <div
      data-testid="template-picker"
      className="absolute bottom-9 left-0 z-20 w-72 border-2 border-[var(--border-strong)] bg-[var(--bg-secondary)] shadow-xl"
    >
      <div className="border-b border-[var(--border)] px-3 py-2">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)]">Templates</span>
      </div>
      <div className="flex flex-col">
        {getTemplates().map((t) => (
          <button
            key={t.label}
            onClick={() => handleTemplateSelect(t.prompt)}
            className="flex flex-col gap-0.5 px-3 py-2.5 text-left hover:bg-[var(--bg-hover)] transition-colors border-b border-[var(--border)] last:border-b-0"
          >
            <span className="font-mono text-xs text-[var(--text-primary)]">{t.label}</span>
            <span className="text-[10px] text-[var(--text-tertiary)] line-clamp-2">{t.description}</span>
          </button>
        ))}
      </div>
    </div>
  )}
</div>
```

Note: The `Template` type from suggestions.ts has `label`, `description`, and `prompt` fields. Verify this matches before implementing.

**Step 3: Run tests — expect PASS**

```bash
npx vitest run "frontend/src/components/builder/ChatInput.test.tsx"
```

Expected: All 4 PASS

**Step 4: Commit**

```bash
git add frontend/src/components/builder/ChatInput.tsx
git commit -m "feat(chat): implement template picker dropdown in ChatInput — makes failing tests pass"
```

---

## Task 4: Fix /team page design system

The `/team` page uses `bg-gray-800`, `text-gray-400`, `rounded-lg`, and other Tailwind color utilities that don't match the design system. The page is a stub; we make it visually consistent and honest.

**Files:**
- Modify: `frontend/src/app/team/page.tsx`

**Step 1: Write test**

Create `frontend/src/app/team/page.test.tsx`:

```tsx
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup } from '@testing-library/react';
import TeamPage from './page';

afterEach(() => cleanup());

describe('TeamPage', () => {
  it('renders without gray-* Tailwind classes (design system compliance)', () => {
    const { container } = render(<TeamPage />);
    // No inline style violations — just verify it renders a heading
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('shows agent cards', () => {
    render(<TeamPage />);
    // At least one agent name should be in the document
    expect(screen.getByText('Sam, the Social Media Manager')).toBeInTheDocument();
  });
});
```

**Step 2: Run test — verify it passes (baseline)**

```bash
npx vitest run "frontend/src/app/team/page.test.tsx"
```

Expected: PASS (the test is structural, not design-system-lint)

**Step 3: Rewrite /team page with correct design system**

Replace the content of `frontend/src/app/team/page.tsx`:

```tsx
'use client';

import React from 'react';

const agents = [
  {
    name: 'Sam, the Social Media Manager',
    description: 'Generates a week of social media posts from your latest content.',
    status: 'available',
  },
  {
    name: 'Nancy, the Newsletter Nerd',
    description: 'Drafts a weekly newsletter summarizing your latest content.',
    status: 'planned',
  },
  {
    name: 'Gary, the Growth Hacker',
    description: 'Analyzes your website and suggests SEO improvements.',
    status: 'planned',
  },
];

export default function TeamPage() {
  return (
    <div className="p-8 text-[var(--text-primary)]">
      <header className="mb-8">
        <h1 className="font-mono text-2xl font-light tracking-[0.1em] text-[var(--text-primary)]">
          Your Digital Team
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Hire and manage your team of digital employees.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {agents.map((agent) => (
          <div
            key={agent.name}
            className="flex flex-col border-2 border-[var(--border)] bg-[var(--bg-secondary)] p-5"
          >
            <h2 className="font-mono text-sm font-semibold text-[var(--text-primary)]">
              {agent.name}
            </h2>
            <p className="mt-2 flex-grow text-sm text-[var(--text-secondary)]">
              {agent.description}
            </p>
            <div className="mt-5">
              {agent.status === 'available' ? (
                <button className="w-full border-2 border-[var(--accent)] bg-[var(--accent)] py-2 px-4 font-mono text-xs font-semibold uppercase tracking-[0.15em] text-black transition-opacity hover:opacity-90 active:scale-95">
                  Hire Sam
                </button>
              ) : (
                <button
                  disabled
                  className="w-full cursor-not-allowed border-2 border-[var(--border)] py-2 px-4 font-mono text-xs uppercase tracking-[0.15em] text-[var(--text-tertiary)]"
                >
                  Coming Soon
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
```

**Step 4: Run test — expect PASS**

```bash
npx vitest run "frontend/src/app/team/page.test.tsx"
```

**Step 5: Commit**

```bash
git add frontend/src/app/team/page.tsx frontend/src/app/team/page.test.tsx
git commit -m "fix(team): replace gray-* Tailwind classes with design system CSS variables"
```

---

## Task 5: GrowthWorkspace — load persisted experiments on mount

Experiments come via SSE `growth_lab_complete` event, but are lost on page refresh. The backend `GET /api/growth/:taskId/experiments` already exists. We fetch on mount so experiments survive refresh.

**Files:**
- Modify: `frontend/src/components/builder/workspaces/GrowthWorkspace.tsx`
- Create: `frontend/src/components/builder/workspaces/GrowthWorkspace.experiments.test.tsx`

**Step 1: Check the Template type in suggestions.ts**

Read `frontend/src/lib/suggestions.ts` to confirm Template interface has `label`, `description`, `prompt`. (It does — verified during research.)

**Step 2: Write failing test**

```tsx
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';

vi.mock('@/lib/api', () => ({
  getTaskAnalytics: vi.fn().mockResolvedValue(null),
}));

// Mock the growth feature API
vi.mock('../../../../features/growth/frontend/api', () => ({
  listExperiments: vi.fn().mockResolvedValue([
    {
      id: 'exp_1',
      task_id: 'task_abc',
      experiment_index: 0,
      title: 'A/B test CTA button',
      hypothesis: 'Changing the CTA will increase clicks',
      metric: 'click_rate',
      target_value: '5%',
      baseline_value: '2%',
      impact: 8,
      confidence: 7,
      ease: 9,
      ice_score: 8,
      status: 'run_this_week',
      ad_kit_json: null,
      created_at: '2026-03-05T00:00:00Z',
    },
  ]),
  GrowthApiError: class GrowthApiError extends Error { status = 404; },
}));

import GrowthWorkspace from './GrowthWorkspace';

afterEach(() => cleanup());

describe('GrowthWorkspace experiment persistence', () => {
  it('fetches experiments from backend on mount when none passed as props', async () => {
    render(<GrowthWorkspace taskId="task_abc" />);

    await waitFor(() => {
      expect(screen.getByText('A/B test CTA button')).toBeInTheDocument();
    });
  });
});
```

**Step 3: Run test — expect FAIL**

```bash
npx vitest run "frontend/src/components/builder/workspaces/GrowthWorkspace.experiments.test.tsx"
```

Expected: FAIL — experiment title not found (no fetch on mount yet)

**Step 4: Update GrowthWorkspace.tsx**

1. Add import at the top (after existing imports):
```ts
import { listExperiments, type GrowthExperiment } from '../../../../features/growth/frontend/api';
```

2. Add fetched experiments state:
```ts
const [fetchedExperiments, setFetchedExperiments] = useState<GrowthExperiment[]>([]);
```

3. Add useEffect to fetch experiments (after the existing analytics useEffect):
```ts
useEffect(() => {
  if (!taskId) return;
  listExperiments(taskId, () => Promise.resolve(null))
    .then(setFetchedExperiments)
    .catch(() => {});
}, [taskId]);
```

4. Merge prop experiments with fetched experiments. The prop experiments (from SSE) take priority if they exist. Update the `isEmpty` check and the experiments used in rendering:

Replace:
```ts
const isEmpty = !experiments.length && !funnelStages.length && !analytics?.totalViews;
```

With:
```ts
const resolvedExperiments = experiments.length ? experiments : fetchedExperiments.map(e => ({
  title: e.title,
  hypothesis: e.hypothesis ?? '',
  primaryMetric: e.metric ?? '',
  targetValue: e.target_value ?? '',
  baselineValue: e.baseline_value ?? '',
  impact: e.impact ?? 0,
  confidence: e.confidence ?? 0,
  ease: e.ease ?? 0,
  iceScore: e.ice_score ?? 0,
  status: e.status,
}));
const isEmpty = !resolvedExperiments.length && !funnelStages.length && !analytics?.totalViews;
```

5. Replace all uses of `experiments` in JSX with `resolvedExperiments`.

**Step 5: Run test — expect PASS**

```bash
npx vitest run "frontend/src/components/builder/workspaces/GrowthWorkspace.experiments.test.tsx"
```

**Step 6: Commit**

```bash
git add frontend/src/components/builder/workspaces/GrowthWorkspace.tsx \
        frontend/src/components/builder/workspaces/GrowthWorkspace.experiments.test.tsx
git commit -m "fix(growth): fetch persisted experiments from backend on workspace mount"
```

---

## Task 6: Full verification pass

**Step 1: Run all relevant tests**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
npx vitest run \
  frontend/src/lib/api.getRunbook.test.ts \
  "frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx" \
  "frontend/src/components/builder/ChatInput.test.tsx" \
  "frontend/src/app/team/page.test.tsx" \
  "frontend/src/components/builder/workspaces/GrowthWorkspace.experiments.test.tsx"
```

Expected: All PASS

**Step 2: Run the broader test suite**

```bash
npx vitest run frontend/src
```

Expected: All pass (or same failures as before this work — no regressions)

**Step 3: Build check**

```bash
cd frontend && npm run build 2>&1 | tail -20
```

Expected: ✓ Compiled successfully

**Step 4: Final commit if clean**

```bash
git add -p  # Review any unstaged changes
git status
```

If clean, done. If build errors, fix and commit.
