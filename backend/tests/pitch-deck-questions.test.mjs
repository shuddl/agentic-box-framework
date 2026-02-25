import assert from 'node:assert/strict';
import test from 'node:test';

function getPitchDeckQuestions(answeredIds) {
  const allQuestions = [
    { id: 'company_name', question: 'What is your company name and one-line description?', type: 'freeform', required: true },
    { id: 'problem', question: 'What specific problem do you solve, and who suffers from it most?', type: 'freeform', required: true },
    { id: 'solution', question: 'What is your solution and key differentiator?', type: 'freeform', required: true },
    { id: 'market', question: 'What is your target market size? (rough TAM/SAM/SOM OK)', type: 'freeform', required: true },
    { id: 'traction', question: 'What traction do you have so far? (revenue, users, LOIs, waitlist)', type: 'freeform', required: true },
    { id: 'team', question: 'Who are the founders and why are you the right team?', type: 'freeform', required: true },
    { id: 'ask', question: 'How much are you raising and what will you use it for?', type: 'freeform', required: true },
    { id: 'investor_type', question: 'Who are you primarily pitching?', type: 'single_choice', required: true, options: [
      { id: 'seed', label: 'Seed / Pre-seed', description: 'Angel investors, pre-seed funds, YC' },
      { id: 'series_a', label: 'Series A / Growth', description: 'Institutional VCs with >$20M fund' },
      { id: 'strategic', label: 'Strategic / Corp Dev', description: 'Corporate partners, potential acquirers' },
    ]},
    { id: 'design_philosophy', question: 'Choose the visual aesthetic for your deck', type: 'philosophy', required: true },
  ];
  return allQuestions.filter(q => !answeredIds.includes(q.id));
}

test('returns all 9 questions when nothing answered', () => {
  assert.equal(getPitchDeckQuestions([]).length, 9);
});

test('skips already-answered questions', () => {
  const remaining = getPitchDeckQuestions(['company_name', 'problem']);
  assert.equal(remaining.length, 7);
  assert.ok(!remaining.some(q => q.id === 'company_name'));
});

test('includes investor_type as single_choice', () => {
  const q = getPitchDeckQuestions([]).find(q => q.id === 'investor_type');
  assert.equal(q.type, 'single_choice');
  assert.equal(q.options.length, 3);
});
