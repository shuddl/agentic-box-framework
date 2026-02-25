export interface EvalResult {
  evaluator: string;
  pass: boolean;
  issues: string[];
  score?: number;
}

export function checkRequirementCompleteness(
  userStories: Array<{ title: string; acceptanceCriteria: string[] }>
): EvalResult {
  const incomplete = userStories.filter(s => !s.acceptanceCriteria?.length);
  return {
    evaluator: 'requirement_completeness',
    pass: incomplete.length === 0,
    issues: incomplete.map(s => `User story "${s.title}" has no acceptance criteria`),
  };
}

export function checkTestability(
  apiEndpoints: Array<{ method: string; path: string; testCase?: string }>,
  metrics: Array<{ name: string; baseline: string | null; target: string | null }>
): EvalResult {
  const issues: string[] = [];
  apiEndpoints.forEach(ep => {
    if (!ep.testCase) issues.push(`API ${ep.method} ${ep.path} has no implied test case`);
  });
  metrics.forEach(m => {
    if (!m.baseline || !m.target) issues.push(`Metric "${m.name}" not measurable (missing baseline/target)`);
  });
  return { evaluator: 'testability', pass: issues.length === 0, issues };
}

const VAGUE_TERMS = ['fast', 'good ux', 'scalable', 'robust', 'seamless', 'intuitive', 'best-in-class', 'world-class', 'enterprise-grade'];

export function checkAmbiguityScore(text: string): EvalResult {
  const lower = text.toLowerCase();
  const found = VAGUE_TERMS.filter(v => lower.includes(v));
  return {
    evaluator: 'ambiguity_score',
    pass: found.length === 0,
    issues: found.map(v => `Vague term "${v}" — replace with specific metric`),
    score: Math.max(0, 100 - found.length * 15),
  };
}

export function checkNonGoalsCoverage(
  goals: Array<{ id: string; title: string }>,
  nonGoals: Array<{ relatedGoal: string; description: string }>
): EvalResult {
  const uncovered = goals.filter(g => !nonGoals.some(ng => ng.relatedGoal === g.id));
  return {
    evaluator: 'non_goals_coverage',
    pass: uncovered.length === 0,
    issues: uncovered.map(g => `Goal "${g.title}" has no corresponding non-goal`),
  };
}
