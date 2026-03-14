import { describe, it, expect, vi } from 'vitest';
import {
  categorizeError,
  getRepairStrategy,
  buildErrorContext,
  generateContextualRepairPrompt,
  type ErrorCategory,
  type ErrorContext,
  type CategorizedError,
} from './error-recovery';

// ---------------------------------------------------------------------------
// categorizeError
// ---------------------------------------------------------------------------

describe('categorizeError', () => {
  it('maps empty_function to structural', () => {
    expect(
      categorizeError({ file: 'app.js', type: 'empty_function', detail: 'fn empty' })
    ).toBe('structural');
  });

  it('maps missing_file_ref to structural', () => {
    expect(
      categorizeError({ file: 'index.html', type: 'missing_file_ref', detail: 'missing' })
    ).toBe('structural');
  });

  it('maps unresolved_import to structural', () => {
    expect(
      categorizeError({ file: 'app.js', type: 'unresolved_import', detail: 'cannot resolve' })
    ).toBe('structural');
  });

  it('maps missing_handler to logical', () => {
    expect(
      categorizeError({ file: 'app.js', type: 'missing_handler', detail: 'no handler' })
    ).toBe('logical');
  });

  it('maps dead_code to logical', () => {
    expect(
      categorizeError({ file: 'app.js', type: 'dead_code', detail: 'unused fn' })
    ).toBe('logical');
  });

  it('maps undefined_handler to logical', () => {
    expect(
      categorizeError({ file: 'index.html', type: 'undefined_handler', detail: 'onclick calls foo()' })
    ).toBe('logical');
  });

  it('maps missing_route_handler to logical', () => {
    expect(
      categorizeError({ file: 'app.js', type: 'missing_route_handler', detail: '#settings unhandled' })
    ).toBe('logical');
  });

  it('maps missing_responsive to styling', () => {
    expect(
      categorizeError({ file: 'styles.css', type: 'missing_responsive', detail: 'no breakpoints' })
    ).toBe('styling');
  });

  it('maps contrast_issue to styling', () => {
    expect(
      categorizeError({ file: 'styles.css', type: 'contrast_issue', detail: 'low contrast' })
    ).toBe('styling');
  });

  it('maps missing_css_ref to styling', () => {
    expect(
      categorizeError({ file: 'index.html', type: 'missing_css_ref', detail: 'styles.css missing' })
    ).toBe('styling');
  });

  it('maps api_mismatch to integration', () => {
    expect(
      categorizeError({ file: 'app.js', type: 'api_mismatch', detail: 'wrong endpoint' })
    ).toBe('integration');
  });

  it('maps cors_issue to integration', () => {
    expect(
      categorizeError({ file: 'app.js', type: 'cors_issue', detail: 'CORS error' })
    ).toBe('integration');
  });

  it('maps circular_dep to dependency', () => {
    expect(
      categorizeError({ file: 'app.js', type: 'circular_dep', detail: 'circular' })
    ).toBe('dependency');
  });

  it('maps missing_export to dependency', () => {
    expect(
      categorizeError({ file: 'data.js', type: 'missing_export', detail: 'not exported' })
    ).toBe('dependency');
  });

  it('defaults to structural for unknown types', () => {
    expect(
      categorizeError({ file: 'x.js', type: 'something_new', detail: 'unknown' })
    ).toBe('structural');
  });

  it('defaults to structural for empty type string', () => {
    expect(
      categorizeError({ file: 'x.js', type: '', detail: 'empty type' })
    ).toBe('structural');
  });
});

// ---------------------------------------------------------------------------
// getRepairStrategy
// ---------------------------------------------------------------------------

describe('getRepairStrategy', () => {
  const categories: ErrorCategory[] = [
    'structural',
    'logical',
    'styling',
    'integration',
    'dependency',
  ];

  for (const cat of categories) {
    it(`returns a non-empty string for ${cat}`, () => {
      const strategy = getRepairStrategy(cat);
      expect(typeof strategy).toBe('string');
      expect(strategy.length).toBeGreaterThan(0);
    });
  }

  it('structural strategy mentions imports', () => {
    expect(getRepairStrategy('structural')).toContain('imports');
  });

  it('logical strategy mentions event handlers', () => {
    expect(getRepairStrategy('logical')).toContain('event handlers');
  });

  it('styling strategy mentions responsive', () => {
    expect(getRepairStrategy('styling')).toContain('responsive');
  });

  it('integration strategy mentions API', () => {
    expect(getRepairStrategy('integration')).toContain('API');
  });

  it('dependency strategy mentions exports', () => {
    expect(getRepairStrategy('dependency')).toContain('exports');
  });
});

