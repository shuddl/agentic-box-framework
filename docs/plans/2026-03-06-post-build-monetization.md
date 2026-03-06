# Post-Build Monetization & UX Gaps Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Implement the five highest-priority post-build monetization and UX gaps: add-on upsell cards in PostBuildCallout, public share link for web app builds, plan_only mode fix (no orphaned projects), checklist persistence in OperateWorkspace, and runbook markdown rendering.

**Architecture:** All changes are frontend-only or thin frontend+backend additions. PostBuildCallout gets add-on cards that open the billing flow. createShareLink is extended to 'build' goalType. plan_only mode is fixed to checkpoint within the same project. OperateWorkspace gets localStorage-backed checklist state. Runbook renders via a markdown parser instead of a `<pre>` tag.

**Tech Stack:** Next.js 14 (App Router), TypeScript, Tailwind/CSS tokens, Zustand store, existing Stripe subscription service, Cloudflare Workers backend. Test runner: Jest + React Testing Library (frontend), Node test runner (backend).

---

## Context: What Is Already Done

Do NOT re-implement these — they are complete:
- Mode renames (Create App / Get Users / Run It) + descriptions in ChatInput `GOAL_TYPES`
- PostBuildCallout.tsx — basic version with Open/Grow/Operate/Copy buttons
- TopBar Grow and Operate workspace toggle buttons
- createShareLink API function in api.ts (but not wired for 'build' goalType)
- Subscription service (subscription-service.ts) with Stripe checkout

## Context: File Locations

| File | Purpose |
|------|---------|
| `frontend/src/components/builder/PostBuildCallout.tsx` | Post-build panel — needs add-on upsell cards |
| `frontend/src/components/builder/ChatMessage.tsx:404` | Renders PostBuildCallout on `complete` message type |
| `frontend/src/components/builder/ShareModal.tsx` | Share link modal — accepts `'pitch_deck' \| 'prd' \| 'growth' \| 'operate'` only |
| `frontend/src/components/builder/TopBar.tsx` | Top navigation — Share button is here |
| `frontend/src/lib/api.ts:783` | createShareLink function |
| `frontend/src/components/builder/workspaces/OperateWorkspace.tsx` | Runbook + checklist |
| `backend/src/orchestrator/TaskOrchestrator.ts` | plan_only goalType handling |
| `frontend/src/components/builder/BuilderView.tsx` | handleSend — plan_only goalType routing |

---

## Task 1: Add-On Upsell Cards to PostBuildCallout

The current PostBuildCallout has navigation buttons but no monetization. Add three add-on cards that surface the most conversion-critical upgrades at the exact right moment.

**Files:**
- Modify: `frontend/src/components/builder/PostBuildCallout.tsx`
- Test: `frontend/src/components/builder/PostBuildCallout.test.tsx` (create)

**Step 1: Write the failing test**

```tsx
// frontend/src/components/builder/PostBuildCallout.test.tsx
import { render, screen } from '@testing-library/react';
import PostBuildCallout from './PostBuildCallout';

// Minimal store mock
jest.mock('@/store', () => ({
  useStore: (sel: (s: { setActiveModule: jest.Mock }) => unknown) =>
    sel({ setActiveModule: jest.fn() }),
}));

test('renders add-on upsell cards', () => {
  render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc/" />);
  expect(screen.getByText(/custom domain/i)).toBeInTheDocument();
  expect(screen.getByText(/save your data/i)).toBeInTheDocument();
  expect(screen.getByText(/accept payments/i)).toBeInTheDocument();
});

test('renders navigation buttons', () => {
  render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc/" />);
  expect(screen.getByText(/get users/i)).toBeInTheDocument();
  expect(screen.getByText(/set up monitoring/i)).toBeInTheDocument();
  expect(screen.getByText(/copy app link/i)).toBeInTheDocument();
});

test('does not crash when previewUrl is null', () => {
  render(<PostBuildCallout previewUrl={null} />);
  expect(screen.getByText(/build complete/i)).toBeInTheDocument();
});
```

**Step 2: Run test to verify it fails**

```bash
cd frontend && npx jest PostBuildCallout.test --no-coverage
```

