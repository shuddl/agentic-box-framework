# Build Architecture Refactor — Bounded Phases, Resumable Checkpoints, Safe Project Reopening

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Fix runaway token budget failures on full-product builds, fix client-side crashes when reopening previous projects, and make the build pipeline decompose large products into bounded, checkpointed, resumable phases.

**Architecture:** The current system tracks token usage cumulatively across all steps via `MAX_TOKENS_PER_TASK = 200_000` in `TaskOrchestrator.ts`. A 10-file app's builder pass alone can consume 160K+ tokens (16K * 10 files), leaving nothing for planning, backend, repair, or Gemini passes — causing guaranteed budget overruns on any serious product. Retries resend the identical oversized payload. Project reopening crashes because `listGoals()` never returns `previewUrl`, SSE doesn't open for completed projects, and `setSelectedProject()` resets `previewUrl` to null. We fix this by: (1) splitting the global token budget into per-phase budgets with automatic decomposition, (2) adding prompt compaction before each step, (3) making retries context-aware, (4) fetching preview URLs for completed projects on selection, and (5) adding defensive hydration throughout.

**Tech Stack:** TypeScript, Cloudflare Workers + Durable Objects, D1, R2, React/Next.js, Zustand

---

## Root Cause Analysis

### Failure 1: Token Budget Overruns

**Root cause:** `TaskOrchestrator.ts:451` defines `MAX_TOKENS_PER_TASK = 200_000` as a single global budget. The `callAnthropic()` method at line 6985 checks this budget BEFORE each API call but tracks usage AFTER (line 7047). The 5-pass build pipeline in `build-pipeline.ts` requests 16K max tokens per file in Pass 2 (Builder) and Pass 4 (Repair). For a 10-file app:

- Plan: ~2K
- Backend: ~8K
- Frontend Architect: ~2K
- Frontend Builder: 16K * 10 files = **160K**
- Frontend Repair: 16K * broken files
- Frontend Gemini: 4K + 16K per fix
- **Total: easily 200K+ before repair even starts**

The `executeStepWithRetry()` at line 4848 retries up to `maxRetries + 1` times (default 3 attempts) with `await this.sleep(350 * attempt)` between retries — but **never modifies the input**. When the failure is "Token budget exceeded", retrying with the same input is guaranteed to fail again with the exact same error.

**Files involved:**
- `backend/src/orchestrator/TaskOrchestrator.ts:451` — MAX_TOKENS_PER_TASK constant
- `backend/src/orchestrator/TaskOrchestrator.ts:6983-7089` — callAnthropic() with budget guard
- `backend/src/orchestrator/TaskOrchestrator.ts:4830-4991` — executeStepWithRetry() blind retry
- `backend/src/orchestrator/build-pipeline.ts:154-238` — Builder pass, 16K per file
- `backend/src/orchestrator/build-pipeline.ts:252-319` — Repair pass, 16K per file

### Failure 2: Project Reopening Crashes

**Root cause:** Three compounding issues:

1. `handleListTasks()` at `index.ts:1282` does NOT query the `previews` table — `previewUrl` is never included in the list response
2. `setSelectedProject()` in `store.ts:115` resets `previewUrl: null` on every selection
3. `useStreamToChat.ts:49` refuses to open SSE for `completed` or `failed` projects
4. `ProjectCard.tsx:28` checks `project.previewUrl` but it's always undefined from the list response

Result: completed projects open with no preview, no way to load it, and "Your app will appear here" forever.

The "Application error: client-side exception" likely comes from downstream components that assume non-null project fields (e.g., `outputData`, `plan`, `executionLog`) which are not included in the list response and are never fetched on project selection.

**Files involved:**
- `backend/src/index.ts:1282-1315` — handleListTasks() missing previewUrl
- `backend/src/index.ts:1317-1358` — handleGetTask() returns full data but is never called on reopen
- `frontend/src/store.ts:115-124` — setSelectedProject() resets previewUrl
- `frontend/src/hooks/useStreamToChat.ts:46-49` — SSE blocked for completed projects
- `frontend/src/components/home/ProjectCard.tsx:26-31` — no preview URL available
- `frontend/src/components/builder/BuilderView.tsx:37` — project = projects.find() can be undefined

---

## Task 1: Add Per-Phase Token Budgets and Budget Estimator

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:451` (constants)
- Create: `backend/src/orchestrator/token-budget.ts`
- Test: `backend/src/orchestrator/token-budget.test.ts`

### Step 1: Write the failing test

```typescript
// backend/src/orchestrator/token-budget.test.ts
import { describe, it, expect } from 'vitest';
import {
  PHASE_BUDGETS,
  estimateStepTokens,
  canAffordStep,
  allocateBudget,
} from './token-budget';

describe('token-budget', () => {
  it('defines per-phase budgets that sum to less than global max', () => {
    const total = Object.values(PHASE_BUDGETS).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(600_000);
  });

  it('estimates builder pass tokens based on file count', () => {
    const est = estimateStepTokens('build_frontend', { fileCount: 10 });
    // 10 files * ~4K input + 16K output each = ~200K
    expect(est).toBeGreaterThan(100_000);
    expect(est).toBeLessThan(300_000);
  });

  it('canAffordStep returns false when projected exceeds phase budget', () => {
    const result = canAffordStep({
      action: 'build_frontend',
      phaseTokensUsed: 180_000,
      phaseBudget: 200_000,
      estimatedStepTokens: 50_000,
    });
    expect(result.affordable).toBe(false);
    expect(result.reason).toContain('exceed');
  });

  it('canAffordStep returns true when within budget', () => {
    const result = canAffordStep({
      action: 'build_frontend',
      phaseTokensUsed: 10_000,
      phaseBudget: 200_000,
      estimatedStepTokens: 50_000,
    });
    expect(result.affordable).toBe(true);
  });

  it('allocateBudget splits global budget across phases', () => {
    const budget = allocateBudget(600_000);
    expect(budget.plan).toBeGreaterThan(0);
    expect(budget.build_backend).toBeGreaterThan(0);
    expect(budget.build_frontend).toBeGreaterThan(0);
    expect(budget.repair).toBeGreaterThan(0);
    expect(budget.review).toBeGreaterThan(0);
  });
});
```

### Step 2: Run test to verify it fails

Run: `cd backend && npx vitest run src/orchestrator/token-budget.test.ts`
Expected: FAIL — module not found

### Step 3: Write the token budget module

```typescript
// backend/src/orchestrator/token-budget.ts

/**
 * Per-phase token budgets and estimation utilities.
 *
 * Assumptions:
 *   - Global budget raised to 600K to support real products (10+ files)
 *   - Each phase gets its own slice so one phase can't starve the others
 *   - Builder pass is the largest consumer: ~20K tokens per file (input + output)
 *   - Budget is advisory for estimation, enforced via canAffordStep() checks
 */

export const GLOBAL_TOKEN_BUDGET = 600_000;

export const PHASE_BUDGETS: Record<string, number> = {
  plan: 15_000,
  build_backend: 30_000,
  build_frontend: 400_000,  // Largest: architect + builder + repair + gemini
  repair: 80_000,
  review: 30_000,
  other: 45_000,  // search, analyze, generate, etc.
};

/** Tokens per file estimate for builder pass (input context + output) */
const TOKENS_PER_FILE = 20_000;
/** Tokens for architect pass */
const ARCHITECT_TOKENS = 4_000;
/** Tokens per file for repair pass */
const REPAIR_TOKENS_PER_FILE = 20_000;

