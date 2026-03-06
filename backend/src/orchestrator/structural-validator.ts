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

export type IssueType = 'missing_file_ref' | 'missing_route_handler';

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
      // Collect all href="#route" values from the full set of JS/HTML files
      // (only check route coverage in JS files that contain onhashchange or router logic)
      const navRoutes = [...content.matchAll(/href=["']#([a-zA-Z0-9_-]+)["']/g)].map(m => m[1]);
      if (navRoutes.length > 0 && content.includes('onhashchange')) {
        for (const route of navRoutes) {
          // A handler exists if the route appears in a hash comparison or switch case context
          // (not just as an href attribute in the nav itself)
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
  }

  return issues;
}