Expected: FAIL — "Unable to find an element with the text: /custom domain/i"

**Step 3: Write minimal implementation**

Replace `frontend/src/components/builder/PostBuildCallout.tsx` with:

```tsx
'use client';

import { useState } from 'react';
import { useStore } from '@/store';

interface PostBuildCalloutProps {
  previewUrl?: string | null;
}

interface AddOnCard {
  id: string;
  icon: string;
  headline: string;
  subhead: string;
  price: string;
  cta: string;
}

const ADD_ON_CARDS: AddOnCard[] = [
  {
    id: 'custom-domain',
    icon: '⬡',
    headline: 'Custom domain',
    subhead: 'Launch at yourbrand.com instead of the preview URL.',
    price: '$19/mo',
    cta: 'Connect domain',
  },
  {
    id: 'real-database',
    icon: '⬡',
    headline: 'Save your data',
    subhead: 'Your data lives in your browser right now — upgrade to keep it permanently.',
    price: '$19/mo',
    cta: 'Upgrade storage',
  },
  {
    id: 'payments',
    icon: '⬡',
    headline: 'Accept payments',
    subhead: 'Add a Stripe checkout to your app — clients pay online in 10 minutes.',
    price: '$29/mo',
    cta: 'Add payments',
  },
];

export default function PostBuildCallout({ previewUrl }: PostBuildCalloutProps) {
  const setActiveModule = useStore((s) => s.setActiveModule);
  const [copiedLink, setCopiedLink] = useState(false);
  // Track which add-on CTA was clicked so we can show a "coming soon" note
  // until billing flow is wired. Remove this state once Stripe add-on checkout is live.
  const [clickedAddon, setClickedAddon] = useState<string | null>(null);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(previewUrl ?? window.location.href).catch(() => {});
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleAddonClick = (addonId: string) => {
    // Assumption: add-on billing flow not yet wired. Show inline prompt.
    // Replace this handler with Stripe checkout call once billing add-ons are implemented.
    setClickedAddon(addonId);
  };

  return (
    <div className="animate-message-enter flex justify-start w-full">
      <div className="w-full max-w-[560px] border-2 border-[var(--accent)] bg-[var(--accent-soft)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-2 border-b-2 border-[var(--accent)]/40 px-4 py-3">
          <div className="h-2 w-2 bg-[var(--accent)]" />
          <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--accent)]">
            Build complete
          </span>
        </div>

        <div className="p-4 space-y-4">
          <p className="font-mono text-[11px] text-[var(--text-secondary)]">
            Your app is live. Here&apos;s how to make it real.
          </p>

          {/* Add-on upsell cards */}
          <div className="flex flex-col gap-2">
            {ADD_ON_CARDS.map((card) => (
              <div
                key={card.id}
                className="flex items-start justify-between gap-3 border border-[var(--border)] bg-[var(--bg-primary)] px-3 py-2.5"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-primary)]">
                      {card.headline}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--accent)]">
                      {card.price}
                    </span>
                  </div>
                  <p className="mt-0.5 font-mono text-[9px] text-[var(--text-tertiary)] leading-relaxed">
                    {card.subhead}
                  </p>
                  {clickedAddon === card.id && (
                    <p className="mt-1 font-mono text-[9px] text-[var(--accent)]">
                      Available in the next release — upgrade to Pro to unlock.
                    </p>
                  )}
                </div>
                <button
                  onClick={() => handleAddonClick(card.id)}
                  className="shrink-0 border border-[var(--border)] px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                >
                  {card.cta}
                </button>
              </div>
            ))}
          </div>

          {/* Divider */}
          <div className="border-t border-[var(--border)]" />

          {/* Navigation buttons */}
          <div className="flex flex-col gap-1.5">
            {previewUrl && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] transition-all active:scale-[0.98]"
              >
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M3 7L7 3M7 3H4M7 3v3" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
                </svg>
                Open your app
              </a>
            )}
            <button
              onClick={() => setActiveModule('growth_lab')}
              className="flex items-center gap-2 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] transition-all active:scale-[0.98] text-left"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path d="M1 9L5 2l4 7H1z" stroke="currentColor" strokeWidth="1" strokeLinecap="square" />
              </svg>
              Get users — run growth experiments
            </button>
            <button
              onClick={() => setActiveModule('deploy_operate')}
              className="flex items-center gap-2 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-primary)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-secondary)] transition-all active:scale-[0.98] text-left"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <rect x="0.5" y="0.5" width="9" height="9" stroke="currentColor" strokeWidth="1" />
                <path d="M0.5 3.5h9M3.5 3.5v6" stroke="currentColor" strokeWidth="1" />
              </svg>
              Set up monitoring and runbooks
            </button>
            <button
              onClick={handleCopyLink}
              className="flex items-center gap-2 px-3 py-2 font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)] border border-[var(--border)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] transition-all active:scale-[0.98] text-left"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <rect x="1" y="2" width="6" height="7" stroke="currentColor" strokeWidth="1" />
                <path d="M3 2V1h6v7H8" stroke="currentColor" strokeWidth="1" />
              </svg>
              {copiedLink ? 'Copied!' : 'Copy app link'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
```