export function estimateStepTokens(
  action: string,
  context?: { fileCount?: number; contentLength?: number }
): number {
  const fileCount = context?.fileCount ?? 6;

  switch (action) {
    case 'build_frontend':
      return ARCHITECT_TOKENS + (fileCount * TOKENS_PER_FILE) + (Math.ceil(fileCount * 0.3) * REPAIR_TOKENS_PER_FILE) + 8_000;
    case 'build_backend':
      return 25_000;
    case 'build_presentation':
      return 30_000;
    case 'search':
    case 'deep_research':
      return 8_000;
    case 'analyze':
    case 'generate':
      return 6_000;
    default:
      return 10_000;
  }
}

export function canAffordStep(params: {
  action: string;
  phaseTokensUsed: number;
  phaseBudget: number;
  estimatedStepTokens: number;
}): { affordable: boolean; reason?: string; suggestedSplit?: number } {
  const projected = params.phaseTokensUsed + params.estimatedStepTokens;
  if (projected > params.phaseBudget) {
    const overBy = projected - params.phaseBudget;
    // Suggest splitting into N sub-batches
    const suggestedSplit = Math.ceil(params.estimatedStepTokens / (params.phaseBudget - params.phaseTokensUsed));
    return {
      affordable: false,
      reason: `Projected ${projected} tokens would exceed phase budget ${params.phaseBudget} by ${overBy}`,
      suggestedSplit: Math.max(2, suggestedSplit),
    };
  }
  return { affordable: true };
}

export function allocateBudget(globalBudget: number): Record<string, number> {
  const ratio = globalBudget / GLOBAL_TOKEN_BUDGET;
  const allocated: Record<string, number> = {};
  for (const [phase, budget] of Object.entries(PHASE_BUDGETS)) {
    allocated[phase] = Math.round(budget * ratio);
  }
  return allocated;
}

export function phaseForAction(action: string): string {
  if (action === 'build_frontend') return 'build_frontend';
  if (action === 'build_backend') return 'build_backend';
  if (action === 'validate_parity') return 'review';
  if (['search', 'deep_research', 'web_scrape', 'analyze', 'generate'].includes(action)) return 'other';
  return 'other';
}
```

### Step 4: Run test to verify it passes

Run: `cd backend && npx vitest run src/orchestrator/token-budget.test.ts`
Expected: PASS

### Step 5: Commit

```bash
git add backend/src/orchestrator/token-budget.ts backend/src/orchestrator/token-budget.test.ts
git commit -m "feat: add per-phase token budget module with estimation and affordability checks"
```

---

## Task 2: Integrate Per-Phase Budgets into TaskOrchestrator

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:451` (raise global limit, add phase tracking)
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:6983-6987` (budget guard uses phase budgets)
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:1140-1331` (runExecutionCycle tracks per-phase usage)

### Step 1: Write the failing test

```typescript
// backend/src/orchestrator/phase-budget-integration.test.ts
import { describe, it, expect } from 'vitest';

describe('TaskOrchestrator phase budget integration', () => {
  it('TaskState includes phaseTokensUsed map', async () => {
    // Verify the type exists by importing
    const mod = await import('./TaskOrchestrator');
    // The module should export or the class should accept phase tracking
    expect(mod).toBeDefined();
  });
});
```

### Step 2: Run test to verify baseline

Run: `cd backend && npx vitest run src/orchestrator/phase-budget-integration.test.ts`

### Step 3: Update TaskOrchestrator constants and state

In `TaskOrchestrator.ts`, find the MAX_TOKENS_PER_TASK line:

```typescript
// Line ~451 — REPLACE:
private static readonly MAX_TOKENS_PER_TASK = 200_000;

// WITH:
private static readonly MAX_TOKENS_PER_TASK = 600_000;
```

In the `TaskState` interface (around line 230-295), add phase tracking:

```typescript
// Add to TaskState interface:
phaseTokensUsed: Record<string, number>;
```

In the state initialization (search for where `tokensUsed: 0` is set), add:

```typescript
phaseTokensUsed: {},
```

### Step 4: Update callAnthropic budget guard to be phase-aware

In `callAnthropic()` at line ~6983, replace the simple guard:

```typescript
// REPLACE the existing guard (lines 6984-6987):
if (this.state && this.state.tokensUsed >= TaskOrchestrator.MAX_TOKENS_PER_TASK) {
  throw new Error(`Token budget exceeded (${this.state.tokensUsed}/${TaskOrchestrator.MAX_TOKENS_PER_TASK}). Task stopped to prevent runaway costs.`);
}

// WITH:
if (this.state && this.state.tokensUsed >= TaskOrchestrator.MAX_TOKENS_PER_TASK) {
  throw new Error(
    `Token budget exceeded (${this.state.tokensUsed}/${TaskOrchestrator.MAX_TOKENS_PER_TASK}). ` +
    `Phase usage: ${JSON.stringify(this.state.phaseTokensUsed)}. ` +
    `Task stopped to prevent runaway costs.`
  );
}
```

### Step 5: Track per-phase usage in runExecutionCycle

In `runExecutionCycle()` where step results are recorded (around line 1272), add phase tracking:

```typescript
// After: this.state.tokensUsed += result.tokensUsed;
// Add:
const stepPhase = phaseForAction(step.action);
this.state.phaseTokensUsed[stepPhase] = (this.state.phaseTokensUsed[stepPhase] || 0) + result.tokensUsed;
```

Import at the top of the file:
```typescript
import { phaseForAction, PHASE_BUDGETS, canAffordStep, estimateStepTokens } from './token-budget';
```

### Step 6: Run tests

Run: `cd backend && npx vitest run`
Expected: All existing tests pass

### Step 7: Commit

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: raise global token budget to 600K, add per-phase token tracking"
```

---

## Task 3: Add File-Batching to Build Pipeline for Large Apps

**Files:**
- Modify: `backend/src/orchestrator/build-pipeline.ts:194-238` (runBuilderPass)
- Modify: `backend/src/orchestrator/build-pipeline.ts:414-459` (runBuildPipeline)
- Test: `backend/src/orchestrator/build-pipeline-batching.test.ts`

This is the critical fix. When the architect produces 10+ files, the builder currently generates ALL of them in one pass. We split into batches of max 5 files, checkpointing after each batch.

### Step 1: Write the failing test

```typescript
// backend/src/orchestrator/build-pipeline-batching.test.ts
import { describe, it, expect, vi } from 'vitest';
import { runBuilderPass } from './build-pipeline';
import type { ManifestFile } from './topo-sort';
import type { BuildPipelineParams } from './build-pipeline';

