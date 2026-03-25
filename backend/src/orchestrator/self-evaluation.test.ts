import { describe, it, expect, vi } from 'vitest';
import { computeOverallScore, evaluateOutput, runStructuralChecks } from './self-evaluation';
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
    const scoreMustHave = computeOverallScore(verdictsMustHave, goals);

    // Only nice_to_have met
    const verdictsNiceToHave = [
      makeVerdict({ goalId: 'g1', met: false, confidence: 1.0 }),
      makeVerdict({ goalId: 'g2', met: true, confidence: 1.0 }),
    ];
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
    const realGoals = [makeGoal({ id: 'other', priority: 'must_have' })];
    const score = computeOverallScore(verdicts, realGoals);
    expect(score).toBeCloseTo(0.5, 5);
  });
});

// ---------------------------------------------------------------------------
// runStructuralChecks
// ---------------------------------------------------------------------------

describe('runStructuralChecks', () => {
  it('detects TODO comments in code', () => {
    const files = { 'app.js': 'function main() {\n  // TODO: implement this\n}' };
    const issues = runStructuralChecks(files);
    expect(issues.some(i => i.issue.includes('TODO'))).toBe(true);
  });

  it('detects empty function bodies', () => {
    const files = { 'app.js': 'function doSomething() {}' };
    const issues = runStructuralChecks(files);
    expect(issues.some(i => i.issue.includes('empty function body'))).toBe(true);
  });

  it('detects suspiciously small files', () => {
    const files = { 'app.js': '// stub' };
    const issues = runStructuralChecks(files);
    expect(issues.some(i => i.issue.includes('suspiciously small'))).toBe(true);
  });

  it('detects missing CSS when HTML references stylesheet', () => {
    const files = { 'index.html': '<link rel="stylesheet" href="styles.css">' };
    const issues = runStructuralChecks(files);
    expect(issues.some(i => i.issue.includes('CSS'))).toBe(true);
  });

  it('returns no issues for well-formed files', () => {
    const files = {
      'index.html': '<!DOCTYPE html><html><head><title>App</title></head><body><div id="root"></div></body></html>',
      'app.js': 'function renderApp() {\n  const root = document.getElementById("root");\n  root.innerHTML = "<h1>Hello</h1>";\n}\nrenderApp();',
      'styles.css': 'body { margin: 0; font-family: sans-serif; } h1 { color: #333; }',
    };
    const issues = runStructuralChecks(files);
    expect(issues).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// evaluateOutput
// ---------------------------------------------------------------------------

describe('evaluateOutput', () => {
  it('generates heuristic goals when no explicit goals provided', async () => {
    const llmResponse = JSON.stringify([
      { goalId: 'heuristic_completeness', met: true, confidence: 0.9, evidence: 'Code is complete' },
      { goalId: 'heuristic_no_errors', met: true, confidence: 0.85, evidence: 'No syntax errors' },
    ]);
    const callClaude = vi.fn().mockResolvedValue({ text: llmResponse });
    const result = await evaluateOutput({ 'app.js': 'console.log("hi")' }, [], callClaude);

    // Should call LLM with heuristic goals, not skip
    expect(callClaude).toHaveBeenCalledOnce();
    expect(result.verdicts.length).toBeGreaterThan(0);
  });

  it('returns failure for empty files', async () => {
    const callClaude = vi.fn();
    const goals = [makeGoal({ id: 'g1' })];
    const result = await evaluateOutput({}, goals, callClaude);

    expect(result.overallScore).toBe(0);
    expect(result.mustHavesMet).toBe(false);
    expect(result.verdicts[0].met).toBe(false);
    expect(result.verdicts[0].evidence).toContain('No files');
    expect(callClaude).not.toHaveBeenCalled();
  });

  it('returns mustHavesMet=true for empty files with no goals', async () => {
    const callClaude = vi.fn();
    const result = await evaluateOutput({}, [], callClaude);

    expect(result.overallScore).toBe(0);
    expect(result.mustHavesMet).toBe(true); // No must-haves to fail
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

    const result = await evaluateOutput({ 'app.js': 'function renderDashboard() { return "<div>Dashboard</div>"; }' }, goals, callClaude);

    expect(callClaude).toHaveBeenCalledOnce();
    expect(result.verdicts.some(v => v.goalId === 'g1' && v.met)).toBe(true);
    expect(result.verdicts.some(v => v.goalId === 'g2' && !v.met)).toBe(true);
    expect(result.mustHavesMet).toBe(true); // g1 (must_have) is met
    expect(result.overallScore).toBeGreaterThan(0);
    expect(result.overallScore).toBeLessThan(1);
  });

  it('strips markdown fences from LLM response', async () => {
    const llmResponse = '```json\n[{"goalId":"g1","met":true,"confidence":0.9,"evidence":"ok"}]\n```';
    const callClaude = vi.fn().mockResolvedValue({ text: llmResponse });
    const goals = [makeGoal({ id: 'g1' })];

    const result = await evaluateOutput({ 'index.html': '<!DOCTYPE html><html><head></head><body>Hello</body></html>' }, goals, callClaude);

    expect(result.verdicts.some(v => v.goalId === 'g1' && v.met)).toBe(true);
  });

  it('falls back to structural checks on LLM error', async () => {
    const callClaude = vi.fn().mockRejectedValue(new Error('API timeout'));
    const goals = [
      makeGoal({ id: 'g1', priority: 'must_have' }),
      makeGoal({ id: 'g2', priority: 'should_have' }),
    ];

    const result = await evaluateOutput({ 'app.js': 'function main() {\n  const data = fetch("/api");\n  return data;\n}' }, goals, callClaude);

    // Should not throw — falls back gracefully
    expect(result.verdicts.length).toBeGreaterThanOrEqual(2);
    // Goals are still marked as met (low confidence) since structural checks pass
    const goalVerdicts = result.verdicts.filter(v => ['g1', 'g2'].includes(v.goalId));
    expect(goalVerdicts.every(v => v.met)).toBe(true);
    expect(goalVerdicts.every(v => v.confidence < 1.0)).toBe(true);
  });

  it('falls back to structural checks on malformed JSON response', async () => {
    const callClaude = vi.fn().mockResolvedValue({ text: 'not valid json at all' });
    const goals = [makeGoal({ id: 'g1', priority: 'must_have' })];

    const result = await evaluateOutput({ 'app.js': 'function render() {\n  return document.createElement("div");\n}' }, goals, callClaude);

    // Should not throw — falls back gracefully
    expect(result.verdicts.length).toBeGreaterThanOrEqual(1);
    const goalVerdict = result.verdicts.find(v => v.goalId === 'g1');
    expect(goalVerdict).toBeDefined();
    expect(goalVerdict!.met).toBe(true); // Assumed met (no structural issues)
    expect(goalVerdict!.confidence).toBeLessThan(1.0); // But with low confidence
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

    const result = await evaluateOutput({ 'app.js': 'function main() {\n  console.log("app started");\n}' }, goals, callClaude);

    const g1 = result.verdicts.find(v => v.goalId === 'g1');
    const g2 = result.verdicts.find(v => v.goalId === 'g2');
    expect(g1?.confidence).toBe(1.0);
    expect(g2?.confidence).toBe(0);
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

    const result = await evaluateOutput({ 'app.js': 'function render() {\n  return "Hello World";\n}' }, goals, callClaude);

    expect(result.mustHavesMet).toBe(false);
  });

  it('includes evaluatedAt as ISO timestamp', async () => {
    const callClaude = vi.fn().mockResolvedValue({
      text: JSON.stringify([{ goalId: 'g1', met: true, confidence: 1.0, evidence: 'ok' }]),
    });
    const goals = [makeGoal({ id: 'g1' })];

    const result = await evaluateOutput({ 'app.js': 'function main() {\n  console.log("running");\n}' }, goals, callClaude);

    expect(result.evaluatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
  });

  it('detects structural issues even when LLM succeeds', async () => {
    const llmResponse = JSON.stringify([
      { goalId: 'g1', met: true, confidence: 0.9, evidence: 'Looks good' },
    ]);
    const callClaude = vi.fn().mockResolvedValue({ text: llmResponse });
    const goals = [makeGoal({ id: 'g1', priority: 'must_have' })];

    // File with a TODO comment — structural check should catch it
    const result = await evaluateOutput({
      'app.js': 'function render() {\n  // TODO: implement rendering\n  return null;\n}',
    }, goals, callClaude);

    // Should have the LLM verdict plus structural verdicts
    expect(result.verdicts.length).toBeGreaterThan(1);
    const structuralVerdict = result.verdicts.find(v => v.goalId.startsWith('structural_'));
    expect(structuralVerdict).toBeDefined();
    expect(structuralVerdict!.met).toBe(false);
  });
});
