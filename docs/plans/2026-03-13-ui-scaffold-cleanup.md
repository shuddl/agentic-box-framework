# UI Scaffold Cleanup Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Remove the unused design-system/bootstrap scaffold and restore the last coherent frontend styling baseline without disturbing the already-verified auth and streaming fixes.

**Architecture:** Revert the partial shadcn/Base UI bootstrap back to the pre-scaffold font and token setup, remove the unused UI primitives and helper files, and keep the deletion of the dead `(dashboard)` layout because the route group is otherwise empty. Verify with the full frontend test suite and production build.

**Tech Stack:** Next.js App Router, Tailwind CSS, Vitest

---

### Task 1: Revert Unused UI Bootstrap Files

**Files:**
- Modify: `frontend/package.json`
- Modify: `frontend/package-lock.json`
- Delete: `frontend/components.json`
- Delete: `frontend/src/components/ui/button.tsx`
- Delete: `frontend/src/components/ui/card.tsx`
- Delete: `frontend/src/components/ui/input.tsx`
- Delete: `frontend/src/components/ui/select.tsx`
- Delete: `frontend/src/lib/utils.ts`

**Step 1: Confirm the scaffold is unused**

Run: `rg -n "@/components/ui|@/lib/utils|tw-animate-css|@base-ui/react|class-variance-authority|tailwind-merge|lucide-react|geist/font" frontend/src frontend/package.json frontend/src/app/globals.css frontend/tailwind.config.ts`

Expected: hits are limited to the scaffold files and layout/font wiring, not real product screens.

**Step 2: Remove the unused dependencies**

Edit `frontend/package.json` and remove:
- `@base-ui/react`
- `class-variance-authority`
- `clsx`
- `geist`
- `lucide-react`
- `shadcn`
- `tailwind-merge`
- `tw-animate-css`

Update `frontend/package-lock.json` accordingly.

**Step 3: Delete the unused scaffold files**

Delete:
- `frontend/components.json`
- `frontend/src/components/ui/button.tsx`
- `frontend/src/components/ui/card.tsx`
- `frontend/src/components/ui/input.tsx`
- `frontend/src/components/ui/select.tsx`
- `frontend/src/lib/utils.ts`

**Step 4: Verify the deleted scaffold is no longer referenced**

Run: `rg -n "@/components/ui|@/lib/utils|tw-animate-css|@base-ui/react|class-variance-authority|tailwind-merge|lucide-react|geist/font" frontend/src frontend/package.json frontend/src/app/globals.css frontend/tailwind.config.ts`

Expected: no remaining references to removed scaffold artifacts.

### Task 2: Restore Coherent Font and Token Wiring

**Files:**
- Modify: `frontend/src/app/layout.tsx`
- Modify: `frontend/src/app/globals.css`
- Modify: `frontend/tailwind.config.ts`

**Step 1: Write the failing expectation**

Use the current broken-state evidence:
- `frontend/src/app/layout.tsx` uses `geist/font/*` and `cn()`
- `frontend/src/app/globals.css` imports `tw-animate-css` and appends the partial base-layer token block
- `frontend/tailwind.config.ts` points `sans` at `var(--font-sans)` instead of the existing local Geist variable

**Step 2: Restore the last coherent implementation**

Revert these files to the working pre-scaffold state:
- `layout.tsx`: use `next/font/local` with `GeistVF.woff` and `GeistMonoVF.woff`
- `globals.css`: remove the `@import "tw-animate-css";` line and remove the appended partial base-layer token block
- `tailwind.config.ts`: point `fontFamily.sans` back to `var(--font-geist-sans)`

**Step 3: Keep the dead dashboard layout removal**

Do not restore `frontend/src/app/(dashboard)/layout.tsx`. The `(dashboard)` group is otherwise empty, so the placeholder layout adds noise and no behavior.

**Step 4: Verify the styling layer is coherent**

Run:
- `rg -n "geist/font|tw-animate-css|var\\(--font-sans\\)|@/lib/utils" frontend/src frontend/tailwind.config.ts`

Expected:
- no `geist/font`
- no `tw-animate-css`
- no `@/lib/utils`
- no `var(--font-sans)` font-family wiring in Tailwind

### Task 3: Verify and Commit Cleanup

**Files:**
- Test scope: `frontend`

**Step 1: Run frontend tests**

Run: `npm --prefix frontend run test`

Expected: all tests pass.

**Step 2: Run frontend production build**

Run: `npm --prefix frontend run build`

Expected: Next.js build completes successfully.

**Step 3: Review the final diff**

Run: `git diff --stat`

Expected: diff only contains scaffold cleanup plus the dead dashboard layout deletion.

**Step 4: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/src/app/layout.tsx frontend/src/app/globals.css frontend/tailwind.config.ts frontend/src/app/\(dashboard\)/layout.tsx frontend/components.json frontend/src/components/ui frontend/src/lib/utils.ts docs/plans/2026-03-13-ui-scaffold-cleanup.md
git commit -m "Remove unused UI scaffold bootstrap"
```