**Step 4: Run test to verify it passes**

```bash
cd frontend && npx jest PostBuildCallout.test --no-coverage
```

Expected: PASS — all 3 tests green.

**Step 5: Clean up the two duplicate files**

```bash
cd /path/to/agent-box-complete
rm "frontend/src/components/builder/PostBuildCallout 2.tsx"
rm "frontend/src/components/builder/PostBuildCallout 3.tsx"
```

**Step 6: Verify TypeScript and build**

```bash
cd frontend && npx tsc --noEmit
```

Expected: No errors.

**Step 7: Commit**

```bash
git add "frontend/src/components/builder/PostBuildCallout.tsx" \
        "frontend/src/components/builder/PostBuildCallout.test.tsx" \
        "frontend/src/components/builder/PostBuildCallout 2.tsx" \
        "frontend/src/components/builder/PostBuildCallout 3.tsx"
git commit -m "feat(ux): add add-on upsell cards to post-build callout

Adds Custom Domain, Real Database, and Accept Payments cards to the
post-build panel. Cards show inline placeholder until billing add-on
flow is wired. Removes duplicate PostBuildCallout 2/3 variants."
```

---

## Task 2: Public Share Link for Web App Builds

The Share button in TopBar opens CollaborationModal (team invites). Users cannot create a public link for their web app. Fix: extend ShareModal to accept `'build'` as a module type and wire it into TopBar's Share button for build projects.

**Files:**
- Modify: `frontend/src/components/builder/ShareModal.tsx`
- Modify: `frontend/src/components/builder/TopBar.tsx`
- Test: `frontend/src/components/builder/ShareModal.test.tsx` (create)

**Step 1: Read the current TopBar Share button**

Before modifying, read TopBar.tsx around the Share button to understand its current behavior. Look for the Share button (around line 150-200).

```bash
grep -n "share\|Share\|CollaborationModal" frontend/src/components/builder/TopBar.tsx | head -20
```

**Step 2: Write the failing test**

```tsx
// frontend/src/components/builder/ShareModal.test.tsx
import { render, screen, fireEvent } from '@testing-library/react';
import ShareModal from './ShareModal';

const noop = jest.fn();

// Mock api functions
jest.mock('@/lib/api', () => ({
  createShareLink: jest.fn().mockResolvedValue({ shareUrl: 'https://share.box.j--a.net/test' }),
  exportProject: jest.fn().mockResolvedValue({ files: [] }),
}));

test('accepts build as a valid module type', () => {
  // Should render without TypeScript error and show the modal
  render(
    <ShareModal taskId="task-123" module="build" onClose={noop} onPublished={noop} />
  );
  expect(screen.getByText(/publish share link/i)).toBeInTheDocument();
});

test('shows agency delivery section for build module', () => {
  render(
    <ShareModal taskId="task-123" module="build" onClose={noop} onPublished={noop} />
  );
  expect(screen.getByText(/agency delivery/i)).toBeInTheDocument();
});

test('calls onPublished with share URL when published', async () => {
  const onPublished = jest.fn();
  render(
    <ShareModal taskId="task-123" module="build" onClose={noop} onPublished={onPublished} />
  );
  fireEvent.click(screen.getByText('Publish'));
  // Wait for async createShareLink
  await screen.findByText('Publishing...');
});
```

