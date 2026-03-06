# Custom Domain Add-On — Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Wire the Custom Domain add-on end-to-end: the PostBuildCallout "Connect domain" CTA opens the domain setup panel inline, the TopBar shows the verified custom domain, and both the backend route and frontend component have tests.

**Architecture:** The backend REST API, D1 schema, frontend API client, and `CustomDomainSettings.tsx` component are already complete. This plan closes the two remaining gaps: (1) the `PostBuildCallout` "Connect domain" CTA currently shows an "Available soon" placeholder instead of opening `CustomDomainSettings`; (2) the `TopBar` does not yet display the active custom domain when one is verified. Tests are missing for both the backend route and the `CustomDomainSettings` component.

**Tech Stack:** Next.js 14 (App Router), TypeScript, Tailwind/CSS tokens, Vitest + React Testing Library (frontend), Node test runner (backend). Test command: `npm run test` in `frontend/` runs `vitest run`. For backend: `cd backend && npx vitest run`.

**What is already done — do NOT re-implement:**
- `backend/src/routes/custom-domains.ts` — complete REST handlers (POST/GET/DELETE)
- `backend/migrations/022_custom_domains.sql` — D1 table created
- `backend/src/index.ts` — routes registered at `POST/GET/DELETE /api/tasks/:taskId/custom-domain`
- `frontend/src/lib/api.ts` — `getCustomDomain`, `setCustomDomain`, `removeCustomDomain` functions
- `frontend/src/types.ts` — `CustomDomainConfig`, `CustomDomainStatus` types
- `frontend/src/components/builder/CustomDomainSettings.tsx` — full domain input + DNS instructions + status UI

---

## Task 1: Test the Backend Custom Domain Route

**Files:**
- Create: `backend/src/routes/custom-domains.test.ts`

The backend route handlers are pure functions that take a `Request` and a mock `AppEnv`. Test the validation logic and the upsert behavior using in-memory D1 stubs.

**Step 1: Write the failing tests**

