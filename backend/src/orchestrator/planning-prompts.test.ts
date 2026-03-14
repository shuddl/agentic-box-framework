import { describe, it, expect, vi } from 'vitest';
import {
  generateGoalAwareArchitectPrompt,
  generateGoalAwareBuilderPrompt,
  checkGoalCoverage,
  generateCoverageGapPrompt,
  enrichPromptForPhase,
} from './planning-prompts';
import type { SubGoal } from './goal-decomposition';
import type { ManifestFile } from './topo-sort';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const uiGoal: SubGoal = {
  id: 'goal_1',
  description: 'Render a kanban board with columns',
  category: 'ui',
  verificationHint: 'Look for column containers with status headers',
  priority: 'must_have',
};

const dataGoal: SubGoal = {
  id: 'goal_2',
  description: 'Persist tasks with CRUD operations',
  category: 'data',
  verificationHint: 'Look for localStorage or fetch CRUD calls',
  priority: 'must_have',
};

const interactionGoal: SubGoal = {
  id: 'goal_3',
  description: 'Implement drag-and-drop between columns',
  category: 'interaction',
  verificationHint: 'Check for dragstart/dragover/drop handlers',
  priority: 'must_have',
};

const integrationGoal: SubGoal = {
  id: 'goal_4',
  description: 'Connect to REST API for task sync',
  category: 'integration',
  verificationHint: 'Check for fetch() calls to /api/tasks',
  priority: 'should_have',
};

const stylingGoal: SubGoal = {
  id: 'goal_5',
  description: 'Apply responsive dark theme',
  category: 'styling',
  verificationHint: 'Check for dark background and media queries',
  priority: 'nice_to_have',
};

const allGoals: SubGoal[] = [uiGoal, dataGoal, interactionGoal, integrationGoal, stylingGoal];

const pageFile: ManifestFile = {
  path: 'board.js',
  purpose: 'Board page component — renders columns and task cards',
  exports: ['renderBoard'],
  dependencies: ['data.js'],
  roughLineCount: 200,
};

const dataFile: ManifestFile = {
  path: 'data.js',
  purpose: 'Data store — localStorage CRUD for tasks and state management',
  exports: ['getAll', 'create', 'update', 'remove'],
  dependencies: [],
  roughLineCount: 80,
};

const utilFile: ManifestFile = {
  path: 'utils.js',
  purpose: 'Utility helpers — date parsing, unique ID generation',
  exports: ['formatDate', 'generateId'],
  dependencies: [],
  roughLineCount: 30,
};

const styleFile: ManifestFile = {
  path: 'styles.css',
  purpose: 'Global styles and responsive CSS theme design',
  exports: [],
  dependencies: [],
  roughLineCount: 120,
};

const apiFile: ManifestFile = {
  path: 'api.js',
  purpose: 'API service layer — fetch wrapper for REST endpoint calls with auth',
  exports: ['fetchTasks', 'createTask'],
  dependencies: [],
  roughLineCount: 60,
};

const handlerFile: ManifestFile = {
  path: 'handlers.js',
  purpose: 'Event handler module — drag-drop interaction and form submit logic',
  exports: ['onDragStart', 'onDrop', 'onSubmit'],
  dependencies: ['data.js'],
  roughLineCount: 100,
};

