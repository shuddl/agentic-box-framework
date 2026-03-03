# Working Tree Cleanup & Completion Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Land all legitimate in-progress backend/frontend work that was left unstaged, restore one mission-critical deleted file, and permanently delete what was intentionally cleaned up.

**Architecture:** The unstaged changes fall into four groups — (A) clean work to commit, (B) a critical file wrongly deleted, (C) planned deletions that are correct, and (D) leftover junk to delete. Each group is handled as a separate commit so the history is legible.

**Tech Stack:** Cloudflare Workers (backend), Next.js 14 / Cloudflare Pages (frontend), D1 SQLite, R2, Wrangler CLI

---

## Mission Alignment Audit

Before touching anything, here is what each change is and whether it serves the mission (autonomous build/grow/operate platform for non-technical founders):

| Change | Mission? | Decision |
|--------|----------|----------|
| `backend/src/env.ts` — adds REQUIRE_PAYMENT type | ✅ | Commit |
| `backend/wrangler.toml` — adds REQUIRE_PAYMENT flag, workers_dev, routes | ✅ | Commit |
| `frontend/src/app/api/proxy` — production URL default | ✅ | Commit |
| `frontend/src/lib/api-base.ts` — simplified routing | ✅ | Commit |
| `backend/src/health-check-worker.ts` — queries previews table | ✅ | Commit (after migration 020) |
| `backend/migrations/019_fix_tasks_id_type.sql` | ✅ CRITICAL | Commit + apply |
| `backend/migrations/020_create_previews_table.sql` | ✅ CRITICAL | Commit + apply |
| `backend/src/orchestrator/canonical-spec.ts` | ✅ | Commit (future use) |
| `backend/src/stage2/routes.ts` stub | ✅ Shopify era is gone | Commit |
| `docs/release-evidence/` deleted | ✅ Cleanup | Commit deletions |
| `features/README.md` deleted | ✅ Stale | Commit deletions |
| `.github/workflows/fe-be-parity.yml` deleted | ✅ Was Shopify parity | Commit deletion |
| `scripts/measure-veqi.sh` deleted | ✅ Shopify-era metric | Commit deletion |
| `scripts/check-fe-be-parity.sh` deleted | ✅ Shopify-era | Commit deletion |
| `preview-worker/src/index.ts` DELETED | ❌ WRONG — serves app previews from R2 | RESTORE |
| `.github/workflows/quality.yml` DELETED | ⚠️ Needs replacement | Create minimal CI |
| `scripts/smoke-prod-auth.sh` + `validate-prod-config.sh` deleted | ✅ Stale | Commit deletions |
| `skills/*.SKILL.md` (7 files) deleted | ⚠️ Design docs for capability agents | Commit deletions (none implemented; replace with focused roadmap later) |
| `backend/src/stage2/routes 2.ts` (space in name) | ❌ Accident | Delete from disk |
| `backend/src/stripe.ts` | ❌ Exact duplicate of `stripe-service.ts` | Delete from disk |
| `developerToolsBrowserProblems.md` | ❌ Debugging scratch notes | Delete from disk |

---

## Task 1: Apply the Critical Migrations

These two migrations fix production bugs. Apply them first, before committing anything, so the health-check-worker change makes sense.

**Files:**
- `backend/migrations/019_fix_tasks_id_type.sql` (already exists on disk)
- `backend/migrations/020_create_previews_table.sql` (already exists on disk)

**Step 1: Verify the migrations look correct**

Read both files and confirm:
- 019 drops and recreates `tasks` table with `id TEXT PRIMARY KEY`
- 020 creates `previews` table with columns: id, task_id, user_id, status, preview_url, etc.

Run:
```bash
cat backend/migrations/019_fix_tasks_id_type.sql
cat backend/migrations/020_create_previews_table.sql
```

**Step 2: Apply migration 019 to production**

```bash
cd backend
npx wrangler d1 execute agentbox-core --remote --file=migrations/019_fix_tasks_id_type.sql
```

Expected: `✅ Executed` with no errors.

> ⚠️ Migration 019 drops and recreates the tasks table. This is safe ONLY if the table is empty in production OR all existing data uses text IDs. Verify first:
```bash
npx wrangler d1 execute agentbox-core --remote --command="SELECT COUNT(*) FROM tasks"
```
If count > 0, read the migration carefully — it may drop existing rows. Ask Spencer to confirm before proceeding.

**Step 3: Apply migration 020 to production**

```bash
npx wrangler d1 execute agentbox-core --remote --file=migrations/020_create_previews_table.sql
```

