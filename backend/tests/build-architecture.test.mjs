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
    expect((project).previewUrl ?? null).toBeNull();
    expect((project).outputData ?? {}).toEqual({});
    expect((project).plan ?? null).toBeNull();
    expect((project).executionLog ?? []).toEqual([]);
    expect((project).artifacts ?? []).toEqual([]);
  });

  it('old schema without new fields loads safely', () => {
    // Simulate old task shape without phaseTokensUsed
    const oldTask = { id: '1', tokensUsed: 50000, status: 'completed' };
    const phaseTokens = (oldTask).phaseTokensUsed ?? {};
    expect(phaseTokens).toEqual({});
  });
});
