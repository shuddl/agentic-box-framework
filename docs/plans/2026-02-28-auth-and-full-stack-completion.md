# AgentBox: Auth Gate + End-to-End Product Completion Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix the Clerk sign-in gate so unauthenticated users cannot access the app, then validate and repair the complete user journey from first visit → app build → delivery, using an AI SDR for freight brokerage as the primary test case, then stress-test with 5 additional apps.

**Architecture:** Next.js 14 App Router + Clerk v6 on the frontend, Cloudflare Workers (Durable Objects) on the backend. Auth flows through Clerk JWT tokens sent as `Authorization: Bearer` headers to `api.box.j--a.net`. The SSE stream (`/api/tasks/:id/stream`) drives the entire real-time build experience.

**Tech Stack:** Next.js 14.2 (App Router, Edge runtime), @clerk/nextjs v6, Zustand, Cloudflare Workers (D1 + R2 + Durable Objects), Anthropic Claude (backend AI), Stripe for payments, Tailwind CSS, TypeScript.

---

## NORTH STAR: What AgentBox Is, Who It Serves, Why It Exists

AgentBox is an **autonomous end-to-end project execution platform for solo founders and operational professionals** who need to ship working digital products — apps, growth experiments, operational systems — without a development team.

**Who it serves, ultra-specifically:**
- Solo founders with $0–$1M ARR who need to move at startup speed without hiring engineers
- Spencer-archetype operators who built companies to meaningful scale ($10M+ ARR) and now run lean: no CTO, no dev team, can't afford $15K–$50K for an agency
- Fractional operators and consultants who need to rapidly prototype operational tools (runbooks, dashboards, client portals) for the businesses they advise
- Growth-focused founders who need landing pages, A/B test infrastructure, and marketing assets generated at scale, not hand-crafted

**What it does that competitors don't:**
- Takes someone from raw idea to a deployed, production-ready web application — not a prototype, not a Figma mockup, not a spec doc. A working URL.
- The AI doesn't just generate code — it manages the entire project: plans the architecture, asks the right clarifying questions, builds in phases, gets approval at each gate, and deploys to Cloudflare
- Three lifecycle modes (Build / Grow / Operate) cover the entire post-idea arc of a business — you don't switch tools when you graduate from "I need an app" to "I need to grow users" to "I need operational stability"
- The intake is consultative, not a form: AI interviews the user like a senior product manager would, surfaces assumptions, de-risks scope, and delivers a plain-English proposal with a fixed price before a single line of code is written

**What success looks like for a user:**
Spencer types: "Build me an AI sales development rep for a freight brokerage — it should qualify leads, draft cold outreach, and log activity to a CRM"
Result 25–35 minutes later: A working web app at a Cloudflare Pages URL with auth, a dashboard showing lead pipeline, a cold outreach email generator powered by Claude, and a simple CRM log — all built, tested, and deployed automatically. Spencer paid ~$45 for the build. The app would have cost $8K–$15K from a dev shop.

---

## PHASE 0 — RECON FINDINGS (Completed)

### Framework
- Next.js 14.2.35, App Router (`src/app/`), ALL routes use `export const runtime = 'edge'`
- @clerk/nextjs v6.37.4
- Cloudflare Pages deployment

### Auth Gaps Found
1. **No `/sign-in` or `/sign-up` routes** — these pages don't exist. The TopBar has a `<SignInButton mode="modal">` which is UI-only, not a hard gate.
2. **`middleware.ts` doesn't protect routes** — `clerkMiddleware()` without `auth().protect()` is a no-op for protection. Any unauthenticated user can reach the app.
3. **No UI-level guard in `page.tsx`** — no `<SignedOut><RedirectToSignIn /></SignedOut>` wrapper.
4. **`ClerkProvider` doesn't configure `signInUrl`/`signUpUrl`** — redirects won't work even if middleware tries to redirect.
5. **Result**: Unauthenticated users load the app, click "create project", the API call to `api.box.j--a.net/api/tasks` receives no `Authorization` header, backend returns 401, frontend shows generic "Failed to create project" error — no redirect to sign-in.

### Backend Auth State (Working Correctly)
- `ENABLE_CLERK_AUTH = "true"`, `DEV_BYPASS_AUTH = "false"`, `REQUIRE_CLOUDFLARE_ACCESS = "false"`
- `requireAuth()` at line 3653 of `backend/src/index.ts` correctly verifies Clerk JWT when bearer token is present; returns 401 when no bearer token and Clerk is enabled
- CORS: `ALLOWED_ORIGINS` includes `https://box.j--a.net` ✅
- Clerk JWKS: `https://clerk.box.j--a.net/.well-known/jwks.json` ✅

### Project Creation Flow (Working, Blocked Only by Auth)
`HomeView.tsx:handleCreate` → `createGoal()` in `api.ts` → POST `https://api.box.j--a.net/api/tasks` → backend creates Durable Object → SSE stream begins → `useStreamToChat` maps events to chat messages