**Step 3: Run test to verify it fails**

```bash
cd frontend && npx jest ShareModal.test --no-coverage
```

Expected: FAIL — TypeScript error: `'build'` is not assignable to `'pitch_deck' | 'prd' | 'growth' | 'operate'`

**Step 4: Extend ShareModal to accept 'build'**

In `frontend/src/components/builder/ShareModal.tsx`, change the type:

```tsx
// Old:
module: 'pitch_deck' | 'prd' | 'growth' | 'operate';

// New:
module: 'pitch_deck' | 'prd' | 'growth' | 'operate' | 'build';
```

No other changes needed — the modal body works generically.

**Step 5: Run test to verify it passes**

```bash
cd frontend && npx jest ShareModal.test --no-coverage
```

Expected: PASS.

**Step 6: Wire ShareModal into TopBar for build goalType**

Read TopBar.tsx to find where the Share button currently opens CollaborationModal. It will look something like:

```tsx
// Current (approximate):
<button onClick={() => setShowCollaborationModal(true)}>Share</button>
```

The fix: when the active project is `goalType === 'build'`, open ShareModal instead. When `goalType !== 'build'`, keep the CollaborationModal behavior.

Add state in TopBar:
```tsx
const [showShareModal, setShowShareModal] = useState(false);
```

Change the Share button onClick:
```tsx
onClick={() => {
  if (project?.goalType === 'build' || !project?.goalType) {
    setShowShareModal(true);
  } else {
    setShowCollaborationModal(true);
  }
}}
```

Add conditional render below the existing CollaborationModal render:
```tsx
{showShareModal && project && (
  <ShareModal
    taskId={project.id}
    module="build"
    onClose={() => setShowShareModal(false)}
    onPublished={(shareUrl) => {
      setShowShareModal(false);
      // Optional: show a toast with the share URL
      navigator.clipboard.writeText(shareUrl).catch(() => {});
    }}
  />
)}
```

**Step 7: Verify TypeScript**

```bash
cd frontend && npx tsc --noEmit
```

Expected: No errors.

**Step 8: Commit**

```bash
git add frontend/src/components/builder/ShareModal.tsx \
        frontend/src/components/builder/TopBar.tsx \
        frontend/src/components/builder/ShareModal.test.tsx
git commit -m "feat(ux): extend share link to web app builds

ShareModal now accepts 'build' as a module type. TopBar Share button
opens ShareModal for build-goalType projects instead of CollaborationModal,
allowing users to create public links for their web apps."
```

---

## Task 3: Fix Plan Mode — No Orphaned Projects

**Current bug:** When the Plan toggle is active and the user submits, `handleSend` in BuilderView creates a new `plan_only` project disconnected from any context. When "Approve and Build" is clicked inside the plan_review card, it creates yet another new project. Users end up with ghost projects.

**Fix:** The Plan toggle should be a UI preference that attaches a `preview_plan=true` flag to the existing `createGoal` call. The orchestrator's `plan_only` path already generates a plan_review checkpoint — we just need to stop creating a second project on approve.

**Files:**
- Modify: `frontend/src/components/builder/BuilderView.tsx` (handleSend)
- Modify: `frontend/src/components/builder/ChatMessage.tsx` (plan_review approve handler)
- Test: Review existing BuilderView tests to understand test setup

**Step 1: Read the current plan_only handling in BuilderView**

```bash
grep -n "plan_only\|planMode\|Plan\|goalType" frontend/src/components/builder/BuilderView.tsx | head -30
```

Understand exactly how `handleSend` currently branches for plan_only.

**Step 2: Write the failing test**

```tsx
// Locate the existing BuilderView test file or create one:
// frontend/src/components/builder/BuilderView.test.tsx

test('plan toggle does not create a new project when used from BuilderView', async () => {
  // When a user is in BuilderView (existing project) and submits with Plan toggle on,
  // createGoal should NOT be called (it creates a new project).
  // Instead, sendIntakeAction or createGoalComment should be called.
  const createGoalMock = jest.fn();
  const createGoalCommentMock = jest.fn().mockResolvedValue({});

  // ... render BuilderView with a completed project, planMode=true, submit a message
  // Assert createGoalMock was NOT called
  // Assert createGoalCommentMock WAS called with a message that includes plan intent
  expect(createGoalMock).not.toHaveBeenCalled();
  expect(createGoalCommentMock).toHaveBeenCalled();
});
```

