import { describe, it, expect, vi } from 'vitest';
import {
  checkUndefinedReferences,
  checkUndefinedVariables,
  checkEventListenerTargets,
  checkDeadRoutes,
  checkConsoleErrors,
  checkCssReferences,
  runSandboxValidation,
  formatSandboxReport,
  SandboxReport,
} from './sandbox-validator';

// ── checkUndefinedReferences ────────────────────────────────────────

describe('checkUndefinedReferences', () => {
  it('detects import from non-existent file', () => {
    const files = {
      'app.js': "import { helper } from './utils';",
    };
    const issues = checkUndefinedReferences(files);
    expect(issues.length).toBe(1);
    expect(issues[0].rule).toBe('undefined-reference');
    expect(issues[0].level).toBe('error');
    expect(issues[0].message).toContain('utils.js');
    expect(issues[0].message).toContain('does not exist');
  });

  it('passes when imported file exists', () => {
    const files = {
      'app.js': "import { helper } from './utils';",
      'utils.js': 'export function helper() { return 1; }',
    };
    const issues = checkUndefinedReferences(files);
    expect(issues).toHaveLength(0);
  });

  it('detects missing named export', () => {
    const files = {
      'app.js': "import { missing } from './utils';",
      'utils.js': 'export function helper() { return 1; }',
    };
    const issues = checkUndefinedReferences(files);
    expect(issues.length).toBe(1);
    expect(issues[0].rule).toBe('undefined-reference');
    expect(issues[0].message).toContain('missing');
    expect(issues[0].message).toContain('not exported');
  });

  it('detects missing default export', () => {
    const files = {
      'app.js': "import MyModule from './utils';",
      'utils.js': 'export function helper() { return 1; }',
    };
    const issues = checkUndefinedReferences(files);
    expect(issues.length).toBe(1);
    expect(issues[0].message).toContain('default');
  });

  it('passes when default export exists', () => {
    const files = {
      'app.js': "import MyModule from './utils';",
      'utils.js': 'export default function helper() { return 1; }',
    };
    const issues = checkUndefinedReferences(files);
    expect(issues).toHaveLength(0);
  });

  it('handles export { X } syntax', () => {
    const files = {
      'app.js': "import { foo, bar } from './lib';",
      'lib.js': 'const foo = 1; const bar = 2; export { foo, bar };',
    };
    const issues = checkUndefinedReferences(files);
    expect(issues).toHaveLength(0);
  });
});

// ── checkUndefinedVariables ─────────────────────────────────────────

describe('checkUndefinedVariables', () => {
  it('warns when getElementById references missing ID', () => {
    const files = {
      'index.html': '<html><body><div id="root"></div></body></html>',
      'app.js': "document.getElementById('missing-element');",
    };
    const issues = checkUndefinedVariables(files);
    expect(issues.length).toBe(1);
    expect(issues[0].level).toBe('warning');
    expect(issues[0].rule).toBe('undefined-variable');
    expect(issues[0].message).toContain('missing-element');
  });

  it('passes when ID exists in HTML', () => {
    const files = {
      'index.html': '<html><body><div id="app"></div></body></html>',
      'app.js': "document.getElementById('app');",
    };
    const issues = checkUndefinedVariables(files);
    expect(issues).toHaveLength(0);
  });

  it('warns when querySelector references missing CSS class', () => {
    const files = {
      'styles.css': '.container { display: flex; }',
      'app.js': "document.querySelector('.missing-class');",
    };
    const issues = checkUndefinedVariables(files);
    expect(issues.length).toBe(1);
    expect(issues[0].message).toContain('missing-class');
  });

  it('passes when CSS class exists', () => {
    const files = {
      'styles.css': '.container { display: flex; }',
      'app.js': "document.querySelector('.container');",
    };
    const issues = checkUndefinedVariables(files);
    expect(issues).toHaveLength(0);
  });
});

// ── checkEventListenerTargets ───────────────────────────────────────

describe('checkEventListenerTargets', () => {
  it('warns on addEventListener for missing element ID', () => {
    const files = {
      'index.html': '<html><body><button id="save">Save</button></body></html>',
      'app.js':
        "document.getElementById('ghost-btn').addEventListener('click', () => {});",
    };
    const issues = checkEventListenerTargets(files);
    expect(issues.length).toBe(1);
    expect(issues[0].level).toBe('warning');
    expect(issues[0].rule).toBe('orphan-listener');
    expect(issues[0].message).toContain('ghost-btn');
  });

  it('passes when element ID exists in HTML', () => {
    const files = {
      'index.html': '<html><body><button id="save">Save</button></body></html>',
      'app.js':
        "document.getElementById('save').addEventListener('click', () => {});",
    };
    const issues = checkEventListenerTargets(files);
    expect(issues).toHaveLength(0);
  });
});

// ── checkDeadRoutes ─────────────────────────────────────────────────