### Build Engine Gap
- `build_frontend` capability currently generates a **single HTML file** — functional but not the promised multi-file app
- Preview served from R2 — preview worker needs deployment
- `useStreamToChat` has all the right SSE handlers (onPreview, onPreviewUpdated, onStep, etc.) — the frontend is ready; the backend build output needs improvement

### Console Error Source (299 errors)
- Race condition: `BuilderView` mounts and immediately calls `useStreamToChat(selectedProjectId)` which fires `streamGoal()`. If the project was just created (fresh navigate), the store hasn't finished hydrating `projects`. The SSE `onStatus` event fires `updateProject()` but the project might not be in the store yet.

---

## TASK 1: Create `/sign-in` and `/sign-up` Routes

**Files:**
- Create: `frontend/src/app/sign-in/[[...sign-in]]/page.tsx`
- Create: `frontend/src/app/sign-up/[[...sign-up]]/page.tsx`

**Step 1: Create sign-in page**

```tsx
// frontend/src/app/sign-in/[[...sign-in]]/page.tsx
import { SignIn } from '@clerk/nextjs';

export const runtime = 'edge';

export default function SignInPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a]">
      <SignIn
        appearance={{
          elements: {
            rootBox: 'font-mono',
            card: 'bg-[#111] border-2 border-[#2a2a2a] shadow-none rounded-none',
            headerTitle: 'text-white font-mono text-sm uppercase tracking-[0.2em]',
            headerSubtitle: 'text-[#888] font-mono text-xs',
            formButtonPrimary: 'bg-[#3b82f6] hover:bg-[#60a5fa] rounded-none font-mono text-xs uppercase tracking-[0.15em]',
            footerActionLink: 'text-[#3b82f6] font-mono text-xs',
            formFieldInput: 'bg-[#1a1a1a] border-2 border-[#2a2a2a] text-white font-mono text-sm rounded-none focus:border-[#3b82f6]',
            formFieldLabel: 'text-[#888] font-mono text-xs uppercase tracking-[0.15em]',
          },
        }}
      />
    </div>
  );
}
```

**Step 2: Create sign-up page**

```tsx
// frontend/src/app/sign-up/[[...sign-up]]/page.tsx
import { SignUp } from '@clerk/nextjs';

export const runtime = 'edge';

export default function SignUpPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0a0a]">
      <SignUp
        appearance={{
          elements: {
            rootBox: 'font-mono',
            card: 'bg-[#111] border-2 border-[#2a2a2a] shadow-none rounded-none',
            headerTitle: 'text-white font-mono text-sm uppercase tracking-[0.2em]',
            headerSubtitle: 'text-[#888] font-mono text-xs',
            formButtonPrimary: 'bg-[#3b82f6] hover:bg-[#60a5fa] rounded-none font-mono text-xs uppercase tracking-[0.15em]',
            footerActionLink: 'text-[#3b82f6] font-mono text-xs',
            formFieldInput: 'bg-[#1a1a1a] border-2 border-[#2a2a2a] text-white font-mono text-sm rounded-none focus:border-[#3b82f6]',
            formFieldLabel: 'text-[#888] font-mono text-xs uppercase tracking-[0.15em]',
          },
        }}
      />
    </div>
  );
}
```

**Step 3: Commit**
```bash
git add frontend/src/app/sign-in frontend/src/app/sign-up
git commit -m "feat: add Clerk sign-in and sign-up routes"
```

**Verify:** `curl -I https://box.j--a.net/sign-in` should return 200 after deploy.

---

## TASK 2: Fix ClerkProvider — Add signInUrl/signUpUrl

**Files:**
- Modify: `frontend/src/app/layout.tsx:58-60`

**Current code (line 58-60):**
```tsx
  if (!clerkEnabled) return inner;

  return <ClerkProvider>{inner}</ClerkProvider>;
```

**Replace with:**
```tsx
  if (!clerkEnabled) return inner;

  return (
    <ClerkProvider
      signInUrl="/sign-in"
      signUpUrl="/sign-up"
      signInFallbackRedirectUrl="/"
      signUpFallbackRedirectUrl="/"
    >
      {inner}
    </ClerkProvider>
  );
```

**Why:** Without `signInUrl`, Clerk's `<RedirectToSignIn />` doesn't know where to send users. This also ensures the UserButton "sign out" flow redirects back to `/sign-in` correctly.

**Step 2: Commit**
```bash
git add frontend/src/app/layout.tsx
git commit -m "fix: configure ClerkProvider with signInUrl and signUpUrl"
```

---

## TASK 3: Fix Middleware — Actually Protect Routes

**Files:**
- Modify: `frontend/src/middleware.ts` (full replacement)

**Current problem:** `clerkMiddleware()` without `auth().protect()` passes all requests through without redirecting unauthenticated users.

