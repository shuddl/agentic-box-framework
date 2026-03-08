/**
 * structural-validator.ts — Deterministic structural checks on generated app files.
 *
 * These checks are binary and cheap — they use regex on the file text, not a
 * full AST parser. They catch the most common Claude generation errors:
 *   1. Script/import references to files that don't exist in the generated set
 *   2. Hash routes referenced in nav but missing from the route handler
 *
 * Assumption: apps use hash-based routing (window.location.hash / href="#route").
 * CSS @import and url() references are not checked (CDN links are common).
 */

export type IssueType =
  | 'missing_file_ref'
  | 'missing_route_handler'
  | 'missing_css_ref'
  | 'undefined_handler'
  | 'duplicate_function'
  | 'empty_function';

export interface ValidationIssue {
  file: string;
  type: IssueType;
  detail: string;
}

export interface EndpointDef {
  method: string;
  path: string;
}

export function validateStructure(
  files: Record<string, string>,
  _endpoints: EndpointDef[]
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const filePaths = new Set(Object.keys(files));

  for (const [filePath, content] of Object.entries(files)) {
    // --- Check 1: <script src="..."> references ---
    const scriptSrcRefs = [...content.matchAll(/<script[^>]+src=["']([^"']+\.js)["']/gi)];
    for (const match of scriptSrcRefs) {
      const ref = match[1].replace(/^\.\//, '');
      if (!ref.startsWith('http') && !filePaths.has(ref)) {
        issues.push({ file: filePath, type: 'missing_file_ref', detail: `<script src="${ref}"> — file not generated` });
      }
    }

    // --- Check 2: ES module imports ---
    const importRefs = [...content.matchAll(/(?:import|require)\s*(?:\{[^}]*\}|\w+)\s*from\s*['"](\.[^'"]+)['"]/g)];
    for (const match of importRefs) {
      let ref = match[1].replace(/^\.\//, '');
      // Add .js if no extension
      if (!ref.includes('.')) ref = ref + '.js';
      if (!filePaths.has(ref)) {
        issues.push({ file: filePath, type: 'missing_file_ref', detail: `import from '${match[1]}' — file not generated` });
      }
    }

    // --- Check 3: hash routes in nav vs route handlers ---
    if (filePath.endsWith('.js') || filePath.endsWith('.html')) {
      const navRoutes = [...content.matchAll(/href=["']#([a-zA-Z0-9_-]+)["']/g)].map(m => m[1]);
      if (navRoutes.length > 0 && content.includes('onhashchange')) {
        for (const route of navRoutes) {
          const handlerPattern = new RegExp(
            `hash[^'"]*['"\`]#?${route}['"\`]` +
            `|['"\`]#?${route}['"\`][^'"]*hash` +
            `|case\\s+['"\`]#?${route}['"\`]`
          );
          if (!handlerPattern.test(content)) {
            issues.push({
              file: filePath,
              type: 'missing_route_handler',
              detail: `Route #${route} is in nav but has no handler in ${filePath}`,
            });
          }
        }
      }
    }

    // --- Check 4: <link href="x.css"> references ---
    if (filePath.endsWith('.html')) {
      const cssRefs = [...content.matchAll(/<link[^>]+href=["']([^"']+\.css)["']/gi)];
      for (const match of cssRefs) {
        const ref = match[1].replace(/^\.\//, '');
        if (!ref.startsWith('http') && !filePaths.has(ref)) {
          issues.push({ file: filePath, type: 'missing_css_ref', detail: `<link href="${ref}"> — CSS file not generated` });
        }
      }
    }

    // --- Check 5: undefined function calls in event handlers ---
    if (filePath.endsWith('.html')) {
      // Collect all function names defined across the entire file set
      const allDefinedFns = new Set<string>();
      for (const src of Object.values(files)) {
        const defs = src.matchAll(/(?:function\s+(\w+)|(?:const|let|var)\s+(\w+)\s*=\s*(?:function|\([^)]*\)\s*=>|\w+\s*=>))/g);
        for (const d of defs) allDefinedFns.add(d[1] || d[2]);
      }
      // Check onclick="fn()" and similar inline handlers
      const inlineHandlers = [...content.matchAll(/\bon\w+=["'](\w+)\s*\(/g)];
      for (const match of inlineHandlers) {
        const fn = match[1];
        // Skip built-in globals and common browser APIs
        if (['alert', 'confirm', 'prompt', 'console', 'window', 'document', 'history', 'location', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'fetch', 'event', 'this', 'return'].includes(fn)) continue;
        if (!allDefinedFns.has(fn)) {
          issues.push({ file: filePath, type: 'undefined_handler', detail: `onclick/handler calls ${fn}() — not defined in any generated file` });
        }
      }
    }

    // --- Check 6: duplicate function definitions in same file ---
    if (filePath.endsWith('.js') || filePath.endsWith('.html')) {
      const fnDefs = [...content.matchAll(/function\s+(\w+)\s*\(/g)];
      const seen = new Set<string>();
      for (const match of fnDefs) {
        if (seen.has(match[1])) {
          issues.push({ file: filePath, type: 'duplicate_function', detail: `function ${match[1]}() defined multiple times` });
        }
        seen.add(match[1]);
      }
    }

    // --- Check 7: empty function bodies (Claude "I'll do this later" pattern) ---
    if (filePath.endsWith('.js') || filePath.endsWith('.html')) {
      const emptyFns = [...content.matchAll(/function\s+(\w+)\s*\([^)]*\)\s*\{\s*\}/g)];
      for (const match of emptyFns) {
        issues.push({ file: filePath, type: 'empty_function', detail: `function ${match[1]}() has empty body — likely placeholder` });
      }
    }
  }

  return issues;
}
