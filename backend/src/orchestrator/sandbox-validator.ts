/**
 * sandbox-validator.ts — Deep static analysis for generated app files.
 *
 * Runs after the structural validator and before the Gemini pass.
 * Uses heuristic regex-based analysis (no AST parser) to catch common
 * runtime errors in generated single-page apps: broken imports, orphaned
 * event listeners, dead routes, unhandled errors, and missing assets.
 *
 * Assumptions:
 * - Generated apps use vanilla JS with ES module imports or script tags.
 * - File paths in the files map are relative (e.g., "app.js", "styles.css").
 * - External URLs (http/https/mailto) are intentionally excluded from checks.
 */

export type SandboxIssueLevel = 'error' | 'warning';

export interface SandboxIssue {
  file: string;
  line: number; // Approximate line number (0 if unknown)
  level: SandboxIssueLevel;
  rule: string; // Rule identifier (e.g., 'undefined-reference', 'unused-import')
  message: string; // Human-readable description
}

export interface SandboxReport {
  issues: SandboxIssue[];
  errorCount: number;
  warningCount: number;
  passedRules: string[]; // Rules that were checked and found no issues
}

// ── Helpers ──────────────────────────────────────────────────────────

function isJsFile(path: string): boolean {
  return /\.(js|jsx|ts|tsx|mjs)$/.test(path);
}

function isHtmlFile(path: string): boolean {
  return /\.html?$/.test(path);
}

function isCssFile(path: string): boolean {
  return /\.css$/.test(path);
}

