# Build Engine Quality — Plan A Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the single-shot `build_frontend` Claude call with a five-pass, never-fail pipeline (Architect → Topological Builder → Structural Validator → Repair → Gemini Review), and rewrite the iterative update to use dependency-chain regeneration instead of full-file concatenation.

**Architecture:** Three new utility files (`topo-sort.ts`, `structural-validator.ts`, `build-pipeline.ts`) are extracted from `TaskOrchestrator.ts` to keep things testable. The pipeline is dependency-injected — it receives `callClaude` and `callGemini` as parameters, so tests can mock them without instantiating the Durable Object. The `build_frontend` handler and `handleIterativeUpdate` in `TaskOrchestrator.ts` are replaced to call the new pipeline. The never-fail cascade (Attempt 2: simpler structure, Attempt 3: strip optional features) re-calls the same pipeline with modified inputs.

**Tech Stack:** Cloudflare Workers Durable Objects, TypeScript, Anthropic API (`claude-opus-4-6`), Google Generative Language API (`gemini-2.0-flash`). Tests run with Vitest from the repo root.

**Design doc:** `docs/plans/2026-03-05-build-engine-quality-design.md`

---

## Task 1: Topological sort utility

**Files:**
- Create: `backend/src/orchestrator/topo-sort.ts`
- Create: `backend/src/orchestrator/topo-sort.test.ts`

**Step 1: Write the failing test**

Create `backend/src/orchestrator/topo-sort.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { topoSort, ManifestFile } from './topo-sort';

describe('topoSort', () => {
  it('returns a single file with no deps in one wave', () => {
    const files: ManifestFile[] = [
      { path: 'index.html', purpose: 'shell', exports: [], dependencies: [], roughLineCount: 40 },
    ];
    expect(topoSort(files)).toEqual([['index.html']]);
  });

  it('returns leaf files first, then dependents', () => {
    const files: ManifestFile[] = [
      { path: 'app.js', purpose: 'router', exports: ['init'], dependencies: ['data.js', 'styles.css'], roughLineCount: 100 },
      { path: 'data.js', purpose: 'data layer', exports: ['getAll', 'create'], dependencies: [], roughLineCount: 60 },
      { path: 'styles.css', purpose: 'styles', exports: [], dependencies: [], roughLineCount: 80 },
    ];
    const waves = topoSort(files);
    // Wave 0: leaves (data.js and styles.css), Wave 1: app.js
    expect(waves[0]).toContain('data.js');
    expect(waves[0]).toContain('styles.css');
    expect(waves[1]).toEqual(['app.js']);
  });

  it('handles a 3-level chain', () => {
    const files: ManifestFile[] = [
      { path: 'a.js', purpose: 'a', exports: [], dependencies: [], roughLineCount: 10 },
      { path: 'b.js', purpose: 'b', exports: [], dependencies: ['a.js'], roughLineCount: 10 },
      { path: 'c.js', purpose: 'c', exports: [], dependencies: ['b.js'], roughLineCount: 10 },
    ];
    const waves = topoSort(files);
    expect(waves).toHaveLength(3);
    expect(waves[0]).toEqual(['a.js']);
    expect(waves[1]).toEqual(['b.js']);
    expect(waves[2]).toEqual(['c.js']);
  });

  it('ignores dependencies on files not in the manifest', () => {
    // Claude may list a dep that is external (e.g. a CDN). Don't crash.
    const files: ManifestFile[] = [
      { path: 'app.js', purpose: 'app', exports: [], dependencies: ['missing.js'], roughLineCount: 20 },
    ];
    expect(() => topoSort(files)).not.toThrow();
    expect(topoSort(files)).toEqual([['app.js']]);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete" && npx vitest run backend/src/orchestrator/topo-sort.test.ts`
Expected: FAIL — `Cannot find module './topo-sort'`

**Step 3: Implement topo-sort.ts**

Create `backend/src/orchestrator/topo-sort.ts`:

```typescript
/**
 * topo-sort.ts — Topological sort for file dependency graphs.
 *
 * Produces an ordered array of "waves" — each wave is a set of file paths
 * that can be generated concurrently because none depend on each other.
 * Files in wave N may depend on files in waves 0..N-1.
 *
 * Files whose declared dependencies are not in the manifest are treated as
 * having no in-manifest dependencies (external CDN refs, etc.).
 */

export interface ManifestFile {
  path: string;
  purpose: string;
  exports: string[];
  dependencies: string[];
  roughLineCount: number;
}

export function topoSort(files: ManifestFile[]): string[][] {
  const paths = new Set(files.map(f => f.path));

  // Filter deps to only those that exist in the manifest
  const inDegree = new Map<string, number>();
  const adjList = new Map<string, string[]>(); // path → files that depend on it

  for (const f of files) {
    if (!inDegree.has(f.path)) inDegree.set(f.path, 0);
    if (!adjList.has(f.path)) adjList.set(f.path, []);
  }

  for (const f of files) {
    for (const dep of f.dependencies) {
      if (!paths.has(dep)) continue; // ignore external deps
      inDegree.set(f.path, (inDegree.get(f.path) ?? 0) + 1);
      adjList.get(dep)!.push(f.path);
    }
  }

  const waves: string[][] = [];
  let remaining = new Set(files.map(f => f.path));

  while (remaining.size > 0) {
    const wave = [...remaining].filter(p => (inDegree.get(p) ?? 0) === 0);
    if (wave.length === 0) {
      // Cycle detected — break it by including all remaining files in one wave
      waves.push([...remaining]);
      break;
    }
    waves.push(wave);
    for (const p of wave) {
      remaining.delete(p);
      for (const dependent of (adjList.get(p) ?? [])) {
        inDegree.set(dependent, (inDegree.get(dependent) ?? 1) - 1);
      }
    }
  }

  return waves;
}
```

**Step 4: Run test to verify it passes**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete" && npx vitest run backend/src/orchestrator/topo-sort.test.ts`
Expected: PASS — 4 tests pass

**Step 5: Commit**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
git add backend/src/orchestrator/topo-sort.ts backend/src/orchestrator/topo-sort.test.ts
git commit -m "feat(build): topological sort utility for dependency-ordered file generation"
```

---

## Task 2: Structural validator

**Files:**
- Create: `backend/src/orchestrator/structural-validator.ts`
- Create: `backend/src/orchestrator/structural-validator.test.ts`

**Step 1: Write the failing test**

Create `backend/src/orchestrator/structural-validator.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { validateStructure, ValidationIssue } from './structural-validator';