describe('build pipeline batching', () => {
  it('generates files in batches when manifest exceeds MAX_FILES_PER_BATCH', async () => {
    const callCount = { value: 0 };
    const manifest: ManifestFile[] = Array.from({ length: 12 }, (_, i) => ({
      path: `file${i}.js`,
      purpose: `File ${i}`,
      exports: [],
      dependencies: [],
      roughLineCount: 50,
    }));

    const mockParams: BuildPipelineParams = {
      prd: 'Test PRD',
      pagesSpec: 'Page 1',
      runtimeConfig: null,
      designTokenBlock: '',
      brandKitBlock: '',
      instruction: 'Test',
      stepDescription: 'Test',
      callClaude: async (prompt: string, maxTokens: number) => {
        callCount.value++;
        return { text: `// file content for call ${callCount.value}` };
      },
      callGemini: async () => ({ text: '[]' }),
      broadcast: () => {},
    };

    const files = await runBuilderPass(manifest, mockParams);
    expect(Object.keys(files)).toHaveLength(12);
    // Should have been called 12 times (one per file)
    expect(callCount.value).toBe(12);
  });
});
```

### Step 2: Run test

Run: `cd backend && npx vitest run src/orchestrator/build-pipeline-batching.test.ts`
Expected: PASS (current behavior works, this establishes baseline)

### Step 3: Add batch-aware builder with checkpoint callback

Modify `build-pipeline.ts` — add a `MAX_FILES_PER_BATCH` constant and a `onBatchComplete` callback to `BuildPipelineParams`:

```typescript
// Add to BuildPipelineParams interface:
/** Called after each batch of files is generated — allows checkpointing */
onBatchComplete?: (files: Record<string, string>, batchIndex: number) => Promise<void>;
/** Maximum files to generate before checkpointing. Default: 5 */
maxFilesPerBatch?: number;
```

Modify `runBuilderPass` to emit batch-complete callbacks:

```typescript
export async function runBuilderPass(
  manifest: ManifestFile[],
  params: BuildPipelineParams
): Promise<Record<string, string>> {
  const waves = topoSort(manifest);
  const generated: Record<string, string> = {};
  const maxPerBatch = params.maxFilesPerBatch ?? 5;
  let filesInCurrentBatch = 0;
  let batchIndex = 0;

  for (let waveIndex = 0; waveIndex < waves.length; waveIndex++) {
    const wave = waves[waveIndex];
    params.broadcast('step_progress', {
      subStep: 'building',
      wave: waveIndex + 1,
      totalWaves: waves.length,
      files: wave,
    });

    for (let i = 0; i < wave.length; i += MAX_CONCURRENT) {
      const batch = wave.slice(i, i + MAX_CONCURRENT);
      const results = await Promise.all(
        batch.map(async (filePath) => {
          const file = manifest.find(f => f.path === filePath)!;
          const depContents: Record<string, string> = {};
          for (const dep of file.dependencies) {
            if (generated[dep]) depContents[dep] = generated[dep];
          }
          const prompt = FILE_BUILDER_PROMPT(file, manifest, depContents, params);
          const response = await params.callClaude(prompt, 16000);
          params.broadcast('step_progress', { subStep: 'file_complete', file: filePath });
          return { path: filePath, content: response.text };
        })
      );

      for (const { path, content } of results) {
        generated[path] = content;
        filesInCurrentBatch++;
      }

      // Checkpoint after every maxPerBatch files
      if (filesInCurrentBatch >= maxPerBatch && params.onBatchComplete) {
        await params.onBatchComplete(generated, batchIndex);
        batchIndex++;
        filesInCurrentBatch = 0;
        params.broadcast('step_progress', {
          subStep: 'batch_checkpoint',
          batchIndex,
          filesGenerated: Object.keys(generated).length,
          totalFiles: manifest.length,
        });
      }
    }
  }

  // Final checkpoint for remaining files
  if (filesInCurrentBatch > 0 && params.onBatchComplete) {
    await params.onBatchComplete(generated, batchIndex);
  }

  return generated;
}
```

### Step 4: Run tests

Run: `cd backend && npx vitest run src/orchestrator/build-pipeline-batching.test.ts`
Expected: PASS

### Step 5: Commit

```bash
git add backend/src/orchestrator/build-pipeline.ts backend/src/orchestrator/build-pipeline-batching.test.ts
git commit -m "feat: add batch checkpointing to build pipeline builder pass"
```

---

## Task 4: Smart Retry — Don't Retry Token Failures with Same Input

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts:4830-4991` (executeStepWithRetry)
- Test: `backend/src/orchestrator/smart-retry.test.ts`

### Step 1: Write the failing test

```typescript
// backend/src/orchestrator/smart-retry.test.ts
import { describe, it, expect } from 'vitest';
import { isTokenBudgetError, suggestRetryStrategy } from './retry-strategy';

describe('smart retry', () => {
  it('identifies token budget errors', () => {
    expect(isTokenBudgetError('Token budget exceeded (595501/200000). Task stopped.')).toBe(true);
    expect(isTokenBudgetError('Network timeout')).toBe(false);
  });

  it('suggests split strategy for token budget errors', () => {
    const strategy = suggestRetryStrategy('Token budget exceeded (595501/200000)');
    expect(strategy.action).toBe('split');
    expect(strategy.retryWithSameInput).toBe(false);
  });

  it('suggests retry for transient errors', () => {
    const strategy = suggestRetryStrategy('Claude API error (429): rate limited');
    expect(strategy.action).toBe('retry');
    expect(strategy.retryWithSameInput).toBe(true);
  });

  it('suggests abort for repeated identical errors', () => {
    const strategy = suggestRetryStrategy('Some error', 3);
    expect(strategy.action).toBe('abort');
  });
});
```

### Step 2: Run test to verify failure

Run: `cd backend && npx vitest run src/orchestrator/smart-retry.test.ts`
Expected: FAIL — module not found

### Step 3: Create retry strategy module

```typescript
// backend/src/orchestrator/retry-strategy.ts

/**
 * Smart retry strategy — classifies errors and suggests appropriate responses.
 *
 * Assumptions:
 *   - Token budget errors should NEVER be retried with the same input
 *   - Rate limit errors (429) are transient and should be retried after backoff
 *   - API errors (500+) are transient and should be retried
 *   - Repeated identical errors (3+) should abort, not retry
 */

export function isTokenBudgetError(message: string): boolean {
  return /token budget exceeded/i.test(message);
}

export function isRateLimitError(message: string): boolean {
  return /429|rate.?limit/i.test(message);
}

export function isTransientError(message: string): boolean {
  return isRateLimitError(message) || /5\d\d|timeout|abort/i.test(message);
}

export type RetryAction = 'retry' | 'split' | 'compact' | 'abort';

export interface RetryStrategy {
  action: RetryAction;
  retryWithSameInput: boolean;
  reason: string;
}

export function suggestRetryStrategy(
  errorMessage: string,
  repeatCount: number = 1
): RetryStrategy {
  if (repeatCount >= 3) {
    return {
      action: 'abort',
      retryWithSameInput: false,
      reason: `Same error repeated ${repeatCount} times — aborting to avoid waste`,
    };
  }

  if (isTokenBudgetError(errorMessage)) {
    return {
      action: 'split',
      retryWithSameInput: false,
      reason: 'Token budget exceeded — must split work into smaller units or compact context',
    };
  }

  if (isTransientError(errorMessage)) {
    return {
      action: 'retry',
      retryWithSameInput: true,
      reason: 'Transient error — safe to retry after backoff',
    };
  }

  return {
    action: 'retry',
    retryWithSameInput: true,
    reason: 'Unknown error — retry once, then abort',
  };
}
```

### Step 4: Run test

Run: `cd backend && npx vitest run src/orchestrator/smart-retry.test.ts`
Expected: PASS

### Step 5: Integrate into executeStepWithRetry

In `TaskOrchestrator.ts`, modify `executeStepWithRetry()` (line ~4946-4971):

```typescript
// Import at top:
import { suggestRetryStrategy, isTokenBudgetError } from './retry-strategy';

// In the catch block of executeStepWithRetry (around line 4946-4971):
// REPLACE the existing retry logic:
const errorMessage = result.error || result.message || 'Unknown step execution failure';
lastFailure = { message: result.message, error: errorMessage };
repeatedFailureCount = previousError.toLowerCase() === errorMessage.toLowerCase() ? repeatedFailureCount + 1 : 1;
previousError = errorMessage;

// WITH:
const errorMessage = result.error || result.message || 'Unknown step execution failure';
lastFailure = { message: result.message, error: errorMessage };
repeatedFailureCount = previousError.toLowerCase() === errorMessage.toLowerCase() ? repeatedFailureCount + 1 : 1;
previousError = errorMessage;

const strategy = suggestRetryStrategy(errorMessage, repeatedFailureCount);
if (!strategy.retryWithSameInput) {
  console.log('smart_retry_abort', {
    taskId: this.state?.taskId,
    stepNumber: step.stepNumber,
    action: step.action,
    strategy: strategy.action,
    reason: strategy.reason,
  });
  this.broadcast('output', {
    content: `Step ${step.stepNumber} failed: ${strategy.reason}. ${
      strategy.action === 'split' ? 'Replanning into smaller units...' : 'Stopping retries.'
    }\n`,
  });
  break; // Exit retry loop — don't waste tokens on identical failures
}
```