describe('checkDeadRoutes', () => {
  it('detects href to non-existent file', () => {
    const files = {
      'index.html': '<html><a href="about.html">About</a></html>',
    };
    const issues = checkDeadRoutes(files);
    expect(issues.length).toBe(1);
    expect(issues[0].level).toBe('error');
    expect(issues[0].rule).toBe('dead-route');
    expect(issues[0].message).toContain('about.html');
  });

  it('passes when referenced file exists', () => {
    const files = {
      'index.html': '<html><a href="about.html">About</a></html>',
      'about.html': '<html>About page</html>',
    };
    const issues = checkDeadRoutes(files);
    expect(issues).toHaveLength(0);
  });

  it('ignores external URLs (http, https, mailto)', () => {
    const files = {
      'index.html': `<html>
        <a href="https://example.com">External</a>
        <a href="http://example.com">HTTP</a>
        <a href="mailto:test@example.com">Email</a>
      </html>`,
    };
    const issues = checkDeadRoutes(files);
    expect(issues).toHaveLength(0);
  });

  it('ignores hash links (#)', () => {
    const files = {
      'index.html': '<html><a href="#section">Jump</a></html>',
    };
    const issues = checkDeadRoutes(files);
    expect(issues).toHaveLength(0);
  });
});

// ── checkConsoleErrors ──────────────────────────────────────────────

describe('checkConsoleErrors', () => {
  it('warns on JSON.parse without try/catch', () => {
    const files = {
      'app.js': 'const data = JSON.parse(input);',
    };
    const issues = checkConsoleErrors(files);
    expect(issues.length).toBeGreaterThanOrEqual(1);
    const jsonIssue = issues.find(
      (i) => i.rule === 'unhandled-error' && i.message.includes('JSON.parse'),
    );
    expect(jsonIssue).toBeDefined();
    expect(jsonIssue!.level).toBe('warning');
  });

  it('passes JSON.parse inside try/catch', () => {
    const files = {
      'app.js': `try {
  const data = JSON.parse(input);
} catch (e) {
  console.error(e);
}`,
    };
    const issues = checkConsoleErrors(files);
    const jsonIssues = issues.filter((i) => i.message.includes('JSON.parse'));
    expect(jsonIssues).toHaveLength(0);
  });

  it('warns on fetch without error handling', () => {
    const files = {
      'app.js': "fetch('/api/data').then(r => r.json()).then(d => render(d));",
    };
    const issues = checkConsoleErrors(files);
    const fetchIssue = issues.find(
      (i) => i.rule === 'unhandled-error' && i.message.includes('fetch'),
    );
    expect(fetchIssue).toBeDefined();
    expect(fetchIssue!.level).toBe('warning');
  });

  it('passes when fetch has .catch()', () => {
    const files = {
      'app.js':
        "fetch('/api/data').then(r => r.json()).catch(e => console.error(e));",
    };
    const issues = checkConsoleErrors(files);
    const fetchIssues = issues.filter((i) => i.message.includes('fetch'));
    expect(fetchIssues).toHaveLength(0);
  });

  it('passes when fetch is inside try/catch', () => {
    const files = {
      'app.js': `try {
  const res = await fetch('/api/data');
} catch (e) {
  console.error(e);
}`,
    };
    const issues = checkConsoleErrors(files);
    const fetchIssues = issues.filter((i) => i.message.includes('fetch'));
    expect(fetchIssues).toHaveLength(0);
  });

  it('warns on method chain on localStorage.getItem', () => {
    const files = {
      'app.js':
        "const items = localStorage.getItem('cart').split(',');",
    };
    const issues = checkConsoleErrors(files);
    const nullIssue = issues.find((i) => i.message.includes('getItem'));
    expect(nullIssue).toBeDefined();
    expect(nullIssue!.level).toBe('warning');
  });
});

// ── checkCssReferences ──────────────────────────────────────────────

describe('checkCssReferences', () => {
  it('detects missing stylesheet', () => {
    const files = {
      'index.html':
        '<html><head><link rel="stylesheet" href="missing.css"></head></html>',
    };
    const issues = checkCssReferences(files);
    expect(issues.length).toBe(1);
    expect(issues[0].level).toBe('error');
    expect(issues[0].rule).toBe('missing-css');
    expect(issues[0].message).toContain('missing.css');
  });

  it('passes when stylesheet exists', () => {
    const files = {
      'index.html':
        '<html><head><link rel="stylesheet" href="styles.css"></head></html>',
      'styles.css': 'body { margin: 0; }',
    };
    const issues = checkCssReferences(files);
    const cssIssues = issues.filter((i) => i.rule === 'missing-css');
    expect(cssIssues).toHaveLength(0);
  });

  it('detects missing script src', () => {
    const files = {
      'index.html':
        '<html><body><script src="missing.js"></script></body></html>',
    };
    const issues = checkCssReferences(files);
    expect(issues.length).toBe(1);
    expect(issues[0].rule).toBe('missing-script');
    expect(issues[0].message).toContain('missing.js');
  });

  it('passes when script src exists', () => {
    const files = {
      'index.html':
        '<html><body><script src="app.js"></script></body></html>',
      'app.js': 'console.log("ok");',
    };
    const issues = checkCssReferences(files);
    expect(issues).toHaveLength(0);
  });

  it('ignores CDN URLs', () => {
    const files = {
      'index.html': `<html>
        <head><link rel="stylesheet" href="https://cdn.example.com/style.css"></head>
        <body><script src="https://cdn.example.com/lib.js"></script></body>
      </html>`,
    };
    const issues = checkCssReferences(files);
    expect(issues).toHaveLength(0);
  });
});