```typescript
// backend/src/routes/custom-domains.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  handleSetCustomDomain,
  handleGetCustomDomain,
  handleDeleteCustomDomain,
} from './custom-domains';

// Minimal D1 stub — records are kept in-memory per test.
function makeDb() {
  const rows: Record<string, unknown>[] = [];

  const makeStmt = (sql: string, bindings: unknown[] = []) => ({
    bind: (...args: unknown[]) => makeStmt(sql, args),
    first: async <T>() => {
      if (sql.startsWith('SELECT id FROM previews')) {
        return { id: 'preview-1' } as T;
      }
      if (sql.startsWith('SELECT id, task_id')) {
        return rows[0] as T ?? null;
      }
      if (sql.startsWith('SELECT domain FROM custom_domains')) {
        return rows[0] ? { domain: (rows[0] as { domain: string }).domain } as T : null;
      }
      return null;
    },
    run: async () => {
      if (sql.startsWith('DELETE')) rows.length = 0;
      if (sql.startsWith('INSERT')) {
        rows.push({
          id: bindings[0],
          task_id: bindings[1],
          domain: bindings[2],
          preview_id: bindings[3],
          dns_instructions: bindings[4],
          created_at: bindings[5],
          status: 'pending_verification',
          verified_at: null,
        });
      }
      return { success: true };
    },
  });

  return {
    prepare: (sql: string) => makeStmt(sql),
    batch: async (stmts: { run: () => Promise<unknown> }[]) => {
      for (const s of stmts) await s.run();
      return [];
    },
  };
}

function makeEnv() {
  return { DB: makeDb() } as unknown as import('../env').AppEnv;
}

function makeRequest(body: unknown = {}) {
  return new Request('http://localhost', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('handleSetCustomDomain', () => {
  it('rejects missing domain', async () => {
    const res = await handleSetCustomDomain(makeRequest({}), 'task-1', makeEnv(), { userId: 'u1' });
    expect(res.status).toBe(400);
    const body = await res.json() as { error: string };
    expect(body.error).toMatch(/missing/i);
  });

  it('rejects invalid domain format', async () => {
    const res = await handleSetCustomDomain(makeRequest({ domain: 'notadomain' }), 'task-1', makeEnv(), { userId: 'u1' });
    expect(res.status).toBe(400);
    const body = await res.json() as { error: string };
    expect(body.error).toMatch(/invalid domain/i);
  });

  it('accepts a valid subdomain and returns pending_verification', async () => {
    const res = await handleSetCustomDomain(
      makeRequest({ domain: 'app.example.com' }),
      'task-1',
      makeEnv(),
      { userId: 'u1' }
    );
    expect(res.status).toBe(201);
    const body = await res.json() as { domain: string; status: string; dnsInstructions: unknown[] };
    expect(body.domain).toBe('app.example.com');
    expect(body.status).toBe('pending_verification');
    expect(body.dnsInstructions).toHaveLength(1);
    expect(body.dnsInstructions[0]).toMatchObject({ type: 'CNAME', value: 'preview.box.j--a.net' });
  });
});

describe('handleGetCustomDomain', () => {
  it('returns null fields when no domain configured', async () => {
    const env = makeEnv();
    // Override DB to return null row
    (env.DB as unknown as { prepare: (s: string) => unknown }).prepare = (sql: string) => ({
      bind: () => ({ first: async () => null }),
    });
    const res = await handleGetCustomDomain(new Request('http://localhost'), 'task-1', env, { userId: 'u1' });
    expect(res.status).toBe(200);
    const body = await res.json() as { domain: null };
    expect(body.domain).toBeNull();
  });
});

describe('handleDeleteCustomDomain', () => {
  it('returns 404 when no domain exists', async () => {
    const env = makeEnv();
    (env.DB as unknown as { prepare: (s: string) => unknown }).prepare = (sql: string) => ({
      bind: () => ({ first: async () => null, run: async () => ({}) }),
    });
    const res = await handleDeleteCustomDomain(new Request('http://localhost'), 'task-1', env, { userId: 'u1' });
    expect(res.status).toBe(404);
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
cd backend && npx vitest run src/routes/custom-domains.test.ts
```

Expected: FAIL — tests attempt imports that are resolvable but logic assertions should catch issues.

**Step 3: Run tests to verify they pass**

After reviewing any failures, the implementation already exists in `custom-domains.ts`. The tests should pass without code changes — they test existing code.

```bash
cd backend && npx vitest run src/routes/custom-domains.test.ts
```

Expected: PASS — all 4 tests green.

**Step 4: Commit**

```bash
git add backend/src/routes/custom-domains.test.ts
git commit -m "test(backend): custom domain route — validation + happy path tests"
```

---

## Task 2: Test the CustomDomainSettings Frontend Component

**Files:**
- Create: `frontend/src/components/builder/CustomDomainSettings.test.tsx`

**Step 1: Write the failing tests**

