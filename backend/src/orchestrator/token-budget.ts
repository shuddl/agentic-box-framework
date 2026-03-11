/**
 * Per-phase token budgets and estimation utilities.
 *
 * Assumptions:
 *   - Global budget raised to 600K to support real products (10+ files)
 *   - Each phase gets its own slice so one phase can't starve the others
 *   - Builder pass is the largest consumer: ~20K tokens per file (input + output)
 *   - Budget is advisory for estimation, enforced via canAffordStep() checks
 */

export const GLOBAL_TOKEN_BUDGET = 600_000;

export const PHASE_BUDGETS: Record<string, number> = {
  plan: 15_000,
  build_backend: 30_000,
  build_frontend: 400_000, // Largest: architect + builder + repair + gemini
  repair: 80_000,
  review: 30_000,
  other: 45_000, // search, analyze, generate, etc.
};

/** Tokens per file estimate for builder pass (input context + output) */
const TOKENS_PER_FILE = 20_000;
/** Tokens for architect pass */
const ARCHITECT_TOKENS = 4_000;
/** Tokens per file for repair pass */
const REPAIR_TOKENS_PER_FILE = 20_000;

export function estimateStepTokens(
  action: string,
  context?: { fileCount?: number; contentLength?: number }
): number {
  const fileCount = context?.fileCount ?? 6;

  switch (action) {
    case 'build_frontend':
      return (
        ARCHITECT_TOKENS +
        fileCount * TOKENS_PER_FILE +
        Math.ceil(fileCount * 0.3) * REPAIR_TOKENS_PER_FILE +
        8_000
      );
    case 'build_backend':
      return 25_000;
    case 'build_presentation':
      return 30_000;
    case 'search':
    case 'deep_research':
      return 8_000;
    case 'analyze':
    case 'generate':
      return 6_000;
    default:
      return 10_000;
  }
}

export function canAffordStep(params: {
  action: string;
  phaseTokensUsed: number;
  phaseBudget: number;
  estimatedStepTokens: number;
}): { affordable: boolean; reason?: string; suggestedSplit?: number } {
  const projected = params.phaseTokensUsed + params.estimatedStepTokens;
  if (projected > params.phaseBudget) {
    const overBy = projected - params.phaseBudget;
    const remaining = params.phaseBudget - params.phaseTokensUsed;
    const suggestedSplit = remaining > 0
      ? Math.ceil(params.estimatedStepTokens / remaining)
      : 2;
    return {
      affordable: false,
      reason: `Projected ${projected} tokens would exceed phase budget ${params.phaseBudget} by ${overBy}`,
      suggestedSplit: Math.max(2, suggestedSplit),
    };
  }
  return { affordable: true };
}

export function allocateBudget(globalBudget: number): Record<string, number> {
  const ratio = globalBudget / GLOBAL_TOKEN_BUDGET;
  const allocated: Record<string, number> = {};
  for (const [phase, budget] of Object.entries(PHASE_BUDGETS)) {
    allocated[phase] = Math.round(budget * ratio);
  }
  return allocated;
}

export function phaseForAction(action: string): string {
  if (action === 'build_frontend') return 'build_frontend';
  if (action === 'build_backend') return 'build_backend';
  if (action === 'validate_parity') return 'review';
  if (
    ['search', 'deep_research', 'web_scrape', 'analyze', 'generate'].includes(
      action
    )
  )
    return 'other';
  return 'other';
}