// ---------------------------------------------------------------------------
// buildErrorContext
// ---------------------------------------------------------------------------

describe('buildErrorContext', () => {
  it('handles empty previous contexts', () => {
    const issues = [
      { file: 'app.js', type: 'empty_function', detail: 'fn empty' },
    ];
    const ctx = buildErrorContext(issues, []);
    expect(ctx.iteration).toBe(1);
    expect(ctx.previousErrors).toHaveLength(0);
    expect(ctx.currentErrors).toHaveLength(1);
    expect(ctx.loopDetected).toBe(false);
  });

  it('categorizes issues correctly', () => {
    const issues = [
      { file: 'app.js', type: 'empty_function', detail: 'fn empty' },
      { file: 'app.js', type: 'api_mismatch', detail: 'wrong endpoint' },
    ];
    const ctx = buildErrorContext(issues, []);
    expect(ctx.currentErrors[0].category).toBe('structural');
    expect(ctx.currentErrors[1].category).toBe('integration');
  });

  it('detects recurring errors from prior iterations', () => {
    // First iteration
    const firstCtx = buildErrorContext(
      [{ file: 'app.js', type: 'empty_function', detail: 'fn init() empty' }],
      []
    );

    // Second iteration — same error recurs
    const secondCtx = buildErrorContext(
      [{ file: 'app.js', type: 'empty_function', detail: 'fn init() empty' }],
      [firstCtx]
    );

    expect(secondCtx.currentErrors[0].isRecurring).toBe(true);
    expect(secondCtx.iteration).toBe(2);
  });

  it('does not mark new errors as recurring', () => {
    const firstCtx = buildErrorContext(
      [{ file: 'app.js', type: 'empty_function', detail: 'fn init() empty' }],
      []
    );

    // Second iteration — different error
    const secondCtx = buildErrorContext(
      [{ file: 'data.js', type: 'missing_export', detail: 'getAll not exported' }],
      [firstCtx]
    );

    expect(secondCtx.currentErrors[0].isRecurring).toBe(false);
    expect(secondCtx.loopDetected).toBe(false);
  });

  it('sets loopDetected when >50% of current errors match previous iteration', () => {
    const firstCtx = buildErrorContext(
      [
        { file: 'app.js', type: 'empty_function', detail: 'fn init() empty' },
        { file: 'app.js', type: 'missing_file_ref', detail: 'data.js missing' },
      ],
      []
    );

    // Second iteration: 2 of 3 errors (67%) are recurring from last iteration
    const secondCtx = buildErrorContext(
      [
        { file: 'app.js', type: 'empty_function', detail: 'fn init() empty' },
        { file: 'app.js', type: 'missing_file_ref', detail: 'data.js missing' },
        { file: 'styles.css', type: 'contrast_issue', detail: 'low contrast' },
      ],
      [firstCtx]
    );

    expect(secondCtx.loopDetected).toBe(true);
  });

  it('does not set loopDetected when <=50% recurring', () => {
    const firstCtx = buildErrorContext(
      [{ file: 'app.js', type: 'empty_function', detail: 'fn init() empty' }],
      []
    );

    // Second iteration: 1 of 3 errors (33%) is recurring
    const secondCtx = buildErrorContext(
      [
        { file: 'app.js', type: 'empty_function', detail: 'fn init() empty' },
        { file: 'data.js', type: 'missing_export', detail: 'getAll not exported' },
        { file: 'styles.css', type: 'contrast_issue', detail: 'low contrast' },
      ],
      [firstCtx]
    );

    expect(secondCtx.loopDetected).toBe(false);
  });

  it('accumulates previousErrors across multiple contexts', () => {
    const first = buildErrorContext(
      [{ file: 'a.js', type: 'empty_function', detail: 'a empty' }],
      []
    );
    const second = buildErrorContext(
      [{ file: 'b.js', type: 'dead_code', detail: 'b dead' }],
      [first]
    );
    const third = buildErrorContext(
      [{ file: 'c.js', type: 'cors_issue', detail: 'c cors' }],
      [first, second]
    );

    expect(third.previousErrors).toHaveLength(2); // from first + second
    expect(third.iteration).toBe(3);
  });

  it('assigns suggestedStrategy to each categorized error', () => {
    const ctx = buildErrorContext(
      [{ file: 'app.js', type: 'api_mismatch', detail: 'wrong endpoint' }],
      []
    );
    expect(ctx.currentErrors[0].suggestedStrategy).toBe(
      getRepairStrategy('integration')
    );
  });

  it('logs error_recovery_categorized', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    buildErrorContext(
      [{ file: 'app.js', type: 'empty_function', detail: 'empty' }],
      []
    );
    expect(spy).toHaveBeenCalledWith('error_recovery_categorized', { structural: 1 });
    spy.mockRestore();
  });

  it('logs error_recovery_loop_detected when loop is found', () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const first = buildErrorContext(
      [{ file: 'a.js', type: 'empty_function', detail: 'empty' }],
      []
    );
    spy.mockClear();

    buildErrorContext(
      [{ file: 'a.js', type: 'empty_function', detail: 'empty' }],
      [first]
    );
    expect(spy).toHaveBeenCalledWith(
      'error_recovery_loop_detected',
      expect.objectContaining({ iteration: 2 })
    );
    spy.mockRestore();
  });
});