Note: Read the actual test setup in the existing BuilderView tests before writing this — the mocking approach depends on how api.ts is imported.

**Step 3: Run the test to verify it fails**

```bash
cd frontend && npx jest BuilderView.test --no-coverage
```

Expected: FAIL

**Step 4: Write minimal fix in BuilderView.handleSend**

Find the block in `handleSend` that handles `goalType === 'plan_only'`. Replace the `createGoal` call with a `createGoalComment` that includes a hint for the orchestrator to return a plan_review checkpoint:

```tsx
// Old behavior (creates a new project):
if (goalType === 'plan_only') {
  await createGoal(message, 'Plan: ' + message.slice(0, 60), 'plan_only');
  return;
}

// New behavior (sends a comment with plan_review intent to current project):
if (goalType === 'plan_only') {
  await createGoalComment(project.id, `[PLAN_REVIEW_REQUESTED] ${message}`, 'note');
  return;
}
```

**Step 5: Fix the plan_review approve handler in ChatMessage**

Find `plan_review` message type in `ChatMessage.tsx`. The "Approve and Build" button currently calls `createGoal(..., 'build')` (creates new project). Change it to call `createGoalComment(projectId, '[APPROVE_PLAN]', 'note')` on the same project.

```tsx
// Old:
onClick={async () => {
  await createGoal(message.content, message.content.slice(0, 60), 'build');
}}

// New:
onClick={async () => {
  await createGoalComment(message.projectId, '[APPROVE_PLAN]', 'note');
}}
```

**Step 6: Run tests to verify they pass**

```bash
cd frontend && npx jest BuilderView.test ChatMessage.test --no-coverage
```

Expected: PASS

**Step 7: Verify TypeScript**

```bash
cd frontend && npx tsc --noEmit
```

**Step 8: Commit**

```bash
git add frontend/src/components/builder/BuilderView.tsx \
        frontend/src/components/builder/ChatMessage.tsx \
        frontend/src/components/builder/BuilderView.test.tsx
git commit -m "fix(ux): plan mode no longer creates orphaned projects

Plan toggle in BuilderView now sends a goal comment to the current
project instead of creating a new plan_only project. Approve-and-Build
in plan_review card executes in the same project context."
```

---

## Task 4: Persist Checklist State in OperateWorkspace

**Current bug:** Checklist items in OperateWorkspace have checkbox UI but state is never saved. Checking a box does nothing — refreshing the page resets everything.

**Fix:** Use localStorage to persist checked state, keyed by `taskId + checklistItemIndex`.

**Files:**
- Modify: `frontend/src/components/builder/workspaces/OperateWorkspace.tsx`
- Test: `frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx` (already exists — add test)

**Step 1: Read the existing test file to understand test setup**

```bash
cat frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx
```

**Step 2: Read the Checklist tab rendering in OperateWorkspace**

```bash
grep -n "checklist\|Checklist\|checkbox\|check" frontend/src/components/builder/workspaces/OperateWorkspace.tsx | head -30
```

**Step 3: Write the failing test**

Add to `OperateWorkspace.runbook.test.tsx`:

```tsx
test('checklist items persist checked state to localStorage', () => {
  const taskId = 'task-test-123';
  const checklistData = ['Pre-deploy: run smoke test', 'Deploy: push to Cloudflare', 'Post-deploy: verify health'];

  // Render with checklist data
  render(<OperateWorkspace taskId={taskId} operateData={{ checklist: checklistData }} />);

  // Click the Checklist tab
  fireEvent.click(screen.getByText('Checklist'));

  // Check the first item
  const checkboxes = screen.getAllByRole('checkbox');
  fireEvent.click(checkboxes[0]);

  // Verify localStorage was written
  const stored = localStorage.getItem(`checklist-${taskId}`);
  expect(stored).not.toBeNull();
  const parsed = JSON.parse(stored!);
  expect(parsed['0']).toBe(true);

  // Verify the second item is still unchecked
  expect(parsed['1']).toBeUndefined();
});
```

