/**
 * error-recovery.ts — Context-aware error recovery for the build pipeline.
 *
 * Categorizes validation errors by type and generates targeted repair prompts
 * that include category-specific strategies. Tracks error patterns across
 * repair iterations to detect loops where the same errors keep recurring,
 * and escalates with alternative-approach instructions when a loop is found.
 *
 * Assumptions:
 *   - Error types come from structural-validator's IssueType but we accept
 *     any string to stay loosely coupled.
 *   - Loop detection threshold is >50% of current errors matching the
 *     previous iteration. This is a conservative threshold that avoids
 *     false positives while still catching genuine repair loops.
 *   - The module is stateless — all context is passed in via ErrorContext.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ErrorCategory =
  | 'structural'
  | 'logical'
  | 'styling'
  | 'integration'
  | 'dependency';

export interface CategorizedError {
  file: string;
  category: ErrorCategory;
  detail: string;
  /** Repair strategy prompt modifier for this error's category */
  suggestedStrategy: string;
  /** True if this exact error (same file + detail) appeared in a previous iteration */
  isRecurring: boolean;
}

export interface ErrorContext {
  /** Current repair iteration (1-based) */
  iteration: number;
  /** Errors from all prior iterations */
  previousErrors: CategorizedError[];
  /** Errors in the current iteration, categorized */
  currentErrors: CategorizedError[];
  /** True if >50% of current errors appeared in the immediately preceding iteration */
  loopDetected: boolean;
}

// ---------------------------------------------------------------------------
// Category mapping
// ---------------------------------------------------------------------------

const TYPE_TO_CATEGORY: Record<string, ErrorCategory> = {
  // structural
  empty_function: 'structural',
  missing_file_ref: 'structural',
  unresolved_import: 'structural',
  duplicate_function: 'structural',
  // logical
  missing_handler: 'logical',
  dead_code: 'logical',
  undefined_handler: 'logical',
  missing_route_handler: 'logical',
  // styling
  missing_responsive: 'styling',
  contrast_issue: 'styling',
  missing_css_ref: 'styling',
  // integration
  api_mismatch: 'integration',
  cors_issue: 'integration',
  // dependency
  circular_dep: 'dependency',
  missing_export: 'dependency',
};

// ---------------------------------------------------------------------------
// Repair strategy prompts per category
// ---------------------------------------------------------------------------

const REPAIR_STRATEGIES: Record<ErrorCategory, string> = {
  structural:
    'Focus on file structure, imports, and exports. Ensure all referenced files exist and all imports resolve.',
  logical:
    'Focus on function implementations. Ensure event handlers are connected, callbacks fire, and control flow is correct.',
  styling:
    'Focus on CSS. Ensure responsive breakpoints, proper contrast ratios, and mobile-friendly layout.',
  integration:
    'Focus on API calls. Ensure correct endpoints, proper CORS headers, and error handling for network failures.',
  dependency:
    'Focus on module boundaries. Ensure exports match imports, no circular dependencies, and correct module resolution.',
};

// ---------------------------------------------------------------------------
// Public functions
// ---------------------------------------------------------------------------

/**
 * Map a validation issue type string to an ErrorCategory.
 * Defaults to 'structural' for unrecognised types.
 */
export function categorizeError(issue: {
  file: string;
  type: string;
  detail: string;
}): ErrorCategory {
  return TYPE_TO_CATEGORY[issue.type] ?? 'structural';
}

/**
 * Return a category-specific prompt modifier that guides the LLM repair pass.
 */
export function getRepairStrategy(category: ErrorCategory): string {
  return REPAIR_STRATEGIES[category];
}

/**
 * Build an ErrorContext from current validation issues and any prior contexts.
 *
 * - Categorizes each current issue.
 * - Marks recurring errors (same file + detail seen in any previous iteration).
 * - Sets loopDetected if >50% of current errors appeared in the immediately
 *   preceding iteration (i.e. the last context's currentErrors).
 */