```tsx
// frontend/src/components/builder/CustomDomainSettings.test.tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import CustomDomainSettings from './CustomDomainSettings';

// Mock the API module
vi.mock('@/lib/api', () => ({
  getCustomDomain: vi.fn(),
  setCustomDomain: vi.fn(),
  removeCustomDomain: vi.fn(),
}));

import { getCustomDomain, setCustomDomain, removeCustomDomain } from '@/lib/api';

const mockGet = getCustomDomain as ReturnType<typeof vi.fn>;
const mockSet = setCustomDomain as ReturnType<typeof vi.fn>;
const mockRemove = removeCustomDomain as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('CustomDomainSettings', () => {
  it('renders the collapsed header', async () => {
    mockGet.mockResolvedValue({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
    render(<CustomDomainSettings taskId="task-1" />);
    expect(screen.getByText(/custom domain/i)).toBeInTheDocument();
  });

  it('expands when header is clicked', async () => {
    mockGet.mockResolvedValue({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
    render(<CustomDomainSettings taskId="task-1" />);

    fireEvent.click(screen.getByRole('button', { name: /custom domain/i }));

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/app\.yourdomain\.com/i)).toBeInTheDocument();
    });
  });

  it('calls setCustomDomain when domain is entered and saved', async () => {
    mockGet.mockResolvedValue({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
    mockSet.mockResolvedValue({
      domain: 'app.example.com',
      status: 'pending_verification',
      dnsInstructions: [{ type: 'CNAME', name: 'app.example.com', value: 'preview.box.j--a.net', ttl: 3600 }],
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    });

    render(<CustomDomainSettings taskId="task-1" />);
    fireEvent.click(screen.getByRole('button', { name: /custom domain/i }));

    await waitFor(() => screen.getByPlaceholderText(/app\.yourdomain\.com/i));

    fireEvent.change(screen.getByPlaceholderText(/app\.yourdomain\.com/i), {
      target: { value: 'app.example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: /set domain/i }));

    await waitFor(() => {
      expect(mockSet).toHaveBeenCalledWith('task-1', 'app.example.com');
    });
  });

  it('shows DNS instructions after domain is set', async () => {
    mockGet.mockResolvedValue({
      domain: 'app.example.com',
      status: 'pending_verification',
      dnsInstructions: [{ type: 'CNAME', name: 'app.example.com', value: 'preview.box.j--a.net', ttl: 3600 }],
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    });

    render(<CustomDomainSettings taskId="task-1" />);
    fireEvent.click(screen.getByRole('button'));

    await waitFor(() => {
      expect(screen.getByText(/preview\.box\.j--a\.net/i)).toBeInTheDocument();
    });
  });

  it('shows error when setCustomDomain fails', async () => {
    mockGet.mockResolvedValue({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
    mockSet.mockRejectedValue(new Error('Invalid domain format'));

    render(<CustomDomainSettings taskId="task-1" />);
    fireEvent.click(screen.getByRole('button', { name: /custom domain/i }));

    await waitFor(() => screen.getByPlaceholderText(/app\.yourdomain\.com/i));

    fireEvent.change(screen.getByPlaceholderText(/app\.yourdomain\.com/i), {
      target: { value: 'bad-domain' },
    });
    fireEvent.click(screen.getByRole('button', { name: /set domain/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid domain format/i)).toBeInTheDocument();
    });
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
cd frontend && npm run test -- CustomDomainSettings.test
```

Expected: FAIL — component is not yet in test context. Fix any import or mock errors before proceeding.

**Step 3: Run tests to verify they pass**

The component code already exists. Tests should pass once the mock is correctly applied.

```bash
cd frontend && npm run test -- CustomDomainSettings.test
```

Expected: PASS — all 5 tests green.

**Step 4: TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: No new errors.

**Step 5: Commit**

```bash
git add frontend/src/components/builder/CustomDomainSettings.test.tsx
git commit -m "test(ux): CustomDomainSettings — render, expand, save, DNS display, error state"
```

---

## Task 3: Wire PostBuildCallout "Connect domain" CTA to CustomDomainSettings

**Files:**
- Modify: `frontend/src/components/builder/PostBuildCallout.tsx`
- Modify: `frontend/src/components/builder/PostBuildCallout.test.tsx` (update existing test)

**Context:** The `PostBuildCallout` component currently shows:
```tsx
{clickedAddon === card.id && (
  <p className="mt-1 font-mono text-[9px] text-[var(--accent)]">
    Available soon — upgrade to Pro to unlock add-ons.
  </p>
)}
```
The fix: when the `custom-domain` card CTA is clicked, toggle an inline `CustomDomainSettings` panel instead.

The component receives `taskId?: string` as a prop (already in the interface — line 8 of PostBuildCallout.tsx) but doesn't use it. We need it to pass to `CustomDomainSettings`.

**Step 1: Write the failing test**

Add to `frontend/src/components/builder/PostBuildCallout.test.tsx`:

