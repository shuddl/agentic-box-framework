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