function isExternalUrl(url: string): boolean {
  return /^(https?:|mailto:|#|\/\/)/.test(url.trim());
}

/** Return the 1-based line number where `index` falls within `text`. */
function lineNumberAt(text: string, index: number): number {
  if (index <= 0) return 1;
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

/**
 * Normalise an import path to match keys in the files map.
 * Strips leading "./" and appends ".js" when no extension is present.
 */
function normaliseImportPath(raw: string): string {
  let p = raw.replace(/^\.\//, '');
  if (!/\.\w+$/.test(p)) p += '.js';
  return p;
}

// ── Rule: Undefined References ──────────────────────────────────────

export function checkUndefinedReferences(
  files: Record<string, string>,
): SandboxIssue[] {
  const issues: SandboxIssue[] = [];
  const filePaths = new Set(Object.keys(files));

  // Pre-compute exports per JS file.
  const exportsMap = new Map<string, Set<string>>();
  for (const [path, content] of Object.entries(files)) {
    if (!isJsFile(path)) continue;
    const exports = new Set<string>();

    // export function X  /  export class X  /  export const X
    for (const m of content.matchAll(
      /export\s+(?:function|class|const|let|var)\s+(\w+)/g,
    )) {
      exports.add(m[1]);
    }
    // export { A, B, C }
    for (const m of content.matchAll(/export\s*\{([^}]+)\}/g)) {
      for (const name of m[1].split(',')) {
        const trimmed = name.trim().split(/\s+as\s+/)[0].trim();
        if (trimmed) exports.add(trimmed);
      }
    }
    // export default
    if (/export\s+default\b/.test(content)) {
      exports.add('default');
    }

    exportsMap.set(path, exports);
  }

  for (const [filePath, content] of Object.entries(files)) {
    if (!isJsFile(filePath)) continue;

    // Match: import { A, B } from './file'  |  import X from './file'
    const importRegex =
      /import\s+(?:(\w+)|(?:\{([^}]+)\}))\s+from\s+['"](\.[^'"]+)['"]/g;

    for (const match of content.matchAll(importRegex)) {
      const defaultImport = match[1]; // default import name
      const namedImports = match[2]; // "A, B" from { A, B }
      const rawPath = match[3];
      const resolved = normaliseImportPath(rawPath);

      const matchIndex = match.index ?? 0;
      const line = lineNumberAt(content, matchIndex);

      // Check file exists
      if (!filePaths.has(resolved)) {
        issues.push({
          file: filePath,
          line,
          level: 'error',
          rule: 'undefined-reference',
          message: `Import from '${rawPath}' — file '${resolved}' does not exist`,
        });
        continue; // Can't check named exports if file is missing
      }

      const targetExports = exportsMap.get(resolved);
      if (!targetExports) continue; // Target is non-JS (e.g., CSS import)

      // Check default import
      if (defaultImport && !targetExports.has('default')) {
        issues.push({
          file: filePath,
          line,
          level: 'error',
          rule: 'undefined-reference',
          message: `Default import '${defaultImport}' but '${resolved}' has no default export`,
        });
      }

      // Check named imports
      if (namedImports) {
        for (const raw of namedImports.split(',')) {
          const name = raw.trim().split(/\s+as\s+/)[0].trim();
          if (name && !targetExports.has(name)) {
            issues.push({
              file: filePath,
              line,
              level: 'error',
              rule: 'undefined-reference',
              message: `Named import '${name}' not exported from '${resolved}'`,
            });
          }
        }
      }
    }
  }

  return issues;
}

// ── Rule: Undefined Variables (DOM queries) ─────────────────────────

export function checkUndefinedVariables(
  files: Record<string, string>,
): SandboxIssue[] {
  const issues: SandboxIssue[] = [];

  // Collect all IDs from HTML files
  const htmlIds = new Set<string>();
  for (const [path, content] of Object.entries(files)) {
    if (!isHtmlFile(path)) continue;
    for (const m of content.matchAll(/id=["']([^"']+)["']/g)) {
      htmlIds.add(m[1]);
    }
  }

  // Collect all classes from CSS files
  const cssClasses = new Set<string>();
  for (const [path, content] of Object.entries(files)) {
    if (!isCssFile(path)) continue;
    for (const m of content.matchAll(/\.([a-zA-Z_][\w-]*)\s*[{,:\s]/g)) {
      cssClasses.add(m[1]);
    }
  }

  for (const [filePath, content] of Object.entries(files)) {
    if (!isJsFile(filePath)) continue;

    // getElementById('id') where ID not in HTML
    for (const m of content.matchAll(
      /getElementById\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    )) {
      const id = m[1];
      const line = lineNumberAt(content, m.index ?? 0);
      if (!htmlIds.has(id)) {
        issues.push({
          file: filePath,
          line,
          level: 'warning',
          rule: 'undefined-variable',
          message: `getElementById('${id}') — no element with id="${id}" found in HTML files`,
        });
      }
    }

    // querySelector('.class') where class not in CSS
    for (const m of content.matchAll(
      /querySelector(?:All)?\s*\(\s*['"]\.([a-zA-Z_][\w-]*)["']\s*\)/g,
    )) {
      const cls = m[1];
      const line = lineNumberAt(content, m.index ?? 0);
      if (!cssClasses.has(cls)) {
        issues.push({
          file: filePath,
          line,
          level: 'warning',
          rule: 'undefined-variable',
          message: `querySelector('.${cls}') — class '.${cls}' not found in any CSS file`,
        });
      }
    }
  }

  return issues;
}

// ── Rule: Orphan Event Listeners ────────────────────────────────────

export function checkEventListenerTargets(
  files: Record<string, string>,
): SandboxIssue[] {
  const issues: SandboxIssue[] = [];

  // Collect all IDs from HTML files
  const htmlIds = new Set<string>();
  for (const [path, content] of Object.entries(files)) {
    if (!isHtmlFile(path)) continue;
    for (const m of content.matchAll(/id=["']([^"']+)["']/g)) {
      htmlIds.add(m[1]);
    }
  }

  for (const [filePath, content] of Object.entries(files)) {
    if (!isJsFile(filePath)) continue;

    // Pattern: getElementById('x').addEventListener(...)
    const pattern =
      /getElementById\s*\(\s*['"]([^'"]+)['"]\s*\)\s*\.\s*addEventListener/g;
    for (const m of content.matchAll(pattern)) {
      const id = m[1];
      const line = lineNumberAt(content, m.index ?? 0);
      if (!htmlIds.has(id)) {
        issues.push({
          file: filePath,
          line,
          level: 'warning',
          rule: 'orphan-listener',
          message: `addEventListener on element '#${id}' — no element with id="${id}" in HTML`,
        });
      }
    }
  }

  return issues;
}

// ── Rule: Dead Routes ───────────────────────────────────────────────

export function checkDeadRoutes(
  files: Record<string, string>,
): SandboxIssue[] {
  const issues: SandboxIssue[] = [];
  const filePaths = new Set(Object.keys(files));

  for (const [filePath, content] of Object.entries(files)) {
    if (!isHtmlFile(filePath)) continue;

    // Match href="..." and href='...'
    for (const m of content.matchAll(/href=["']([^"']+)["']/g)) {
      const href = m[1].trim();

      // Skip external, hash, mailto, and fragment-only links
      if (isExternalUrl(href)) continue;

      // Normalise: strip leading "./"
      const resolved = href.replace(/^\.\//, '');

      const line = lineNumberAt(content, m.index ?? 0);
      if (!filePaths.has(resolved)) {
        issues.push({
          file: filePath,
          line,
          level: 'error',
          rule: 'dead-route',
          message: `href="${href}" references '${resolved}' which does not exist`,
        });
      }
    }
  }

  return issues;
}

// ── Rule: Console Errors (risky patterns) ───────────────────────────

export function checkConsoleErrors(
  files: Record<string, string>,
): SandboxIssue[] {
  const issues: SandboxIssue[] = [];

  for (const [filePath, content] of Object.entries(files)) {
    if (!isJsFile(filePath)) continue;

    const lines = content.split('\n');

    // Track try block depth per line
    const tryDepths: number[] = [];
    let depth = 0;
    for (const line of lines) {
      // Simple heuristic: count try { and } catch to track nesting
      if (/\btry\s*\{/.test(line)) depth++;
      if (/\}\s*catch\s*/.test(line)) depth = Math.max(0, depth - 1);
      tryDepths.push(depth);
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const lineNum = i + 1;

      // JSON.parse without try/catch
      if (/JSON\.parse\s*\(/.test(line) && tryDepths[i] === 0) {
        issues.push({
          file: filePath,
          line: lineNum,
          level: 'warning',
          rule: 'unhandled-error',
          message:
            'JSON.parse() called without try/catch — will throw on invalid input',
        });
      }

      // fetch() without error handling
      if (/\bfetch\s*\(/.test(line) && tryDepths[i] === 0) {
        // Look ahead a few lines for .catch or .then(...).catch
        const lookahead = lines.slice(i, Math.min(i + 5, lines.length)).join(' ');
        if (!/\.catch\s*\(/.test(lookahead) && !/\}\s*catch\s*/.test(lookahead)) {
          issues.push({
            file: filePath,
            line: lineNum,
            level: 'warning',
            rule: 'unhandled-error',
            message:
              'fetch() called without .catch() or try/catch — network errors will be unhandled',
          });
        }
      }

      // Chained call on potentially null return (e.g., localStorage.getItem(...).split(...))
      if (
        /localStorage\.getItem\s*\([^)]*\)\s*\./.test(line) ||
        /sessionStorage\.getItem\s*\([^)]*\)\s*\./.test(line)
      ) {
        issues.push({
          file: filePath,
          line: lineNum,
          level: 'warning',
          rule: 'unhandled-error',
          message:
            'Method chained on getItem() which may return null — will throw TypeError',
        });
      }
    }
  }

  return issues;
}

// ── Rule: CSS / Script References ───────────────────────────────────

export function checkCssReferences(
  files: Record<string, string>,
): SandboxIssue[] {
  const issues: SandboxIssue[] = [];
  const filePaths = new Set(Object.keys(files));

  for (const [filePath, content] of Object.entries(files)) {
    if (!isHtmlFile(filePath)) continue;

    // <link rel="stylesheet" href="...">
    for (const m of content.matchAll(
      /<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/gi,
    )) {
      const href = m[1].replace(/^\.\//, '');
      const line = lineNumberAt(content, m.index ?? 0);
      if (!isExternalUrl(href) && !filePaths.has(href)) {
        issues.push({
          file: filePath,
          line,
          level: 'error',
          rule: 'missing-css',
          message: `<link href="${href}"> — stylesheet file does not exist`,
        });
      }
    }

    // Also match when href comes before rel
    for (const m of content.matchAll(
      /<link[^>]+href=["']([^"']+)["'][^>]+rel=["']stylesheet["']/gi,
    )) {
      const href = m[1].replace(/^\.\//, '');
      const line = lineNumberAt(content, m.index ?? 0);
      if (!isExternalUrl(href) && !filePaths.has(href)) {
        // Avoid duplicate if already caught above
        const alreadyReported = issues.some(
          (iss) =>
            iss.file === filePath &&
            iss.rule === 'missing-css' &&
            iss.message.includes(href),
        );
        if (!alreadyReported) {
          issues.push({
            file: filePath,
            line,
            level: 'error',
            rule: 'missing-css',
            message: `<link href="${href}"> — stylesheet file does not exist`,
          });
        }
      }
    }

    // <script src="...">
    for (const m of content.matchAll(
      /<script[^>]+src=["']([^"']+)["']/gi,
    )) {
      const src = m[1].replace(/^\.\//, '');
      const line = lineNumberAt(content, m.index ?? 0);
      if (!isExternalUrl(src) && !filePaths.has(src)) {
        issues.push({
          file: filePath,
          line,
          level: 'error',
          rule: 'missing-script',
          message: `<script src="${src}"> — script file does not exist`,
        });
      }
    }
  }

  return issues;
}

// ── Main Entry Point ────────────────────────────────────────────────

const ALL_RULES = [
  'undefined-reference',
  'undefined-variable',
  'orphan-listener',
  'dead-route',
  'unhandled-error',
  'missing-css',
  'missing-script',
] as const;

export function runSandboxValidation(
  files: Record<string, string>,
): SandboxReport {
  const allIssues: SandboxIssue[] = [
    ...checkUndefinedReferences(files),
    ...checkUndefinedVariables(files),
    ...checkEventListenerTargets(files),
    ...checkDeadRoutes(files),
    ...checkConsoleErrors(files),
    ...checkCssReferences(files),
  ];

  const errorCount = allIssues.filter((i) => i.level === 'error').length;
  const warningCount = allIssues.filter((i) => i.level === 'warning').length;

  // Determine which rules passed (checked but found no issues)
  const failedRules = new Set(allIssues.map((i) => i.rule));
  const passedRules = ALL_RULES.filter((r) => !failedRules.has(r));

  // Observability: log completion
  console.log('sandbox_validation_complete', {
    errorCount,
    warningCount,
    failedRules: [...failedRules],
    passedRules,
  });

  return {
    issues: allIssues,
    errorCount,
    warningCount,
    passedRules: [...passedRules],
  };
}

// ── Report Formatter ────────────────────────────────────────────────

export function formatSandboxReport(report: SandboxReport): string {
  if (report.issues.length === 0) {
    return `Sandbox Validation: All checks passed (${report.passedRules.length} rules)`;
  }

  const lines: string[] = [];
  lines.push(
    `Sandbox Validation: ${report.errorCount} error(s), ${report.warningCount} warning(s)`,
  );
  lines.push('');

  // Group by file
  const byFile = new Map<string, SandboxIssue[]>();
  for (const issue of report.issues) {
    const existing = byFile.get(issue.file) || [];
    existing.push(issue);
    byFile.set(issue.file, existing);
  }

  for (const [file, fileIssues] of byFile) {
    lines.push(`  ${file}:`);
    // Errors first, then warnings
    const sorted = [...fileIssues].sort((a, b) => {
      if (a.level === 'error' && b.level === 'warning') return -1;
      if (a.level === 'warning' && b.level === 'error') return 1;
      return a.line - b.line;
    });
    for (const issue of sorted) {
      const prefix = issue.level === 'error' ? 'ERROR' : 'WARN';
      const lineRef = issue.line > 0 ? `:${issue.line}` : '';
      lines.push(`    [${prefix}] ${issue.rule}${lineRef} — ${issue.message}`);
    }
  }

  lines.push('');
  if (report.passedRules.length > 0) {
    lines.push(`  Passed: ${report.passedRules.join(', ')}`);
  }

  return lines.join('\n');
}