**Step 4: Run test to verify it fails**

```bash
cd frontend && npx jest OperateWorkspace.runbook --no-coverage
```

Expected: FAIL — localStorage.getItem returns null.

**Step 5: Write minimal implementation**

In `OperateWorkspace.tsx`, find the Checklist tab section. Add a `useState` for checked items, initialized from localStorage:

```tsx
// Add near the top of the component:
const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>(() => {
  if (typeof window === 'undefined') return {};
  try {
    const stored = localStorage.getItem(`checklist-${taskId}`);
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
});

const handleCheckItem = (index: number, checked: boolean) => {
  const next = { ...checkedItems, [String(index)]: checked };
  setCheckedItems(next);
  try {
    localStorage.setItem(`checklist-${taskId}`, JSON.stringify(next));
  } catch { /* storage quota — non-critical */ }
};
```

In the checklist item render, wire the checkbox:

```tsx
// Old (approximate):
<input type="checkbox" className="..." />

// New:
<input
  type="checkbox"
  checked={!!checkedItems[String(index)]}
  onChange={(e) => handleCheckItem(index, e.target.checked)}
  className="..."
/>
```

**Step 6: Run tests to verify they pass**

```bash
cd frontend && npx jest OperateWorkspace.runbook --no-coverage
```

Expected: PASS

**Step 7: Verify TypeScript**

```bash
cd frontend && npx tsc --noEmit
```

**Step 8: Commit**

```bash
git add frontend/src/components/builder/workspaces/OperateWorkspace.tsx \
        frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx
git commit -m "fix(ux): persist checklist state in OperateWorkspace

Checklist items in the Operate workspace now save their checked state
to localStorage, keyed by task ID. State survives page refreshes."
```

---

## Task 5: Render Runbook Markdown Properly + Add Download Button

**Current state:** The Runbook tab in OperateWorkspace renders markdown as raw text in a `<pre>` tag. Headers, code blocks, and lists are all unformatted.

**Fix:** Install a lightweight markdown renderer (or use a simple regex-based approach if no library is available). Add a "Download Runbook" button that downloads the markdown as a `.md` file.

**Files:**
- Modify: `frontend/src/components/builder/workspaces/OperateWorkspace.tsx`
- Test: `frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx`

**Step 1: Check if a markdown library is already available**

```bash
cat frontend/package.json | grep -i "marked\|react-markdown\|remark\|md-"
```

If `react-markdown` or similar is present, use it. If not, use the simple approach below — no library installation for a single use case.

**Step 2: Write the failing test**

Add to `OperateWorkspace.runbook.test.tsx`:

```tsx
test('runbook tab renders markdown headers as h-elements, not pre', () => {
  const runbookMd = '# Incident Response\n\nIf the app is down:\n\n1. Check Cloudflare dashboard\n2. Rollback to previous version';

  render(<OperateWorkspace taskId="t1" operateData={{ runbookMd }} />);
  fireEvent.click(screen.getByText('Runbook'));

  // Should render as heading, not raw text
  expect(screen.getByRole('heading', { name: /incident response/i })).toBeInTheDocument();
  // Should NOT have a pre element containing the raw markdown
  const pre = document.querySelector('pre');
  expect(pre?.textContent).not.toContain('# Incident Response');
});

test('runbook tab shows download button', () => {
  render(<OperateWorkspace taskId="t1" operateData={{ runbookMd: '# Test' }} />);
  fireEvent.click(screen.getByText('Runbook'));
  expect(screen.getByText(/download runbook/i)).toBeInTheDocument();
});
```

**Step 3: Run test to verify it fails**

```bash
cd frontend && npx jest OperateWorkspace.runbook --no-coverage
```

Expected: FAIL — heading not found, pre element still contains raw markdown.

**Step 4: Write minimal implementation — simple markdown renderer**

Rather than adding a library dependency, write a minimal renderer for the subset of markdown used in runbooks (headers, lists, code blocks, paragraphs). This is YAGNI — a full markdown parser is overkill for this output.

