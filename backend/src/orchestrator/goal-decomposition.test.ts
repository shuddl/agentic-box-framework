import { describe, it, expect, vi } from 'vitest';
import { decomposeGoals, GOAL_DECOMPOSITION_PROMPT } from './goal-decomposition';
import type { CallClaudeFn, SubGoal, GoalDecomposition } from './goal-decomposition';

describe('goal-decomposition', () => {
  const mockInstruction = 'Build a task management app with drag-and-drop kanban board';
  const mockPrd = '{"name": "TaskFlow", "pages": ["Dashboard", "Board", "Settings"]}';

  const validGoals: SubGoal[] = [
    {
      id: 'goal_1',
      description: 'Render a kanban board with columns for each task status',
      category: 'ui',
      verificationHint: 'Look for column containers with headers like "To Do", "In Progress", "Done"',
      priority: 'must_have',
    },
    {
      id: 'goal_2',
      description: 'Implement drag-and-drop to move tasks between columns',
      category: 'interaction',
      verificationHint: 'Check for dragstart/dragover/drop event handlers on task cards',
      priority: 'must_have',
    },
    {
      id: 'goal_3',
      description: 'Persist tasks in localStorage with CRUD operations',
      category: 'data',
      verificationHint: 'Look for localStorage.setItem/getItem calls in a data layer module',
      priority: 'must_have',
    },
    {
      id: 'goal_4',
      description: 'Style the board with responsive layout and dark theme',
      category: 'styling',
      verificationHint: 'Check for CSS grid/flexbox layout and dark background colors',
      priority: 'should_have',
    },
  ];

  function makeMockClaude(response: string): CallClaudeFn {
    return vi.fn().mockResolvedValue({ text: response });
  }

  it('parses valid JSON response into GoalDecomposition', async () => {
    const callClaude = makeMockClaude(JSON.stringify(validGoals));

    const result = await decomposeGoals(mockInstruction, mockPrd, callClaude);

    expect(result.originalInstruction).toBe(mockInstruction);
    expect(result.goals).toHaveLength(4);
    expect(result.goals[0].id).toBe('goal_1');
    expect(result.goals[0].category).toBe('ui');
    expect(result.goals[1].category).toBe('interaction');
    expect(result.goals[2].category).toBe('data');
    expect(result.goals[3].priority).toBe('should_have');
    expect(result.decomposedAt).toBeTruthy();
  });

  it('strips markdown code fences from response', async () => {
    const wrapped = '```json\n' + JSON.stringify(validGoals) + '\n```';
    const callClaude = makeMockClaude(wrapped);

    const result = await decomposeGoals(mockInstruction, mockPrd, callClaude);

    expect(result.goals).toHaveLength(4);
    expect(result.goals[0].id).toBe('goal_1');
  });

  it('falls back to single goal on malformed JSON', async () => {
    const callClaude = makeMockClaude('This is not JSON at all {{{');

    const result = await decomposeGoals(mockInstruction, mockPrd, callClaude);

    expect(result.goals).toHaveLength(1);
    expect(result.goals[0].id).toBe('goal_1');
    expect(result.goals[0].description).toBe(mockInstruction);
    expect(result.goals[0].category).toBe('ui');
    expect(result.goals[0].priority).toBe('must_have');
  });

  it('falls back to single goal on empty array response', async () => {
    const callClaude = makeMockClaude('[]');

    const result = await decomposeGoals(mockInstruction, mockPrd, callClaude);

    expect(result.goals).toHaveLength(1);
    expect(result.goals[0].description).toBe(mockInstruction);
  });

  it('falls back to single goal when callClaude rejects', async () => {
    const callClaude = vi.fn().mockRejectedValue(new Error('API rate limit'));

    const result = await decomposeGoals(mockInstruction, mockPrd, callClaude);

    expect(result.goals).toHaveLength(1);
    expect(result.goals[0].description).toBe(mockInstruction);
    expect(result.goals[0].priority).toBe('must_have');
  });

  it('sanitizes goals with missing fields', async () => {
    const partial = [
      { description: 'Some goal' },
      { id: 'g2', category: 'data' },
      {},
    ];
    const callClaude = makeMockClaude(JSON.stringify(partial));

    const result = await decomposeGoals(mockInstruction, mockPrd, callClaude);

    expect(result.goals).toHaveLength(3);

    // First: has description, defaults for everything else
    expect(result.goals[0].id).toBe('goal_1');
    expect(result.goals[0].description).toBe('Some goal');
    expect(result.goals[0].category).toBe('ui');
    expect(result.goals[0].priority).toBe('must_have');
    expect(result.goals[0].verificationHint).toBeTruthy();

    // Second: has id and category, defaults for rest
    expect(result.goals[1].id).toBe('g2');
    expect(result.goals[1].category).toBe('data');
    expect(result.goals[1].description).toBe('Implement requested functionality');

    // Third: all defaults
    expect(result.goals[2].id).toBe('goal_3');
    expect(result.goals[2].category).toBe('ui');
  });

  it('sanitizes invalid category and priority values', async () => {
    const badValues = [
      {
        id: 'goal_1',
        description: 'Test goal',
        category: 'invalid_category',
        verificationHint: 'check something',
        priority: 'critical',
      },
    ];
    const callClaude = makeMockClaude(JSON.stringify(badValues));

    const result = await decomposeGoals(mockInstruction, mockPrd, callClaude);

    expect(result.goals[0].category).toBe('ui'); // defaults to 'ui'
    expect(result.goals[0].priority).toBe('must_have'); // defaults to 'must_have'
  });

  it('calls callClaude with the decomposition prompt', async () => {
    const callClaude = makeMockClaude(JSON.stringify(validGoals));

    await decomposeGoals(mockInstruction, mockPrd, callClaude);

    expect(callClaude).toHaveBeenCalledTimes(1);
    const [prompt, maxTokens] = (callClaude as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(prompt).toContain(mockInstruction);
    expect(prompt).toContain(mockPrd);
    expect(prompt).toContain('goal decomposition engine');
    expect(maxTokens).toBe(4000);
  });

  it('handles non-array JSON response (object instead of array)', async () => {
    const callClaude = makeMockClaude('{"goals": []}');

    const result = await decomposeGoals(mockInstruction, mockPrd, callClaude);

    // Object parses but is not an array — should fall back
    expect(result.goals).toHaveLength(1);
    expect(result.goals[0].description).toBe(mockInstruction);
  });

  it('preserves originalInstruction in the result', async () => {
    const longInstruction = 'Build a complex e-commerce platform with product catalog, shopping cart, checkout, user accounts, order tracking, admin panel, and analytics dashboard';
    const callClaude = makeMockClaude(JSON.stringify([validGoals[0]]));

    const result = await decomposeGoals(longInstruction, mockPrd, callClaude);

    expect(result.originalInstruction).toBe(longInstruction);
  });

  it('GOAL_DECOMPOSITION_PROMPT includes instruction and prd', () => {
    const prompt = GOAL_DECOMPOSITION_PROMPT('Build a blog', '{"pages":["Home"]}');

    expect(prompt).toContain('Build a blog');
    expect(prompt).toContain('{"pages":["Home"]}');
    expect(prompt).toContain('must_have');
    expect(prompt).toContain('verificationHint');
    expect(prompt).toContain('category');
  });
});