// ---------------------------------------------------------------------------
// generateContextualRepairPrompt
// ---------------------------------------------------------------------------

describe('generateContextualRepairPrompt', () => {
  const makeError = (
    overrides: Partial<CategorizedError> = {}
  ): CategorizedError => ({
    file: 'app.js',
    category: 'structural',
    detail: 'fn init() has empty body',
    suggestedStrategy: getRepairStrategy('structural'),
    isRecurring: false,
    ...overrides,
  });

  const baseContext: ErrorContext = {
    iteration: 1,
    previousErrors: [],
    currentErrors: [],
    loopDetected: false,
  };

  it('includes category strategies in the prompt', () => {
    const error = makeError({ category: 'integration', suggestedStrategy: getRepairStrategy('integration') });
    const prompt = generateContextualRepairPrompt(
      'app.js',
      'const x = 1;',
      [error],
      baseContext
    );
    expect(prompt).toContain('[INTEGRATION]');
    expect(prompt).toContain(getRepairStrategy('integration'));
  });

  it('includes the file content', () => {
    const content = 'function init() {}';
    const prompt = generateContextualRepairPrompt(
      'app.js',
      content,
      [makeError()],
      baseContext
    );
    expect(prompt).toContain(content);
  });

  it('includes the file path', () => {
    const prompt = generateContextualRepairPrompt(
      'data.js',
      'x',
      [makeError({ file: 'data.js' })],
      baseContext
    );
    expect(prompt).toContain('FILE: data.js');
  });

  it('adds loop warning when loopDetected is true', () => {
    const loopContext: ErrorContext = {
      ...baseContext,
      iteration: 3,
      loopDetected: true,
    };
    const prompt = generateContextualRepairPrompt(
      'app.js',
      'x',
      [makeError()],
      loopContext
    );
    expect(prompt).toContain('COMPLETELY DIFFERENT approach');
    expect(prompt).toContain('IMPORTANT');
  });

  it('does not add loop warning when loopDetected is false', () => {
    const prompt = generateContextualRepairPrompt(
      'app.js',
      'x',
      [makeError()],
      baseContext
    );
    expect(prompt).not.toContain('COMPLETELY DIFFERENT approach');
  });

  it('marks recurring errors with fresh approach note', () => {
    const recurringError = makeError({ isRecurring: true });
    const prompt = generateContextualRepairPrompt(
      'app.js',
      'x',
      [recurringError],
      baseContext
    );
    expect(prompt).toContain('Previously attempted');
    expect(prompt).toContain('needs fresh approach');
  });

  it('does not mark non-recurring errors with fresh approach note', () => {
    const freshError = makeError({ isRecurring: false });
    const prompt = generateContextualRepairPrompt(
      'app.js',
      'x',
      [freshError],
      baseContext
    );
    expect(prompt).not.toContain('Previously attempted');
  });

  it('groups multiple errors by category', () => {
    const structuralErr = makeError({ detail: 'missing import' });
    const integrationErr = makeError({
      category: 'integration',
      detail: 'wrong endpoint',
      suggestedStrategy: getRepairStrategy('integration'),
    });
    const prompt = generateContextualRepairPrompt(
      'app.js',
      'x',
      [structuralErr, integrationErr],
      baseContext
    );
    expect(prompt).toContain('[STRUCTURAL]');
    expect(prompt).toContain('[INTEGRATION]');
    expect(prompt).toContain('missing import');
    expect(prompt).toContain('wrong endpoint');
  });

  it('includes the iteration number', () => {
    const ctx: ErrorContext = { ...baseContext, iteration: 4 };
    const prompt = generateContextualRepairPrompt(
      'app.js',
      'x',
      [makeError()],
      ctx
    );
    expect(prompt).toContain('REPAIR ITERATION: 4');
  });
});