Expected: `✅ Executed` with no errors. (Uses `CREATE TABLE IF NOT EXISTS` so it's safe to rerun.)

**Step 4: Verify tables exist**

```bash
npx wrangler d1 execute agentbox-core --remote --command="SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

Expected: both `tasks` and `previews` appear in the list.

**Step 5: Commit the migration files**

```bash
cd ..
git add backend/migrations/019_fix_tasks_id_type.sql backend/migrations/020_create_previews_table.sql
git commit -m "feat: add migrations 019 (tasks TEXT id) and 020 (previews table)"
```

---

## Task 2: Restore the Preview Worker

`preview-worker/src/index.ts` was deleted from the working tree. This is wrong — it serves generated app files from R2 to the iframe in the builder view. Without it, the live preview breaks.

**Files:**
- Restore: `preview-worker/src/index.ts`

**Step 1: Restore from git**

```bash
git checkout HEAD -- preview-worker/src/index.ts
```

Expected: file reappears at `preview-worker/src/index.ts`, `git status` no longer shows it as deleted.

**Step 2: Verify it compiles**

```bash
cd preview-worker
npx wrangler deploy --dry-run 2>&1 | tail -5
```

Expected: no TypeScript errors. If `wrangler.toml` is missing from `preview-worker/`, check if it exists in the parent `backend/wrangler.toml` or create a minimal one:
```toml
name = "agentbox-preview"
main = "src/index.ts"
compatibility_date = "2025-01-01"

[[r2_buckets]]
binding = "BUCKET"
bucket_name = "agentbox-workspaces"
```

**Step 3: Commit the restore**

```bash
cd ..
git add preview-worker/src/index.ts
git commit -m "fix: restore preview-worker (serves R2 app files to builder iframe)"
```

---

## Task 3: Commit Clean Backend + Frontend Changes

These are complete, correct changes that just need to be committed.

**Files:**
- Modify: `backend/src/env.ts`
- Modify: `backend/wrangler.toml`
- Modify: `backend/src/health-check-worker.ts`
- Modify: `frontend/src/app/api/proxy/[...path]/route.ts`
- Modify: `frontend/src/lib/api-base.ts`
- Add: `backend/src/orchestrator/canonical-spec.ts`
- Modify: `backend/src/stage2/routes.ts` (stub)

**Step 1: Verify each change is sensible**

Run a quick sanity check on the frontend files:
```bash
cd frontend && npm run lint 2>&1 | tail -10
```
Expected: no new errors.

**Step 2: Stage and commit the backend changes**

```bash
cd ..
git add backend/src/env.ts backend/wrangler.toml backend/src/health-check-worker.ts backend/src/orchestrator/canonical-spec.ts backend/src/stage2/routes.ts
git commit -m "feat: add REQUIRE_PAYMENT flag, previews health check, canonical-spec module"
```

**Step 3: Stage and commit the frontend routing changes**

```bash
git add "frontend/src/app/api/proxy/[...path]/route.ts" frontend/src/lib/api-base.ts
git commit -m "fix: default API base to production URL, remove ALLOW_DIRECT_API guard"
```

---

## Task 4: Commit All Intentional Deletions

These files are correctly gone. Commit the deletions in one clean pass.

**Files to delete (already deleted on disk, just need `git rm`):**
- `.github/workflows/fe-be-parity.yml` — Shopify-era CI
- `docs/release-evidence/2026-02-16/` and `/2026-02-17/` and `/2026-02-20/` — stale docs
- `features/README.md` — stale
- `scripts/check-fe-be-parity.sh`, `scripts/measure-veqi.sh`, `scripts/smoke-prod-auth.sh`, `scripts/smoke-prod-authenticated.sh`, `scripts/validate-prod-config.sh`
- `skills/data-pipeline/SKILL.md`, `skills/deployment/SKILL.md`, `skills/email-automation/SKILL.md`, `skills/payment-processing/SKILL.md`, `skills/seo-optimization/SKILL.md`, `skills/social-media/SKILL.md`, `skills/testing-automation/SKILL.md`

**Step 1: Stage all deletions at once**

```bash
git add -u .github/workflows/fe-be-parity.yml
git add -u docs/release-evidence/
git add -u features/README.md
git add -u scripts/
git add -u skills/data-pipeline/ skills/deployment/ skills/email-automation/ skills/payment-processing/ skills/seo-optimization/ skills/social-media/ skills/testing-automation/
```

**Step 2: Verify staged deletions look right**

```bash
git diff --cached --stat
```

Expected: only deletions, ~1500+ lines removed, nothing unexpected.

**Step 3: Commit**

```bash
git commit -m "chore: remove Shopify-era CI, stale scripts, old release docs, and unimplemented skill stubs"
```

---

## Task 5: Delete Junk Files from Disk (Never Commit)

These files exist on disk but should never be committed. Delete them cleanly.

**Files:**
- `backend/src/stage2/routes 2.ts` — accidental copy with space in filename (the original `routes.ts` was properly stubbed, this is the old full version with the space name)
- `backend/src/stripe.ts` — exact duplicate of `stripe-service.ts` with no code difference. Incomplete rename. `index.ts` still imports `stripe-service.ts`, so just delete the copy.
- `developerToolsBrowserProblems.md` — scratch debugging notes

**Step 1: Delete from disk**

```bash
rm "backend/src/stage2/routes 2.ts"
rm "backend/src/stripe.ts"
rm "developerToolsBrowserProblems.md"
```

**Step 2: Verify git status is clean for these paths**

```bash
git status --short | grep -E "routes 2|stripe\.ts|developerTools"
```

Expected: no output (untracked files removed from disk are simply gone — no git action needed for untracked files).

---

## Task 6: Replace Quality CI

`.github/workflows/quality.yml` was deleted because it depended on `validate-prod-config.sh` which no longer exists. Replace with a minimal CI that just runs frontend lint and type-check, which is what actually matters.

**Files:**
- Create: `.github/workflows/quality.yml`

**Step 1: Write the new minimal quality workflow**

Create `.github/workflows/quality.yml`:

```yaml
name: Quality

on:
  pull_request:
    branches: [main]
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  frontend:
    name: Frontend
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: frontend
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: frontend/package-lock.json
      - run: npm ci
      - run: npm run lint
      - name: Type check
        run: npx tsc --noEmit

  backend:
    name: Backend Types
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: backend
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
          cache-dependency-path: backend/package-lock.json
      - run: npm ci
      - name: Type check
        run: npx tsc --noEmit
```

**Step 2: Verify the frontend tsc command works locally**

```bash
cd frontend && npx tsc --noEmit 2>&1 | tail -15
```

Expected: exits 0 with no errors (or known pre-existing errors only — note any and confirm with Spencer).

**Step 3: Commit**

```bash
cd ..
git add .github/workflows/quality.yml
git commit -m "ci: replace quality workflow with frontend lint + tsc, backend tsc"
```

---

## Task 7: Commit Untracked Plan Docs and Push Everything

**Files:**
- `docs/plans/2026-02-27-consultative-intake-design.md`
- `docs/plans/2026-02-27-consultative-intake-implementation.md`

**Step 1: Commit the plan docs**

```bash
git add docs/plans/2026-02-27-consultative-intake-design.md docs/plans/2026-02-27-consultative-intake-implementation.md docs/plans/2026-03-01-working-tree-cleanup.md
git commit -m "docs: add consultative intake design + implementation plans, cleanup plan"
```

**Step 2: Push all commits to origin/main**

```bash
git push origin main
```

Expected: 5-7 commits pushed successfully. The GitHub Actions deploy-frontend.yml will trigger and deploy the frontend to Cloudflare Pages.

**Step 3: Verify the push triggers CI**

Check GitHub Actions for the quality and deploy-frontend workflows running. Both should pass.

**Step 4: Verify production after deploy**

Once the Cloudflare Pages deploy completes (check GitHub Actions):
```bash
curl -s -o /dev/null -w "%{http_code}" https://box.j--a.net/api/proxy/health
```
Expected: 200.

```bash
curl -s -o /dev/null -w "%{http_code}" https://box.j--a.net
```
Expected: 200.

---

## What This Does NOT Cover (Follow-up work)

After this plan is complete, the following remain for separate planning:

1. **Capability agents** — The 7 deleted SKILL.md files (data-pipeline, email-automation, etc.) described capability agents that were "designed but not implemented." These were product design docs, not code. The actual capability agent implementation (growth experiments, operate runbooks, etc.) is a separate feature track. Plan separately when Spencer prioritizes the Grow/Operate phases.

2. **preview-worker deploy** — After restoring the preview-worker source, it still needs a `wrangler deploy` if it's not deployed to production. Check `npx wrangler deployments list --name agentbox-preview`.

3. **`canonical-spec.ts` wiring** — The canonical-spec module is clean code that's not yet imported by TaskOrchestrator. It's a future build-engine improvement. Don't wire it in without a separate plan.

4. **`backend/src/stripe.ts`** — The incomplete rename from `stripe-service.ts` → `stripe.ts` was not completed. If this rename is desired, it needs: update `import` in `index.ts`, `git mv`, and redeploy. Currently not worth doing — leave `stripe-service.ts` as-is.
