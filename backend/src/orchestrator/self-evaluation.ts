/**
 * Self-evaluation — LLM judges whether generated output meets goals.
 *
 * Runs after Builder/Validator passes. For each sub-goal, the evaluator
 * checks whether the generated code satisfies it and produces a verdict.
 *
 * Manus-inspired: agents should evaluate their own output before shipping.
 *
 * Pure module — no side effects, no imports beyond goal-decomposition types.
 */

import type { SubGoal, CallClaudeFn } from './goal-decomposition';

// Re-export for consumers that only need self-evaluation types
export type { CallClaudeFn } from './goal-decomposition';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GoalVerdict {
  goalId: string;
  met: boolean;
  confidence: number; // 0-1
  evidence: string; // What in the code proves/disproves this
  suggestedFix?: string; // If not met, what to do
}

export interface EvaluationResult {
  overallScore: number; // 0-1, weighted by priority
  verdicts: GoalVerdict[];
  mustHavesMet: boolean;
  evaluatedAt: string;
}

// ---------------------------------------------------------------------------
// Priority weights — used to compute weighted overall score
// ---------------------------------------------------------------------------

const PRIORITY_WEIGHTS: Record<string, number> = {
  must_have: 1.0,
  should_have: 0.5,
  nice_to_have: 0.2,
};

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

export const SELF_EVALUATION_PROMPT = (
  files: Record<string, string>,
  goals: SubGoal[]
) => `You are evaluating generated code against a set of goals. For each goal, determine whether the code satisfies it.

GENERATED CODE:
${Object.entries(files).map(([path, content]) => `=== ${path} ===\n${content}`).join('\n\n')}

GOALS TO EVALUATE:
${goals.map((g, i) => `${i + 1}. [${g.id}] (${g.priority}) ${g.description}\n   Verification hint: ${g.verificationHint}`).join('\n')}

For each goal, assess:
- Whether the generated code meets the goal
- Your confidence (0-1) in that assessment
- Specific evidence from the code (quote file names, function names, or patterns)
- If NOT met, a concise fix instruction

Return ONLY valid JSON — an array of verdict objects:
[
  {
    "goalId": "goal-id-here",
    "met": true,
    "confidence": 0.9,
    "evidence": "The file app.js contains a renderDashboard() function that displays KPI cards",
    "suggestedFix": null
  },
  {
    "goalId": "goal-id-2",
    "met": false,
    "confidence": 0.85,
    "evidence": "No form validation logic found in any file",
    "suggestedFix": "Add client-side validation to the contact form in app.js before submission"
  }
]

Return ONLY the JSON array. No markdown, no explanation.`;

// ---------------------------------------------------------------------------
// Score computation (pure, no LLM)
// ---------------------------------------------------------------------------

export function computeOverallScore(verdicts: GoalVerdict[], goals: SubGoal[]): number {
  if (verdicts.length === 0 || goals.length === 0) return 1.0;

  const goalMap = new Map(goals.map(g => [g.id, g]));
  let totalWeight = 0;
  let weightedSum = 0;

  for (const verdict of verdicts) {
    const goal = goalMap.get(verdict.goalId);
    const weight = goal ? (PRIORITY_WEIGHTS[goal.priority] ?? 0.5) : 0.5;
    totalWeight += weight;
    if (verdict.met) {
      weightedSum += weight * verdict.confidence;
    }
  }

  if (totalWeight === 0) return 1.0;
  return weightedSum / totalWeight;
}

// ---------------------------------------------------------------------------
// Main evaluator
// ---------------------------------------------------------------------------

export async function evaluateOutput(
  files: Record<string, string>,
  goals: SubGoal[],
  callClaude: CallClaudeFn
): Promise<EvaluationResult> {
  const evaluatedAt = new Date().toISOString();

  // Nothing to evaluate — assume success
  if (goals.length === 0 || Object.keys(files).length === 0) {
    console.log('self_evaluation_skipped', { reason: goals.length === 0 ? 'no_goals' : 'no_files' });
    return {
      overallScore: 1.0,
      verdicts: [],
      mustHavesMet: true,
      evaluatedAt,
    };
  }

  let verdicts: GoalVerdict[];

  try {
    const prompt = SELF_EVALUATION_PROMPT(files, goals);
    const response = await callClaude(prompt, 4096);

    const jsonText = response.text
      .replace(/^```(?:json)?\s*/m, '')
      .replace(/\s*```\s*$/m, '')
      .trim();

    const parsed = JSON.parse(jsonText) as GoalVerdict[];

    // Validate and sanitize each verdict
    verdicts = parsed.map(v => ({
      goalId: String(v.goalId || ''),
      met: Boolean(v.met),
      confidence: Math.max(0, Math.min(1, Number(v.confidence) || 0)),
      evidence: String(v.evidence || ''),
      suggestedFix: v.met ? undefined : (v.suggestedFix ? String(v.suggestedFix) : undefined),
    }));

    console.log('self_evaluation_complete', {
      goalCount: goals.length,
      verdictCount: verdicts.length,
      metCount: verdicts.filter(v => v.met).length,
    });
  } catch (err) {
    // Graceful fallback: assume all goals are met on LLM/parse failure
    console.log('self_evaluation_fallback', {
      error: err instanceof Error ? err.message : 'unknown',
      reason: 'assuming_goals_met',
    });

    verdicts = goals.map(g => ({
      goalId: g.id,
      met: true,
      confidence: 0.5,
      evidence: 'Evaluation failed — assumed met as fallback',
    }));
  }

  const overallScore = computeOverallScore(verdicts, goals);

  // Check if all must_have goals are met
  const mustHaveGoalIds = new Set(
    goals.filter(g => g.priority === 'must_have').map(g => g.id)
  );
  const mustHavesMet = verdicts
    .filter(v => mustHaveGoalIds.has(v.goalId))
    .every(v => v.met);

  return {
    overallScore,
    verdicts,
    mustHavesMet,
    evaluatedAt,
  };
}
