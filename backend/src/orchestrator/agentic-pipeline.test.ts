import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// We test the agentic pipeline by mocking its dependencies. The module under
// test orchestrates goal decomposition → build → evaluation → re-iteration,
// so we verify the orchestration logic, not the individual modules.
// ---------------------------------------------------------------------------

// Mock all dependencies before importing the module under test
vi.mock('./build-pipeline', () => ({
  runBuildPipeline: vi.fn(),
}));

vi.mock('./goal-decomposition', () => ({
  decomposeGoals: vi.fn(),
}));

vi.mock('./self-evaluation', () => ({
  evaluateOutput: vi.fn(),
}));

vi.mock('./progressive-strategy', () => ({
  shouldUseProgressiveBuild: vi.fn(),
  splitIntoPhases: vi.fn(),
}));

vi.mock('./planning-prompts', () => ({
  generateGoalAwareArchitectPrompt: vi.fn(),
  generateGoalAwareBuilderPrompt: vi.fn(),
  checkGoalCoverage: vi.fn(),
  generateCoverageGapPrompt: vi.fn(),
  enrichPromptForPhase: vi.fn(),
}));

vi.mock('./error-recovery', () => ({
  buildErrorContext: vi.fn(),
  generateContextualRepairPrompt: vi.fn(),
  categorizeError: vi.fn(),
  getRepairStrategy: vi.fn(),
}));

import { runAgenticBuildPipeline } from './agentic-pipeline';
import { runBuildPipeline } from './build-pipeline';
import { decomposeGoals } from './goal-decomposition';
import { evaluateOutput } from './self-evaluation';
import { checkGoalCoverage } from './planning-prompts';
import { buildErrorContext, generateContextualRepairPrompt } from './error-recovery';

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

function makeParams(overrides: Record<string, unknown> = {}) {
  return {
    prd: '{"name":"Test App"}',
    pagesSpec: 'Home page, About page',
    runtimeConfig: null,
    designTokenBlock: '',
    brandKitBlock: '',
    instruction: 'Build a task manager',
    stepDescription: 'Step 1',
    callClaude: vi.fn().mockResolvedValue({ text: '{}' }),
    callGemini: vi.fn().mockResolvedValue({ text: '[]' }),
    broadcast: vi.fn(),
    ...overrides,
  } as any;
}

function makeGoals(count: number, allMustHave = true) {
  return Array.from({ length: count }, (_, i) => ({
    id: `goal_${i + 1}`,
    description: `Goal ${i + 1} description`,
    category: ['ui', 'data', 'interaction'][i % 3] as 'ui' | 'data' | 'interaction',
    verificationHint: `Check for goal ${i + 1}`,
    priority: allMustHave ? 'must_have' as const : (['must_have', 'should_have', 'nice_to_have'] as const)[i % 3],
  }));
}

function makeBuildResult(files: Record<string, string> = { 'app.js': 'console.log("hello")' }) {
  return {
    files,
    manifest: Object.keys(files).map(path => ({
      path,
      purpose: path.includes('app') ? 'Main app page and view logic' : 'Styles',
      exports: [],
      dependencies: [],
      roughLineCount: 50,
    })),
    remainingIssues: [],
  };
}