describe('validateStructure', () => {
  it('returns no issues for a clean single-file app', () => {
    const files = {
      'index.html': '<html><script src="app.js"></script></html>',
      'app.js': 'function init() {} init();',
    };
    const issues = validateStructure(files, []);
    expect(issues).toHaveLength(0);
  });

  it('flags a script src that references a missing file', () => {
    const files = {
      'index.html': '<html><script src="missing.js"></script></html>',
    };
    const issues = validateStructure(files, []);
    const filenames = issues.map(i => i.detail);
    expect(filenames.some(d => d.includes('missing.js'))).toBe(true);
  });

  it('flags a JS import of a missing file', () => {
    const files = {
      'app.js': "import { foo } from './data.js';",
    };
    const issues = validateStructure(files, []);
    expect(issues.some(i => i.detail.includes('data.js'))).toBe(true);
  });

  it('does not flag imports of files that exist', () => {
    const files = {
      'app.js': "import { foo } from './data.js'; foo();",
      'data.js': 'export function foo() {}',
    };
    const issues = validateStructure(files, []);
    expect(issues).toHaveLength(0);
  });

  it('flags a route in nav with no handler', () => {
    const files = {
      'app.js': `
        document.querySelector('nav').innerHTML = '<a href="#dashboard">Dashboard</a><a href="#settings">Settings</a>';
        function showDashboard() {}
        window.onhashchange = () => { if (location.hash === '#dashboard') showDashboard(); };
      `,
    };
    // #settings is in nav but has no handler
    const issues = validateStructure(files, []);
    expect(issues.some(i => i.type === 'missing_route_handler' && i.detail.includes('settings'))).toBe(true);
  });

  it('does not flag routes that have handlers', () => {
    const files = {
      'app.js': `
        document.querySelector('nav').innerHTML = '<a href="#home">Home</a>';
        function showHome() {}
        window.onhashchange = () => { if (location.hash === '#home') showHome(); };
      `,
    };
    const issues = validateStructure(files, []);
    const routeIssues = issues.filter(i => i.type === 'missing_route_handler');
    expect(routeIssues).toHaveLength(0);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete" && npx vitest run backend/src/orchestrator/structural-validator.test.ts`
Expected: FAIL — module not found

**Step 3: Implement structural-validator.ts**

Create `backend/src/orchestrator/structural-validator.ts`:

```typescript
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
          // A handler exists if the hash string appears in an if/case/switch near a function call
          const handlerPattern = new RegExp(`['"\`]#?${route}['"\`]`);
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
```

**Step 4: Run test to verify it passes**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete" && npx vitest run backend/src/orchestrator/structural-validator.test.ts`
Expected: PASS — 6 tests pass

**Step 5: Commit**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
git add backend/src/orchestrator/structural-validator.ts backend/src/orchestrator/structural-validator.test.ts
git commit -m "feat(build): deterministic structural validator — missing file refs and route handlers"
```

---

## Task 3: Build pipeline — types and Architect pass (Pass 1)

**Files:**
- Create: `backend/src/orchestrator/build-pipeline.ts`

The pipeline is a standalone function that receives Claude/Gemini callers as dependencies (no DO required for testing). This task creates the file and implements Pass 1 only.

**Step 1: Create build-pipeline.ts with the Architect pass**

Create `backend/src/orchestrator/build-pipeline.ts`:

```typescript
/**
 * build-pipeline.ts — Five-pass build pipeline for build_frontend.
 *
 * Passes:
 *   1. Architect  — Claude generates a file manifest with dependency graph (Opus, ~2K tokens)
 *   2. Builder    — Each file generated independently in topological waves (Opus, full context)
 *   3. Validator  — Deterministic structural check (free)
 *   4. Repair     — Only broken files re-prompted with specific errors (Opus, max 2 iterations)
 *   5. Gemini     — Holistic UX/quality review, non-blocking (Gemini 2.0 Flash)
 *
 * Never-fail cascade: if repair exhausts iterations, the caller retries with
 * simplified inputs (Attempt 2: simpler structure, Attempt 3: strip optional features).
 * The pipeline itself always returns whatever it produced — the cascade logic lives
 * in the TaskOrchestrator build_frontend handler.
 *
 * Dependency injection: callClaude and callGemini are passed in so the pipeline
 * can be tested without instantiating the Durable Object.
 */

import { topoSort, ManifestFile } from './topo-sort';
import { validateStructure, ValidationIssue } from './structural-validator';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BuildPipelineParams {
  /** Full PRD as JSON string */
  prd: string;
  /** Pages spec — one line per page from intake state */
  pagesSpec: string;
  /** Runtime config JSON if build_backend ran, else null */
  runtimeConfig: string | null;
  /** Design token block injected from intake state */
  designTokenBlock: string;
  /** Brand kit block injected if user uploaded a logo */
  brandKitBlock: string;
  /** Original user instruction */
  instruction: string;
  /** Step description from the plan */
  stepDescription: string;
  /** Cascade attempt number: 1 = full, 2 = simpler structure, 3 = core only */
  attempt?: number;
  /** Claude caller — injected from TaskOrchestrator.claude() */
  callClaude: (prompt: string, maxTokens: number) => Promise<{ text: string }>;
  /** Gemini caller — injected from TaskOrchestrator.callGemini() */
  callGemini: (prompt: string, maxTokens?: number) => Promise<{ text: string }>;
  /** SSE broadcaster — injected from TaskOrchestrator.broadcast() */
  broadcast: (event: string, data: unknown) => void;
}

export interface BuildResult {
  /** Map of file path → full file content */
  files: Record<string, string>;
  /** Manifest array from Pass 1 */
  manifest: ManifestFile[];
  /** Any remaining validation issues after repair (should be empty for success) */
  remainingIssues: ValidationIssue[];
}

// ---------------------------------------------------------------------------
// Pass 1: Architect
// ---------------------------------------------------------------------------

const ARCHITECT_PROMPT = (params: BuildPipelineParams) => `You are architecting a web application. Your job is to design the FILE STRUCTURE ONLY — do NOT write any code yet.

APP SPECIFICATION:
${params.prd}

PAGES AND SECTIONS:
${params.pagesSpec}

ORIGINAL REQUEST: ${params.instruction}
BUILD STEP: ${params.stepDescription}
${params.attempt === 2 ? '\nCONSTRAINT: Use a SIMPLE, FLAT file structure. Maximum 4 files. Minimal interdependencies.\n' : ''}
${params.attempt === 3 ? '\nCONSTRAINT: Core functionality ONLY. No auth, no payments, no realtime, no file uploads. Simple CRUD app.\n' : ''}

Return ONLY valid JSON — an array of file objects:
[
  {
    "path": "index.html",
    "purpose": "App shell — loads router, renders navigation and page container",
    "exports": [],
    "dependencies": ["styles.css", "app.js"],
    "roughLineCount": 60
  },
  {
    "path": "styles.css",
    "purpose": "Global styles and design tokens",
    "exports": [],
    "dependencies": [],
    "roughLineCount": 120
  },
  {
    "path": "data.js",
    "purpose": "Data layer — localStorage or fetch() CRUD for all entities",
    "exports": ["getAll", "getById", "create", "update", "remove"],
    "dependencies": [],
    "roughLineCount": 80
  },
  {
    "path": "app.js",
    "purpose": "Router and page rendering — imports from data.js",
    "exports": [],
    "dependencies": ["data.js"],
    "roughLineCount": 200
  }
]

RULES:
- List ALL files the app needs (HTML, CSS, JS)
- dependencies[] must only reference other files in this manifest
- exports[] lists the function/variable names this file exports
- roughLineCount is your estimate — used for token budgeting
- Return ONLY the JSON array, no explanation, no markdown`;

export async function runArchitectPass(params: BuildPipelineParams): Promise<ManifestFile[]> {
  const prompt = ARCHITECT_PROMPT(params);
  const response = await params.callClaude(prompt, 2000);

  // Strip markdown code fences if present
  const jsonText = response.text
    .replace(/^```(?:json)?\s*/m, '')
    .replace(/\s*```\s*$/m, '')
    .trim();

  let manifest: ManifestFile[];
  try {
    manifest = JSON.parse(jsonText) as ManifestFile[];
  } catch {
    // Retry with a stricter prompt on parse failure
    const retryResponse = await params.callClaude(
      `Return ONLY a valid JSON array of file objects. No markdown, no explanation.\n\nOriginal request: ${params.instruction}\n\nMinimal structure:\n[{"path":"index.html","purpose":"app shell","exports":[],"dependencies":[],"roughLineCount":60},{"path":"app.js","purpose":"main app logic","exports":[],"dependencies":[],"roughLineCount":150}]`,
      1000
    );
    const retryText = retryResponse.text.replace(/^```(?:json)?\s*/m, '').replace(/\s*```\s*$/m, '').trim();
    manifest = JSON.parse(retryText) as ManifestFile[];
  }

  // Sanitize: ensure required fields
  return manifest.map(f => ({
    path: String(f.path || '').replace(/[^a-zA-Z0-9._/-]/g, ''),
    purpose: String(f.purpose || ''),
    exports: Array.isArray(f.exports) ? f.exports.map(String) : [],
    dependencies: Array.isArray(f.dependencies) ? f.dependencies.map(String) : [],
    roughLineCount: Number(f.roughLineCount || 100),
  })).filter(f => f.path);
}
```

**Step 2: TypeScript check**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend" && npx tsc --noEmit`
Expected: 0 errors

**Step 3: Commit**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
git add backend/src/orchestrator/build-pipeline.ts
git commit -m "feat(build): build pipeline — types, architect pass (Pass 1)"
```

---

## Task 4: Build pipeline — Builder pass (Pass 2)

**Files:**
- Modify: `backend/src/orchestrator/build-pipeline.ts`

**Step 1: Add the Builder pass to build-pipeline.ts**

Add this after `runArchitectPass`:

```typescript
// ---------------------------------------------------------------------------
// Pass 2: Builder — topological, concurrent Opus calls
// ---------------------------------------------------------------------------

const FILE_BUILDER_PROMPT = (
  file: ManifestFile,
  manifest: ManifestFile[],
  depContents: Record<string, string>,
  params: BuildPipelineParams
) => `You are writing ONE file for a web application. Write ONLY this file — complete, working code.

FILE TO WRITE: ${file.path}
PURPOSE: ${file.purpose}
EXPORTS (functions/variables this file must export): ${file.exports.join(', ') || 'none'}

FULL APP CONTEXT (all files in this app):
${manifest.map(f => `  ${f.path} — ${f.purpose} (exports: ${f.exports.join(', ') || 'none'})`).join('\n')}

${Object.keys(depContents).length > 0 ? `DEPENDENCY FILE CONTENTS (files this file imports from):
${Object.entries(depContents).map(([path, content]) => `--- ${path} ---\n${content}`).join('\n\n')}` : ''}

APP SPECIFICATION:
${params.prd}

ORIGINAL REQUEST: ${params.instruction}
${params.designTokenBlock}
${params.brandKitBlock}
${params.runtimeConfig ? `RUNTIME CONFIG (backend API):
${params.runtimeConfig}

IMPORTANT: Use fetch() for ALL data operations. Use the endpoints defined above.` : 'IMPORTANT: Use localStorage for ALL data operations.'}

RULES:
- Write COMPLETE code — no placeholders, no "// TODO", no "..."
- Match the exports[] list exactly — other files depend on these names
- Only import from files listed in the dependency contents above
- Mobile-responsive
- Return ONLY the file content — no explanation, no markdown fences

Write ${file.path} now:`;

// Max concurrent subrequests in a Cloudflare DO
const MAX_CONCURRENT = 6;

export async function runBuilderPass(
  manifest: ManifestFile[],
  params: BuildPipelineParams
): Promise<Record<string, string>> {
  const waves = topoSort(manifest);
  const generated: Record<string, string> = {};

  for (let waveIndex = 0; waveIndex < waves.length; waveIndex++) {
    const wave = waves[waveIndex];
    params.broadcast('step_progress', {
      subStep: 'building',
      wave: waveIndex + 1,
      totalWaves: waves.length,
      files: wave,
    });

    // Batch into sub-waves of MAX_CONCURRENT to respect DO subrequest limit
    for (let i = 0; i < wave.length; i += MAX_CONCURRENT) {
      const batch = wave.slice(i, i + MAX_CONCURRENT);
      const results = await Promise.all(
        batch.map(async (filePath) => {
          const file = manifest.find(f => f.path === filePath)!;

          // Collect already-generated dependency contents for context
          const depContents: Record<string, string> = {};
          for (const dep of file.dependencies) {
            if (generated[dep]) depContents[dep] = generated[dep];
          }

          const prompt = FILE_BUILDER_PROMPT(file, manifest, depContents, params);
          // Use full context window — each file gets its own budget
          const response = await params.callClaude(prompt, 16000);
          params.broadcast('step_progress', { subStep: 'file_complete', file: filePath });
          return { path: filePath, content: response.text };
        })
      );

      for (const { path, content } of results) {
        generated[path] = content;
      }
    }
  }

  return generated;
}
```

**Step 2: TypeScript check**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend" && npx tsc --noEmit`
Expected: 0 errors

**Step 3: Commit**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
git add backend/src/orchestrator/build-pipeline.ts
git commit -m "feat(build): builder pass (Pass 2) — topological waves, concurrent Opus per file"
```

---

## Task 5: Build pipeline — Validator, Repair, and Gemini passes (Passes 3–5)

**Files:**
- Modify: `backend/src/orchestrator/build-pipeline.ts`

**Step 1: Add validator, repair, and Gemini passes**

Add after `runBuilderPass`:

```typescript
// ---------------------------------------------------------------------------
// Pass 3: Validator (deterministic)
// ---------------------------------------------------------------------------

export function runValidatorPass(files: Record<string, string>): ValidationIssue[] {
  return validateStructure(files, []);
}

// ---------------------------------------------------------------------------
// Pass 4: Repair loop (max 2 iterations)
// ---------------------------------------------------------------------------

const REPAIR_PROMPT = (
  file: string,
  content: string,
  issues: ValidationIssue[],
  depContents: Record<string, string>
) => `A structural validator found issues in this generated file. Fix ONLY these specific issues.

FILE: ${file}
CURRENT CONTENT:
${content}

ISSUES TO FIX:
${issues.map(i => `- [${i.type}] ${i.detail}`).join('\n')}

${Object.keys(depContents).length > 0 ? `DEPENDENCY FILE CONTENTS (for reference):
${Object.entries(depContents).map(([p, c]) => `--- ${p} ---\n${c}`).join('\n\n')}` : ''}

Return ONLY the corrected file content. No explanation, no markdown fences.`;

export async function runRepairPass(
  files: Record<string, string>,
  issues: ValidationIssue[],
  manifest: ManifestFile[],
  params: BuildPipelineParams,
  maxIterations = 2
): Promise<{ files: Record<string, string>; remainingIssues: ValidationIssue[] }> {
  let currentFiles = { ...files };
  let currentIssues = issues;

  for (let iteration = 0; iteration < maxIterations && currentIssues.length > 0; iteration++) {
    // Group issues by file
    const byFile = new Map<string, ValidationIssue[]>();
    for (const issue of currentIssues) {
      if (!byFile.has(issue.file)) byFile.set(issue.file, []);
      byFile.get(issue.file)!.push(issue);
    }

    params.broadcast('step_progress', {
      subStep: 'repairing',
      iteration: iteration + 1,
      brokenFiles: [...byFile.keys()],
    });

    // Repair all broken files concurrently
    const repairs = await Promise.all(
      [...byFile.entries()].map(async ([filePath, fileIssues]) => {
        const fileManifest = manifest.find(f => f.path === filePath);
        const depContents: Record<string, string> = {};
        if (fileManifest) {
          for (const dep of fileManifest.dependencies) {
            if (currentFiles[dep]) depContents[dep] = currentFiles[dep];
          }
        }
        const prompt = REPAIR_PROMPT(filePath, currentFiles[filePath] || '', fileIssues, depContents);
        const response = await params.callClaude(prompt, 16000);
        return { path: filePath, content: response.text };
      })
    );

    for (const { path, content } of repairs) {
      currentFiles[path] = content;
    }

    currentIssues = runValidatorPass(currentFiles);
  }

  return { files: currentFiles, remainingIssues: currentIssues };
}

// ---------------------------------------------------------------------------
// Pass 5: Gemini holistic review (non-blocking)
// ---------------------------------------------------------------------------

const GEMINI_REVIEW_PROMPT = (files: Record<string, string>, prd: string) => `You are reviewing a generated web application for quality issues.

APP CODE:
${Object.entries(files).map(([path, content]) => `=== ${path} ===\n${content}`).join('\n\n')}

APP SPECIFICATION:
${prd}

Find ONLY high-confidence issues that will visibly harm the user experience:
- Forms with submit buttons but no error handling shown to the user
- Navigation links that go nowhere (href="#" with no handler)
- Empty states not handled (list page shows blank when no data)
- Features mentioned in the spec with no UI surface
- Pages that will break on mobile (fixed widths, overflow issues)

Return ONLY valid JSON — an array of issues (empty array if none):
[
  { "file": "app.js", "type": "missing_empty_state", "fix": "Add an empty state message when the invoices list is empty" }
]

If there are no significant issues, return: []`;

const GEMINI_FIX_PROMPT = (
  file: string,
  content: string,
  fix: string
) => `Fix this specific issue in the file below.

FILE: ${file}
ISSUE TO FIX: ${fix}

CURRENT CONTENT:
${content}

Return ONLY the corrected file content. No explanation, no markdown fences.`;

export async function runGeminiPass(
  files: Record<string, string>,
  manifest: ManifestFile[],
  params: BuildPipelineParams
): Promise<Record<string, string>> {
  try {
    params.broadcast('step_progress', { subStep: 'quality_review' });

    const reviewPrompt = GEMINI_REVIEW_PROMPT(files, params.prd);
    const response = await params.callGemini(reviewPrompt, 4096);

    const jsonText = response.text
      .replace(/^```(?:json)?\s*/m, '')
      .replace(/\s*```\s*$/m, '')
      .trim();

    let geminiIssues: Array<{ file: string; type: string; fix: string }>;
    try {
      geminiIssues = JSON.parse(jsonText) as Array<{ file: string; type: string; fix: string }>;
    } catch {
      console.log('gemini_review_parse_failed — shipping without Gemini fixes');
      return files;
    }

    if (!Array.isArray(geminiIssues) || geminiIssues.length === 0) return files;

    // Apply fixes concurrently
    const updatedFiles = { ...files };
    const fixes = geminiIssues.filter(i => updatedFiles[i.file]);
    const results = await Promise.all(
      fixes.map(async issue => {
        const prompt = GEMINI_FIX_PROMPT(issue.file, updatedFiles[issue.file], issue.fix);
        const fixResp = await params.callClaude(prompt, 16000);
        return { path: issue.file, content: fixResp.text };
      })
    );
    for (const { path, content } of results) {
      updatedFiles[path] = content;
    }

    console.log('gemini_review_applied', { fixes: fixes.length });
    return updatedFiles;
  } catch (err) {
    // Gemini is non-blocking — never fail the build
    console.log('gemini_review_error', { error: err instanceof Error ? err.message : 'unknown' });
    return files;
  }
}
```

**Step 2: TypeScript check**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend" && npx tsc --noEmit`
Expected: 0 errors

**Step 3: Commit**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
git add backend/src/orchestrator/build-pipeline.ts
git commit -m "feat(build): validator (Pass 3), repair loop (Pass 4), Gemini review (Pass 5)"
```

---

## Task 6: Build pipeline — orchestrating all passes into runBuildPipeline

**Files:**
- Modify: `backend/src/orchestrator/build-pipeline.ts`
- Create: `backend/src/orchestrator/build-pipeline.test.ts`

**Step 1: Add the main orchestrator function**

Add at the bottom of `backend/src/orchestrator/build-pipeline.ts`:

```typescript
// ---------------------------------------------------------------------------
// Main entry point: run all five passes
// ---------------------------------------------------------------------------

export async function runBuildPipeline(params: BuildPipelineParams): Promise<BuildResult> {
  params.broadcast('step_progress', { subStep: 'architecting' });

  // Pass 1: Architect
  const manifest = await runArchitectPass(params);

  params.broadcast('step_progress', {
    subStep: 'building',
    totalFiles: manifest.length,
    files: manifest.map(f => f.path),
  });

  // Pass 2: Builder
  let files = await runBuilderPass(manifest, params);

  // Pass 3: Validator
  const initialIssues = runValidatorPass(files);

  // Pass 4: Repair (if needed)
  let remainingIssues: ValidationIssue[] = [];
  if (initialIssues.length > 0) {
    const repairResult = await runRepairPass(files, initialIssues, manifest, params);
    files = repairResult.files;
    remainingIssues = repairResult.remainingIssues;
  }

  // Pass 5: Gemini (non-blocking — runs regardless of remaining issues)
  files = await runGeminiPass(files, manifest, params);

  return { files, manifest, remainingIssues };
}
```

**Step 2: Write the integration test**

Create `backend/src/orchestrator/build-pipeline.test.ts`:

```typescript
import { describe, it, expect, vi } from 'vitest';
import { runBuildPipeline, BuildPipelineParams } from './build-pipeline';

function makeMockClaude(responses: string[]) {
  let call = 0;
  return vi.fn(async (_prompt: string, _maxTokens: number) => {
    const text = responses[call] ?? responses[responses.length - 1];
    call++;
    return { text };
  });
}

const BASE_MANIFEST = JSON.stringify([
  { path: 'index.html', purpose: 'shell', exports: [], dependencies: [], roughLineCount: 40 },
  { path: 'app.js', purpose: 'app', exports: [], dependencies: [], roughLineCount: 80 },
]);

describe('runBuildPipeline', () => {
  it('returns files for a two-file app', async () => {
    const callClaude = makeMockClaude([
      BASE_MANIFEST,          // Pass 1: architect returns manifest
      '<html></html>',        // Pass 2: index.html
      'function init() {}',   // Pass 2: app.js
    ]);
    const callGemini = vi.fn(async () => ({ text: '[]' }));
    const broadcast = vi.fn();

    const params: BuildPipelineParams = {
      prd: '{"productName":"Test"}',
      pagesSpec: '',
      runtimeConfig: null,
      designTokenBlock: '',
      brandKitBlock: '',
      instruction: 'build a test app',
      stepDescription: 'build frontend',
      callClaude,
      callGemini,
      broadcast,
    };

    const result = await runBuildPipeline(params);
    expect(Object.keys(result.files)).toContain('index.html');
    expect(Object.keys(result.files)).toContain('app.js');
    expect(result.manifest).toHaveLength(2);
  });

  it('runs repair when validator finds issues', async () => {
    const brokenHtml = '<html><script src="missing.js"></script></html>';
    const fixedHtml = '<html><script src="app.js"></script></html>';
    const callClaude = makeMockClaude([
      BASE_MANIFEST,     // architect
      brokenHtml,        // index.html (broken)
      'function init(){}', // app.js (fine)
      fixedHtml,         // repair of index.html
    ]);
    const callGemini = vi.fn(async () => ({ text: '[]' }));
    const broadcast = vi.fn();

    const result = await runBuildPipeline({
      prd: '{}', pagesSpec: '', runtimeConfig: null,
      designTokenBlock: '', brandKitBlock: '', instruction: 'test',
      stepDescription: 'build', callClaude, callGemini, broadcast,
    });

    // Repair should have been called (4th Claude call)
    expect(callClaude).toHaveBeenCalledTimes(4);
    expect(result.files['index.html']).toBe(fixedHtml);
  });

  it('does not fail if Gemini throws', async () => {
    const callClaude = makeMockClaude([BASE_MANIFEST, '<html/>', 'function a(){}']);
    const callGemini = vi.fn(async () => { throw new Error('network error'); });
    const broadcast = vi.fn();

    await expect(runBuildPipeline({
      prd: '{}', pagesSpec: '', runtimeConfig: null,
      designTokenBlock: '', brandKitBlock: '', instruction: 'test',
      stepDescription: 'build', callClaude, callGemini, broadcast,
    })).resolves.toBeDefined();
  });
});
```

**Step 3: Run tests**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete" && npx vitest run backend/src/orchestrator/build-pipeline.test.ts`
Expected: PASS — 3 tests pass

**Step 4: Commit**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
git add backend/src/orchestrator/build-pipeline.ts backend/src/orchestrator/build-pipeline.test.ts
git commit -m "feat(build): runBuildPipeline orchestrates all five passes with integration tests"
```

---

## Task 7: Wire build pipeline into TaskOrchestrator build_frontend handler

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

**Step 1: Add imports at the top of TaskOrchestrator.ts**

Find the last import line at the top of `backend/src/orchestrator/TaskOrchestrator.ts` and add after it:

```typescript
import { runBuildPipeline, BuildPipelineParams } from './build-pipeline';
```

**Step 2: Replace the build_frontend handler**

Find the block starting at line 5656:
```typescript
if (step.action === 'build_frontend') {
```

This block runs until approximately the closing brace of its `if` block (around line 6088 based on the structure — search for the next `if (step.action === ` after it). Replace the entire `if (step.action === 'build_frontend') { ... }` block with the following:

```typescript
if (step.action === 'build_frontend') {
  // Reuse previewId: from memory (same DO activation) → from D1 (after hibernation) → new UUID (first build)
  let previewId = this.state!.activePreviewId;
  if (!previewId) {
    const existingPreview = await this.appEnv.DB.prepare(
      'SELECT id FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
    ).bind(this.state!.taskId).first<{ id: string }>();
    previewId = existingPreview?.id || `prev_${crypto.randomUUID().slice(0, 12)}`;
    this.state!.activePreviewId = previewId;
  }
  const r2Prefix = `previews/${this.state!.userId}/${previewId}`;

  this.broadcast('status', {
    status: 'building',
    message: 'Generating frontend application...',
    activePhase: this.state!.activePhase,
    checkpointState: this.state!.checkpointState,
  });

  // Load runtime config and design context (same as before)
  const runtimeObj = await this.appEnv.WORKSPACES.get(`${r2Prefix}/_runtime.json`);
  const runtimeConfig = runtimeObj ? await runtimeObj.text() : null;

  const philosophy = this.state!.intakeState?.selectedPhilosophy;
  const designTokenBlock = philosophy
    ? `\nDESIGN PHILOSOPHY: ${philosophy}\nFONT IMPORT: ${FONT_IMPORTS[philosophy] || ''}\nDESIGN SYSTEM TOKENS (inject as :root CSS custom properties):\n${Object.entries(DESIGN_TOKENS[philosophy] || {}).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\nSIGNATURE EFFECTS: ${PHILOSOPHY_INSTRUCTIONS[philosophy] || ''}\n`
    : '';

  let brandKitBlock = '';
  try {
    const brandKitList = await this.appEnv.WORKSPACES.list({ prefix: `brand-kits/${this.state!.taskId}/` });
    const logoObj = brandKitList.objects.find(o => o.key.match(/logo-\d+\.\w+$/));
    if (logoObj) {
      brandKitBlock = `\nBRAND KIT (user-provided logo — MUST integrate):\n- Logo URL: /${logoObj.key}\n- Add <img src="/${logoObj.key}" alt="Logo" class="app-logo"> in the header/nav\n`;
    }
  } catch { /* non-critical */ }

  const prd = this.state!.intakeState?.canonicalPrd;
  const prdJson = prd ? JSON.stringify({
    productName: prd.productName, oneLiner: prd.oneLiner, pages: prd.pages,
    hasDataLayer: prd.hasDataLayer, hasAuth: prd.hasAuth, designPhilosophy: prd.designPhilosophy,
    successDefinition: prd.successDefinition,
  }) : (this.state!.canonicalPrd ?? '');

  const pagesSpec = prd?.pages?.map(p =>
    `  - ${p.name} (${p.route}): ${p.purpose}\n    Sections: ${p.sections.map(s => `${s.name} — ${s.description}`).join('; ')}`
  ).join('\n') || '';

  // Never-fail cascade: attempt 1 → 2 (simpler) → 3 (core only)
  let buildResult: Awaited<ReturnType<typeof runBuildPipeline>> | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const pipelineParams: BuildPipelineParams = {
      prd: prdJson,
      pagesSpec,
      runtimeConfig,
      designTokenBlock,
      brandKitBlock,
      instruction: this.state!.instruction,
      stepDescription: step.description,
      attempt,
      callClaude: (prompt, maxTokens) => this.claude(prompt, maxTokens),
      callGemini: (prompt, maxTokens) => this.callGemini(prompt, maxTokens),
      broadcast: (event, data) => this.broadcast(event, data),
    };

    try {
      buildResult = await runBuildPipeline(pipelineParams);
      if (buildResult.remainingIssues.length === 0) break; // Clean build
      if (attempt < 3) {
        console.log('build_pipeline_cascade', { taskId: this.state!.taskId, attempt, remainingIssues: buildResult.remainingIssues.length });
        this.broadcast('output', { content: `Retrying with simplified approach (attempt ${attempt + 1})...` });
      }
    } catch (err) {
      console.log('build_pipeline_attempt_error', { attempt, error: err instanceof Error ? err.message : 'unknown' });
      if (attempt === 3) throw err;
    }
  }

  if (!buildResult) throw new Error('Build pipeline returned no result');

  const generatedFiles = buildResult.files;
  const manifestArray = buildResult.manifest;

  // Write all files to R2
  const manifest: Record<string, string> = {};
  for (const [filePath, content] of Object.entries(generatedFiles)) {
    const safePath = filePath.split('/').filter(s => s !== '.' && s !== '..' && s !== '').join('/');
    if (!safePath) continue;
    await this.appEnv.WORKSPACES.put(`${r2Prefix}/${safePath}`, content, {
      httpMetadata: { contentType: this.mimeType(safePath) },
    });
    manifest[safePath] = content;
  }

  // Save manifest and structured manifest
  const manifestJson = JSON.stringify(manifest);
  await this.appEnv.WORKSPACES.put(`${r2Prefix}/_manifest.json`, manifestJson, {
    httpMetadata: { contentType: 'application/json' },
  });
  await this.appEnv.WORKSPACES.put(`${r2Prefix}/_structured_manifest.json`, JSON.stringify(manifestArray), {
    httpMetadata: { contentType: 'application/json' },
  });

  // Save versioned checkpoint
  const version = this.state!.buildVersion + 1;
  this.state!.buildVersion = version;
  await this.appEnv.WORKSPACES.put(`${r2Prefix}/_checkpoints/v${version}/_manifest.json`, manifestJson, {
    httpMetadata: { contentType: 'application/json' },
  });

  // Persist preview to D1
  const previewUrl = `https://preview.box.j--a.net/${previewId}/`;
  await this.appEnv.DB.prepare(
    `INSERT OR REPLACE INTO previews (id, task_id, user_id, r2_prefix, preview_url, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(previewId, this.state!.taskId, this.state!.userId, r2Prefix, previewUrl, new Date().toISOString()).run();

  console.log('build_frontend_complete', {
    taskId: this.state!.taskId,
    files: Object.keys(generatedFiles).length,
    remainingIssues: buildResult.remainingIssues.length,
  });

  this.broadcast('preview', {
    previewId,
    previewUrl,
    files: Object.keys(generatedFiles),
    version,
  });
  this.broadcast('demo_stage_ready', { previewUrl, version });

  return { success: true, tokensUsed: 0, message: `Built ${Object.keys(generatedFiles).length} files` };
}
```

**Step 3: TypeScript check**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend" && npx tsc --noEmit`
Expected: 0 errors (fix any type errors by checking the exact types of existing variables like `FONT_IMPORTS`, `DESIGN_TOKENS`, `PHILOSOPHY_INSTRUCTIONS`)

**Step 4: Commit**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(build): wire five-pass pipeline into build_frontend handler with never-fail cascade"
```

---

## Task 8: Rewrite handleIterativeUpdate

**Files:**
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`

The current `handleIterativeUpdate` at line 4135 concatenates all files into one prompt (12K limit). Replace it to use dependency-chain regeneration with the same never-fail cascade.

**Step 1: Find and replace handleIterativeUpdate**

Locate `private async handleIterativeUpdate(comment: string): Promise<void> {` at line 4135. Replace the entire method body (from the opening `{` to the matching closing `}`) with:

```typescript
private async handleIterativeUpdate(comment: string): Promise<void> {
  if (!this.state) throw new Error('No active task');

  const preview = await this.appEnv.DB.prepare(
    'SELECT id, r2_prefix, preview_url FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  ).bind(this.state.taskId).first<{ id: string; r2_prefix: string; preview_url: string }>();

  if (!preview) {
    this.broadcast('output', { content: 'No preview found to update. Run a build first.' });
    return;
  }

  const manifestObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_manifest.json`);
  if (!manifestObj) {
    this.broadcast('output', { content: 'Cannot read current files. Try rebuilding.' });
    return;
  }

  const manifest: Record<string, string> = await manifestObj.json();
  const previousManifestJson = JSON.stringify(manifest);
  const previousVersion = this.state.buildVersion;

  // Load structured manifest for dependency graph
  const structuredManifestObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_structured_manifest.json`);
  const structuredManifest = structuredManifestObj
    ? await structuredManifestObj.json<import('./build-pipeline').ManifestFile[]>()
    : Object.keys(manifest).map(path => ({ path, purpose: path, exports: [] as string[], dependencies: [] as string[], roughLineCount: 100 }));

  // Load runtime config
  const runtimeObj = await this.appEnv.WORKSPACES.get(`${preview.r2_prefix}/_runtime.json`);
  const runtimeConfig = runtimeObj ? await runtimeObj.text() : null;

  // Snapshot current state as rollback checkpoint
  if (previousVersion > 0) {
    await this.appEnv.WORKSPACES.put(
      `${preview.r2_prefix}/_checkpoints/v${previousVersion}/_manifest.json`,
      previousManifestJson,
      { httpMetadata: { contentType: 'application/json' } }
    );
  }

  this.broadcast('status', { status: 'executing', message: `Applying changes (v${previousVersion} → v${previousVersion + 1})...` });

  // --- Never-fail cascade for iterative updates ---

  // Step 1: Classify which files need to change
  const classifyPrompt = `You are deciding which files in a web application need to change based on a user request.

FILES IN THE APP:
${structuredManifest.map(f => `  ${f.path} — ${f.purpose}`).join('\n')}

USER REQUEST: "${comment}"

Return ONLY valid JSON — an array of file paths that need to change:
["app.js", "styles.css"]

Return the minimal set of files that DIRECTLY need to change. Include files that need new functionality, not files that merely import from them.`;

  let directlyAffected: string[] = [];
  try {
    const classifyResp = await this.claude(classifyPrompt, 500);
    const jsonText = classifyResp.text.replace(/^```(?:json)?\s*/m, '').replace(/\s*```\s*$/m, '').trim();
    const parsed = JSON.parse(jsonText) as string[];
    directlyAffected = parsed.filter(p => manifest[p]);
  } catch {
    // Fallback: treat all files as affected
    directlyAffected = Object.keys(manifest);
  }

  if (directlyAffected.length === 0) {
    directlyAffected = Object.keys(manifest);
  }

  // Expand to full dependency chain (files that transitively depend on affected files)
  const allPaths = new Set(Object.keys(manifest));
  const affected = new Set(directlyAffected);
  let changed = true;
  while (changed) {
    changed = false;
    for (const file of structuredManifest) {
      if (!affected.has(file.path) && file.dependencies.some(d => affected.has(d))) {
        affected.add(file.path);
        changed = true;
      }
    }
  }

  const affectedPaths = [...affected].filter(p => allPaths.has(p));
  this.broadcast('step_progress', { subStep: 'update_classifying', affectedFiles: affectedPaths });

  // Attempt 1: regenerate affected dependency chain using build pipeline
  // Attempt 2: regenerate all files
  // Attempt 3: regenerate all files with simplified instruction
  const prd = this.state.intakeState?.canonicalPrd;
  const prdJson = prd ? JSON.stringify({ productName: prd.productName, oneLiner: prd.oneLiner, pages: prd.pages }) : (this.state.canonicalPrd ?? '');

  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      // For attempt 2+, use all files rather than just the affected chain
      const filesToRegenerate = attempt === 1 ? affectedPaths : Object.keys(manifest);
      const unchangedFiles = Object.fromEntries(
        Object.entries(manifest).filter(([p]) => !filesToRegenerate.includes(p))
      );

      // Re-generate each affected file with the update instruction incorporated
      const regeneratedFiles: Record<string, string> = { ...unchangedFiles };

      const updateInstruction = attempt === 3
        ? `Apply the simplest possible version of: ${comment}`
        : comment;

      for (let i = 0; i < filesToRegenerate.length; i += 6) {
        const batch = filesToRegenerate.slice(i, i + 6);
        const results = await Promise.all(
          batch.map(async (filePath) => {
            const file = structuredManifest.find(f => f.path === filePath);
            const depContents: Record<string, string> = {};
            if (file) {
              for (const dep of file.dependencies) {
                if (regeneratedFiles[dep]) depContents[dep] = regeneratedFiles[dep];
                else if (manifest[dep]) depContents[dep] = manifest[dep];
              }
            }
            const prompt = `You are modifying ONE file in a web application based on user feedback.

FILE: ${filePath}
CURRENT CONTENT:
${manifest[filePath] || ''}

USER CHANGE REQUEST: "${updateInstruction}"

${Object.keys(depContents).length > 0 ? `DEPENDENCY CONTENTS (for reference):
${Object.entries(depContents).map(([p, c]) => `--- ${p} ---\n${c}`).join('\n\n')}` : ''}

${runtimeConfig ? `RUNTIME CONFIG (backend API):\n${runtimeConfig}` : ''}

Return ONLY the complete updated file content. No explanation, no markdown fences.`;
            const resp = await this.claude(prompt, 16000);
            return { path: filePath, content: resp.text };
          })
        );
        for (const { path, content } of results) {
          regeneratedFiles[path] = content;
        }
      }

      // Validate the updated files
      const { validateStructure } = await import('./structural-validator');
      const issues = validateStructure(regeneratedFiles, []);

      if (issues.length > 0 && attempt < 3) {
        console.log('iterate_cascade', { taskId: this.state.taskId, attempt, issues: issues.length });
        this.broadcast('output', { content: `Retrying update with wider scope (attempt ${attempt + 1})...` });
        continue;
      }

      // Write updated files to R2
      for (const [filePath, content] of Object.entries(regeneratedFiles)) {
        const safePath = filePath.split('/').filter(s => s !== '.' && s !== '..' && s !== '').join('/');
        if (!safePath) continue;
        await this.appEnv.WORKSPACES.put(`${preview.r2_prefix}/${safePath}`, content, {
          httpMetadata: { contentType: this.mimeType(safePath) },
        });
        manifest[safePath] = content;
      }

      const newVersion = previousVersion + 1;
      this.state.buildVersion = newVersion;
      const newManifestJson = JSON.stringify(manifest);
      await this.appEnv.WORKSPACES.put(`${preview.r2_prefix}/_manifest.json`, newManifestJson, {
        httpMetadata: { contentType: 'application/json' },
      });
      await this.appEnv.WORKSPACES.put(
        `${preview.r2_prefix}/_checkpoints/v${newVersion}/_manifest.json`,
        newManifestJson,
        { httpMetadata: { contentType: 'application/json' } }
      );
      await this.persist();

      console.log('iterate_complete', { taskId: this.state.taskId, version: newVersion, filesChanged: affectedPaths.length, attempt });

      this.broadcast('preview_updated', {
        previewUrl: preview.preview_url,
        changedFiles: affectedPaths,
        explanation: `Applied: ${comment}`,
        version: newVersion,
      });
      this.broadcast('output', { content: `v${newVersion}: ${comment}` });
      this.broadcast('status', { status: 'completed' });
      return;

    } catch (err) {
      if (attempt === 3) {
        // Final fallback: restore checkpoint
        if (previousVersion > 0) {
          await this.restoreCheckpoint(preview.r2_prefix, previousVersion);
          this.broadcast('version_rollback', {
            previewUrl: preview.preview_url,
            rolledBackTo: previousVersion,
            reason: `Update failed after 3 attempts: ${err instanceof Error ? err.message : 'unknown'}`,
          });
          this.broadcast('output', { content: `Update could not be applied — your v${previousVersion} app is intact.` });
        }
        this.broadcast('status', { status: 'completed' });
        return;
      }
      console.log('iterate_attempt_error', { attempt, error: err instanceof Error ? err.message : 'unknown' });
    }
  }
}
```

**Step 2: TypeScript check**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend" && npx tsc --noEmit`
Expected: 0 errors

**Step 3: Commit**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
git add backend/src/orchestrator/TaskOrchestrator.ts
git commit -m "feat(build): rewrite handleIterativeUpdate — dependency-chain cascade, never corrupts app"
```

---

## Task 9: planMode wiring

**Files:**
- Modify: `frontend/src/types.ts`
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/components/builder/ChatInput.tsx`
- Modify: `frontend/src/components/builder/BuilderView.tsx`
- Modify: `backend/src/orchestrator/TaskOrchestrator.ts`
- Modify: `backend/src/env.ts`

**Step 1: Add plan_only to GoalType**

In `frontend/src/types.ts` at line 15, change:
```typescript
export type GoalType = 'build' | 'grow' | 'operate' | 'custom';
```
to:
```typescript
export type GoalType = 'build' | 'grow' | 'operate' | 'custom' | 'plan_only';
```

In `frontend/src/lib/api.ts` at line 9, change:
```typescript
type GoalType = 'build' | 'grow' | 'operate' | 'custom';
```
to:
```typescript
type GoalType = 'build' | 'grow' | 'operate' | 'custom' | 'plan_only';
```

In `backend/src/env.ts`, find the `GoalType` definition and add `'plan_only'`:
```typescript
export type GoalType = 'build' | 'grow' | 'operate' | 'custom' | 'plan_only';
```

**Step 2: Wire planMode through ChatInput**

In `frontend/src/components/builder/ChatInput.tsx`, find line 54:
```typescript
onSend(trimmed, showGoalTypes ? goalType : undefined);
```
Replace with:
```typescript
onSend(trimmed, planMode ? 'plan_only' : (showGoalTypes ? goalType : undefined));
```

**Step 3: Update BuilderView handleSend signature**

In `frontend/src/components/builder/BuilderView.tsx`, find line 64:
```typescript
const handleSend = useCallback(
  async (message: string) => {
```
Replace with:
```typescript
const handleSend = useCallback(
  async (message: string, goalType?: GoalType) => {
```

Add the import at the top of BuilderView.tsx:
```typescript
import type { GoalType } from '@/types';
```

In the `handleSend` body, when calling `createGoalComment`, pass the goalType through. The `plan_only` goal creates a new task rather than a comment on an existing one. Add this block at the start of `handleSend` before the existing logic:

```typescript
// Plan-only mode: create a fresh task with goalType='plan_only'
if (goalType === 'plan_only') {
  try {
    await createGoal(message, 'Plan: ' + message.slice(0, 60), 'plan_only');
  } catch { /* ignore */ }
  return;
}
```

The `createGoal` import is already present in BuilderView. The function signature already accepts goalType.

**Step 4: Handle plan_only in TaskOrchestrator.execute()**

In `backend/src/orchestrator/TaskOrchestrator.ts`, find the `execute()` method. Find the block that calls `plan()` and then awaits execution. Add a branch immediately after the plan is generated (after `this.broadcast('plan', ...)`) and before the execution loop:

```typescript
// plan_only mode — stop after planning, show plan for user approval
if (this.state!.goalType === 'plan_only') {
  this.broadcast('plan_review', {
    plan: this.state!.plan,
    message: 'Here\'s your plan. Review and approve to start building.',
  });
  this.broadcast('status', { status: 'completed' });
  await this.updateTaskStatus('completed');
  return;
}
```

**Step 5: Add plan_review message type to frontend store**

Find where SSE events are dispatched in `frontend/src/hooks/useStreamToChat.ts` (or wherever SSE events are mapped to store actions). Add handling for `plan_review`:

```typescript
case 'plan_review':
  addMessage(projectId, {
    id: `plan_review_${Date.now()}`,
    projectId,
    type: 'plan_review',
    content: data.message ?? 'Review your plan below.',
    plan: data.plan,
    timestamp: new Date().toISOString(),
  });
  break;
```

**Step 6: Add plan_review rendering in ChatMessage**

Find the component that renders chat messages (likely `frontend/src/components/builder/ChatMessage.tsx`). Add a case for `type === 'plan_review'` that renders the plan steps as a collapsible list with an "Approve and Build" button:

```tsx
if (message.type === 'plan_review' && message.plan) {
  return (
    <div className="bg-[#111] border border-[#333] rounded-xl p-4 my-2">
      <p className="text-[#aaa] text-sm mb-3">{message.content}</p>
      <ol className="space-y-1 mb-4">
        {message.plan.map((step: { description: string; action: string }, i: number) => (
          <li key={i} className="text-[#888] text-xs font-mono flex gap-2">
            <span className="text-[#555]">{i + 1}.</span>
            <span>{step.description}</span>
          </li>
        ))}
      </ol>
      <button
        onClick={() => onApprovePlan?.(message.projectId)}
        className="bg-[#22c55e] hover:bg-[#16a34a] text-black font-mono text-sm font-semibold py-2 px-4 rounded-lg transition-colors"
      >
        Approve and Build
      </button>
    </div>
  );
}
```

The `onApprovePlan` callback creates a new goal with the same instruction and `goalType: 'build'`. Wire this through ChatMessage props from BuilderView.

**Step 7: TypeScript check + all frontend tests**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend" && npx tsc --noEmit && npx vitest run`
Expected: 0 errors, all tests pass

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend" && npx tsc --noEmit`
Expected: 0 errors

**Step 8: Commit**

```bash
cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete"
git add frontend/src/types.ts frontend/src/lib/api.ts \
  frontend/src/components/builder/ChatInput.tsx \
  frontend/src/components/builder/BuilderView.tsx \
  frontend/src/hooks/useStreamToChat.ts \
  frontend/src/components/builder/ChatMessage.tsx \
  backend/src/orchestrator/TaskOrchestrator.ts \
  backend/src/env.ts
git commit -m "feat(build): wire planMode — plan_only goalType, plan_review SSE, Approve and Build UI"
```

---

## Task 10: Full verification pass

**Step 1: Run all tests from repo root**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete" && npx vitest run`
Expected: All pass — including the 4 new test files (topo-sort, structural-validator, build-pipeline) plus all existing tests

**Step 2: TypeScript check — backend**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend" && npx tsc --noEmit`
Expected: 0 errors

**Step 3: TypeScript check — frontend**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend" && npx tsc --noEmit`
Expected: 0 errors

**Step 4: Manual smoke test checklist**

1. Submit "build me a SaaS for managing freelance invoices" — verify the SSE progress shows `step_progress` sub-events with `architecting → building (1/4) → quality_review`
2. Verify the preview contains multiple pages with working hash routing (Invoices, Clients, Reports at minimum)
3. Submit a follow-up message "add a dark mode toggle" — verify only relevant files regenerate (not all files)
4. Click the Plan button, submit a request — verify a plan review card appears with an "Approve and Build" button
5. Click "Approve and Build" — verify the build starts

**Step 5: Deploy**

Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/backend" && wrangler deploy --env=""`
Run: `cd "/Users/spencerpro/Desktop/agentbox-complete (7)/agent-box-complete/frontend" && npx next build && wrangler pages deploy .next --project-name agentbox-app --branch main --commit-dirty=true`

---

## Assumptions

- `callGemini` in `TaskOrchestrator` is already private but can be called as `this.callGemini()` — confirmed at line 7012. The pipeline receives it as an injected function: `callGemini: (p, t) => this.callGemini(p, t)`.
- `GEMINI_API_KEY` is already in `AppEnv` (confirmed at env.ts line 31). The pipeline uses `gemini-2.0-flash` — update the default model string in `callGemini` from `gemini-2.5-pro` to `gemini-2.0-flash` when wiring in Task 7.
- The `_structured_manifest.json` file written in Task 7 does not exist for older builds. Task 8's fallback (constructing a minimal manifest from the flat manifest keys) handles this gracefully.
- The `persist()` method already exists in `TaskOrchestrator` — no change needed.
- The pitch deck path in `build_frontend` (which uses `buildPitchDeckSystemPrompt`) is excluded from the new pipeline — it is a separate code branch and is not changed in this plan.