export function buildErrorContext(
  currentIssues: Array<{ file: string; type: string; detail: string }>,
  previousContexts: ErrorContext[]
): ErrorContext {
  const iteration = previousContexts.length + 1;

  // Collect all previous errors across every prior iteration
  const allPreviousErrors: CategorizedError[] = previousContexts.flatMap(
    (ctx) => ctx.currentErrors
  );

  // Build a Set of "file::detail" keys from all prior iterations for recurring check
  const previousKeys = new Set(
    allPreviousErrors.map((e) => `${e.file}::${e.detail}`)
  );

  // Build a Set from the immediately preceding iteration for loop detection
  const lastIterationKeys = new Set<string>();
  if (previousContexts.length > 0) {
    const lastCtx = previousContexts[previousContexts.length - 1];
    for (const e of lastCtx.currentErrors) {
      lastIterationKeys.add(`${e.file}::${e.detail}`);
    }
  }

  // Categorize current issues
  const currentErrors: CategorizedError[] = currentIssues.map((issue) => {
    const category = categorizeError(issue);
    const key = `${issue.file}::${issue.detail}`;
    return {
      file: issue.file,
      category,
      detail: issue.detail,
      suggestedStrategy: getRepairStrategy(category),
      isRecurring: previousKeys.has(key),
    };
  });

  // Loop detection: >50% of current errors were in the last iteration
  let loopDetected = false;
  if (currentErrors.length > 0 && lastIterationKeys.size > 0) {
    const recurringFromLast = currentErrors.filter((e) =>
      lastIterationKeys.has(`${e.file}::${e.detail}`)
    ).length;
    loopDetected = recurringFromLast / currentErrors.length > 0.5;
  }

  // Observability: log categorized counts
  const counts: Record<string, number> = {};
  for (const e of currentErrors) {
    counts[e.category] = (counts[e.category] ?? 0) + 1;
  }
  console.log('error_recovery_categorized', counts);

  if (loopDetected) {
    console.log('error_recovery_loop_detected', {
      iteration,
      currentCount: currentErrors.length,
      recurringCount: currentErrors.filter((e) => e.isRecurring).length,
    });
  }

  return {
    iteration,
    previousErrors: allPreviousErrors,
    currentErrors,
    loopDetected,
  };
}

/**
 * Generate an enhanced repair prompt for a specific file that includes
 * categorized errors, category strategies, and loop/recurring warnings.
 */
export function generateContextualRepairPrompt(
  file: string,
  content: string,
  errors: CategorizedError[],
  context: ErrorContext
): string {
  // Group errors by category
  const byCategory = new Map<ErrorCategory, CategorizedError[]>();
  for (const err of errors) {
    if (!byCategory.has(err.category)) byCategory.set(err.category, []);
    byCategory.get(err.category)!.push(err);
  }

  // Build the errors section grouped by category
  const errorSections: string[] = [];
  for (const [category, categoryErrors] of byCategory) {
    const strategy = getRepairStrategy(category);
    const lines = categoryErrors.map((e) => {
      const prefix = e.isRecurring
        ? '  - [RECURRING — Previously attempted — needs fresh approach] '
        : '  - ';
      return `${prefix}${e.detail}`;
    });

    errorSections.push(
      `[${category.toUpperCase()}] (${strategy})\n${lines.join('\n')}`
    );
  }

  // Compose the full prompt
  const parts: string[] = [];

  parts.push(
    `A structural validator found issues in this generated file. Fix ALL of the following issues.`
  );
  parts.push('');

  // Loop warning — placed prominently at the top
  if (context.loopDetected) {
    parts.push(
      'IMPORTANT: Previous repair attempts did not fix these issues. Try a COMPLETELY DIFFERENT approach — do not repeat the same fix strategy that already failed.'
    );
    parts.push('');
  }

  parts.push(`FILE: ${file}`);
  parts.push(`REPAIR ITERATION: ${context.iteration}`);
  parts.push('');
  parts.push('ISSUES TO FIX (grouped by category with repair strategy):');
  parts.push('');
  parts.push(errorSections.join('\n\n'));
  parts.push('');
  parts.push('CURRENT CONTENT:');
  parts.push(content);
  parts.push('');
  parts.push(
    'Return ONLY the corrected file content. No explanation, no markdown fences.'
  );

  return parts.join('\n');
}