```tsx
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import PostBuildCallout from './PostBuildCallout';

vi.mock('@/store', () => ({
  useStore: (sel: (s: { setActiveModule: ReturnType<typeof vi.fn> }) => unknown) =>
    sel({ setActiveModule: vi.fn() }),
}));

vi.mock('@/lib/api', () => ({
  getCustomDomain: vi.fn().mockResolvedValue({
    domain: null,
    status: null,
    dnsInstructions: [],
    verifiedAt: null,
    createdAt: null,
  }),
  setCustomDomain: vi.fn(),
  removeCustomDomain: vi.fn(),
}));

test('"Connect domain" CTA shows CustomDomainSettings inline when taskId is provided', async () => {
  render(<PostBuildCallout taskId="task-123" previewUrl="https://preview.box.j--a.net/abc/" />);

  fireEvent.click(screen.getByText('Connect domain'));

  // CustomDomainSettings expands: domain input should appear
  await waitFor(() => {
    expect(screen.getByPlaceholderText(/app\.yourdomain\.com/i)).toBeInTheDocument();
  });
});

test('"Connect domain" CTA shows "Available soon" when no taskId', () => {
  render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc/" />);
  fireEvent.click(screen.getByText('Connect domain'));
  expect(screen.getByText(/available soon/i)).toBeInTheDocument();
});
```

**Step 2: Run tests to verify they fail**

```bash
cd frontend && npm run test -- PostBuildCallout.test
```

Expected: FAIL — first test fails because "Connect domain" click does not reveal a domain input.

**Step 3: Write the implementation**

In `frontend/src/components/builder/PostBuildCallout.tsx`:

1. Import `CustomDomainSettings`:
```tsx
import CustomDomainSettings from './CustomDomainSettings';
```

2. Add state for whether the domain panel is open:
```tsx
const [showDomainPanel, setShowDomainPanel] = useState(false);
```

3. Replace the "Connect domain" card CTA onClick and the "Available soon" message:

Find the block:
```tsx
<button
  onClick={() => setClickedAddon(card.id)}
  ...
>
  {card.cta}
</button>
```

Replace with:
```tsx
<button
  onClick={() => {
    if (card.id === 'custom-domain' && taskId) {
      setShowDomainPanel(!showDomainPanel);
    } else {
      setClickedAddon(card.id);
    }
  }}
  ...
>
  {card.cta}
</button>
```

And replace the `clickedAddon` feedback block:
```tsx
{/* Old: */}
{clickedAddon === card.id && (
  <p className="mt-1 font-mono text-[9px] text-[var(--accent)]">
    Available soon — upgrade to Pro to unlock add-ons.
  </p>
)}

{/* New: */}
{card.id === 'custom-domain' && showDomainPanel && taskId ? (
  <div className="mt-2">
    <CustomDomainSettings taskId={taskId} />
  </div>
) : (
  clickedAddon === card.id && (
    <p className="mt-1 font-mono text-[9px] text-[var(--accent)]">
      Available soon — upgrade to Pro to unlock add-ons.
    </p>
  )
)}
```

**Step 4: Run tests to verify they pass**

```bash
cd frontend && npm run test -- PostBuildCallout.test
```

Expected: PASS — all tests green, including the new two.

**Step 5: TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: No errors.

**Step 6: Commit**

```bash
git add frontend/src/components/builder/PostBuildCallout.tsx \
        frontend/src/components/builder/PostBuildCallout.test.tsx
git commit -m "feat(ux): wire Connect Domain CTA to CustomDomainSettings inline panel

PostBuildCallout now opens CustomDomainSettings inline when taskId is
provided and user clicks Connect Domain. Falls back to Available Soon
message when taskId is absent or for other add-on CTAs."
```

---

## Task 4: TopBar Shows Active Custom Domain

**Files:**
- Modify: `frontend/src/components/builder/TopBar.tsx`
- Create: `frontend/src/components/builder/TopBar.customdomain.test.tsx`

When a project has a custom domain verified, the TopBar should show the domain instead of (or alongside) the preview URL indicator.

