/**
 * planning-prompts.ts — Goal-aware prompt generation for the architect and builder passes.
 *
 * Enriches the base architect/builder prompts with decomposed sub-goals so that:
 *   - The architect produces a manifest that covers every goal
 *   - Each builder file knows which goals it must address
 *   - Coverage gaps are detected and can trigger a re-prompt
 *   - Progressive phases (skeleton vs features) filter goals appropriately
 *
 * Assumptions:
 *   - Goal-to-file matching uses keyword heuristics on the file's `purpose` field.
 *     This is intentionally simple; false negatives are caught by the coverage check.
 *   - The category-to-purpose keyword map is the single source of truth for matching.
 *     Adding a new category requires adding keywords here.
 *   - Coverage ratio of 1.0 is ideal but not mandatory — infrastructure files
 *     (e.g., config, utils) are expected to have no goal mapping.
 */

import type { SubGoal } from './goal-decomposition';
import type { ManifestFile } from './topo-sort';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GoalCoverageReport {
  coveredGoals: string[];     // Goal IDs that map to at least one file
  uncoveredGoals: string[];   // Goal IDs with no file mapping
  coverageRatio: number;      // 0-1
}

// ---------------------------------------------------------------------------
// Category-to-purpose keyword mapping (single source of truth)
// ---------------------------------------------------------------------------