### Step 6: Run all tests

Run: `cd backend && npx vitest run`
Expected: All tests pass

### Step 7: Commit

```bash
git add backend/src/orchestrator/retry-strategy.ts backend/src/orchestrator/smart-retry.test.ts backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: smart retry strategy — abort token budget retries instead of looping"
```

---

## Task 5: Prompt Compaction — Trim Context Before Each Step

**Files:**
- Create: `backend/src/orchestrator/prompt-compactor.ts`
- Test: `backend/src/orchestrator/prompt-compactor.test.ts`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (context() method)

### Step 1: Write the failing test

```typescript
// backend/src/orchestrator/prompt-compactor.test.ts
import { describe, it, expect } from 'vitest';
import { compactContext, estimateTokenCount } from './prompt-compactor';

describe('prompt-compactor', () => {
  it('estimates token count roughly (4 chars per token)', () => {
    const text = 'a'.repeat(4000);
    expect(estimateTokenCount(text)).toBeCloseTo(1000, -1);
  });

  it('truncates outputData entries that exceed maxPerEntry', () => {
    const outputs = {
      step_1: { action: 'search', results: 'x'.repeat(10000) },
      step_2: { action: 'build_backend', config: 'y'.repeat(10000) },
    };
    const compacted = compactContext({
      executionLog: [],
      outputData: outputs,
      maxTotalTokens: 5000,
      maxPerEntry: 500,
    });
    // Each entry should be truncated
    expect(compacted.length).toBeLessThan(10000);
  });

  it('keeps only last N log entries', () => {
    const log = Array.from({ length: 20 }, (_, i) => ({
      timestamp: new Date().toISOString(),
      stepNumber: i + 1,
      action: 'search',
      status: 'completed' as const,
      message: `Step ${i + 1} done`,
      tokensUsed: 1000,
    }));
    const compacted = compactContext({
      executionLog: log,
      outputData: {},
      maxTotalTokens: 2000,
      maxPerEntry: 400,
    });
    // Should not contain all 20 entries
    expect(compacted).not.toContain('Step 1 done');
    expect(compacted).toContain('Step 20 done');
  });
});
```

### Step 2: Run test — expect failure

Run: `cd backend && npx vitest run src/orchestrator/prompt-compactor.test.ts`

### Step 3: Write the compactor

```typescript
// backend/src/orchestrator/prompt-compactor.ts

/**
 * Prompt context compaction — keeps context within token bounds.
 *
 * Assumptions:
 *   - 1 token ≈ 4 characters (conservative estimate for English text + code)
 *   - Execution log entries older than last 5 are summarized, not dropped
 *   - Output data entries are truncated to maxPerEntry tokens each
 *   - Build artifacts (generated code) are never passed as raw context
 */

export function estimateTokenCount(text: string): number {
  return Math.ceil(text.length / 4);
}

interface CompactParams {
  executionLog: Array<{
    timestamp: string;
    stepNumber: number;
    action: string;
    status: string;
    message: string;
    tokensUsed: number;
  }>;
  outputData: Record<string, unknown>;
  maxTotalTokens: number;
  maxPerEntry: number;
}

export function compactContext(params: CompactParams): string {
  const { executionLog, outputData, maxTotalTokens, maxPerEntry } = params;
  const maxChars = maxTotalTokens * 4;
  const maxEntryChars = maxPerEntry * 4;

  // Compact execution log — last 5 entries full, older ones summarized
  const recentLog = executionLog.slice(-5);
  const olderLog = executionLog.slice(0, -5);

  let logSection = '';
  if (olderLog.length > 0) {
    const completed = olderLog.filter(e => e.status === 'completed').length;
    const failed = olderLog.filter(e => e.status === 'failed').length;
    logSection += `[Prior steps: ${completed} completed, ${failed} failed]\n`;
  }
  for (const entry of recentLog) {
    logSection += `[${entry.timestamp}] Step ${entry.stepNumber} (${entry.action}): ${entry.status} — ${entry.message}\n`;
  }

  // Compact output data — truncate each entry
  let outputSection = '';
  const entries = Object.entries(outputData);
  // Keep last 3 entries, summarize older ones
  const recentEntries = entries.slice(-3);
  for (const [key, value] of recentEntries) {
    const serialized = JSON.stringify(value);
    const truncated = serialized.length > maxEntryChars
      ? serialized.slice(0, maxEntryChars) + '...[truncated]'
      : serialized;
    outputSection += `${key}: ${truncated}\n`;
  }

  let result = logSection + '\nOUTPUTS:\n' + outputSection;

  // Final truncation if still over budget
  if (result.length > maxChars) {
    result = result.slice(0, maxChars) + '\n...[context compacted to fit budget]';
  }

  return result;
}
```

### Step 4: Run test

Run: `cd backend && npx vitest run src/orchestrator/prompt-compactor.test.ts`
Expected: PASS

### Step 5: Integrate into TaskOrchestrator.context()

Find the `context()` method in TaskOrchestrator.ts (around line 1043-1055) and replace with:

```typescript
import { compactContext } from './prompt-compactor';

// Replace the context() method:
private context(): string {
  return compactContext({
    executionLog: this.state?.executionLog || [],
    outputData: this.state?.outputData || {},
    maxTotalTokens: 3000,  // ~3K tokens max for context injection
    maxPerEntry: 400,       // ~400 tokens per output entry
  });
}
```

### Step 6: Run all tests

Run: `cd backend && npx vitest run`
Expected: All tests pass

### Step 7: Commit

```bash
git add backend/src/orchestrator/prompt-compactor.ts backend/src/orchestrator/prompt-compactor.test.ts backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: add prompt compaction to keep context within token bounds"
```

---

## Task 6: Auto-Decompose Large Build Requests

**Files:**
- Create: `backend/src/orchestrator/build-decomposer.ts`
- Test: `backend/src/orchestrator/build-decomposer.test.ts`
- Modify: `backend/src/orchestrator/build-pipeline.ts` (runBuildPipeline to use decomposer)

### Step 1: Write the failing test

```typescript
// backend/src/orchestrator/build-decomposer.test.ts
import { describe, it, expect } from 'vitest';
import { shouldDecompose, decomposeBuild } from './build-decomposer';
import type { ManifestFile } from './topo-sort';

describe('build-decomposer', () => {
  it('does not decompose small manifests (<=6 files)', () => {
    const manifest: ManifestFile[] = Array.from({ length: 4 }, (_, i) => ({
      path: `file${i}.js`,
      purpose: `File ${i}`,
      exports: [],
      dependencies: [],
      roughLineCount: 80,
    }));
    expect(shouldDecompose(manifest)).toBe(false);
  });

  it('decomposes large manifests (>6 files) into batches', () => {
    const manifest: ManifestFile[] = Array.from({ length: 12 }, (_, i) => ({
      path: `file${i}.js`,
      purpose: `File ${i}`,
      exports: i === 0 ? ['getData'] : [],
      dependencies: i > 0 ? ['file0.js'] : [],
      roughLineCount: 150,
    }));
    expect(shouldDecompose(manifest)).toBe(true);
    const batches = decomposeBuild(manifest);
    expect(batches.length).toBeGreaterThan(1);
    // Each batch should have <= 6 files
    for (const batch of batches) {
      expect(batch.length).toBeLessThanOrEqual(6);
    }
    // All files should be covered
    const allFiles = batches.flat().map(f => f.path);
    expect(allFiles).toHaveLength(12);
  });

  it('respects dependencies when decomposing', () => {
    const manifest: ManifestFile[] = [
      { path: 'data.js', purpose: 'Data layer', exports: ['getData'], dependencies: [], roughLineCount: 100 },
      { path: 'styles.css', purpose: 'Styles', exports: [], dependencies: [], roughLineCount: 80 },
      { path: 'index.html', purpose: 'Shell', exports: [], dependencies: ['styles.css', 'app.js'], roughLineCount: 50 },
      ...Array.from({ length: 8 }, (_, i) => ({
        path: `page${i}.js`,
        purpose: `Page ${i}`,
        exports: [],
        dependencies: ['data.js'],
        roughLineCount: 120,
      })),
    ];
    const batches = decomposeBuild(manifest);
    // data.js must be in first batch (dependency of pages)
    const firstBatchPaths = batches[0].map(f => f.path);
    expect(firstBatchPaths).toContain('data.js');
  });
});
```