**New middleware:**
```typescript
// frontend/src/middleware.ts
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

const clerkEnabled = process.env.NEXT_PUBLIC_ENABLE_CLERK_AUTH === 'true';

const isPublicRoute = createRouteMatcher([
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/api/proxy(.*)',   // proxy is public — backend handles its own auth
]);

export default function middleware(req: NextRequest, event: NextFetchEvent) {
  if (!clerkEnabled) {
    return NextResponse.next();
  }

  return clerkMiddleware((auth, request) => {
    if (!isPublicRoute(request)) {
      auth().protect();
    }
  })(req, event);
}

export const config = {
  matcher: [
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    '/(api|trpc)(.*)',
  ],
};
```

**Why `auth().protect()`:** In Clerk v6, this is the correct way to redirect unauthenticated users to the sign-in page. It uses the `signInUrl` configured in ClerkProvider.

**Step 2: Commit**
```bash
git add frontend/src/middleware.ts
git commit -m "fix: protect all routes via Clerk middleware auth().protect()"
```

**Verify:**
1. Open browser in incognito
2. Visit `https://box.j--a.net`
3. Should redirect to `https://box.j--a.net/sign-in`
4. Sign in → should redirect back to `/`

---

## TASK 4: Add UI-Level Guard to page.tsx (Belt + Suspenders)

**Files:**
- Modify: `frontend/src/app/page.tsx`

**Current (line 10-23):**
```tsx
export default function App() {
  const selectedProjectId = useStore((s) => s.selectedProjectId);

  return (
    <>
      {clerkEnabled && <ClerkTokenBridge />}
      {selectedProjectId ? (
        <BuilderView key={selectedProjectId} clerkEnabled={clerkEnabled} />
      ) : (
        <HomeView clerkEnabled={clerkEnabled} />
      )}
    </>
  );
}
```

**Replace with:**
```tsx
import { SignedIn, SignedOut, RedirectToSignIn } from '@clerk/nextjs';

export default function App() {
  const selectedProjectId = useStore((s) => s.selectedProjectId);

  const appContent = (
    <>
      {clerkEnabled && <ClerkTokenBridge />}
      {selectedProjectId ? (
        <BuilderView key={selectedProjectId} clerkEnabled={clerkEnabled} />
      ) : (
        <HomeView clerkEnabled={clerkEnabled} />
      )}
    </>
  );

  if (!clerkEnabled) return appContent;

  return (
    <>
      <SignedIn>{appContent}</SignedIn>
      <SignedOut><RedirectToSignIn /></SignedOut>
    </>
  );
}
```

**Step 2: Commit**
```bash
git add frontend/src/app/page.tsx
git commit -m "fix: add SignedOut/RedirectToSignIn UI guard to main app page"
```

---

## TASK 5: Fix API Error Handling — 401 → Actionable Message

**Files:**
- Modify: `frontend/src/components/home/HomeView.tsx:102-104`

**Current:**
```tsx
    } catch {
      setCreateError('Failed to create project. Check your connection and try again.');
    }
```

**Replace with:**
```tsx
    } catch (err: unknown) {
      const isAuth = err instanceof Error && ('status' in err) && (err as any).status === 401;
      setCreateError(
        isAuth
          ? 'Sign in required to create a project.'
          : 'Failed to create project. Check your connection and try again.'
      );
    }
```

**Step 2: Commit**
```bash
git add frontend/src/components/home/HomeView.tsx
git commit -m "fix: show actionable error when project creation fails due to auth"
```

---

## TASK 6: Fix Race Condition — Store Hydration Before BuilderView Mounts

**Files:**
- Modify: `frontend/src/app/page.tsx`

**Problem:** When `setSelectedProject(newProjectId)` fires in HomeView, React immediately renders `<BuilderView>`. But the new project was added via `addProject()` — it IS in the store. The race is actually in `useStreamToChat`: it calls `streamGoal()` before the SSE can confirm the project exists on the backend. The real fix is to add the project to the store immediately (already done by `addProject`) and ensure `updateProject` in the stream handler handles missing projects gracefully.

**Files:**
- Modify: `frontend/src/store.ts:98-101`

**Current `updateProject`:**
```typescript
  updateProject: (id, updates) =>
    set((s) => ({
      projects: s.projects.map((p) => (p.id === id ? { ...p, ...updates } : p)),
    })),
```

**This is fine** — it already handles missing project (no-op if not found). The 299 errors are likely from components trying to render before Clerk is fully initialized. The real fix is ensuring `clerkEnabled` gate prevents render before Clerk loads.

**Actual fix — add `useAuth` loading check to page.tsx:**
```tsx
import { useAuth } from '@clerk/nextjs';

export default function App() {
  const selectedProjectId = useStore((s) => s.selectedProjectId);
  const { isLoaded } = clerkEnabled ? useAuth() : { isLoaded: true };

  if (!isLoaded) {
    return (
      <div className="flex h-screen items-center justify-center bg-[var(--bg-primary)]">
        <div className="h-2.5 w-2.5 bg-[var(--accent)] animate-pulse" />
      </div>
    );
  }
  // ... rest of component
```