// ── runSandboxValidation ────────────────────────────────────────────

describe('runSandboxValidation', () => {
  it('returns empty report for valid files', () => {
    // Suppress console.log for clean test output
    vi.spyOn(console, 'log').mockImplementation(() => {});

    const files = {
      'index.html':
        '<html><head><link rel="stylesheet" href="styles.css"></head><body><div id="app"></div><script src="app.js"></script></body></html>',
      'styles.css': '.container { display: flex; }',
      'app.js': "document.getElementById('app').textContent = 'Hello';",
    };
    const report = runSandboxValidation(files);
    expect(report.issues).toHaveLength(0);
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
    expect(report.passedRules.length).toBeGreaterThan(0);

    vi.restoreAllMocks();
  });

  it('aggregates issues from all rules', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});

    const files = {
      'index.html': `<html>
        <head><link rel="stylesheet" href="missing.css"></head>
        <body>
          <a href="gone.html">Broken link</a>
          <script src="missing.js"></script>
        </body>
      </html>`,
      'app.js': "import { foo } from './nonexistent';",
    };
    const report = runSandboxValidation(files);
    expect(report.issues.length).toBeGreaterThanOrEqual(3);

    // Should have errors from multiple rules
    const rules = new Set(report.issues.map((i) => i.rule));
    expect(rules.size).toBeGreaterThanOrEqual(2);

    vi.restoreAllMocks();
  });

  it('counts errors and warnings correctly', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});

    const files = {
      'index.html':
        '<html><body><a href="missing.html">Link</a></body></html>',
      'app.js': 'const data = JSON.parse(input);',
    };
    const report = runSandboxValidation(files);

    // dead-route is an error, JSON.parse without try/catch is a warning
    expect(report.errorCount).toBeGreaterThanOrEqual(1);
    expect(report.warningCount).toBeGreaterThanOrEqual(1);
    expect(report.errorCount + report.warningCount).toBe(report.issues.length);

    vi.restoreAllMocks();
  });

  it('lists passed rules', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});

    const files = {
      'index.html': '<html><body>Hello</body></html>',
    };
    const report = runSandboxValidation(files);

    // With no JS files and no broken refs, most rules should pass
    expect(report.passedRules.length).toBeGreaterThan(0);
    expect(report.passedRules).toContain('undefined-reference');

    vi.restoreAllMocks();
  });

  it('logs sandbox_validation_complete', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const files = {
      'index.html': '<html></html>',
    };
    runSandboxValidation(files);

    expect(logSpy).toHaveBeenCalledWith(
      'sandbox_validation_complete',
      expect.objectContaining({
        errorCount: expect.any(Number),
        warningCount: expect.any(Number),
      }),
    );

    vi.restoreAllMocks();
  });
});

// ── formatSandboxReport ─────────────────────────────────────────────

describe('formatSandboxReport', () => {
  it('formats a report with issues', () => {
    const report: SandboxReport = {
      issues: [
        {
          file: 'app.js',
          line: 5,
          level: 'error',
          rule: 'undefined-reference',
          message: "Import from './utils' — file 'utils.js' does not exist",
        },
        {
          file: 'app.js',
          line: 10,
          level: 'warning',
          rule: 'unhandled-error',
          message: 'JSON.parse() called without try/catch',
        },
      ],
      errorCount: 1,
      warningCount: 1,
      passedRules: ['dead-route', 'missing-css'],
    };
    const output = formatSandboxReport(report);
    expect(output).toContain('1 error(s)');
    expect(output).toContain('1 warning(s)');
    expect(output).toContain('app.js');
    expect(output).toContain('ERROR');
    expect(output).toContain('WARN');
    expect(output).toContain('undefined-reference');
    expect(output).toContain('dead-route');
  });

  it('shows "All checks passed" for clean reports', () => {
    const report: SandboxReport = {
      issues: [],
      errorCount: 0,
      warningCount: 0,
      passedRules: [
        'undefined-reference',
        'undefined-variable',
        'orphan-listener',
        'dead-route',
        'unhandled-error',
        'missing-css',
        'missing-script',
      ],
    };
    const output = formatSandboxReport(report);
    expect(output).toContain('All checks passed');
    expect(output).toContain('7 rules');
  });

  it('shows errors before warnings within a file group', () => {
    const report: SandboxReport = {
      issues: [
        {
          file: 'app.js',
          line: 20,
          level: 'warning',
          rule: 'unhandled-error',
          message: 'fetch() without .catch()',
        },
        {
          file: 'app.js',
          line: 3,
          level: 'error',
          rule: 'undefined-reference',
          message: 'Missing import',
        },
      ],
      errorCount: 1,
      warningCount: 1,
      passedRules: [],
    };
    const output = formatSandboxReport(report);
    const errorPos = output.indexOf('ERROR');
    const warnPos = output.indexOf('WARN');
    expect(errorPos).toBeLessThan(warnPos);
  });
});