function makeEvaluation(mustHavesMet: boolean, verdicts: any[] = []) {
  return {
    overallScore: mustHavesMet ? 0.9 : 0.3,
    verdicts,
    mustHavesMet,
    evaluatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('runAgenticBuildPipeline', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('decomposes goals before building', async () => {
    const goals = makeGoals(3);
    (decomposeGoals as any).mockResolvedValue({
      originalInstruction: 'Build a task manager',
      goals,
      decomposedAt: new Date().toISOString(),
    });
    (runBuildPipeline as any).mockResolvedValue(makeBuildResult());
    (checkGoalCoverage as any).mockReturnValue({
      coveredGoals: ['goal_1', 'goal_2', 'goal_3'],
      uncoveredGoals: [],
      coverageRatio: 1,
    });
    (evaluateOutput as any).mockResolvedValue(makeEvaluation(true));

    const params = makeParams();
    const result = await runAgenticBuildPipeline(params);

    expect(decomposeGoals).toHaveBeenCalledWith(
      'Build a task manager',
      '{"name":"Test App"}',
      params.callClaude
    );
    expect(result.goalDecomposition.goals).toHaveLength(3);
  });

  it('returns build result with evaluation when must-haves are met', async () => {
    (decomposeGoals as any).mockResolvedValue({
      originalInstruction: 'test',
      goals: makeGoals(2),
      decomposedAt: new Date().toISOString(),
    });
    (runBuildPipeline as any).mockResolvedValue(makeBuildResult());
    (checkGoalCoverage as any).mockReturnValue({
      coveredGoals: ['goal_1', 'goal_2'],
      uncoveredGoals: [],
      coverageRatio: 1,
    });
    (evaluateOutput as any).mockResolvedValue(makeEvaluation(true));

    const result = await runAgenticBuildPipeline(makeParams());

    expect(result.evaluation.mustHavesMet).toBe(true);
    expect(result.agenticIterations).toBe(0);
    expect(result.files).toBeDefined();
    expect(result.goalCoverage.coverageRatio).toBe(1);
  });

  it('re-iterates when must-haves are not met', async () => {
    const goals = makeGoals(2);
    (decomposeGoals as any).mockResolvedValue({
      originalInstruction: 'test',
      goals,
      decomposedAt: new Date().toISOString(),
    });

    const buildResult = makeBuildResult();
    (runBuildPipeline as any).mockResolvedValue(buildResult);
    (checkGoalCoverage as any).mockReturnValue({
      coveredGoals: ['goal_1'],
      uncoveredGoals: ['goal_2'],
      coverageRatio: 0.5,
    });

    // First evaluation: must-haves not met
    // Second evaluation (after repair): must-haves met
    (evaluateOutput as any)
      .mockResolvedValueOnce(makeEvaluation(false, [
        { goalId: 'goal_1', met: true, confidence: 0.9, evidence: 'found' },
        { goalId: 'goal_2', met: false, confidence: 0.8, evidence: 'missing', suggestedFix: 'Add data layer' },
      ]))
      .mockResolvedValueOnce(makeEvaluation(true));

    (buildErrorContext as any).mockReturnValue({
      iteration: 1,
      previousErrors: [],
      currentErrors: [{
        file: 'app.js',
        category: 'logical',
        detail: 'Goal goal_2 not met: Add data layer',
        suggestedStrategy: 'Focus on function implementations.',
        isRecurring: false,
      }],
      loopDetected: false,
    });

    (generateContextualRepairPrompt as any).mockReturnValue('Fix the issues...');

    const params = makeParams();
    params.callClaude.mockResolvedValue({ text: 'fixed code' });

    const result = await runAgenticBuildPipeline(params);

    expect(result.agenticIterations).toBe(1);
    expect(result.evaluation.mustHavesMet).toBe(true);
    expect(buildErrorContext).toHaveBeenCalled();
  });

  it('stops re-iterating when loop is detected', async () => {
    const goals = makeGoals(1);
    (decomposeGoals as any).mockResolvedValue({
      originalInstruction: 'test',
      goals,
      decomposedAt: new Date().toISOString(),
    });

    (runBuildPipeline as any).mockResolvedValue(makeBuildResult());
    (checkGoalCoverage as any).mockReturnValue({
      coveredGoals: [],
      uncoveredGoals: ['goal_1'],
      coverageRatio: 0,
    });

    (evaluateOutput as any).mockResolvedValue(makeEvaluation(false, [
      { goalId: 'goal_1', met: false, confidence: 0.8, evidence: 'missing', suggestedFix: 'Add it' },
    ]));

    (buildErrorContext as any).mockReturnValue({
      iteration: 1,
      previousErrors: [],
      currentErrors: [{
        file: 'app.js',
        category: 'structural',
        detail: 'Goal goal_1 not met: Add it',
        suggestedStrategy: 'Fix structure',
        isRecurring: true,
      }],
      loopDetected: true,
    });

    const result = await runAgenticBuildPipeline(makeParams());

    // Should stop after 1 iteration due to loop detection
    expect(result.agenticIterations).toBe(1);
    expect(result.evaluation.mustHavesMet).toBe(false);
  });

  it('caps re-iterations at MAX_AGENTIC_ITERATIONS (2)', async () => {
    const goals = makeGoals(1);
    (decomposeGoals as any).mockResolvedValue({
      originalInstruction: 'test',
      goals,
      decomposedAt: new Date().toISOString(),
    });

    (runBuildPipeline as any).mockResolvedValue(makeBuildResult());
    (checkGoalCoverage as any).mockReturnValue({
      coveredGoals: [],
      uncoveredGoals: ['goal_1'],
      coverageRatio: 0,
    });

    // Always fail evaluation
    (evaluateOutput as any).mockResolvedValue(makeEvaluation(false, [
      { goalId: 'goal_1', met: false, confidence: 0.8, evidence: 'still missing', suggestedFix: 'Add it' },
    ]));

    (buildErrorContext as any).mockReturnValue({
      iteration: 1,
      previousErrors: [],
      currentErrors: [{
        file: 'app.js',
        category: 'structural',
        detail: 'Goal goal_1 not met',
        suggestedStrategy: 'Fix',
        isRecurring: false,
      }],
      loopDetected: false,
    });

    (generateContextualRepairPrompt as any).mockReturnValue('Fix it');

    const params = makeParams();
    params.callClaude.mockResolvedValue({ text: 'still broken' });

    const result = await runAgenticBuildPipeline(params);

    expect(result.agenticIterations).toBe(2);
  });

  it('broadcasts progress events throughout the pipeline', async () => {
    (decomposeGoals as any).mockResolvedValue({
      originalInstruction: 'test',
      goals: makeGoals(1),
      decomposedAt: new Date().toISOString(),
    });
    (runBuildPipeline as any).mockResolvedValue(makeBuildResult());
    (checkGoalCoverage as any).mockReturnValue({
      coveredGoals: ['goal_1'],
      uncoveredGoals: [],
      coverageRatio: 1,
    });
    (evaluateOutput as any).mockResolvedValue(makeEvaluation(true));

    const params = makeParams();
    await runAgenticBuildPipeline(params);

    const broadcastCalls = params.broadcast.mock.calls.map((c: any[]) => c[1]?.subStep);
    expect(broadcastCalls).toContain('decomposing_goals');
    expect(broadcastCalls).toContain('goal_coverage_check');
    expect(broadcastCalls).toContain('self_evaluation');
  });

  it('includes goal coverage in the result', async () => {
    (decomposeGoals as any).mockResolvedValue({
      originalInstruction: 'test',
      goals: makeGoals(3),
      decomposedAt: new Date().toISOString(),
    });
    (runBuildPipeline as any).mockResolvedValue(makeBuildResult());
    (checkGoalCoverage as any).mockReturnValue({
      coveredGoals: ['goal_1', 'goal_2'],
      uncoveredGoals: ['goal_3'],
      coverageRatio: 0.67,
    });
    (evaluateOutput as any).mockResolvedValue(makeEvaluation(true));

    const result = await runAgenticBuildPipeline(makeParams());

    expect(result.goalCoverage.coverageRatio).toBe(0.67);
    expect(result.goalCoverage.uncoveredGoals).toEqual(['goal_3']);
  });

  it('handles empty goals gracefully', async () => {
    (decomposeGoals as any).mockResolvedValue({
      originalInstruction: 'test',
      goals: [],
      decomposedAt: new Date().toISOString(),
    });
    (runBuildPipeline as any).mockResolvedValue(makeBuildResult());
    (checkGoalCoverage as any).mockReturnValue({
      coveredGoals: [],
      uncoveredGoals: [],
      coverageRatio: 1,
    });
    (evaluateOutput as any).mockResolvedValue(makeEvaluation(true));

    const result = await runAgenticBuildPipeline(makeParams());

    expect(result.goalDecomposition.goals).toHaveLength(0);
    expect(result.agenticIterations).toBe(0);
    expect(result.evaluation.mustHavesMet).toBe(true);
  });

  it('handles callClaude errors during repair gracefully', async () => {
    const goals = makeGoals(1);
    (decomposeGoals as any).mockResolvedValue({
      originalInstruction: 'test',
      goals,
      decomposedAt: new Date().toISOString(),
    });
    (runBuildPipeline as any).mockResolvedValue(makeBuildResult());
    (checkGoalCoverage as any).mockReturnValue({
      coveredGoals: ['goal_1'],
      uncoveredGoals: [],
      coverageRatio: 1,
    });

    // First: fail, second: pass (after failed repair, re-eval still succeeds)
    (evaluateOutput as any)
      .mockResolvedValueOnce(makeEvaluation(false, [
        { goalId: 'goal_1', met: false, confidence: 0.8, evidence: 'missing', suggestedFix: 'Fix it' },
      ]))
      .mockResolvedValueOnce(makeEvaluation(true));

    (buildErrorContext as any).mockReturnValue({
      iteration: 1,
      previousErrors: [],
      currentErrors: [{
        file: 'app.js',
        category: 'structural',
        detail: 'Goal goal_1 not met: Fix it',
        suggestedStrategy: 'Fix structure',
        isRecurring: false,
      }],
      loopDetected: false,
    });

    (generateContextualRepairPrompt as any).mockReturnValue('Fix it');

    const params = makeParams();
    // callClaude throws on the repair call
    params.callClaude.mockRejectedValueOnce(new Error('API timeout'));
    // But succeeds for the re-evaluation (evaluateOutput is mocked, so this doesn't matter)

    const result = await runAgenticBuildPipeline(params);

    // Should complete without crashing
    expect(result.agenticIterations).toBe(1);
  });
});