**Note:** `useAuth()` cannot be called conditionally. Use a wrapper component:
```tsx
// Wrap in a component that's only rendered when clerkEnabled
function AuthGatedApp() {
  const { isLoaded } = useAuth();
  const selectedProjectId = useStore((s) => s.selectedProjectId);

  if (!isLoaded) {
    return <div className="flex h-screen items-center justify-center bg-[var(--bg-primary)]"><div className="h-2.5 w-2.5 bg-[var(--accent)] animate-pulse" /></div>;
  }

  return (
    <>
      <ClerkTokenBridge />
      <SignedIn>
        {selectedProjectId
          ? <BuilderView key={selectedProjectId} clerkEnabled={true} />
          : <HomeView clerkEnabled={true} />}
      </SignedIn>
      <SignedOut><RedirectToSignIn /></SignedOut>
    </>
  );
}

export default function App() {
  if (!clerkEnabled) {
    const selectedProjectId = useStore((s) => s.selectedProjectId);
    return selectedProjectId
      ? <BuilderView key={selectedProjectId} clerkEnabled={false} />
      : <HomeView clerkEnabled={false} />;
  }
  return <AuthGatedApp />;
}
```

**Step 2: Commit**
```bash
git add frontend/src/app/page.tsx
git commit -m "fix: wait for Clerk isLoaded before rendering app to prevent console error cascade"
```

---

## TASK 7: Deploy Auth Fixes via GitHub Actions

**Files:** (no new code — trigger the deploy)

**Step 1: Push all auth commits**
```bash
git push origin main
```

**Step 2: Watch GitHub Actions**
Go to `https://github.com/shuddl/agent-box-complete/actions`
Wait for "Deploy Frontend" workflow to complete (~3-5 minutes on Ubuntu).

**Step 3: Add required GitHub secrets (if not done)**
At `https://github.com/shuddl/agent-box-complete/settings/secrets/actions`:
- `CLOUDFLARE_API_TOKEN` — Cloudflare API token with Pages Edit permission
- `CLERK_SECRET_KEY` — `sk_live_UG3w9WXC8baSCDWB62zqyEMBg0Ai7DRSP6tZJsrzal`

**Step 4: Verify auth gate**
```bash
# Should get a redirect (301 or 307) to /sign-in
curl -I https://box.j--a.net/

# Sign-in page should return 200
curl -I https://box.j--a.net/sign-in
```

**Step 5: Manual smoke test**
1. Open incognito browser → visit `https://box.j--a.net`
2. Verify redirect to `/sign-in`
3. Sign in with Clerk account
4. Verify redirect back to `/` → app renders
5. Verify UserButton appears in top-right (signed in state)

---

## TASK 8: User Journey — AI SDR for Freight Brokerage (Primary Test)

This validates the entire product. Follow this journey manually while watching backend logs (`npx wrangler tail --env production`).

### Journey Step 1: Create Project

In HomeView, type:
> "Build me an AI sales development rep for a freight brokerage. It should qualify inbound leads by asking them about lane preferences, load volumes, and equipment type. Draft personalized cold outreach emails for them. Log all activity to a simple CRM view."

Select goal type: **Build**
Click **Send**

**Expected behavior:**
- `POST /api/tasks` succeeds (200, no 401)
- Project appears in store, view transitions to BuilderView
- SSE stream connects to `/api/tasks/:id/stream`
- `onIntakeQuestion` fires with 3-5 consultative questions about freight brokerage specifics

**Possible failure:** 401 error → Auth not wired (check Tasks 1-7 above)
**Possible failure:** `onIntakeQuestion` never fires → Stream not connecting (check CORS in wrangler.toml includes `https://box.j--a.net`)

### Journey Step 2: Answer Intake Questions

The AI should ask (given the consultative intake implemented in previous sessions):
1. What type of loads does your brokerage focus on? (dry van, flatbed, reefer, etc.)
2. What's your primary geographic focus? (regional, cross-country, specific lanes)
3. Do you have an existing CRM, or should we build one in? (single_choice)
4. What's the volume of leads per week you're working? (freeform)

**Expected behavior:**
- `IntakeQuestionCard` renders with multiple-choice options
- User selects answers and clicks "Continue"
- `POST /api/tasks/:id/intake` with answers → 200
- Another round of questions OR moves to proposal generation

### Journey Step 3: Review Proposal

After intake, `onIntakePrdReview` fires with a `UserFacingProposal`.

**Expected proposal content for freight brokerage SDR:**
```
productName: "FreightSDR"
theIdea: "A web app that helps freight brokers qualify leads and generate personalized cold outreach..."
whoItsFor: "Freight brokers managing 20-100+ leads per week who spend too much time on manual qualification..."
whatItDoes: [
  "You can enter a new lead and the AI asks them 5 questions to qualify lane fit",
  "Your outreach emails are generated automatically, personalized to their lanes and volume",
  "You can see all your leads in a CRM pipeline view (New, Qualified, Reached Out, Won, Lost)",
]
priceCents: 4500  // ~$45
```