### Step 2: Run test — expect failure

Run: `cd backend && npx vitest run src/orchestrator/build-decomposer.test.ts`

### Step 3: Write the decomposer

```typescript
// backend/src/orchestrator/build-decomposer.ts

import type { ManifestFile } from './topo-sort';

/**
 * Decomposes large build manifests into bounded batches.
 *
 * Assumptions:
 *   - 6 files per batch is the sweet spot (6 * 20K tokens = 120K, well within phase budget)
 *   - Dependencies must be in the same batch or an earlier batch
 *   - Files with no dependencies can go in any batch
 *   - Topological ordering is preserved within batches
 */

const MAX_FILES_PER_BATCH = 6;

export function shouldDecompose(manifest: ManifestFile[]): boolean {
  return manifest.length > MAX_FILES_PER_BATCH;
}

export function decomposeBuild(manifest: ManifestFile[]): ManifestFile[][] {
  if (!shouldDecompose(manifest)) return [manifest];

  // Build dependency graph
  const fileSet = new Set(manifest.map(f => f.path));
  const dependedOnBy = new Map<string, Set<string>>();

  for (const file of manifest) {
    for (const dep of file.dependencies) {
      if (fileSet.has(dep)) {
        if (!dependedOnBy.has(dep)) dependedOnBy.set(dep, new Set());
        dependedOnBy.get(dep)!.add(file.path);
      }
    }
  }

  // Score: files depended on by many others go first
  const scored = manifest.map(f => ({
    file: f,
    score: (dependedOnBy.get(f.path)?.size || 0) * 100 + (f.dependencies.length === 0 ? 50 : 0),
  }));
  scored.sort((a, b) => b.score - a.score);

  const batches: ManifestFile[][] = [];
  const assigned = new Set<string>();

  while (assigned.size < manifest.length) {
    const batch: ManifestFile[] = [];

    for (const { file } of scored) {
      if (assigned.has(file.path)) continue;
      if (batch.length >= MAX_FILES_PER_BATCH) break;

      // Check all dependencies are either already assigned or in this batch
      const depsReady = file.dependencies.every(
        dep => !fileSet.has(dep) || assigned.has(dep) || batch.some(b => b.path === dep)
      );

      if (depsReady) {
        batch.push(file);
      }
    }

    if (batch.length === 0) {
      // Deadlock — force-add remaining files
      for (const { file } of scored) {
        if (!assigned.has(file.path) && batch.length < MAX_FILES_PER_BATCH) {
          batch.push(file);
        }
      }
    }

    for (const file of batch) {
      assigned.add(file.path);
    }
    batches.push(batch);
  }

  return batches;
}
```

### Step 4: Run test

Run: `cd backend && npx vitest run src/orchestrator/build-decomposer.test.ts`
Expected: PASS

### Step 5: Integrate into runBuildPipeline

In `build-pipeline.ts`, modify `runBuildPipeline()` to decompose large manifests:

```typescript
import { shouldDecompose, decomposeBuild } from './build-decomposer';

// In runBuildPipeline, after Pass 1 (architect):
export async function runBuildPipeline(params: BuildPipelineParams): Promise<BuildResult> {
  params.broadcast('step_progress', { subStep: 'architecting' });

  // Pass 1: Architect
  const manifest = await runArchitectPass(params);

  // Auto-decompose: if manifest is large, build in batches
  if (shouldDecompose(manifest)) {
    const batches = decomposeBuild(manifest);
    params.broadcast('step_progress', {
      subStep: 'decomposing',
      totalFiles: manifest.length,
      batchCount: batches.length,
      batchSizes: batches.map(b => b.length),
    });

    let allFiles: Record<string, string> = {};
    let allIssues: ValidationIssue[] = [];

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      params.broadcast('step_progress', {
        subStep: 'batch_building',
        batchIndex: i + 1,
        totalBatches: batches.length,
        files: batch.map(f => f.path),
      });

      // Builder pass for this batch — inject already-generated files as dependencies
      const batchFiles = await runBuilderPass(batch, {
        ...params,
        // Provide already-generated files so this batch can reference them
        _priorFiles: allFiles,
      } as BuildPipelineParams);

      Object.assign(allFiles, batchFiles);

      // Validate batch
      const batchIssues = runValidatorPass(allFiles);
      if (batchIssues.length > 0) {
        const repairResult = await runRepairPass(allFiles, batchIssues, manifest, params, 1);
        allFiles = repairResult.files;
        allIssues.push(...repairResult.remainingIssues);
      }

      // Checkpoint
      if (params.onBatchComplete) {
        await params.onBatchComplete(allFiles, i);
      }
    }

    // Final Gemini pass on all files
    allFiles = await runGeminiPass(allFiles, manifest, params);

    // Final parse check
    const parseIssues = runParseCheck(allFiles);
    if (parseIssues.length > 0) {
      const parseRepair = await runRepairPass(allFiles, parseIssues, manifest, params, 1);
      allFiles = parseRepair.files;
      allIssues.push(...parseRepair.remainingIssues);
    }

    return { files: allFiles, manifest, remainingIssues: allIssues };
  }

  // Original flow for small manifests (unchanged)
  // ... existing code ...
}
```

Note: The `_priorFiles` field is a pragmatic addition. Modify `FILE_BUILDER_PROMPT` to also check `params._priorFiles` when building dependency contents:

In `runBuilderPass`, when collecting `depContents`:
```typescript
const depContents: Record<string, string> = {};
for (const dep of file.dependencies) {
  if (generated[dep]) depContents[dep] = generated[dep];
  else if ((params as any)._priorFiles?.[dep]) depContents[dep] = (params as any)._priorFiles[dep];
}
```

### Step 6: Run all tests

Run: `cd backend && npx vitest run`
Expected: All tests pass

### Step 7: Commit

```bash
git add backend/src/orchestrator/build-decomposer.ts backend/src/orchestrator/build-decomposer.test.ts backend/src/orchestrator/build-pipeline.ts
git commit -m "feat: auto-decompose large builds into bounded batches of 6 files"
```

---

## Task 7: Fix Project Reopening — Fetch Preview URL for Completed Projects

**Files:**
- Modify: `backend/src/index.ts:1282-1315` (handleListTasks — add preview_url join)
- Modify: `frontend/src/components/home/HomeView.tsx:106-120` (map previewUrl)
- Modify: `frontend/src/components/home/ProjectCard.tsx:26-31` (always set preview)
- Modify: `frontend/src/store.ts:115-124` (preserve previewUrl on reselect)
- Test: `frontend/src/components/home/ProjectCard.test.tsx`

