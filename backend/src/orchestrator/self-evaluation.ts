/**
 * Self-evaluation — LLM judges whether generated output meets goals.
 *
 * Runs after Builder/Validator passes. For each sub-goal, the evaluator
 * checks whether the generated code satisfies it and produces a verdict.
 *
 * When no explicit goals are provided, the evaluator generates heuristic
 * structural goals from the files themselves (e.g., valid HTML entry point,
 * no TODO placeholders, CSS exists for styled pages, etc.).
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
// Structural validation — heuristic checks that don't need an LLM
// ---------------------------------------------------------------------------

/** Patterns that indicate incomplete/placeholder code */
const PLACEHOLDER_PATTERNS = [
  /\/\/\s*TODO(?:\s|:)/i,
  /\/\/\s*FIXME(?:\s|:)/i,
  /\/\/\s*HACK(?:\s|:)/i,
  /\/\/\s*XXX(?:\s|:)/i,
  /\/\*\s*TODO/i,
  /\.\.\.\s*$/m,                    // trailing ellipsis (common placeholder)
  /throw new Error\(['"]not implemented/i,
  /console\.log\(['"]TODO/i,
];

/** Patterns that suggest empty/stub function bodies */
const EMPTY_BODY_PATTERN = /(?:function\s+\w+\s*\([^)]*\)|=>\s*)\s*\{\s*\}/;

interface StructuralIssue {
  file: string;
  issue: string;
  severity: 'must_have' | 'should_have' | 'nice_to_have';
}

/**
 * Run heuristic structural checks on generated files.
 * These don't require an LLM and catch common quality issues.
 */
export function runStructuralChecks(files: Record<string, string>): StructuralIssue[] {
  const issues: StructuralIssue[] = [];
  const paths = Object.keys(files);
  const hasHtml = paths.some(p => p.endsWith('.html'));
  const hasCss = paths.some(p => p.endsWith('.css'));
  const hasJs = paths.some(p => p.endsWith('.js') || p.endsWith('.ts') || p.endsWith('.tsx') || p.endsWith('.jsx'));

  // Check 1: Must have an entry point
  if (hasHtml) {
    const htmlFiles = paths.filter(p => p.endsWith('.html'));
    const hasIndex = htmlFiles.some(p => p.includes('index.html'));
    if (!hasIndex) {
      issues.push({
        file: htmlFiles[0],
        issue: 'No index.html entry point found',
        severity: 'should_have',
      });
    }
  }

  // Check 2: If HTML references styles, CSS should exist
  if (hasHtml && !hasCss) {
    const anyHtmlRefsCss = Object.entries(files)
      .filter(([p]) => p.endsWith('.html'))
      .some(([, content]) => content.includes('.css') || content.includes('stylesheet'));
    if (anyHtmlRefsCss) {
      issues.push({
        file: 'styles.css',
        issue: 'HTML references CSS stylesheet but no CSS file exists',
        severity: 'must_have',
      });
    }
  }

  // Check 3: If HTML references scripts, JS should exist
  if (hasHtml && !hasJs) {
    const anyHtmlRefsJs = Object.entries(files)
      .filter(([p]) => p.endsWith('.html'))
      .some(([, content]) => content.includes('.js') || content.includes('script'));
    if (anyHtmlRefsJs) {
      issues.push({
        file: 'app.js',
        issue: 'HTML references JavaScript but no JS file exists',
        severity: 'must_have',
      });
    }
  }

  // Check 4: TODO/placeholder detection
  for (const [path, content] of Object.entries(files)) {
    for (const pattern of PLACEHOLDER_PATTERNS) {
      if (pattern.test(content)) {
        const match = content.match(pattern);
        issues.push({
          file: path,
          issue: `Contains placeholder/TODO: "${(match?.[0] ?? '').slice(0, 60)}"`,
          severity: 'should_have',
        });
        break; // One placeholder issue per file is enough
      }
    }
  }

  // Check 5: Empty function bodies
  for (const [path, content] of Object.entries(files)) {
    if (path.endsWith('.js') || path.endsWith('.ts') || path.endsWith('.tsx') || path.endsWith('.jsx')) {
      if (EMPTY_BODY_PATTERN.test(content)) {
        issues.push({
          file: path,
          issue: 'Contains empty function body — likely a stub',
          severity: 'should_have',
        });
      }
    }
  }

  // Check 6: Suspiciously small files
  for (const [path, content] of Object.entries(files)) {
    if (content.trim().length < 20 && !path.endsWith('.css')) {
      issues.push({
        file: path,
        issue: `File is suspiciously small (${content.trim().length} chars) — may be a stub`,
        severity: 'should_have',
      });
    }
  }

  return issues;
}

/**
 * Convert structural issues into SubGoal + GoalVerdict pairs.
 * Each issue becomes a goal that is automatically marked as not-met.
 */
function structuralIssuesToVerdicts(issues: StructuralIssue[]): {
  goals: SubGoal[];
  verdicts: GoalVerdict[];
} {
  const goals: SubGoal[] = [];
  const verdicts: GoalVerdict[] = [];

  for (let i = 0; i < issues.length; i++) {
    const issue = issues[i];
    const goalId = `structural_${i + 1}`;

    goals.push({
      id: goalId,
      description: `Fix: ${issue.issue}`,
      category: 'ui',
      verificationHint: `Check ${issue.file} for the described issue`,
      priority: issue.severity,
    });

    verdicts.push({
      goalId,
      met: false,
      confidence: 1.0,
      evidence: `${issue.file}: ${issue.issue}`,
      suggestedFix: issue.issue,
    });
  }

  return { goals, verdicts };
}

/**
 * Generate heuristic goals from the files themselves when no explicit
 * goals are provided. This ensures that even without goal decomposition,
 * the evaluation produces meaningful quality signals.
 */
function generateHeuristicGoals(files: Record<string, string>): SubGoal[] {
  const goals: SubGoal[] = [];
  const paths = Object.keys(files);

  // Basic structural goals
  goals.push({
    id: 'heuristic_completeness',
    description: 'Generated code is complete and functional',
    category: 'ui',
    verificationHint: 'Check that all files contain meaningful content with no stubs or placeholders',
    priority: 'must_have',
  });

  if (paths.some(p => p.endsWith('.html'))) {
    goals.push({
      id: 'heuristic_valid_html',
      description: 'HTML files have valid structure with proper head and body',
      category: 'ui',
      verificationHint: 'Look for <!DOCTYPE html>, <html>, <head>, <body> tags',
      priority: 'must_have',
    });
  }

  if (paths.some(p => p.endsWith('.js') || p.endsWith('.ts'))) {
    goals.push({
      id: 'heuristic_no_errors',
      description: 'JavaScript/TypeScript has no obvious syntax errors or empty stubs',
      category: 'interaction',
      verificationHint: 'Check for balanced braces, no undefined references, no empty function bodies',
      priority: 'must_have',
    });
  }

  if (paths.some(p => p.endsWith('.css'))) {
    goals.push({
      id: 'heuristic_styling',
      description: 'CSS provides meaningful styling beyond defaults',
      category: 'styling',
      verificationHint: 'Check that CSS contains actual style rules, not just resets or empty selectors',
      priority: 'should_have',
    });
  }

  return goals;
}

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

  // No files = nothing was generated. This is a failure, not success.
  if (!files || Object.keys(files).length === 0) {
    console.log('self_evaluation_no_files', { goalCount: goals.length });
    return {
      overallScore: 0,
      verdicts: goals.map(g => ({
        goalId: g.id,
        met: false,
        confidence: 1.0,
        evidence: 'No files were generated',
        suggestedFix: 'Generate the required files',
      })),
      mustHavesMet: goals.length === 0, // Only "met" if there were no goals either
      evaluatedAt,
    };
  }

  // Run structural checks regardless of whether we have goals
  const structuralIssues = runStructuralChecks(files);

  // If no explicit goals, generate heuristic goals from the files
  const effectiveGoals = goals.length > 0 ? goals : generateHeuristicGoals(files);

  if (goals.length === 0) {
    console.log('self_evaluation_using_heuristic_goals', {
      heuristicCount: effectiveGoals.length,
      structuralIssues: structuralIssues.length,
    });
  }

  let verdicts: GoalVerdict[];

  try {
    const prompt = SELF_EVALUATION_PROMPT(files, effectiveGoals);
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
      goalCount: effectiveGoals.length,
      verdictCount: verdicts.length,
      metCount: verdicts.filter(v => v.met).length,
      structuralIssues: structuralIssues.length,
    });
  } catch (err) {
    // LLM/parse failure: use structural checks instead of blindly assuming success
    console.log('self_evaluation_llm_fallback', {
      error: err instanceof Error ? err.message : 'unknown',
      reason: 'using_structural_checks',
      structuralIssues: structuralIssues.length,
    });

    if (structuralIssues.length > 0) {
      // We have structural issues — use those as the evaluation
      const structural = structuralIssuesToVerdicts(structuralIssues);
      verdicts = structural.verdicts;
      // Also add the effective goals as met-with-low-confidence (couldn't verify with LLM)
      for (const goal of effectiveGoals) {
        verdicts.push({
          goalId: goal.id,
          met: true,
          confidence: 0.3,
          evidence: 'LLM evaluation failed — structural checks only, could not verify',
        });
      }
    } else {
      // No structural issues and no LLM — cautiously assume met with low confidence
      verdicts = effectiveGoals.map(g => ({
        goalId: g.id,
        met: true,
        confidence: 0.4,
        evidence: 'LLM evaluation failed, no structural issues found — tentatively assumed met',
      }));
    }
  }

  // Merge structural verdicts into LLM verdicts (structural issues override LLM optimism)
  if (structuralIssues.length > 0) {
    const structural = structuralIssuesToVerdicts(structuralIssues);
    // Only add structural verdicts that aren't already covered by LLM verdicts
    const existingIds = new Set(verdicts.map(v => v.goalId));
    for (let i = 0; i < structural.verdicts.length; i++) {
      if (!existingIds.has(structural.verdicts[i].goalId)) {
        verdicts.push(structural.verdicts[i]);
        effectiveGoals.push(structural.goals[i]);
      }
    }
  }

  const overallScore = computeOverallScore(verdicts, effectiveGoals);

  // Check if all must_have goals are met
  const mustHaveGoalIds = new Set(
    effectiveGoals.filter(g => g.priority === 'must_have').map(g => g.id)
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
