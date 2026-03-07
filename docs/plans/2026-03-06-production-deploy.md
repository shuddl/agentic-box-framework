# Production Deploy — box.j--a.net

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Merge all V3 work, fix every launch blocker, and deploy AgentBox to box.j--a.net for a 50-user launch.

**Architecture:** Three deployables — backend Cloudflare Worker (`api.box.j--a.net`), preview Worker (`preview.box.j--a.net`), and frontend on Cloudflare Pages (`box.j--a.net`). All new code is on `feat/v3-production-launch` and must be merged to `main` before deploy. Two new DB migrations must run on production D1.

**Execution order:** Tasks 1–6 are pure code (Claude does them). Tasks 7 is human-only (secrets). Tasks 8–12 are deploy + verify.

**Test runner:** `npm run test` in `frontend/` (Vitest). Never jest.

**Worktree path:** `.worktrees/v3-production-launch` — all worktree steps run there.

---

## Task 1: Fix duplicate migration number in the worktree

**Problem:** `031_update_usage.sql` was added on the worktree but `031_published_at.sql` already exists on main. Must renumber before merging or production migrations will collide.

**Files:**
- Rename: `.worktrees/v3-production-launch/backend/migrations/031_update_usage.sql` → `033_update_usage.sql`
- Rename: `.worktrees/v3-production-launch/backend/migrations/032_per_app_db.sql` → `034_per_app_db.sql`

**Step 1: Rename the files**

```bash
cd ".worktrees/v3-production-launch/backend/migrations"
mv 031_update_usage.sql 033_update_usage.sql
mv 032_per_app_db.sql 034_per_app_db.sql
```

**Step 2: Verify no code references them by filename**

```bash
grep -r "031_update_usage\|032_per_app_db" \
  "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/.worktrees/v3-production-launch/backend/src" \
  --include="*.ts"
```

Expected output: nothing (these filenames are not imported by TypeScript).

**Step 3: Run frontend tests to confirm nothing broke**

```bash
cd ".worktrees/v3-production-launch/frontend"
npm run test
```

Expected: 78 passed.

**Step 4: Commit**

```bash
cd ".worktrees/v3-production-launch"
git add backend/migrations/
git commit -m "fix(migrations): renumber 031_update_usage→033, 032_per_app_db→034 to avoid collision with existing 031_published_at"
```

---

## Task 2: Wire the landing page for unauthenticated visitors

**Problem:** `LandingPage.tsx` exists in the worktree but unauthenticated visitors to `box.j--a.net` see a Clerk redirect loop instead of a marketing page. Two changes needed: (a) make `/` a public route in middleware so Clerk doesn't redirect before the page renders; (b) show `LandingPage` in the `<SignedOut>` block instead of `<RedirectToSignIn />`.

**Files:**
- Modify: `.worktrees/v3-production-launch/frontend/src/middleware.ts`
- Modify: `.worktrees/v3-production-launch/frontend/src/app/page.tsx`

**Step 1: Read current middleware**

Read `.worktrees/v3-production-launch/frontend/src/middleware.ts` to confirm exact content before editing.

**Step 2: Add `/` to public routes**

In `middleware.ts`, change:

```ts
const isPublicRoute = createRouteMatcher([
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/api/proxy(.*)',
]);
```

To:

```ts
const isPublicRoute = createRouteMatcher([
  '/',
  '/sign-in(.*)',
  '/sign-up(.*)',
  '/api/proxy(.*)',
]);
```

**Step 3: Read current page.tsx**

Read `.worktrees/v3-production-launch/frontend/src/app/page.tsx` to confirm exact content.

**Step 4: Add LandingPage import and wire to SignedOut**

In `page.tsx`, add the import at the top:

```ts
import LandingPage from '@/components/landing/LandingPage';
```

Change the `<SignedOut>` block from:

```tsx
      <SignedOut>
        <RedirectToSignIn />
      </SignedOut>
```

To:

```tsx
      <SignedOut>
        <LandingPage onGetStarted={() => { window.location.href = '/sign-up'; }} />
      </SignedOut>
```

**Step 5: Run tests**