**Expected behavior:**
- `IntakePrdReview` renders with "Your Plan" header
- Price shows as "$45.00" (NOT "$4,500" — pricing bug was fixed)
- "Approve & Build" button present, no checkbox required (consultative flow)
- User can "Request changes" to revise

### Journey Step 4: Approve Build

Click "Approve & Build"

**Expected behavior:**
- `POST /api/tasks/:id/intake` with `{ type: 'approve' }`
- `onBuildApprovalRequired` fires (if payment is required) → `build_approval` message appears
- OR build starts immediately if `REQUIRE_PAYMENT = "false"` (check wrangler.toml)

If `REQUIRE_PAYMENT = "false"` (currently set):
- Build starts immediately
- `onPlan` fires with step list → progress message appears with animated checklist
- Build steps animate through (pending → running → completed)

### Journey Step 5: Watch Build Progress

**Expected SSE events in order:**
1. `status` → planning
2. `plan` → steps array (5-8 steps for this app)
3. `step` (repeated) → each step animates from running to completed
4. `preview` → iframe loads with the built app URL
5. `complete` → "Your build is complete" message

**If preview never fires:** The `build_frontend` capability is generating HTML but not uploading to R2/deploying. This is the build engine gap.

### Journey Step 6: Iterate via Chat

Once build completes, type in chat:
> "Add a section to the lead qualification form that asks about payment terms (net 30, net 60, or immediate)"

**Expected:**
- `POST /api/tasks/:id/comments` with `{ message, intent: 'note' }`
- AI responds (via SSE `onOutput`) with confirmation
- `onPreviewUpdated` fires with new preview URL
- Preview iframe refreshes

### Journey Step 7: Handoff

Click the "Publish" button in TopBar (only appears when `previewUrl` is set).
Opens preview URL in new tab — the working app.

**Verification script after handoff:**
```bash
# Replace with actual preview URL from the build
PREVIEW_URL="https://your-preview.pages.dev"
curl -s "$PREVIEW_URL" | grep -o '<title>[^<]*</title>'
# Should contain the app title, not an error page
```

---

## TASK 9: Fix Build Engine — Multi-File App Output

**The current gap:** `build_frontend` in `TaskOrchestrator.ts` generates a single `index.html`. This needs to become a proper multi-file app.

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (find `build_frontend` capability)

**Step 1: Find the build_frontend handler**
```bash
grep -n "build_frontend\|buildFrontend\|BUILD_FRONTEND" backend/src/orchestrator/TaskOrchestrator.ts | head -20
```

**Step 2: Understand current output**
The current handler likely:
1. Calls Claude API with a prompt to generate HTML
2. Uploads to R2 as `index.html`
3. Sets preview URL

**Step 3: New multi-file approach**
Replace the single HTML generation with a structured multi-file prompt:

```typescript
const MULTI_FILE_SYSTEM_PROMPT = `
You are building a production web application. Generate exactly these files:

FILE: index.html
- Full HTML5 page with proper meta tags, links to styles.css and app.js
- DO NOT inline any CSS or JavaScript

FILE: styles.css
- All CSS for the application
- Use CSS custom properties for theming
- Mobile-first responsive design

FILE: app.js
- All JavaScript/application logic
- Use vanilla JS or a CDN-loaded library (unpkg.com)
- Fetch from /api/* endpoints (relative paths) for data

RESPOND IN THIS EXACT FORMAT (no other text):
===FILE: index.html===
[html content]
===FILE: styles.css===
[css content]
===FILE: app.js===
[js content]
`;
```

**Step 4: Parse Claude's response into files**
```typescript
function parseMultiFileOutput(raw: string): Array<{ filename: string; content: string }> {
  const files: Array<{ filename: string; content: string }> = [];
  const sections = raw.split(/===FILE:\s*/);
  for (const section of sections) {
    if (!section.trim()) continue;
    const newlineIdx = section.indexOf('\n');
    if (newlineIdx === -1) continue;
    const filename = section.slice(0, newlineIdx).replace(/===\s*$/, '').trim();
    const content = section.slice(newlineIdx + 1).replace(/===\s*$/, '').trim();
    if (filename && content) files.push({ filename, content });
  }
  return files;
}
```

**Step 5: Upload all files to R2**
```typescript
// For each file in the parsed output:
for (const file of parsedFiles) {
  await env.R2_BUCKET.put(`previews/${taskId}/${file.filename}`, file.content, {
    httpMetadata: { contentType: getMimeType(file.filename) },
  });
}
// Preview URL points to index.html
const previewUrl = `https://preview.box.j--a.net/${taskId}/index.html`;
```

**Step 6: Commit**
```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: generate multi-file web apps (html+css+js) instead of single HTML blob"
```

---

## TASK 10: Deploy Preview Worker

**The gap:** Files are uploaded to R2 but the preview URL (`preview.box.j--a.net`) needs a Cloudflare Worker to serve them with proper MIME types.

**Files:**
- Create: `preview-worker/wrangler.toml`
- Create: `preview-worker/src/index.ts`

**Step 1: Create wrangler.toml**
```toml
name = "agentbox-preview"
main = "src/index.ts"
compatibility_date = "2024-09-23"