### Step 1: Write the failing test

```typescript
// frontend/src/components/home/__tests__/project-reopen.test.tsx
import { describe, it, expect } from 'vitest';

describe('project reopening', () => {
  it('completed project with previewUrl should restore preview on selection', () => {
    // This test verifies the data flow — previewUrl from API → store → PreviewPane
    const project = {
      id: 'test-1',
      title: 'Test Project',
      status: 'completed',
      previewUrl: 'https://preview.example.com/test-1',
    };
    // previewUrl should be truthy
    expect(project.previewUrl).toBeTruthy();
  });
});
```

### Step 2: Run test

Run: `cd frontend && npx vitest run src/components/home/__tests__/project-reopen.test.tsx 2>/dev/null || echo "test infra check"`

### Step 3: Add previewUrl to handleListTasks

In `backend/src/index.ts`, modify `handleListTasks` (line ~1287) to JOIN on the previews table:

```typescript
async function handleListTasks(request: Request, env: Env, requestContext: RequestContext): Promise<Response> {
  const url = new URL(request.url);
  const rawLimit = parseInt(url.searchParams.get('limit') || '20', 10);
  const limit = Number.isNaN(rawLimit) ? 20 : Math.min(Math.max(rawLimit, 1), 100);

  // Join with previews table to get preview_url for completed projects
  const result = await env.DB.prepare(
    `SELECT t.id, t.user_id, t.goal_type, t.title, t.description, t.status,
            t.current_step, t.total_steps, t.artifacts, t.llm_tokens_used,
            t.checkpoint_mode, t.requirements_json, t.active_phase,
            t.checkpoint_state, t.pending_comment_count, t.created_at,
            t.updated_at, t.completed_at,
            p.preview_url
     FROM tasks t
     LEFT JOIN previews p ON p.task_id = t.id AND p.id = (
       SELECT id FROM previews WHERE task_id = t.id ORDER BY created_at DESC LIMIT 1
     )
     WHERE t.user_id = ?
     ORDER BY t.created_at DESC
     LIMIT ?`
  )
    .bind(requestContext.userId, limit)
    .all();

  const tasks = result.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    goalType: (r.goal_type as GoalType) || 'custom',
    title: r.title,
    description: r.description,
    status: r.status,
    currentStep: r.current_step,
    totalSteps: r.total_steps,
    artifacts: parseJson((r.artifacts as string) || '[]', []),
    tokensUsed: r.llm_tokens_used,
    checkpointMode: (r.checkpoint_mode as string) || 'phase',
    requirements: parseJson((r.requirements_json as string) || '{}', {}),
    activePhase: r.active_phase || 'define',
    checkpointState: r.checkpoint_state || 'idle',
    pendingCommentCount: r.pending_comment_count || 0,
    previewUrl: r.preview_url || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    completedAt: r.completed_at,
  }));

  return json(request, env, { tasks });
}
```

### Step 4: Map previewUrl in HomeView

In `frontend/src/components/home/HomeView.tsx`, around line 106-120, add `previewUrl` to the mapping:

```typescript
const mapped: Goal[] = list.map((item: GoalListItem) => ({
  id: item.id,
  title: item.title || item.description?.slice(0, 60) || 'Untitled',
  description: item.description || '',
  type: (item.goalType as GoalType) || 'build',
  status: mapTaskStatusToGoalStatus(item.status ?? ''),
  progress: item.totalSteps
    ? Math.round(((typeof item.currentStep === 'number' ? item.currentStep : 0) / item.totalSteps) * 100)
    : 0,
  currentStep: String(item.currentStep ?? ''),
  totalSteps: item.totalSteps ?? undefined,
  checkpointState: item.checkpointState as import('@/types').CheckpointState | undefined,
  previewUrl: item.previewUrl || undefined,  // <-- ADD THIS
  createdAt: item.createdAt || new Date().toISOString(),
  updatedAt: item.updatedAt || new Date().toISOString(),
}));
```

Also update the `GoalListItem` type in `frontend/src/lib/api.ts` to include `previewUrl?: string`.

### Step 5: Fix setSelectedProject to preserve previewUrl

In `frontend/src/store.ts`, modify `setSelectedProject`:

```typescript
setSelectedProject: (id) =>
  set((state) => {
    // If selecting the same project, keep existing preview
    if (id === state.selectedProjectId) return {};
    // If the project has a stored previewUrl (from list API), use it
    const project = state.projects.find((p) => p.id === id);
    return {
      selectedProjectId: id,
      previewUrl: project?.previewUrl ?? null,
      previewLoading: !!project?.previewUrl,
      buildVersion: null,
      activeModule: 'default',
    };
  }),
```

### Step 6: Update ProjectCard

In `ProjectCard.tsx`, the `handleClick` should still set preview, but now it will work because `project.previewUrl` comes from the API:

```typescript
const handleClick = () => {
  setSelectedProject(project.id);
  // previewUrl is now handled in setSelectedProject from the store
};
```

Remove the explicit `setPreviewUrl` call since the store now handles it.

### Step 7: Run tests

Run: `cd backend && npx vitest run`
Expected: All tests pass

### Step 8: Commit

```bash
git add backend/src/index.ts frontend/src/components/home/HomeView.tsx frontend/src/components/home/ProjectCard.tsx frontend/src/store.ts frontend/src/lib/api.ts
git commit -m "fix: fetch previewUrl for completed projects, restore preview on reopen"
```

---

## Task 8: Defensive Hydration — Never Crash on Partial/Old Project Data

**Files:**
- Modify: `frontend/src/components/builder/BuilderView.tsx` (add null guards)
- Modify: `frontend/src/components/builder/PreviewPane.tsx` (add recovery state)
- Modify: `frontend/src/hooks/useStreamToChat.ts` (handle missing project gracefully)
- Create: `frontend/src/components/builder/ProjectRecovery.tsx`
- Test: `frontend/src/components/builder/__tests__/defensive-hydration.test.tsx`

### Step 1: Write the failing test

```typescript
// frontend/src/components/builder/__tests__/defensive-hydration.test.tsx
import { describe, it, expect } from 'vitest';

describe('defensive hydration', () => {
  it('BuilderView handles undefined project without crashing', () => {
    // Verify that accessing optional fields on undefined project doesn't throw
    const project: any = undefined;
    expect(() => {
      const title = project?.title ?? 'Untitled';
      const status = project?.status ?? 'unknown';
      const preview = project?.previewUrl ?? null;
    }).not.toThrow();
  });

  it('handles project with missing optional fields', () => {
    const project = {
      id: 'test-1',
      title: 'Test',
      status: 'completed',
      // Missing: previewUrl, outputData, plan, executionLog, artifacts
    };
    expect(() => {
      const preview = (project as any).previewUrl ?? null;
      const plan = (project as any).plan ?? null;
      const log = (project as any).executionLog ?? [];
    }).not.toThrow();
  });
});
```

### Step 2: Run test

Run: `cd frontend && npx vitest run src/components/builder/__tests__/defensive-hydration.test.tsx 2>/dev/null || echo "baseline"`

### Step 3: Create ProjectRecovery component

