import { describe, it, expect, vi } from 'vitest';
import { computeOverallScore, evaluateOutput } from './self-evaluation';
import type { GoalVerdict } from './self-evaluation';
import type { SubGoal } from './goal-decomposition';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeGoal(overrides: Partial<SubGoal> & { id: string }): SubGoal {
  return {
    description: 'Test goal',
    category: 'ui',
    verificationHint: 'Check for test output',
    priority: 'must_have',
    ...overrides,
  };
}

function makeVerdict(overrides: Partial<GoalVerdict> & { goalId: string }): GoalVerdict {
  return {
    met: true,
    confidence: 1.0,
    evidence: 'Found in code',
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// computeOverallScore
// ---------------------------------------------------------------------------

describe('computeOverallScore', () => {
  it('returns 1.0 for empty verdicts', () => {
    expect(computeOverallScore([], [])).toBe(1.0);
  });

  it('returns 1.0 for empty goals', () => {
    const verdicts = [makeVerdict({ goalId: 'g1' })];
    expect(computeOverallScore(verdicts, [])).toBe(1.0);
  });

  it('returns 1.0 when all goals are met with full confidence', () => {
    const goals = [
      makeGoal({ id: 'g1', priority: 'must_have' }),
      makeGoal({ id: 'g2', priority: 'should_have' }),
    ];
    const verdicts = [
      makeVerdict({ goalId: 'g1', met: true, confidence: 1.0 }),
      makeVerdict({ goalId: 'g2', met: true, confidence: 1.0 }),
    ];
    expect(computeOverallScore(verdicts, goals)).toBe(1.0);
  });

  it('returns 0 when no goals are met', () => {
    const goals = [
      makeGoal({ id: 'g1', priority: 'must_have' }),
      makeGoal({ id: 'g2', priority: 'should_have' }),
    ];
    const verdicts = [
      makeVerdict({ goalId: 'g1', met: false, confidence: 0.9 }),
      makeVerdict({ goalId: 'g2', met: false, confidence: 0.8 }),
    ];
    expect(computeOverallScore(verdicts, goals)).toBe(0);
  });

  it('weights must_have goals higher than nice_to_have', () => {
    const goals = [
      makeGoal({ id: 'g1', priority: 'must_have' }),
      makeGoal({ id: 'g2', priority: 'nice_to_have' }),
    ];

    // Only must_have met
    const verdictsMustHave = [
      makeVerdict({ goalId: 'g1', met: true, confidence: 1.0 }),
      makeVerdict({ goalId: 'g2', met: false, confidence: 1.0 }),
    ];
    // must_have weight=1.0, nice_to_have weight=0.2, total=1.2
    // score = 1.0 / 1.2 = 0.833...
    const scoreMustHave = computeOverallScore(verdictsMustHave, goals);

    // Only nice_to_have met
    const verdictsNiceToHave = [
      makeVerdict({ goalId: 'g1', met: false, confidence: 1.0 }),
      makeVerdict({ goalId: 'g2', met: true, confidence: 1.0 }),
    ];
    // score = 0.2 / 1.2 = 0.166...
    const scoreNiceToHave = computeOverallScore(verdictsNiceToHave, goals);

    expect(scoreMustHave).toBeGreaterThan(scoreNiceToHave);
    expect(scoreMustHave).toBeCloseTo(1.0 / 1.2, 5);
    expect(scoreNiceToHave).toBeCloseTo(0.2 / 1.2, 5);
  });

  it('factors in confidence for met goals', () => {
    const goals = [makeGoal({ id: 'g1', priority: 'must_have' })];
    const verdicts = [makeVerdict({ goalId: 'g1', met: true, confidence: 0.7 })];
    expect(computeOverallScore(verdicts, goals)).toBeCloseTo(0.7, 5);
  });

  it('uses default weight (0.5) for verdicts without matching goals', () => {
    const goals: SubGoal[] = [];
    const verdicts = [
      makeVerdict({ goalId: 'orphan_1', met: true, confidence: 1.0 }),
      makeVerdict({ goalId: 'orphan_2', met: false, confidence: 1.0 }),
    ];
    // Both get 0.5 weight, only first met → 0.5 / 1.0 = 0.5
    // But empty goals returns 1.0 early — so use goals with mismatched ids
    const realGoals = [makeGoal({ id: 'other', priority: 'must_have' })];
    const score = computeOverallScore(verdicts, realGoals);
    // orphan_1: weight=0.5, met → +0.5; orphan_2: weight=0.5, not met → +0
    // total weight = 1.0, weighted sum = 0.5 → score = 0.5
    expect(score).toBeCloseTo(0.5, 5);
  });
});

// ---------------------------------------------------------------------------
// evaluateOutput
// ---------------------------------------------------------------------------

describe('evaluateOutput', () => {
  it('returns perfect score for empty goals', async () => {
    const callClaude = vi.fn();
    const result = await evaluateOutput({ 'app.js': 'console.log("hi")' }, [], callClaude);

    expect(result.overallScore).toBe(1.0);
    expect(result.mustHavesMet).toBe(true);
    expect(result.verdicts).toHaveLength(0);
    expect(callClaude).not.toHaveBeenCalled();
  });

  it('returns perfect score for empty files', async () => {
    const callClaude = vi.fn();
    const goals = [makeGoal({ id: 'g1' })];
    const result = await evaluateOutput({}, goals, callClaude);

    expect(result.overallScore).toBe(1.0);
    expect(result.mustHavesMet).toBe(true);
    expect(callClaude).not.toHaveBeenCalled();
  });

  it('parses LLM response and computes score', async () => {
    const llmResponse = JSON.stringify([
      { goalId: 'g1', met: true, confidence: 0.95, evidence: 'Found renderDashboard()', suggestedFix: null },
      { goalId: 'g2', met: false, confidence: 0.8, evidence: 'No form validation', suggestedFix: 'Add validation to form' },
    ]);
    const callClaude = vi.fn().mockResolvedValue({ text: llmResponse });

    const goals = [
      makeGoal({ id: 'g1', priority: 'must_have' }),
      makeGoal({ id: 'g2', priority: 'should_have' }),
    ];

    const result = await evaluateOutput({ 'app.js': 'function renderDashboard() {}' }, goals, callClaude);

    expect(callClaude).toHaveBeenCalledOnce();
    expect(result.verdicts).toHaveLength(2);
    expect(result.verdicts[0].met).toBe(true);
    expect(result.verdicts[1].met).toBe(false);
    expect(result.verdicts[1].suggestedFix).toBe('Add validation to form');
    expect(result.mustHavesMet).toBe(true); // g1 (must_have) is met
    expect(result.overallScore).toBeGreaterThan(0);
    expect(result.overallScore).toBeLessThan(1);
  });

  it('strips markdown fences from LLM response', async () => {
    const llmResponse = '```json\n[{"goalId":"g1","met":true,"confidence":0.9,"evidence":"ok"}]\n```';
    const callClaude = vi.fn().mockResolvedValue({ text: llmResponse });
    const goals = [makeGoal({ id: 'g1' })];

    const result = await evaluateOutput({ 'index.html': '<html></html>' }, goals, callClaude);

    expect(result.verdicts).toHaveLength(1);
    expect(result.verdicts[0].met).toBe(true);
  });

  it('falls back gracefully on LLM error', async () => {
    const callClaude = vi.fn().mockRejectedValue(new Error('API timeout'));
    const goals = [
      makeGoal({ id: 'g1', priority: 'must_have' }),
      makeGoal({ id: 'g2', priority: 'should_have' }),
    ];

    const result = await evaluateOutput({ 'app.js': 'code here' }, goals, callClaude);

    expect(result.verdicts).toHaveLength(2);
    // Fallback assumes all goals met with 0.5 confidence
    expect(result.verdicts.every(v => v.met)).toBe(true);
    expect(result.verdicts.every(v => v.confidence === 0.5)).toBe(true);
    expect(result.mustHavesMet).toBe(true);
    expect(result.overallScore).toBeCloseTo(0.5, 5);
  });

  it('falls back gracefully on malformed JSON response', async () => {
    const callClaude = vi.fn().mockResolvedValue({ text: 'not valid json at all' });
    const goals = [makeGoal({ id: 'g1', priority: 'must_have' })];

    const result = await evaluateOutput({ 'app.js': 'code' }, goals, callClaude);

    // Should not throw — falls back to assuming met
    expect(result.verdicts).toHaveLength(1);
    expect(result.verdicts[0].met).toBe(true);
    expect(result.verdicts[0].confidence).toBe(0.5);
    expect(result.verdicts[0].evidence).toContain('fallback');
  });

  it('clamps confidence to 0-1 range', async () => {
    const llmResponse = JSON.stringify([
      { goalId: 'g1', met: true, confidence: 5.0, evidence: 'very confident' },
      { goalId: 'g2', met: true, confidence: -0.3, evidence: 'negative?' },
    ]);
    const callClaude = vi.fn().mockResolvedValue({ text: llmResponse });
    const goals = [
      makeGoal({ id: 'g1', priority: 'must_have' }),
      makeGoal({ id: 'g2', priority: 'must_have' }),
    ];

    const result = await evaluateOutput({ 'app.js': 'code' }, goals, callClaude);

    expect(result.verdicts[0].confidence).toBe(1.0);
    expect(result.verdicts[1].confidence).toBe(0);
  });

  it('reports mustHavesMet=false when a must_have goal is not met', async () => {
    const llmResponse = JSON.stringify([
      { goalId: 'g1', met: false, confidence: 0.9, evidence: 'Missing feature', suggestedFix: 'Add it' },
      { goalId: 'g2', met: true, confidence: 0.95, evidence: 'Found it' },
    ]);
    const callClaude = vi.fn().mockResolvedValue({ text: llmResponse });
    const goals = [
      makeGoal({ id: 'g1', priority: 'must_have' }),
      makeGoal({ id: 'g2', priority: 'nice_to_have' }),
    ];

    const result = await evaluateOutput({ 'app.js': 'code' }, goals, callClaude);

    expect(result.mustHavesMet).toBe(false);
  });

  it('includes evaluatedAt as ISO timestamp', async () => {
    const callClaude = vi.fn().mockResolvedValue({
      text: JSON.stringify([{ goalId: 'g1', met: true, confidence: 1.0, evidence: 'ok' }]),
    });
    const goals = [makeGoal({ id: 'g1' })];

    const result = await evaluateOutput({ 'app.js': 'code' }, goals, callClaude);

    // ISO 8601 format check
    expect(result.evaluatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });
});
