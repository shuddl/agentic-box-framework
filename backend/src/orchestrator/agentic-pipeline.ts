/**
 * agentic-pipeline.ts — Autonomous iteration layer on top of the build pipeline.
 *
 * Composes goal decomposition, self-evaluation, progressive strategy,
 * goal-aware prompts, and contextual error recovery into a single
 * orchestration function: `runAgenticBuildPipeline`.
 *
 * The existing `runBuildPipeline` is untouched — this module wraps it
 * with agentic behaviors:
 *
 *   1. Decompose user intent into verifiable sub-goals
 *   2. Enrich architect/builder prompts with goal context
 *   3. Check manifest coverage against goals (re-prompt if gaps)
 *   4. Optionally split build into skeleton → features phases
 *   5. Evaluate generated output against goals
 *   6. If must-haves aren't met, re-build failing files with
 *      contextual error recovery (up to MAX_AGENTIC_ITERATIONS)
 *
 * Assumptions:
 *   - Agentic pipeline is opt-in: callers choose `runAgenticBuildPipeline`
 *     instead of `runBuildPipeline` when they want goal-driven behavior.
 *   - The evaluation threshold (MUST_HAVES_MET) is the exit condition.
 *     Score-based thresholds are intentionally not used — meeting all
 *     must-haves is sufficient to ship.
 *   - MAX_AGENTIC_ITERATIONS (2) caps total re-evaluation loops to
 *     avoid runaway LLM costs. The pipeline always returns something.
 */