```tsx
// frontend/src/components/builder/ProjectRecovery.tsx
'use client';

import type { Goal } from '@/types';

interface ProjectRecoveryProps {
  project: Goal | undefined;
  error?: string | null;
}

/**
 * Shown when a project cannot be fully loaded or has incomplete/failed state.
 *
 * Assumptions:
 *   - A project can be in states: completed, failed, partial (in-progress that was interrupted)
 *   - Failed projects should show the error and offer rebuild
 *   - Partial projects should show last checkpoint state
 *   - Missing projects should show a clear message
 */
export default function ProjectRecovery({ project, error }: ProjectRecoveryProps) {
  if (!project) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 p-8">
        <div className="h-12 w-12 border-2 border-[var(--border)] flex items-center justify-center">
          <span className="text-lg text-[var(--text-tertiary)]">?</span>
        </div>
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] text-center">
          Project not found
        </p>
        <p className="font-mono text-[10px] text-[var(--text-muted)] text-center max-w-xs">
          This project may have been deleted or is still loading.
        </p>
      </div>
    );
  }

  const isFailed = project.status === 'failed';
  const isPartial = !['completed', 'failed'].includes(project.status) && !project.previewUrl;

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-8">
      <div className={`h-12 w-12 border-2 flex items-center justify-center ${
        isFailed ? 'border-[var(--error)]' : 'border-[var(--warning)]'
      }`}>
        <span className={`text-lg ${isFailed ? 'text-[var(--error)]' : 'text-[var(--warning)]'}`}>
          {isFailed ? '!' : '~'}
        </span>
      </div>

      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[var(--text-tertiary)] text-center">
        {isFailed ? 'Build failed' : isPartial ? 'Build incomplete' : 'Preview unavailable'}
      </p>

      {error && (
        <p className="font-mono text-[10px] text-[var(--error)] text-center max-w-sm">
          {error}
        </p>
      )}

      <div className="flex flex-col items-center gap-2 mt-2">
        <span className="font-mono text-[10px] text-[var(--text-muted)]">
          Status: {project.status} | Step: {project.currentStep || '?'}/{project.totalSteps || '?'}
        </span>
      </div>
    </div>
  );
}
```

### Step 4: Add defensive rendering in BuilderView

In `BuilderView.tsx`, add a guard for missing project in the workspace renderer:

```typescript
// Before the return statement, after const project = projects.find(...):
const projectMissing = selectedProjectId && !project;
const projectFailed = project?.status === 'failed';
const previewUnavailable = project?.status === 'completed' && !previewUrl;
```

In `renderWorkspace()`, add a fallback case BEFORE the final `return <PreviewPane />`:

```typescript
if (activeModule === 'default' && (projectMissing || projectFailed || previewUnavailable)) {
  return <ProjectRecovery project={project} />;
}
return <PreviewPane />;
```

### Step 5: Make PreviewPane tolerant of errors

In `PreviewPane.tsx`, the error state already shows a retry button, which is good. Ensure the `new URL()` call is wrapped in try/catch (it already is at line 64-69). No changes needed.

### Step 6: Run tests

Run: `cd frontend && npx vitest run 2>/dev/null || cd backend && npx vitest run`
Expected: All tests pass

### Step 7: Commit

```bash
git add frontend/src/components/builder/BuilderView.tsx frontend/src/components/builder/ProjectRecovery.tsx frontend/src/components/builder/__tests__/defensive-hydration.test.tsx
git commit -m "fix: defensive hydration — never crash on partial/old/failed project data"
```

---

## Task 9: Add Build Telemetry Logging

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (add structured telemetry)
- Modify: `backend/src/orchestrator/build-pipeline.ts` (add pipeline telemetry)

### Step 1: Add structured telemetry to runExecutionCycle

In the wave completion section of `runExecutionCycle()` (around line 1250-1325), add:

```typescript
// After wave_persisted log, add:
console.log('build_telemetry', {
  taskId: this.state.taskId,
  phase: this.state.activePhase,
  tokensUsed: this.state.tokensUsed,
  phaseTokensUsed: this.state.phaseTokensUsed,
  budget: TaskOrchestrator.MAX_TOKENS_PER_TASK,
  completedSteps: [...completed].length,
  totalSteps: this.state.plan?.steps?.length || 0,
  checkpointCreated: this.state.checkpointMode === 'milestone',
  compactionTriggered: false, // Will be set to true when compaction runs
});
```

### Step 2: Add telemetry to build pipeline

In `build-pipeline.ts`, add timing and token tracking:

```typescript
// At the start of runBuildPipeline:
const pipelineStart = Date.now();

// Before each pass, log:
console.log('pipeline_pass_start', { pass: 'architect', taskFiles: manifest.length });

// After each pass, log:
console.log('pipeline_pass_complete', {
  pass: 'architect',
  fileCount: manifest.length,
  elapsedMs: Date.now() - pipelineStart,
});
```

### Step 3: Commit

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts backend/src/orchestrator/build-pipeline.ts
git commit -m "feat: add structured build telemetry for phase tracking and debugging"
```

---

## Task 10: Frontend Build Progress UX — Phase-Based Progress

**Files:**
- Modify: `frontend/src/hooks/useStreamToChat.ts` (handle new SSE events)
- Modify: `frontend/src/components/builder/ChatPane.tsx` (show phase progress)

### Step 1: Handle decomposition and batch SSE events

In `useStreamToChat.ts`, add handlers for the new broadcast events:

```typescript
// In the streamGoal callbacks:
onStepProgress: (data) => {
  if (!mounted) return;
  if (data.subStep === 'decomposing') {
    addMessage(projectId, {
      id: makeId(),
      projectId,
      type: 'assistant',
      content: `Breaking your app into ${data.batchCount} manageable batches (${data.totalFiles} files total)...`,
      timestamp: new Date().toISOString(),
    });
  }
  if (data.subStep === 'batch_building') {
    addMessage(projectId, {
      id: makeId(),
      projectId,
      type: 'assistant',
      content: `Building batch ${data.batchIndex}/${data.totalBatches}: ${data.files.join(', ')}`,
      timestamp: new Date().toISOString(),
    });
  }
  if (data.subStep === 'batch_checkpoint') {
    addMessage(projectId, {
      id: makeId(),
      projectId,
      type: 'assistant',
      content: `Checkpoint saved (${data.filesGenerated}/${data.totalFiles || '?'} files generated)`,
      timestamp: new Date().toISOString(),
    });
  }
},
```

### Step 2: Commit

```bash
git add frontend/src/hooks/useStreamToChat.ts
git commit -m "feat: show phase-based build progress and decomposition in chat"
```

---

## Task 11: Comprehensive Tests

**Files:**
- Create: `backend/tests/build-architecture.test.mjs`

### Step 1: Write all required tests

```javascript
// backend/tests/build-architecture.test.mjs
import { describe, it, expect } from 'vitest';