const baseArchitectPrompt = 'You are architecting a web application.';
const baseBuilderPrompt = 'You are writing ONE file for a web application.';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('planning-prompts', () => {
  describe('generateGoalAwareArchitectPrompt', () => {
    it('includes all goals grouped by category', () => {
      const result = generateGoalAwareArchitectPrompt(allGoals, baseArchitectPrompt);

      // Contains the base prompt
      expect(result).toContain(baseArchitectPrompt);

      // Contains the instruction
      expect(result).toContain('Your manifest MUST include at least one file that addresses each goal below');

      // Contains all goal IDs
      expect(result).toContain('[goal_1]');
      expect(result).toContain('[goal_2]');
      expect(result).toContain('[goal_3]');
      expect(result).toContain('[goal_4]');
      expect(result).toContain('[goal_5]');

      // Contains category headers
      expect(result).toContain('### UI');
      expect(result).toContain('### DATA');
      expect(result).toContain('### INTERACTION');
      expect(result).toContain('### INTEGRATION');
      expect(result).toContain('### STYLING');

      // Contains descriptions and verification hints
      expect(result).toContain('Render a kanban board with columns');
      expect(result).toContain('verify: Look for column containers with status headers');
    });

    it('returns base prompt unchanged when goals array is empty', () => {
      const result = generateGoalAwareArchitectPrompt([], baseArchitectPrompt);
      expect(result).toBe(baseArchitectPrompt);
    });

    it('groups goals in deterministic order (ui, data, interaction, integration, styling)', () => {
      // Pass goals in reverse order to verify grouping reorders them
      const reversed = [stylingGoal, integrationGoal, interactionGoal, dataGoal, uiGoal];
      const result = generateGoalAwareArchitectPrompt(reversed, baseArchitectPrompt);

      const uiIndex = result.indexOf('### UI');
      const dataIndex = result.indexOf('### DATA');
      const interactionIndex = result.indexOf('### INTERACTION');
      const integrationIndex = result.indexOf('### INTEGRATION');
      const stylingIndex = result.indexOf('### STYLING');

      expect(uiIndex).toBeLessThan(dataIndex);
      expect(dataIndex).toBeLessThan(interactionIndex);
      expect(interactionIndex).toBeLessThan(integrationIndex);
      expect(integrationIndex).toBeLessThan(stylingIndex);
    });
  });

  describe('generateGoalAwareBuilderPrompt', () => {
    it('matches ui goals to page files', () => {
      const result = generateGoalAwareBuilderPrompt(pageFile, allGoals, baseBuilderPrompt);

      expect(result).toContain(baseBuilderPrompt);
      expect(result).toContain('GOALS THIS FILE MUST ADDRESS');
      expect(result).toContain('[goal_1]'); // ui goal — "page component"
      expect(result).toContain('Render a kanban board with columns');
      expect(result).toContain('Verify: Look for column containers with status headers');
    });

    it('matches data goals to data files', () => {
      const result = generateGoalAwareBuilderPrompt(dataFile, allGoals, baseBuilderPrompt);

      expect(result).toContain('GOALS THIS FILE MUST ADDRESS');
      expect(result).toContain('[goal_2]'); // data goal — "Data store"
      expect(result).toContain('Persist tasks with CRUD operations');
    });

    it('matches interaction goals to handler files', () => {
      const result = generateGoalAwareBuilderPrompt(handlerFile, allGoals, baseBuilderPrompt);

      expect(result).toContain('[goal_3]'); // interaction goal — "handler" keyword
    });

    it('matches integration goals to api files', () => {
      const result = generateGoalAwareBuilderPrompt(apiFile, allGoals, baseBuilderPrompt);

      expect(result).toContain('[goal_4]'); // integration goal — "api" and "auth" and "endpoint"
    });

    it('matches styling goals to style files', () => {
      const result = generateGoalAwareBuilderPrompt(styleFile, allGoals, baseBuilderPrompt);

      expect(result).toContain('[goal_5]'); // styling goal — "style" and "design"
    });

    it('returns base prompt only when no goals match', () => {
      const result = generateGoalAwareBuilderPrompt(utilFile, allGoals, baseBuilderPrompt);

      // utils.js purpose ("Utility functions — date formatting, ID generation")
      // contains none of the category keywords
      expect(result).toBe(baseBuilderPrompt);
    });

    it('handles empty goals array', () => {
      const result = generateGoalAwareBuilderPrompt(pageFile, [], baseBuilderPrompt);
      expect(result).toBe(baseBuilderPrompt);
    });
  });

  describe('checkGoalCoverage', () => {
    it('returns 1.0 when all goals covered', () => {
      const manifest = [pageFile, dataFile, handlerFile, apiFile, styleFile];
      const result = checkGoalCoverage(manifest, allGoals);

      expect(result.coverageRatio).toBe(1);
      expect(result.coveredGoals).toHaveLength(5);
      expect(result.uncoveredGoals).toHaveLength(0);
      expect(result.coveredGoals).toContain('goal_1');
      expect(result.coveredGoals).toContain('goal_2');
      expect(result.coveredGoals).toContain('goal_3');
      expect(result.coveredGoals).toContain('goal_4');
      expect(result.coveredGoals).toContain('goal_5');
    });

    it('identifies uncovered goals', () => {
      // Only utilFile in manifest — matches no category keywords
      const result = checkGoalCoverage([utilFile], allGoals);

      expect(result.coverageRatio).toBe(0);
      expect(result.coveredGoals).toHaveLength(0);
      expect(result.uncoveredGoals).toHaveLength(5);
    });

    it('handles partial coverage', () => {
      // pageFile covers ui goals, dataFile covers data goals
      const result = checkGoalCoverage([pageFile, dataFile], allGoals);

      expect(result.coveredGoals).toContain('goal_1'); // ui
      expect(result.coveredGoals).toContain('goal_2'); // data
      expect(result.uncoveredGoals).toContain('goal_3'); // interaction — no handler file
      // goal_4 (integration) is also covered because dataFile has "api" in purpose
      // goal_5 (styling) — dataFile has no styling keywords, pageFile has no styling keywords
      expect(result.uncoveredGoals).toContain('goal_5'); // styling
      expect(result.coverageRatio).toBeGreaterThan(0);
      expect(result.coverageRatio).toBeLessThan(1);
    });

    it('handles empty goals array', () => {
      const result = checkGoalCoverage([pageFile], []);

      expect(result.coverageRatio).toBe(1);
      expect(result.coveredGoals).toHaveLength(0);
      expect(result.uncoveredGoals).toHaveLength(0);
    });

    it('handles empty manifest array', () => {
      const result = checkGoalCoverage([], allGoals);

      expect(result.coverageRatio).toBe(0);
      expect(result.coveredGoals).toHaveLength(0);
      expect(result.uncoveredGoals).toHaveLength(5);
    });

    it('handles both empty inputs', () => {
      const result = checkGoalCoverage([], []);

      expect(result.coverageRatio).toBe(1);
      expect(result.coveredGoals).toHaveLength(0);
      expect(result.uncoveredGoals).toHaveLength(0);
    });
  });

  describe('generateCoverageGapPrompt', () => {
    it('lists uncovered goals with category and description', () => {
      const uncovered = [interactionGoal, stylingGoal];
      const result = generateCoverageGapPrompt(uncovered);

      expect(result).toContain('The following goals have NO file addressing them');
      expect(result).toContain('[goal_3]');
      expect(result).toContain('(interaction)');
      expect(result).toContain('Implement drag-and-drop between columns');
      expect(result).toContain('[goal_5]');
      expect(result).toContain('(styling)');
      expect(result).toContain('Apply responsive dark theme');
    });

    it('returns empty string when no uncovered goals', () => {
      const result = generateCoverageGapPrompt([]);
      expect(result).toBe('');
    });
  });

  describe('enrichPromptForPhase', () => {
    it('filters by skeleton phase — includes only must_have ui/data goals', () => {
      const result = enrichPromptForPhase(baseBuilderPrompt, 'skeleton', allGoals);

      expect(result).toContain('PHASE: SKELETON');
      expect(result).toContain('[goal_1]'); // must_have ui
      expect(result).toContain('[goal_2]'); // must_have data
      // must_have interaction is excluded from skeleton
      expect(result).not.toContain('[goal_3]');
      // should_have integration is excluded from skeleton
      expect(result).not.toContain('[goal_4]');
      // nice_to_have styling is excluded from skeleton
      expect(result).not.toContain('[goal_5]');
    });

    it('filters by features phase — includes interaction/integration/styling and non-must_have', () => {
      const result = enrichPromptForPhase(baseBuilderPrompt, 'features', allGoals);

      expect(result).toContain('PHASE: FEATURES');
      // must_have ui/data are excluded from features phase
      expect(result).not.toContain('[goal_1]'); // must_have ui
      expect(result).not.toContain('[goal_2]'); // must_have data
      // must_have interaction IS included (interaction category in features phase)
      expect(result).toContain('[goal_3]');
      // should_have integration IS included
      expect(result).toContain('[goal_4]');
      // nice_to_have styling IS included
      expect(result).toContain('[goal_5]');
    });

    it('returns base prompt when no goals match the phase filter', () => {
      // Only must_have ui goals — skeleton phase includes them, but features phase excludes them
      const uiOnlyGoals = [uiGoal];
      const result = enrichPromptForPhase(baseBuilderPrompt, 'features', uiOnlyGoals);

      expect(result).toBe(baseBuilderPrompt);
    });

    it('returns base prompt when goals array is empty', () => {
      const skeletonResult = enrichPromptForPhase(baseBuilderPrompt, 'skeleton', []);
      expect(skeletonResult).toBe(baseBuilderPrompt);

      const featuresResult = enrichPromptForPhase(baseBuilderPrompt, 'features', []);
      expect(featuresResult).toBe(baseBuilderPrompt);
    });

    it('includes should_have ui goals in features phase', () => {
      const shouldHaveUi: SubGoal = {
        id: 'goal_sh_ui',
        description: 'Add empty state illustration',
        category: 'ui',
        verificationHint: 'Look for empty state SVG',
        priority: 'should_have',
      };
      const result = enrichPromptForPhase(baseBuilderPrompt, 'features', [shouldHaveUi]);

      expect(result).toContain('[goal_sh_ui]');
      expect(result).toContain('PHASE: FEATURES');
    });

    it('excludes should_have ui goals from skeleton phase', () => {
      const shouldHaveUi: SubGoal = {
        id: 'goal_sh_ui',
        description: 'Add empty state illustration',
        category: 'ui',
        verificationHint: 'Look for empty state SVG',
        priority: 'should_have',
      };
      const result = enrichPromptForPhase(baseBuilderPrompt, 'skeleton', [shouldHaveUi]);

      expect(result).toBe(baseBuilderPrompt);
    });
  });
});