**Approach:** Load the custom domain config lazily when `selectedProjectId` changes. If `status === 'verified'`, show the domain in the URL display area. If `status === 'pending_verification'`, show a small "DNS pending" indicator next to the domain. If no domain, show the existing preview URL behavior unchanged.

**Step 1: Write the failing tests**

```tsx
// frontend/src/components/builder/TopBar.customdomain.test.tsx
import { render, screen, waitFor } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach } from 'vitest';

vi.mock('@/lib/api', async (importOriginal) => {
  const orig = await importOriginal<typeof import('@/lib/api')>();
  return {
    ...orig,
    getCustomDomain: vi.fn(),
    getSecretStatus: vi.fn().mockResolvedValue([]),
  };
});

vi.mock('@/store', () => ({
  useStore: vi.fn(),
}));

vi.mock('@clerk/nextjs', () => ({
  SignInButton: () => null,
  SignedIn: ({ children }: { children: React.ReactNode }) => children,
  SignedOut: () => null,
  UserButton: () => null,
}));

vi.mock('@features/collaboration/frontend', () => ({
  CollaborationModal: () => null,
}));
vi.mock('@features/email/frontend/EmailSettings', () => ({ default: () => null }));
vi.mock('./ShareModal', () => ({ default: () => null }));

import { useStore } from '@/store';
import { getCustomDomain } from '@/lib/api';
import TopBar from './TopBar';

const mockUseStore = useStore as ReturnType<typeof vi.fn>;
const mockGetCustomDomain = getCustomDomain as ReturnType<typeof vi.fn>;

function makeStoreSel(overrides: Record<string, unknown> = {}) {
  const base = {
    selectedProjectId: 'task-1',
    setSelectedProject: vi.fn(),
    previewMode: false,
    setPreviewMode: vi.fn(),
    previewUrl: 'https://preview.box.j--a.net/abc/',
    activeModule: null,
    setActiveModule: vi.fn(),
    buildVersion: null,
    mobilePane: 'chat',
    setMobilePane: vi.fn(),
    projects: [{ id: 'task-1', title: 'My App', status: 'completed', previewUrl: null, goalType: 'build' }],
    updateProject: vi.fn(),
    ...overrides,
  };
  return (sel: (s: typeof base) => unknown) => sel(base);
}

describe('TopBar custom domain display', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the verified custom domain in the URL area', async () => {
    mockGetCustomDomain.mockResolvedValue({
      domain: 'app.example.com',
      status: 'verified',
      dnsInstructions: [],
      verifiedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    });
    mockUseStore.mockImplementation(makeStoreSel());

    render(<TopBar projectTitle="My App" clerkEnabled={false} />);

    await waitFor(() => {
      expect(screen.getByText('app.example.com')).toBeInTheDocument();
    });
  });

  it('shows pending indicator when domain is pending verification', async () => {
    mockGetCustomDomain.mockResolvedValue({
      domain: 'app.example.com',
      status: 'pending_verification',
      dnsInstructions: [],
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    });
    mockUseStore.mockImplementation(makeStoreSel());

    render(<TopBar projectTitle="My App" clerkEnabled={false} />);

    await waitFor(() => {
      // The domain text appears but with a pending badge
      expect(screen.getByText(/app\.example\.com/i)).toBeInTheDocument();
      expect(screen.getByText(/pending/i)).toBeInTheDocument();
    });
  });

  it('falls back to preview URL when no custom domain is set', async () => {
    mockGetCustomDomain.mockResolvedValue({
      domain: null,
      status: null,
      dnsInstructions: [],
      verifiedAt: null,
      createdAt: null,
    });
    mockUseStore.mockImplementation(makeStoreSel());

    render(<TopBar projectTitle="My App" clerkEnabled={false} />);

    // No custom domain text — the preview URL button behavior is unchanged
    await waitFor(() => {
      expect(screen.queryByText(/pending/i)).not.toBeInTheDocument();
    });
  });
});
```

**Step 2: Run tests to verify they fail**

```bash
cd frontend && npm run test -- TopBar.customdomain.test
```

Expected: FAIL — "app.example.com" not found in the DOM.

