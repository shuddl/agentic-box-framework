/**
 * Goal decomposition — breaks user intent into verifiable sub-goals.
 *
 * Called before the Architect pass. Produces a structured list of goals
 * that downstream passes (Builder, Validator, Evaluator) can check against.
 *
 * Manus-inspired: good agents decompose goals before acting.
 *
 * Assumptions:
 *   - Claude can reliably decompose instructions into 2-10 sub-goals
 *   - Each sub-goal maps to one of five categories (ui, data, interaction, integration, styling)
 *   - If Claude returns malformed JSON, we fall back to a single goal = the whole instruction
 *   - Priority distribution: most goals are must_have; nice_to_have covers polish items
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SubGoal {
  id: string;
  description: string;
  category: 'ui' | 'data' | 'interaction' | 'integration' | 'styling';
  verificationHint: string; // What to look for in generated code
  priority: 'must_have' | 'should_have' | 'nice_to_have';
}

export interface GoalDecomposition {
  originalInstruction: string;
  goals: SubGoal[];
  decomposedAt: string;
}

export type CallClaudeFn = (prompt: string, maxTokens: number) => Promise<{ text: string }>;

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

export const GOAL_DECOMPOSITION_PROMPT = (instruction: string, prd: string): string =>
  `You are a goal decomposition engine. Your job is to break a user's app-building instruction into specific, verifiable sub-goals.

USER INSTRUCTION:
${instruction}

APP SPECIFICATION (PRD):
${prd}

Decompose the instruction into 2-10 sub-goals. Each sub-goal should be something a code reviewer could verify by inspecting the generated output.

Return ONLY valid JSON — an array of goal objects:
[
  {
    "id": "goal_1",
    "description": "A clear, one-sentence description of what must be built",
    "category": "ui | data | interaction | integration | styling",
    "verificationHint": "What to look for in generated code to confirm this goal is met (e.g., 'look for a <form> element with email and password inputs', 'check for a fetchUsers() function that calls GET /api/users')",
    "priority": "must_have | should_have | nice_to_have"
  }
]

CATEGORY DEFINITIONS:
- ui: Visual elements — pages, components, layout, navigation, forms, lists, modals
- data: Data model, storage, CRUD operations, state management, API calls
- interaction: User interactions — click handlers, form submissions, drag-and-drop, real-time updates
- integration: External service connections — API endpoints, auth, payments, file uploads
- styling: Visual design — colors, typography, spacing, responsive layout, animations, dark mode

PRIORITY RULES:
- must_have: Core functionality the user explicitly requested. Without this, the app is broken.
- should_have: Implied requirements (e.g., error handling, empty states, loading indicators). Important but the app works without them.
- nice_to_have: Polish items (e.g., animations, hover effects, keyboard shortcuts). Enhance UX but not essential.

RULES:
- Each goal must be independently verifiable
- verificationHint must be specific enough to search for in code (mention element names, function names, CSS properties, etc.)
- IDs must be sequential: goal_1, goal_2, goal_3, ...
- Return ONLY the JSON array, no explanation, no markdown fences`;

// ---------------------------------------------------------------------------
// Core function
// ---------------------------------------------------------------------------

export async function decomposeGoals(
  instruction: string,
  prd: string,
  callClaude: CallClaudeFn
): Promise<GoalDecomposition> {
  const prompt = GOAL_DECOMPOSITION_PROMPT(instruction, prd);

  let goals: SubGoal[];
  try {
    const response = await callClaude(prompt, 4000);

    // Strip markdown code fences if present
    const jsonText = response.text
      .replace(/^```(?:json)?\s*/m, '')
      .replace(/\s*```\s*$/m, '')
      .trim();

    const parsed = JSON.parse(jsonText) as unknown[];

    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('Parsed result is not a non-empty array');
    }

    goals = parsed.map((raw, index) => sanitizeGoal(raw, index));

    console.log('goal_decomposition_complete', {
      instruction: instruction.slice(0, 100),
      goalCount: goals.length,
      categories: goals.map(g => g.category),
      priorities: goals.map(g => g.priority),
    });
  } catch (err) {
    console.log('goal_decomposition_fallback', {
      reason: err instanceof Error ? err.message : 'unknown parse error',
      instruction: instruction.slice(0, 100),
    });

    goals = [makeFallbackGoal(instruction)];
  }

  return {
    originalInstruction: instruction,
    goals,
    decomposedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const VALID_CATEGORIES = new Set<SubGoal['category']>([
  'ui', 'data', 'interaction', 'integration', 'styling',
]);

const VALID_PRIORITIES = new Set<SubGoal['priority']>([
  'must_have', 'should_have', 'nice_to_have',
]);

/**
 * Sanitize a raw parsed goal object into a valid SubGoal.
 * Applies defaults for missing/invalid fields so we never crash on bad LLM output.
 */
function sanitizeGoal(raw: unknown, index: number): SubGoal {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;

  const category = typeof obj.category === 'string' && VALID_CATEGORIES.has(obj.category as SubGoal['category'])
    ? (obj.category as SubGoal['category'])
    : 'ui';

  const priority = typeof obj.priority === 'string' && VALID_PRIORITIES.has(obj.priority as SubGoal['priority'])
    ? (obj.priority as SubGoal['priority'])
    : 'must_have';

  return {
    id: typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : `goal_${index + 1}`,
    description: typeof obj.description === 'string' && obj.description.length > 0
      ? obj.description
      : 'Implement requested functionality',
    category,
    verificationHint: typeof obj.verificationHint === 'string' && obj.verificationHint.length > 0
      ? obj.verificationHint
      : 'Inspect generated code for expected output',
    priority,
  };
}

/**
 * Create a single fallback goal wrapping the entire instruction.
 * Used when Claude's response cannot be parsed.
 */
function makeFallbackGoal(instruction: string): SubGoal {
  return {
    id: 'goal_1',
    description: instruction,
    category: 'ui',
    verificationHint: 'Verify the generated application matches the original instruction',
    priority: 'must_have',
  };
}