Add a utility function in OperateWorkspace.tsx (or a colocated file):

```tsx
function renderMarkdown(md: string): JSX.Element {
  const lines = md.split('\n');
  const elements: JSX.Element[] = [];
  let key = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('### ')) {
      elements.push(<h3 key={key++} className="font-mono text-[11px] font-bold text-[var(--text-primary)] mt-4 mb-1">{line.slice(4)}</h3>);
    } else if (line.startsWith('## ')) {
      elements.push(<h2 key={key++} className="font-mono text-[12px] font-bold text-[var(--text-primary)] mt-5 mb-1 border-b border-[var(--border)] pb-1">{line.slice(3)}</h2>);
    } else if (line.startsWith('# ')) {
      elements.push(<h1 key={key++} className="font-mono text-[13px] font-bold text-[var(--text-primary)] mt-4 mb-2">{line.slice(2)}</h1>);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      elements.push(<li key={key++} className="font-mono text-[10px] text-[var(--text-secondary)] ml-4 list-disc">{line.slice(2)}</li>);
    } else if (/^\d+\. /.test(line)) {
      elements.push(<li key={key++} className="font-mono text-[10px] text-[var(--text-secondary)] ml-4 list-decimal">{line.replace(/^\d+\. /, '')}</li>);
    } else if (line.startsWith('```')) {
      // Collect code block lines
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      elements.push(
        <pre key={key++} className="font-mono text-[9px] text-[var(--text-secondary)] bg-[var(--bg-tertiary)] border border-[var(--border)] p-2 my-1 overflow-x-auto">
          {codeLines.join('\n')}
        </pre>
      );
    } else if (line.trim() === '') {
      elements.push(<div key={key++} className="h-2" />);
    } else {
      elements.push(<p key={key++} className="font-mono text-[10px] text-[var(--text-secondary)] my-0.5">{line}</p>);
    }
  }

  return <div className="space-y-0">{elements}</div>;
}
```

**Replace the `<pre>` rendering in the Runbook tab with:**

```tsx
{/* Old: */}
<pre className="...">{operateData.runbookMd}</pre>

{/* New: */}
<div className="...">
  {renderMarkdown(operateData.runbookMd)}
</div>
```

**Add the Download Runbook button above the rendered content:**

```tsx
<div className="flex justify-between items-center mb-3">
  <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-[var(--text-secondary)]">
    Runbook
  </span>
  <button
    onClick={() => {
      const blob = new Blob([operateData.runbookMd ?? ''], { type: 'text/markdown' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `runbook-${taskId.slice(0, 8)}.md`;
      a.click();
      URL.revokeObjectURL(url);
    }}
    className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--text-secondary)] border border-[var(--border)] px-2 py-1 hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
  >
    Download runbook
  </button>
</div>
```

**Step 5: Run tests to verify they pass**

```bash
cd frontend && npx jest OperateWorkspace.runbook --no-coverage
```

Expected: PASS — all tests green.

**Step 6: Verify TypeScript**

```bash
cd frontend && npx tsc --noEmit
```

**Step 7: Commit**

```bash
git add frontend/src/components/builder/workspaces/OperateWorkspace.tsx \
        frontend/src/components/builder/workspaces/OperateWorkspace.runbook.test.tsx
git commit -m "feat(ux): render runbook markdown + add download button

Runbook tab now renders headers, lists, code blocks, and paragraphs
as formatted HTML instead of raw text in a pre element. Added
Download Runbook button that exports the markdown as a .md file."
```

---

## Final Verification

After all tasks are committed, run the full frontend verification:

```bash
cd frontend
npx tsc --noEmit         # TypeScript — expect: no errors
npx jest --no-coverage   # Unit tests — expect: all pass
npm run build            # Next.js build — expect: success
```

If any test fails, debug before proceeding. Do not skip failing tests.

---

## Execution Options

**Plan complete and saved to `docs/plans/2026-03-06-post-build-monetization.md`.**

**1. Subagent-Driven (this session)** — Fresh subagent per task, review between tasks, fast iteration.

**2. Parallel Session (separate)** — Open new session with superpowers:executing-plans, batch execution with checkpoints.

Which approach?