```bash
cd ".worktrees/v3-production-launch/frontend"
npm run test
```

Expected: 78 passed (no regressions — LandingPage.test.tsx already passes).

**Step 6: Commit**

```bash
cd ".worktrees/v3-production-launch"
git add frontend/src/middleware.ts frontend/src/app/page.tsx
git commit -m "feat(landing): show LandingPage to unauthenticated visitors at /"
```

---

## Task 3: Remove junk files and commit main-branch loose ends

**Problem:** Two stray component copies on `main` will confuse TypeScript and Next.js module resolution. Also `frontend/src/app/layout.tsx` (edge runtime fix) and `frontend/package-lock.json` are uncommitted on `main`.

**Files:**
- Delete: `frontend/src/components/builder/PostBuildCallout 2.tsx`
- Delete: `frontend/src/components/builder/PostBuildCallout 3.tsx`
- Stage: `frontend/src/app/layout.tsx`
- Stage: `frontend/package-lock.json`

**Step 1: Work on main branch (NOT the worktree)**

All steps in this task run from the repo root:
```
/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/
```

**Step 2: Delete the junk files**

```bash
rm "frontend/src/components/builder/PostBuildCallout 2.tsx"
rm "frontend/src/components/builder/PostBuildCallout 3.tsx"
```

**Step 3: Commit all loose ends on main**

```bash
git add "frontend/src/components/builder/PostBuildCallout 2.tsx" \
        "frontend/src/components/builder/PostBuildCallout 3.tsx" \
        frontend/src/app/layout.tsx \
        frontend/package-lock.json \
        frontend/tsconfig.json
git commit -m "fix(infra): remove stale component copies, remove edge runtime from layout, sync lockfile"
```

---

## Task 4: Update wrangler.toml with V3 environment variables

**Problem:** Several new env vars are referenced by V3 code (`APP_URL`, `PLAUSIBLE_DOMAIN`, `CF_ZONE_ID`, the three Stripe add-on price IDs, `ADMIN_USER_IDS`) but are absent from `wrangler.toml`. Missing non-secret vars cause silent failures at runtime.

**Files:**
- Modify: `backend/wrangler.toml` (the one on main — NOT the worktree copy)

**Step 1: Read the current wrangler.toml**

Read `backend/wrangler.toml` to get the exact `[vars]` section.

**Step 2: Add the new vars to the `[vars]` section**

Append after the existing `ADMIN_USER_ID = ""` line:

```toml
ADMIN_USER_IDS = ""       # Set after first login: comma-separated Clerk user IDs e.g. "user_abc,user_xyz"
APP_URL = "https://box.j--a.net"
PLAUSIBLE_DOMAIN = ""     # Optional: set to your Plausible instance domain to inject analytics in generated apps
CF_ZONE_ID = "66e943def777998a8cff755b93546e1d"   # j--a.net zone
CF_ACCOUNT_ID = ""        # Set to your Cloudflare account ID (visible in dashboard URL)
# Add CF_API_TOKEN via: wrangler secret put CF_API_TOKEN  (needs custom_hostnames:edit permission)
# Stripe add-on prices — create in Stripe dashboard, then paste IDs here
STRIPE_PRICE_CUSTOM_DOMAIN = ""
STRIPE_PRICE_REAL_DATABASE = ""
STRIPE_PRICE_PAYMENTS_ADDON = ""
STRIPE_PRICE_ANALYTICS = ""
```

**Step 3: Commit**

```bash
git add backend/wrangler.toml
git commit -m "chore(config): add V3 env vars to wrangler.toml (APP_URL, CF_ZONE_ID, Stripe add-on prices)"
```

---

## Task 5: Merge feat/v3-production-launch into main

**Problem:** 10 commits of production-ready V3 features are on the worktree branch. All have passing tests. Now that migrations are renumbered, it's safe to merge.

**Files:** No file edits — git operation only.

**Step 1: From repo root, merge**

```bash
git merge feat/v3-production-launch --no-ff -m "feat(v3): merge V3 production launch — analytics, billing, custom domains, auth/stripe generators, per-app D1, landing page"
```

**Step 2: Verify no migration conflicts**