[[r2_buckets]]
binding = "R2_BUCKET"
bucket_name = "agentbox-previews"

[routes]
pattern = "preview.box.j--a.net/*"
zone_name = "j--a.net"
```

**Step 2: Create worker src/index.ts**
```typescript
export interface Env {
  R2_BUCKET: R2Bucket;
}

const MIME_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  json: 'application/json',
  png: 'image/png',
  jpg: 'image/jpeg',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
};

function getMime(path: string): string {
  const ext = path.split('.').pop() ?? 'html';
  return MIME_TYPES[ext] ?? 'text/plain';
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    let key = url.pathname.slice(1); // remove leading /

    // SPA fallback: if no extension, serve index.html
    if (!key.includes('.') || key.endsWith('/')) {
      key = key.replace(/\/$/, '') + '/index.html';
    }

    const object = await env.R2_BUCKET.get(`previews/${key}`);
    if (!object) {
      // Try index.html fallback
      const indexKey = key.split('/').slice(0, 1).join('/') + '/index.html';
      const fallback = await env.R2_BUCKET.get(`previews/${indexKey}`);
      if (!fallback) {
        return new Response('Not found', { status: 404 });
      }
      return new Response(fallback.body, {
        headers: {
          'Content-Type': getMime('index.html'),
          'Cache-Control': 'no-cache',
          'Access-Control-Allow-Origin': '*',
        },
      });
    }

    return new Response(object.body, {
      headers: {
        'Content-Type': getMime(key),
        'Cache-Control': 'public, max-age=60',
        'Access-Control-Allow-Origin': '*',
      },
    });
  },
};
```

**Step 3: Deploy preview worker**
```bash
cd preview-worker
npx wrangler deploy
```

**Step 4: Add DNS record**
```bash
# Cloudflare Workers creates a route for preview.box.j--a.net automatically via wrangler.toml routes
# Verify:
curl -I https://preview.box.j--a.net/
# Should get 404 (no content yet) not connection refused
```

---

## TASK 11: Stress Test — 5 Additional App Requests

After the freight brokerage AI SDR works end-to-end, run these 5 tests. For each, document: intake questions asked, proposal accuracy, build time, preview URL, and any failures.

### Test 1: Restaurant Booking App
**Input:** "Build a restaurant reservation system. Diners can book a table, choose party size, pick date and time. Restaurant owner can see the day's bookings and mark tables as available or unavailable."
**Expected outcome:** App with public booking form + password-protected owner dashboard, ~$35–55
**Pass criteria:** Booking form renders, owner can view/manage reservations, no broken links

### Test 2: SaaS Invoice Generator
**Input:** "I need a simple invoicing tool for my consulting business. I can create a client, add line items with hours and rates, generate a PDF invoice, and track which invoices are paid."
**Expected outcome:** CRUD interface for clients + invoices, PDF generation, ~$40–65
**Pass criteria:** Can create invoice, mark as paid, download PDF (or view print-ready version)

### Test 3: Employee Shift Scheduler
**Input:** "Build a weekly shift scheduler for a small retail store. Manager can drag employees onto time slots. Employees can see their schedule and submit time-off requests."
**Expected outcome:** Visual schedule grid, employee management, ~$55–80
**Pass criteria:** Schedule renders with time slots, manager can assign shifts

### Test 4: Lead Capture Landing Page + Email List
**Input:** "Build a landing page for my SaaS product 'DataSync Pro' — a tool that syncs spreadsheets to databases. I need a hero section, 3 feature callouts, a pricing table (Starter $29/mo, Pro $79/mo), and an email capture form."
**Expected outcome:** Polished landing page with all sections, ~$20–35
**Pass criteria:** Page loads, all sections render, form accepts email input

### Test 5: Inventory Management Dashboard
**Input:** "Build an inventory management system for a small ecommerce business. I can add products with SKU, name, quantity, and reorder point. The dashboard shows items that are low stock. I can manually adjust quantities when I receive shipments."
**Expected outcome:** Table/grid view of inventory, add/edit/delete, low-stock highlights, ~$35–50
**Pass criteria:** Products can be added/edited, low-stock items are highlighted differently

### For Each Test — Record
```
Test N: [Name]
Input: [exact prompt]
Intake questions: [list what the AI asked]
Proposal accuracy: [did it correctly identify scope?]
Price: [cents]
Build time: [minutes from approve to preview_ready]
Preview URL: [URL]
Issues found: [any errors, missing features, broken UI]
Pass/Fail:
```

---

## TASK 12: Fix STRIPE_WEBHOOK_SECRET (Backend Secret)

**Pending deployment:** The Stripe webhook secret still needs to be set in production.

**Step 1: Get the webhook secret**
1. Go to `https://dashboard.stripe.com/webhooks`
2. Find or create webhook endpoint pointing to `https://api.box.j--a.net/api/webhooks/stripe`
3. Copy the "Signing secret" (starts with `whsec_...`)