**Step 3: Write the implementation**

In `frontend/src/components/builder/TopBar.tsx`:

1. Add import:
```tsx
import { getCustomDomain } from '@/lib/api';
import type { CustomDomainConfig } from '@/types';
```

2. Add state near the top of the `TopBar` component (after existing state declarations):
```tsx
const [customDomain, setCustomDomain] = useState<CustomDomainConfig | null>(null);
```

3. Add a `useEffect` that loads the custom domain whenever `selectedProjectId` changes:
```tsx
useEffect(() => {
  if (!selectedProjectId) {
    setCustomDomain(null);
    return;
  }
  getCustomDomain(selectedProjectId)
    .then(setCustomDomain)
    .catch(() => setCustomDomain(null));
}, [selectedProjectId]);
```

4. Find the URL display area in the TopBar render (where `liveUrl` or `previewUrl` is shown). It currently looks like a button with `liveUrl || previewUrl` text or the "Copy app link" button. Add a domain display above or in the URL area:

Look for the section that renders the URL/share area (search for `liveUrl` in the JSX). Add a domain indicator just before or after the existing URL button:

```tsx
{/* Custom domain indicator — shown when a domain is configured */}
{customDomain?.domain && (
  <div className="flex items-center gap-1.5 border border-[var(--border)] px-2 py-1 font-mono text-[9px]">
    <span className="text-[var(--text-secondary)]">{customDomain.domain}</span>
    {customDomain.status === 'pending_verification' && (
      <span className="uppercase tracking-[0.1em] text-[var(--warning,#f59e0b)]">
        Pending
      </span>
    )}
    {customDomain.status === 'verified' && (
      <span className="uppercase tracking-[0.1em] text-[var(--accent)]">
        ✓
      </span>
    )}
  </div>
)}
```

Place this in the topbar right section (the area with the Share, Copy, and Publish buttons). Exact placement: before the Share button group or after the version badge.

**Step 4: Run tests to verify they pass**

```bash
cd frontend && npm run test -- TopBar.customdomain.test
```

Expected: PASS — all 3 tests green.

**Step 5: TypeScript check**

```bash
cd frontend && npx tsc --noEmit
```

Expected: No errors.

**Step 6: Commit**

```bash
git add frontend/src/components/builder/TopBar.tsx \
        frontend/src/components/builder/TopBar.customdomain.test.tsx
git commit -m "feat(ux): TopBar shows active custom domain with verification status

When a project has a custom domain configured, TopBar now displays
the domain with a green checkmark (verified) or amber Pending badge
(DNS not yet propagated). Falls back to existing preview URL behavior
when no domain is configured."
```

---

## Final Verification

After all tasks are committed, run full frontend verification:

```bash
cd frontend
npm run test              # All tests — expect: all pass
npx tsc --noEmit          # TypeScript — expect: no errors
npm run build             # Next.js build — expect: success
```

If any test fails, diagnose before proceeding. Do not skip failing tests.

---

## What This Delivers

After this plan executes, users can:

1. **Complete a build** → see PostBuildCallout with "Connect domain" CTA
2. **Click "Connect domain"** → `CustomDomainSettings` opens inline in the callout
3. **Enter their domain** → see CNAME instructions, copy the target value
4. **Configure DNS** → come back, click "Refresh Status" → badge updates to Verified
5. **See their domain in TopBar** → domain shows with ✓ when verified, "Pending" while DNS propagates

The billing layer (Stripe charge before domain activation) is intentionally deferred — the current experience shows the domain panel immediately. When billing is wired, the "Connect domain" CTA will check subscription tier first. This is the correct order: show the value before asking for payment.

---

## Plan complete and saved to `docs/plans/2026-03-06-custom-domain-addon.md`.

**Two execution options:**

**1. Subagent-Driven (this session)** — Fresh subagent per task, review between tasks, fast iteration.

**2. Parallel Session (separate)** — Open new session with `superpowers:executing-plans`, batch execution with checkpoints.

Which approach?