```bash
ls backend/migrations/ | grep "^03" | sort
```

Expected output (no duplicates):
```
030_templates.sql
031_published_at.sql
033_update_usage.sql
034_per_app_db.sql
036_agent_subscriptions.sql
```

**Step 3: Run all tests on the merged main**

```bash
cd frontend && npm run test
```

Expected: 78 passed.

**Step 4: Verify backend TypeScript compiles**

```bash
cd backend && npx tsc --noEmit
```

Expected: no errors (warnings are OK).

---

## Task 6: ⚠️ HUMAN TASK — Set production secrets

**You must do this step. Claude cannot set Wrangler secrets.**

Run each command below from `backend/`. These are one-time operations; Wrangler stores them encrypted in the Cloudflare dashboard.

```bash
cd backend

# REQUIRED — without this the build engine is completely broken
echo "your-anthropic-key" | npx wrangler secret put ANTHROPIC_API_KEY --env production

# REQUIRED — used to encrypt stored secrets
echo "a-random-32-char-string" | npx wrangler secret put SECRETS_ENCRYPTION_KEY --env production

# REQUIRED for billing
echo "sk_live_..." | npx wrangler secret put STRIPE_SECRET_KEY --env production
echo "whsec_..." | npx wrangler secret put STRIPE_WEBHOOK_SECRET --env production
echo "pk_live_..." | npx wrangler secret put STRIPE_PUBLISHABLE_KEY --env production

# OPTIONAL but recommended
echo "your-resend-key" | npx wrangler secret put RESEND_API_KEY --env production
echo "your-gemini-key" | npx wrangler secret put GEMINI_API_KEY --env production

# For custom domain provisioning (needs custom_hostnames:edit scope)
echo "your-cf-api-token" | npx wrangler secret put CF_API_TOKEN --env production
```

**Also in `wrangler.toml` (not a secret — edit the file directly):**
- Set `ADMIN_USER_IDS` to your Clerk user ID (get from Clerk dashboard after first sign-in)
- Paste your Stripe add-on Price IDs into `STRIPE_PRICE_CUSTOM_DOMAIN`, `STRIPE_PRICE_REAL_DATABASE`, `STRIPE_PRICE_PAYMENTS_ADDON`, `STRIPE_PRICE_ANALYTICS`
- Set `CF_ACCOUNT_ID` to your Cloudflare account ID

**Tell Claude when done.** Claude will continue with Task 7.

---

## Task 7: Deploy backend Worker

**Step 1: Verify wrangler is authenticated**

```bash
cd backend && npx wrangler whoami
```

Expected: shows your Cloudflare account name.

**Step 2: Deploy**

```bash
cd backend && npx wrangler deploy --env production
```

Expected: `✅ Deployed agentbox-engine to api.box.j--a.net`

**Step 3: Health check**

```bash
curl https://api.box.j--a.net/api/health
```

Expected: `{"ok":true}` or similar 200 response.

**If deploy fails:** Check `npx wrangler tail --env production` for errors. Most common cause is missing secrets or TypeScript compile error.

---

## Task 8: Run new migrations on production D1

**These two migrations are new and not yet on production.** Run them in order. They are additive (CREATE TABLE IF NOT EXISTS / ALTER TABLE ADD COLUMN) — safe to run.

**Step 1: Run 033_update_usage.sql**

```bash
cd backend
npx wrangler d1 execute agentbox-core \
  --env production \
  --file migrations/033_update_usage.sql
```

Expected: `🌀 Executing on agentbox-core ... ✅`

**Step 2: Run 034_per_app_db.sql**

```bash
npx wrangler d1 execute agentbox-core \
  --env production \
  --file migrations/034_per_app_db.sql
```

Expected: `🌀 Executing on agentbox-core ... ✅`

**Step 3: Verify schema**

```bash
npx wrangler d1 execute agentbox-core \
  --env production \
  --command "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('update_usage', 'previews') ORDER BY name"
```

Expected: two rows — `previews` and `update_usage`.

**Step 4: Verify tasks table has new columns**

```bash
npx wrangler d1 execute agentbox-core \
  --env production \
  --command "PRAGMA table_info(tasks)" | grep "per_app_db"
```