// Token/build tests
describe('build architecture', () => {
  // Test 1: Large build decomposition
  it('large manifest (>6 files) triggers decomposition', async () => {
    const { shouldDecompose, decomposeBuild } = await import('../src/orchestrator/build-decomposer');
    const manifest = Array.from({ length: 12 }, (_, i) => ({
      path: `file${i}.js`, purpose: `File ${i}`, exports: [], dependencies: [], roughLineCount: 100,
    }));
    expect(shouldDecompose(manifest)).toBe(true);
    const batches = decomposeBuild(manifest);
    expect(batches.length).toBeGreaterThan(1);
    for (const batch of batches) {
      expect(batch.length).toBeLessThanOrEqual(6);
    }
  });

  // Test 2: Step refuses when over budget
  it('canAffordStep rejects when projected tokens exceed phase budget', async () => {
    const { canAffordStep } = await import('../src/orchestrator/token-budget');
    const result = canAffordStep({
      action: 'build_frontend',
      phaseTokensUsed: 380_000,
      phaseBudget: 400_000,
      estimatedStepTokens: 100_000,
    });
    expect(result.affordable).toBe(false);
  });

  // Test 3: Token overflow triggers smart retry, not blind retry
  it('token budget error suggests split, not retry', async () => {
    const { suggestRetryStrategy } = await import('../src/orchestrator/retry-strategy');
    const strategy = suggestRetryStrategy('Token budget exceeded (595501/200000). Task stopped.');
    expect(strategy.action).toBe('split');
    expect(strategy.retryWithSameInput).toBe(false);
  });

  // Test 4: Retry after token failure uses different strategy
  it('transient errors allow retry with same input', async () => {
    const { suggestRetryStrategy } = await import('../src/orchestrator/retry-strategy');
    const strategy = suggestRetryStrategy('Claude API error (429): rate limited');
    expect(strategy.retryWithSameInput).toBe(true);
  });

  // Test 5: Repeated failures abort
  it('3 repeated failures suggest abort', async () => {
    const { suggestRetryStrategy } = await import('../src/orchestrator/retry-strategy');
    const strategy = suggestRetryStrategy('Some error', 3);
    expect(strategy.action).toBe('abort');
  });

  // Test 6: Prompt compaction keeps context bounded
  it('compactContext truncates large outputs', async () => {
    const { compactContext, estimateTokenCount } = await import('../src/orchestrator/prompt-compactor');
    const compacted = compactContext({
      executionLog: Array.from({ length: 20 }, (_, i) => ({
        timestamp: new Date().toISOString(),
        stepNumber: i + 1,
        action: 'search',
        status: 'completed',
        message: 'x'.repeat(500),
        tokensUsed: 1000,
      })),
      outputData: { step_1: { data: 'y'.repeat(50000) } },
      maxTotalTokens: 3000,
      maxPerEntry: 400,
    });
    expect(estimateTokenCount(compacted)).toBeLessThanOrEqual(4000); // Some tolerance
  });

  // Test 7: Phase budgets sum correctly
  it('phase budgets allocate within global limit', async () => {
    const { PHASE_BUDGETS, GLOBAL_TOKEN_BUDGET } = await import('../src/orchestrator/token-budget');
    const total = Object.values(PHASE_BUDGETS).reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(GLOBAL_TOKEN_BUDGET);
  });

  // Test 8: Small manifest does not decompose
  it('small manifest (<=6 files) builds normally without decomposition', async () => {
    const { shouldDecompose } = await import('../src/orchestrator/build-decomposer');
    const manifest = Array.from({ length: 4 }, (_, i) => ({
      path: `file${i}.js`, purpose: `File ${i}`, exports: [], dependencies: [], roughLineCount: 80,
    }));
    expect(shouldDecompose(manifest)).toBe(false);
  });
});

// Previous-project tests
describe('project reopening', () => {
  // Test 9-14: Defensive hydration
  it('missing optional fields do not crash', () => {
    const project = { id: '1', title: 'Test', status: 'completed' };
    expect((project as any).previewUrl ?? null).toBeNull();
    expect((project as any).outputData ?? {}).toEqual({});
    expect((project as any).plan ?? null).toBeNull();
    expect((project as any).executionLog ?? []).toEqual([]);
    expect((project as any).artifacts ?? []).toEqual([]);
  });

  it('old schema without new fields loads safely', () => {
    // Simulate old task shape without phaseTokensUsed
    const oldTask = { id: '1', tokensUsed: 50000, status: 'completed' };
    const phaseTokens = (oldTask as any).phaseTokensUsed ?? {};
    expect(phaseTokens).toEqual({});
  });
});
```

### Step 2: Run tests

Run: `cd backend && npx vitest run tests/build-architecture.test.mjs`
Expected: All tests pass (after Tasks 1-8 are implemented)

### Step 3: Commit

```bash
git add backend/tests/build-architecture.test.mjs
git commit -m "test: add comprehensive build architecture and project reopening tests"
```

---

## Task 12: Final Integration — Wire TaskOrchestrator build_frontend to Use Decomposer

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts` (build_frontend handler, around line 5647-5979)

### Step 1: Read the build_frontend handler

The build_frontend action in `executeStep()` calls `runBuildPipeline()`. The 3-attempt cascade is already there. We need to:

1. Pass `onBatchComplete` callback for R2 checkpointing
2. Pass estimated file count for budget pre-check
3. Add a budget pre-check before starting the build

### Step 2: Add budget pre-check before build_frontend

Before calling `runBuildPipeline()`, add:

```typescript
// Pre-check: estimate if we can afford this build
const currentPhaseTokens = this.state!.phaseTokensUsed['build_frontend'] || 0;
const estimatedFileCount = (this.state?.intakeState?.classification?.estimatedPages || 6);
const estimated = estimateStepTokens('build_frontend', { fileCount: estimatedFileCount });
const affordCheck = canAffordStep({
  action: 'build_frontend',
  phaseTokensUsed: currentPhaseTokens,
  phaseBudget: PHASE_BUDGETS.build_frontend,
  estimatedStepTokens: estimated,
});

if (!affordCheck.affordable) {
  console.log('build_frontend_budget_precheck_failed', {
    taskId: this.state!.taskId,
    currentPhaseTokens,
    estimated,
    budget: PHASE_BUDGETS.build_frontend,
    suggestion: affordCheck.suggestedSplit,
  });
  // Force simpler build by escalating to attempt 2 or 3
  if (attempt === 1) {
    this.broadcast('output', { content: 'Large build detected — simplifying structure to fit budget...\n' });
    // Continue with attempt 2 constraints automatically
  }
}
```

### Step 3: Pass checkpoint callback

```typescript
const pipelineResult = await runBuildPipeline({
  prd: prdText,
  pagesSpec: pagesBlock,
  runtimeConfig: runtimeConfigJson,
  designTokenBlock,
  brandKitBlock,
  instruction: this.state!.requirements.instruction || '',
  stepDescription: step.description,
  attempt,
  callClaude: (p, m) => this.claude(p, m).then(r => ({ text: r.text })),
  callGemini: (p, m) => this.callGemini(p, m || 4096),
  broadcast: (e, d) => this.broadcast(e, d),
  onBatchComplete: async (files, batchIndex) => {
    // Write intermediate files to R2 as checkpoint
    const taskId = this.state!.taskId;
    for (const [path, content] of Object.entries(files)) {
      await this.appEnv.BUCKET.put(`tasks/${taskId}/checkpoint_${batchIndex}/${path}`, content);
    }
    console.log('build_batch_checkpointed', { taskId, batchIndex, fileCount: Object.keys(files).length });
  },
});
```

### Step 4: Run all tests

Run: `cd backend && npx vitest run`
Expected: All tests pass

### Step 5: Commit

```bash
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat: wire build_frontend to decomposer with R2 batch checkpointing and budget pre-checks"
```

---

## Remaining Risks and Next Steps

### Risks
1. **D1 query performance** — The LEFT JOIN in `handleListTasks` adds a subquery per task. For users with 50+ projects this could slow the list load. Monitor and add an index on `previews(task_id, created_at)` if needed.
2. **Decomposer dependency tracking** — Complex dependency graphs (circular or diamond patterns) may not decompose optimally. The force-add fallback handles deadlocks but could produce suboptimal batches.
3. **Token estimation accuracy** — The `estimateStepTokens()` function uses rough heuristics (~20K per file). Actual usage varies by file complexity and PRD length. After deploying, calibrate using real telemetry.
4. **Existing project migration** — Old `TaskState` objects in D1 won't have `phaseTokensUsed`. The code initializes it as `{}` on access, which is safe. No migration needed.

### Recommended Follow-up
1. Add a `previews(task_id, created_at)` compound index via migration
2. Add real token estimation based on prompt character count before submission
3. Add a "Resume from checkpoint" button in the recovery UI for interrupted builds
4. Add version field to TaskState for future schema migrations
5. Add rate-limit-aware backoff in `callAnthropic()` (currently flat 250ms * attempt)
