import assert from 'node:assert/strict';
import test from 'node:test';

function checkRequirementCompleteness(userStories) {
  const incomplete = userStories.filter(s => !s.acceptanceCriteria || s.acceptanceCriteria.length === 0);
  return {
    evaluator: 'requirement_completeness',
    pass: incomplete.length === 0,
    issues: incomplete.map(s => `User story "${s.title}" has no acceptance criteria`),
  };
}

function checkTestability(apiEndpoints, metrics) {
  const issues = [];
  apiEndpoints.forEach(ep => {
    if (!ep.testCase) issues.push(`API ${ep.method} ${ep.path} has no implied test case`);
  });
  metrics.forEach(m => {
    if (!m.baseline || !m.target) issues.push(`Metric "${m.name}" is not measurable (missing baseline or target)`);
  });
  return { evaluator: 'testability', pass: issues.length === 0, issues };
}

function checkAmbiguityScore(text) {
  const vague = ['fast', 'good ux', 'scalable', 'robust', 'seamless', 'intuitive', 'best-in-class', 'world-class'];
  const found = vague.filter(v => text.toLowerCase().includes(v));
  return {
    evaluator: 'ambiguity_score',
    pass: found.length === 0,
    issues: found.map(v => `Vague term "${v}" — replace with specific metric`),
    score: Math.max(0, 100 - found.length * 15),
  };
}

function checkNonGoalsCoverage(goals, nonGoals) {
  const uncovered = goals.filter(g => !nonGoals.some(ng => ng.relatedGoal === g.id));
  return {
    evaluator: 'non_goals_coverage',
    pass: uncovered.length === 0,
    issues: uncovered.map(g => `Goal "${g.title}" has no corresponding non-goal to bound scope`),
  };
}

test('requirement_completeness passes when all stories have criteria', () => {
  const r = checkRequirementCompleteness([
    { title: 'Sign up', acceptanceCriteria: ['User receives confirmation email'] },
  ]);
  assert.equal(r.pass, true);
});

test('requirement_completeness fails on missing criteria', () => {
  const r = checkRequirementCompleteness([
    { title: 'Sign up', acceptanceCriteria: [] },
  ]);
  assert.equal(r.pass, false);
});

test('ambiguity_score flags vague terms', () => {
  const r = checkAmbiguityScore('We need a fast, scalable solution with good UX');
  assert.equal(r.pass, false);
  assert.equal(r.issues.length, 3);
});

test('ambiguity_score passes clean text', () => {
  const r = checkAmbiguityScore('API responds in under 200ms at p95 for 1000 concurrent users');
  assert.equal(r.pass, true);
});

test('testability flags unmeasurable metric', () => {
  const r = checkTestability(
    [{ method: 'POST', path: '/api/users', testCase: 'returns 201' }],
    [{ name: 'User satisfaction', baseline: null, target: null }]
  );
  assert.equal(r.pass, false);
});

test('non_goals_coverage flags uncovered goal', () => {
  const r = checkNonGoalsCoverage(
    [{ id: 'g1', title: 'Auth' }, { id: 'g2', title: 'Payments' }],
    [{ relatedGoal: 'g1', description: 'No SSO' }]
  );
  assert.equal(r.pass, false);
  assert.ok(r.issues[0].includes('Payments'));
});