Expected: shows `per_app_db_id`, `per_app_db_name`, `per_app_db_provisioned_at` columns.

---

## Task 9: Deploy preview Worker

**Step 1: Deploy**

```bash
cd preview-worker && npx wrangler deploy --env production
```

Expected: `✅ Deployed agentbox-preview to preview.box.j--a.net`

**If preview-worker has no `--env production` config**, run without `--env` flag:

```bash
cd preview-worker && npx wrangler deploy
```

---

## Task 10: Build and deploy frontend

The frontend builds to `.vercel/output/static` (Cloudflare Pages format). The `wrangler.toml` in `frontend/` configures the project name and output dir.

**Step 1: Install dependencies (in case lockfile changed)**

```bash
cd frontend && npm install
```

**Step 2: Build**

```bash
cd frontend && npm run build
```

Expected: `✓ Compiled successfully` — no TypeScript errors. Build artifacts land in `.vercel/output/static`.

If build fails with TS errors, read the error, fix the file, and re-run before continuing.

**Step 3: Deploy to Cloudflare Pages**

```bash
cd frontend
npx wrangler pages deploy .vercel/output/static \
  --project-name agentbox-app \
  --branch main
```

Expected: `✅ Deployment complete! URL: https://agentbox-app.pages.dev` (then propagates to `box.j--a.net` via DNS).

**Step 4: Verify custom domain**

Wait ~30s for DNS propagation, then:

```bash
curl -I https://box.j--a.net
```

Expected: `HTTP/2 200`

---

## Task 11: Smoke tests — verify the live app

**Step 1: Homepage loads**

Visit `https://box.j--a.net` in a browser.
- Unauthenticated: should see the LandingPage (headline visible, not a Clerk redirect).
- Click "Get Started": should redirect to `/sign-up`.

**Step 2: Sign in and load the app**

Sign in at `https://box.j--a.net/sign-in`.
Expected: after auth, lands on HomeView (the project/goal list). No blinking dot.

**Step 3: Create a Build goal**

Type a goal like "build a simple todo app" and submit.
Expected: streaming progress starts, SSE connection stays open, steps appear in the chat.

**Step 4: Check the admin dashboard**

Visit `https://box.j--a.net/admin` (after setting `ADMIN_USER_IDS`).
Expected: shows task stats, not a 403.

**Step 5: Backend health**

```bash
curl https://api.box.j--a.net/api/health
```

Expected: 200.

**Step 6: SSE stability test**

Open a task stream in the browser DevTools Network tab. Watch for 60 seconds.
Expected: connection stays open (no repeated reconnects).

---

## Task 12: Post-launch config — set ADMIN_USER_IDS

After your first sign-in, get your Clerk user ID from the Clerk dashboard (starts with `user_`).

**Step 1: Update wrangler.toml**

In `backend/wrangler.toml`, set:

```toml
ADMIN_USER_IDS = "user_your_actual_id_here"
```

**Step 2: Redeploy backend (fast — config-only change)**

```bash
cd backend && npx wrangler deploy --env production
```

**Step 3: Verify admin**

Visit `https://box.j--a.net/admin` — should now load without 403.

---

## Summary of human steps (things Claude cannot do)

| Step | What | Where |
|------|------|-------|
| Task 6 | `wrangler secret put ANTHROPIC_API_KEY` | backend/ |
| Task 6 | `wrangler secret put SECRETS_ENCRYPTION_KEY` | backend/ |
| Task 6 | `wrangler secret put STRIPE_SECRET_KEY` | backend/ |
| Task 6 | `wrangler secret put STRIPE_WEBHOOK_SECRET` | backend/ |
| Task 6 | `wrangler secret put STRIPE_PUBLISHABLE_KEY` | backend/ |
| Task 6 | Edit `ADMIN_USER_IDS`, `CF_ACCOUNT_ID`, Stripe Price IDs in wrangler.toml | backend/wrangler.toml |
| Task 12 | Set `ADMIN_USER_IDS` after first login | backend/wrangler.toml |

Claude executes Tasks 1–5, 7–12. Tasks 1–6 complete before any deploy begins.
