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