**Step 2: Set the secret**
```bash
cd backend
echo "whsec_YOUR_SECRET_HERE" | npx wrangler secret put STRIPE_WEBHOOK_SECRET
```

**Step 3: Verify**
```bash
curl -s https://api.box.j--a.net/api/health
# Should return {"status":"ok","version":"1.1.0"}

# Test a Stripe webhook event
stripe trigger payment_intent.succeeded
```

---

## TASK 13: Fix the 299 Console Errors (Race Condition Deep Fix)

**Root cause confirmed:** When BuilderView mounts, it has `selectedProjectId` set but the project data is only in `projects[]` if it was added before `setSelectedProject` fired. The SSE `onStatus` calls `updateProject(projectId, ...)` — if the project is missing, it's a no-op and logs nothing. The 299 errors are likely from Clerk attempting to call hooks before the provider is hydrated.

**Files:**
- Modify: `frontend/src/app/page.tsx`

**The real fix:** Check `useAuth().isLoaded` before rendering the app (see Task 6).

Additionally, add error boundary around BuilderView:
```tsx
// frontend/src/components/builder/BuilderViewErrorBoundary.tsx
'use client';
import { Component, type ReactNode } from 'react';

export default class BuilderViewErrorBoundary extends Component<
  { children: ReactNode; projectId: string },
  { hasError: boolean; error: Error | null }
> {
  state = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen items-center justify-center bg-[var(--bg-primary)]">
          <div className="border-2 border-[var(--error)] p-6 max-w-md">
            <p className="font-mono text-xs text-[var(--error)] uppercase tracking-[0.15em]">Build view error</p>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              {this.state.error?.message || 'An unexpected error occurred'}
            </p>
            <button
              onClick={() => this.setState({ hasError: false, error: null })}
              className="mt-4 border-2 border-[var(--border)] px-4 py-2 font-mono text-xs uppercase"
            >
              Retry
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
```

**Commit:**
```bash
git add frontend/src/components/builder/BuilderViewErrorBoundary.tsx frontend/src/app/page.tsx
git commit -m "fix: add error boundary for BuilderView and isLoaded gate for Clerk hydration"
```

---

## TASK 14: End-to-End Production Smoke Test

Run after Tasks 1-13 are deployed.

### Verification Checklist

**A. Auth Gate**
```bash
# Unauthenticated visit should redirect
curl -I https://box.j--a.net/
# Expected: 307 redirect to /sign-in (or 200 with sign-in content if Clerk handles it client-side)

curl -I https://box.j--a.net/sign-in
# Expected: 200
```

**B. Backend Health**
```bash
curl -s https://api.box.j--a.net/api/health
# Expected: {"status":"ok","timestamp":"...","version":"1.1.0"}
```

**C. Auth + Create Project (with valid session token)**
```bash
# After signing in, grab token from browser DevTools → Application → Cookies or Network tab
# Then:
TOKEN="your_clerk_session_token"
curl -s -X POST https://api.box.j--a.net/api/tasks \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "x-user-id: owner" \
  -d '{"instruction":"Build a simple todo app","title":"Test Todo","goalType":"build","checkpointMode":"phase","requirements":{"providerKeysRequired":[],"deployTarget":"cloudflare_managed"}}' | jq .
# Expected: {"id":"...","status":"intake","..."}
```

**D. SSE Stream**
```bash
TASK_ID="the_id_from_above"
curl -N -H "Authorization: Bearer $TOKEN" \
  -H "x-user-id: owner" \
  "https://api.box.j--a.net/api/tasks/$TASK_ID/stream"
# Expected: stream of SSE events (data: {...}\n\n)
```

**E. Clerk JWKS Reachable**
```bash
curl -s https://clerk.box.j--a.net/.well-known/jwks.json | jq '.keys | length'
# Expected: 1 or more keys
```

**F. Manual User Flow (5-minute check)**
1. Incognito browser → `https://box.j--a.net` → redirects to `/sign-in` ✅
2. Sign in → redirects to `/` ✅
3. Type "Build a simple todo app" → click Send ✅
4. Intake questions appear in chat ✅
5. Answer questions → proposal appears with correct price ✅
6. Click "Approve & Build" → progress checklist animates ✅
7. Preview URL appears in iframe ✅
8. Click "Publish" → app opens in new tab ✅

---

## TASK 15: Identify and Document Next Build Gaps

After running the full journey, document in `docs/plans/production-tracker.md`:

### Gap 1: Build Engine Output Quality
**Current:** Single-page HTML with inline styles
**Target:** Multi-file app with proper separation, API integrations, and real data persistence
**Fix needed:** Upgrade `build_frontend` prompt + parser (Task 9)

### Gap 2: Data Persistence in Built Apps
**Current:** Built apps have no backend — all data is in-memory (localStorage at best)
**Target:** Built apps can read/write to a Cloudflare D1 database provisioned automatically
**Fix needed:** Backend capability to provision D1 database per build + generate API routes
**Estimated effort:** 3-4 days

### Gap 3: Preview Worker
**Current:** Preview URL exists in R2 but no Worker serves it
**Target:** `preview.box.j--a.net/:taskId/` serves the built app
**Fix needed:** Task 10 (preview worker deployment)

### Gap 4: Iterative Refinement
**Current:** User can send comments but the AI's response via `onPreviewUpdated` isn't reliably working
**Target:** User types "make the header bigger" → preview updates in 30-60 seconds
**Fix needed:** Implement iterative-refinement skill properly in TaskOrchestrator

### Gap 5: Payment Flow (If REQUIRE_PAYMENT turns on)
**Current:** `REQUIRE_PAYMENT = "false"` — builds are free in current config
**Target:** User approves proposal, enters credit card via Stripe Elements, payment processed, build starts
**Status:** Stripe integration exists but `STRIPE_WEBHOOK_SECRET` not configured (Task 12)

---

## What Was NOT Asked But Should Be Included

### Missing: Error Monitoring
**Problem:** When builds fail in production, there's no alert. `console.error` goes to Cloudflare logs (Wrangler tail) but Spencer isn't watching that 24/7.
**Fix:** Add `SLACK_ALERT_WEBHOOK` secret (already in wrangler.toml as a comment) and trigger on:
- Task failures after all retries
- Auth verification failures (potential attack patterns)
- R2 upload failures

### Missing: Rate Limit UX
**Problem:** The backend has rate limiting (`requestsPerMinute`, `requestsPerDay`) but the frontend shows a generic "Failed to create project" error when rate limited.
**Fix:** Handle `ApiError` with `status === 429` → show "You've hit the daily limit. Come back tomorrow."

### Missing: Project Deletion
**Problem:** Users can see their project history (from `listGoals()`) but cannot delete failed or abandoned projects. The UI has no delete button.
**Fix:** Add delete button to `ProjectCard.tsx` → call `DELETE /api/tasks/:id`

### Missing: Mobile-First Testing
**Problem:** The split-pane layout works on desktop. Mobile uses a chat/preview toggle. But the intake question cards and proposal review have never been tested on iPhone-sized screens.
**Fix:** QA pass on 390px viewport. The `max-w-[540px]` on IntakePrdReview may overflow on mobile.

### Missing: Stripe Public Key in Frontend
**Problem:** `.env.local` is missing `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`. `StripeWrapper.tsx` needs this to render the payment form.
**Fix:** Add to GitHub secrets and `.env.local`:
```
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...
```

### Missing: Proper SEO / OG Meta for Shared Previews
**Problem:** When Spencer shares a preview URL (`preview.box.j--a.net/:id/`), there's no OG title/description.
**Fix:** Preview worker should inject default OG meta if the HTML doesn't have it.

---

## Changelog Summary (What This Plan Fixes)

| File | Change | Why |
|------|--------|-----|
| `app/sign-in/[[...sign-in]]/page.tsx` | CREATE | Sign-in route required for Clerk redirects |
| `app/sign-up/[[...sign-up]]/page.tsx` | CREATE | Sign-up route required for Clerk redirects |
| `app/layout.tsx` | ADD signInUrl/signUpUrl to ClerkProvider | Redirects don't work without these |
| `src/middleware.ts` | Rewrite with auth().protect() | Middleware was a no-op for protection |
| `app/page.tsx` | ADD SignedOut/RedirectToSignIn + isLoaded gate | Belt-and-suspenders + console error fix |
| `home/HomeView.tsx` | IMPROVE error message for 401 | Actionable error instead of generic |
| `preview-worker/` | CREATE | Serve R2 multi-file apps at preview.box.j--a.net |
| `orchestrator/TaskOrchestrator.ts` | IMPROVE build_frontend | Multi-file output instead of single HTML |

**To roll back any commit:** `git revert <sha>` (each task is its own commit)

---

## Execution Options

**Plan saved to:** `docs/plans/2026-02-28-auth-and-full-stack-completion.md`

**Option 1: Subagent-Driven (this session)**
I dispatch a fresh subagent per task, review between tasks. Fast iteration, catches issues early.

**Option 2: Parallel Session (separate)**
Open new Claude Code session in the repo root. Use `superpowers:executing-plans`. Good for batching Tasks 1-7 (auth fixes) and running them while you do something else.

**Recommended:** Start with Option 1 for Tasks 1-7 (auth fixes) since they're interconnected. Tasks 9-10 (build engine) can be a separate parallel session.