const CATEGORY_KEYWORDS: Record<SubGoal['category'], string[]> = {
  ui: ['page', 'component', 'form', 'list', 'modal', 'view', 'layout'],
  data: ['data', 'store', 'api', 'fetch', 'crud', 'model', 'state'],
  interaction: ['handler', 'event', 'interaction', 'form', 'submit', 'click'],
  integration: ['api', 'auth', 'payment', 'external', 'service', 'endpoint'],
  styling: ['style', 'css', 'theme', 'design', 'layout', 'responsive'],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Check whether a file's purpose plausibly addresses a goal's category
 * by checking if the purpose (lowercased) contains any of the category's keywords.
 */
function purposeMatchesCategory(purpose: string, category: SubGoal['category']): boolean {
  const keywords = CATEGORY_KEYWORDS[category];
  if (!keywords) return false;
  const lowerPurpose = purpose.toLowerCase();
  return keywords.some(kw => lowerPurpose.includes(kw));
}

/**
 * Group goals by category, returning an ordered list of [category, goals[]] pairs.
 * Categories with no goals are omitted. Order is deterministic: ui, data, interaction, integration, styling.
 */
function groupByCategory(goals: SubGoal[]): Array<[string, SubGoal[]]> {
  const categoryOrder: SubGoal['category'][] = ['ui', 'data', 'interaction', 'integration', 'styling'];
  const groups = new Map<string, SubGoal[]>();

  for (const goal of goals) {
    if (!groups.has(goal.category)) groups.set(goal.category, []);
    groups.get(goal.category)!.push(goal);
  }

  const result: Array<[string, SubGoal[]]> = [];
  for (const cat of categoryOrder) {
    const g = groups.get(cat);
    if (g && g.length > 0) result.push([cat, g]);
  }
  return result;
}

// ---------------------------------------------------------------------------
// 1. generateGoalAwareArchitectPrompt
// ---------------------------------------------------------------------------

/**
 * Appends a GOALS section to the base architect prompt, grouping goals by
 * category and instructing the architect to ensure every goal is traceable
 * to at least one file in the manifest.
 */
export function generateGoalAwareArchitectPrompt(goals: SubGoal[], basePrompt: string): string {
  if (goals.length === 0) return basePrompt;

  const grouped = groupByCategory(goals);

  const goalsSection = grouped
    .map(([category, categoryGoals]) => {
      const lines = categoryGoals.map(
        g => `  - [${g.id}] ${g.description} (verify: ${g.verificationHint})`
      );
      return `### ${category.toUpperCase()}\n${lines.join('\n')}`;
    })
    .join('\n\n');

  return `${basePrompt}

GOALS:
Your manifest MUST include at least one file that addresses each goal below. Every goal should be traceable to a file's purpose.

${goalsSection}`;
}

// ---------------------------------------------------------------------------
// 2. generateGoalAwareBuilderPrompt
// ---------------------------------------------------------------------------

/**
 * Identifies which goals are relevant to a specific file (by matching goal
 * category to the file's purpose using keyword heuristics) and appends them
 * to the base builder prompt.
 *
 * If no goals match the file, the base prompt is returned unchanged —
 * the file is treated as a utility/infrastructure file with no direct goal mapping.
 */
export function generateGoalAwareBuilderPrompt(
  file: ManifestFile,
  goals: SubGoal[],
  basePrompt: string
): string {
  const relevantGoals = goals.filter(g => purposeMatchesCategory(file.purpose, g.category));

  if (relevantGoals.length === 0) return basePrompt;

  const goalLines = relevantGoals.map(
    g => `- [${g.id}] ${g.description}\n  Verify: ${g.verificationHint}`
  );

  return `${basePrompt}

GOALS THIS FILE MUST ADDRESS:
${goalLines.join('\n')}`;
}

// ---------------------------------------------------------------------------
// 3. checkGoalCoverage
// ---------------------------------------------------------------------------

/**
 * For each goal, checks if any manifest file's purpose plausibly addresses it
 * using category-to-purpose keyword heuristics. Returns a coverage report.
 */
export function checkGoalCoverage(manifest: ManifestFile[], goals: SubGoal[]): GoalCoverageReport {
  if (goals.length === 0) {
    console.log('planning_prompts_goal_coverage', { coverageRatio: 1, uncoveredCount: 0 });
    return { coveredGoals: [], uncoveredGoals: [], coverageRatio: 1 };
  }

  const coveredGoals: string[] = [];
  const uncoveredGoals: string[] = [];

  for (const goal of goals) {
    const isCovered = manifest.some(file => purposeMatchesCategory(file.purpose, goal.category));
    if (isCovered) {
      coveredGoals.push(goal.id);
    } else {
      uncoveredGoals.push(goal.id);
    }
  }

  const coverageRatio = coveredGoals.length / goals.length;

  console.log('planning_prompts_goal_coverage', {
    coverageRatio,
    uncoveredCount: uncoveredGoals.length,
  });

  return { coveredGoals, uncoveredGoals, coverageRatio };
}

// ---------------------------------------------------------------------------
// 4. generateCoverageGapPrompt
// ---------------------------------------------------------------------------

/**
 * Produces a prompt supplement for the architect when the coverage check finds gaps.
 * Lists each uncovered goal with its description and category so the architect
 * can add files to the manifest to cover them.
 */
export function generateCoverageGapPrompt(uncoveredGoals: SubGoal[]): string {
  if (uncoveredGoals.length === 0) return '';

  const goalLines = uncoveredGoals.map(
    g => `- [${g.id}] (${g.category}) ${g.description}`
  );

  return `The following goals have NO file addressing them. Add files to your manifest for each:

${goalLines.join('\n')}`;
}

// ---------------------------------------------------------------------------
// 5. enrichPromptForPhase
// ---------------------------------------------------------------------------

/**
 * Filters goals based on the build phase and appends them to the prompt.
 *
 * - skeleton phase: includes only must_have goals in ui and data categories
 *   (the structural foundation of the app)
 * - features phase: includes should_have and nice_to_have goals, plus any
 *   must_have goals in interaction, integration, and styling categories
 *   (behavioral and polish layers)
 */
export function enrichPromptForPhase(
  basePrompt: string,
  phase: 'skeleton' | 'features',
  goals: SubGoal[]
): string {
  let filtered: SubGoal[];

  if (phase === 'skeleton') {
    filtered = goals.filter(
      g => g.priority === 'must_have' && (g.category === 'ui' || g.category === 'data')
    );
  } else {
    // features phase: should_have/nice_to_have of any category,
    // plus must_have interaction/integration/styling
    filtered = goals.filter(g => {
      if (g.priority === 'should_have' || g.priority === 'nice_to_have') return true;
      if (g.priority === 'must_have' && (g.category === 'interaction' || g.category === 'integration' || g.category === 'styling')) return true;
      return false;
    });
  }

  if (filtered.length === 0) return basePrompt;

  const grouped = groupByCategory(filtered);
  const goalsSection = grouped
    .map(([category, categoryGoals]) => {
      const lines = categoryGoals.map(
        g => `  - [${g.id}] ${g.description} (verify: ${g.verificationHint})`
      );
      return `### ${category.toUpperCase()}\n${lines.join('\n')}`;
    })
    .join('\n\n');

  return `${basePrompt}

PHASE: ${phase.toUpperCase()}
GOALS FOR THIS PHASE:
${goalsSection}`;
}