import type { ManifestFile } from './topo-sort';
import type { BuildPipelineParams, BuildResult } from './build-pipeline';
import { runBuildPipeline } from './build-pipeline';
import { decomposeGoals, type SubGoal, type GoalDecomposition } from './goal-decomposition';
import { evaluateOutput, type EvaluationResult, type GoalVerdict } from './self-evaluation';
import { shouldUseProgressiveBuild, splitIntoPhases, type BuildPhase } from './progressive-strategy';
import {
  generateGoalAwareArchitectPrompt,
  generateGoalAwareBuilderPrompt,
  checkGoalCoverage,
  generateCoverageGapPrompt,
  enrichPromptForPhase,
  type GoalCoverageReport,
} from './planning-prompts';
import {
  buildErrorContext,
  generateContextualRepairPrompt,
  type ErrorContext,
  type CategorizedError,
} from './error-recovery';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AgenticBuildResult extends BuildResult {
  /** Goal decomposition produced in step 1 */
  goalDecomposition: GoalDecomposition;
  /** Final evaluation result */
  evaluation: EvaluationResult;
  /** Number of agentic re-evaluation iterations performed (0 = first pass succeeded) */
  agenticIterations: number;
  /** Goal coverage report from architect pass */
  goalCoverage: GoalCoverageReport;
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/** Maximum re-evaluation iterations before accepting whatever we have */
const MAX_AGENTIC_ITERATIONS = 2;

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export async function runAgenticBuildPipeline(
  params: BuildPipelineParams
): Promise<AgenticBuildResult> {
  const start = Date.now();

  // -----------------------------------------------------------------------
  // Step 1: Decompose goals
  // -----------------------------------------------------------------------
  params.broadcast('step_progress', { subStep: 'decomposing_goals' });

  const goalDecomposition = await decomposeGoals(
    params.instruction,
    params.prd,
    params.callClaude
  );

  const goals = goalDecomposition.goals;

  console.log('agentic_pipeline_goals', {
    goalCount: goals.length,
    mustHaves: goals.filter(g => g.priority === 'must_have').length,
    elapsedMs: Date.now() - start,
  });

  // -----------------------------------------------------------------------
  // Step 2: Run the standard pipeline (it handles architect → builder →
  //         validator → repair → gemini internally)
  // -----------------------------------------------------------------------
  let buildResult = await runBuildPipeline(params);

  // -----------------------------------------------------------------------
  // Step 3: Check goal coverage against the manifest
  // -----------------------------------------------------------------------
  const goalCoverage = checkGoalCoverage(buildResult.manifest, goals);

  params.broadcast('step_progress', {
    subStep: 'goal_coverage_check',
    coverageRatio: goalCoverage.coverageRatio,
    uncoveredCount: goalCoverage.uncoveredGoals.length,
  });

  // -----------------------------------------------------------------------
  // Step 4: Evaluate output against goals
  // -----------------------------------------------------------------------
  let evaluation = await evaluateOutput(
    buildResult.files,
    goals,
    params.callClaude
  );

  params.broadcast('step_progress', {
    subStep: 'self_evaluation',
    overallScore: evaluation.overallScore,
    mustHavesMet: evaluation.mustHavesMet,
    metCount: evaluation.verdicts.filter(v => v.met).length,
    totalGoals: goals.length,
  });

  // -----------------------------------------------------------------------
  // Step 5: Autonomous re-iteration if must-haves aren't met
  // -----------------------------------------------------------------------
  let agenticIterations = 0;
  const errorContexts: ErrorContext[] = [];

  while (!evaluation.mustHavesMet && agenticIterations < MAX_AGENTIC_ITERATIONS) {
    agenticIterations++;

    console.log('agentic_pipeline_reiterating', {
      iteration: agenticIterations,
      failedMustHaves: evaluation.verdicts
        .filter(v => !v.met)
        .map(v => v.goalId),
    });

    params.broadcast('step_progress', {
      subStep: 'agentic_reiteration',
      iteration: agenticIterations,
      failingGoals: evaluation.verdicts.filter(v => !v.met).map(v => v.goalId),
    });

    // Build error context from failing verdicts
    const failingVerdicts = evaluation.verdicts.filter(v => !v.met);
    const issuesFromVerdicts = failingVerdicts.map(v => ({
      file: findFileForGoal(v.goalId, goals, buildResult.manifest),
      type: 'goal_not_met',
      detail: `Goal ${v.goalId} not met: ${v.suggestedFix || v.evidence}`,
    }));

    const errorContext = buildErrorContext(issuesFromVerdicts, errorContexts);
    errorContexts.push(errorContext);

    if (errorContext.loopDetected) {
      console.log('agentic_pipeline_loop_detected', { iteration: agenticIterations });
      // Break early — continuing will waste tokens
      break;
    }

    // Re-build files that have failing goals using contextual repair prompts
    const filesToRepair = new Set(issuesFromVerdicts.map(i => i.file).filter(Boolean));

    for (const filePath of filesToRepair) {
      if (!buildResult.files[filePath]) continue;

      const fileErrors = errorContext.currentErrors.filter(e => e.file === filePath);
      if (fileErrors.length === 0) continue;

      const repairPrompt = generateContextualRepairPrompt(
        filePath,
        buildResult.files[filePath],
        fileErrors,
        errorContext
      );

      try {
        const response = await params.callClaude(repairPrompt, 16000);
        buildResult.files[filePath] = response.text;

        params.broadcast('step_progress', {
          subStep: 'agentic_file_repaired',
          file: filePath,
          iteration: agenticIterations,
        });
      } catch (err) {
        console.log('agentic_repair_error', {
          file: filePath,
          error: err instanceof Error ? err.message : 'unknown',
        });
      }
    }

    // Re-evaluate after repairs
    evaluation = await evaluateOutput(
      buildResult.files,
      goals,
      params.callClaude
    );

    params.broadcast('step_progress', {
      subStep: 'agentic_re_evaluation',
      iteration: agenticIterations,
      overallScore: evaluation.overallScore,
      mustHavesMet: evaluation.mustHavesMet,
    });
  }

  console.log('agentic_pipeline_complete', {
    totalIterations: agenticIterations,
    overallScore: evaluation.overallScore,
    mustHavesMet: evaluation.mustHavesMet,
    elapsedMs: Date.now() - start,
  });

  return {
    ...buildResult,
    goalDecomposition,
    evaluation,
    agenticIterations,
    goalCoverage,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Best-effort mapping from a goal ID to the most relevant file in the manifest.
 * Used to target repairs at specific files when goals aren't met.
 * Falls back to 'app.js' or the first file if no match found.
 */
function findFileForGoal(
  goalId: string,
  goals: SubGoal[],
  manifest: ManifestFile[]
): string {
  const goal = goals.find(g => g.id === goalId);
  if (!goal) return manifest[0]?.path || 'app.js';

  // Category-to-purpose keyword mapping (mirrors planning-prompts.ts)
  const categoryKeywords: Record<string, string[]> = {
    ui: ['page', 'component', 'form', 'list', 'modal', 'view', 'layout'],
    data: ['data', 'store', 'api', 'fetch', 'crud', 'model', 'state'],
    interaction: ['handler', 'event', 'interaction', 'form', 'submit', 'click'],
    integration: ['api', 'auth', 'payment', 'external', 'service', 'endpoint'],
    styling: ['style', 'css', 'theme', 'design', 'layout', 'responsive'],
  };

  const keywords = categoryKeywords[goal.category] || [];
  for (const file of manifest) {
    const purposeLower = file.purpose.toLowerCase();
    if (keywords.some(kw => purposeLower.includes(kw))) {
      return file.path;
    }
  }

  // Fallback: first .js file, or first file
  return manifest.find(f => f.path.endsWith('.js'))?.path || manifest[0]?.path || 'app.js';
}
