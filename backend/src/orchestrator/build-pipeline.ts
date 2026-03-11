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
import { shouldDecompose, decomposeBuild } from './build-decomposer';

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
  /** Called after each batch of files is generated — allows checkpointing */
  onBatchComplete?: (files: Record<string, string>, batchIndex: number) => Promise<void>;
  /** Maximum files to generate before checkpointing. Default: 5 */
  maxFilesPerBatch?: number;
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
  const maxPerBatch = params.maxFilesPerBatch ?? 5;
  let filesInCurrentBatch = 0;
  let batchIndex = 0;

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
            else if ((params as any)._priorFiles?.[dep]) depContents[dep] = (params as any)._priorFiles[dep];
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
        filesInCurrentBatch++;
      }

      // Checkpoint after every maxPerBatch files
      if (filesInCurrentBatch >= maxPerBatch && params.onBatchComplete) {
        await params.onBatchComplete(generated, batchIndex);
        batchIndex++;
        filesInCurrentBatch = 0;
        params.broadcast('step_progress', {
          subStep: 'batch_checkpoint',
          batchIndex,
          filesGenerated: Object.keys(generated).length,
          totalFiles: manifest.length,
        });
      }
    }
  }

  // Final checkpoint for remaining files
  if (filesInCurrentBatch > 0 && params.onBatchComplete) {
    await params.onBatchComplete(generated, batchIndex);
  }

  return generated;
}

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

// ---------------------------------------------------------------------------
// Main entry point: run all five passes
// ---------------------------------------------------------------------------

export async function runBuildPipeline(params: BuildPipelineParams): Promise<BuildResult> {
  const pipelineStart = Date.now();
  params.broadcast('step_progress', { subStep: 'architecting' });

  // Pass 1: Architect
  console.log('pipeline_pass_start', { pass: 'architect' });
  const manifest = await runArchitectPass(params);
  console.log('pipeline_pass_complete', { pass: 'architect', fileCount: manifest.length, elapsedMs: Date.now() - pipelineStart });

  params.broadcast('step_progress', {
    subStep: 'building',
    totalFiles: manifest.length,
    files: manifest.map(f => f.path),
  });

  // Auto-decompose: if manifest is large, build in batches
  if (shouldDecompose(manifest)) {
    const batches = decomposeBuild(manifest);
    params.broadcast('step_progress', {
      subStep: 'decomposing',
      totalFiles: manifest.length,
      batchCount: batches.length,
      batchSizes: batches.map(b => b.length),
    });

    let allFiles: Record<string, string> = {};
    let allIssues: ValidationIssue[] = [];

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i];
      params.broadcast('step_progress', {
        subStep: 'batch_building',
        batchIndex: i + 1,
        totalBatches: batches.length,
        files: batch.map(f => f.path),
      });

      // Builder pass for this batch — inject already-generated files as dependencies
      const batchFiles = await runBuilderPass(batch, {
        ...params,
        _priorFiles: allFiles,
      } as BuildPipelineParams & { _priorFiles: Record<string, string> });

      Object.assign(allFiles, batchFiles);

      // Validate batch
      const batchIssues = runValidatorPass(allFiles);
      if (batchIssues.length > 0) {
        const repairResult = await runRepairPass(allFiles, batchIssues, manifest, params, 1);
        allFiles = repairResult.files;
        allIssues.push(...repairResult.remainingIssues);
      }

      // Checkpoint
      if (params.onBatchComplete) {
        await params.onBatchComplete(allFiles, i);
      }
    }

    // Final Gemini pass on all files
    allFiles = await runGeminiPass(allFiles, manifest, params);

    // Final parse check
    const parseIssues = runParseCheck(allFiles);
    if (parseIssues.length > 0) {
      const parseRepair = await runRepairPass(allFiles, parseIssues, manifest, params, 1);
      allFiles = parseRepair.files;
      allIssues.push(...parseRepair.remainingIssues);
    }

    return { files: allFiles, manifest, remainingIssues: allIssues };
  }

  // Standard flow for small manifests (<=6 files)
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

  // Pass 6: Lightweight parse check — catch malformed output before serving
  const parseIssues = runParseCheck(files);
  if (parseIssues.length > 0) {
    params.broadcast('step_progress', { subStep: 'parse_repair', issues: parseIssues.length });
    const parseRepair = await runRepairPass(
      files,
      parseIssues,
      manifest,
      params,
      1 // single repair iteration for parse issues
    );
    files = parseRepair.files;
    remainingIssues = [...remainingIssues, ...parseRepair.remainingIssues];
  }

  return { files, manifest, remainingIssues };
}

// ---------------------------------------------------------------------------
// Pass 6: Lightweight parse check — no Puppeteer, just string analysis
// ---------------------------------------------------------------------------

function runParseCheck(files: Record<string, string>): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const html = files['index.html'];

  if (html) {
    // Check <body> has content (not just whitespace)
    const bodyMatch = html.match(/<body[^>]*>([\s\S]*)<\/body>/i);
    if (!bodyMatch || bodyMatch[1].trim().length === 0) {
      issues.push({ file: 'index.html', type: 'empty_function', detail: '<body> is empty — app will show blank page' });
    }
  }

  // Check JS files for balanced braces and unclosed strings
  for (const [path, content] of Object.entries(files)) {
    if (!path.endsWith('.js')) continue;

    // Balanced braces check — strip strings/comments first
    const stripped = content
      .replace(/\/\/[^\n]*/g, '')        // line comments
      .replace(/\/\*[\s\S]*?\*\//g, '')  // block comments
      .replace(/'(?:[^'\\]|\\.)*'/g, '') // single-quoted strings
      .replace(/"(?:[^"\\]|\\.)*"/g, '') // double-quoted strings
      .replace(/`(?:[^`\\]|\\.)*`/g, '');// template literals

    const opens = (stripped.match(/\{/g) || []).length;
    const closes = (stripped.match(/\}/g) || []).length;
    if (opens !== closes) {
      issues.push({ file: path, type: 'missing_file_ref', detail: `Unbalanced braces: ${opens} opening vs ${closes} closing — likely truncated or malformed` });
    }

    const openParens = (stripped.match(/\(/g) || []).length;
    const closeParens = (stripped.match(/\)/g) || []).length;
    if (Math.abs(openParens - closeParens) > 2) {
      issues.push({ file: path, type: 'missing_file_ref', detail: `Unbalanced parentheses: ${openParens} opening vs ${closeParens} closing` });
    }
  }

  // Check inline <script> blocks in HTML for unclosed strings
  for (const [path, content] of Object.entries(files)) {
    if (!path.endsWith('.html')) continue;
    const inlineScripts = [...content.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)];
    for (const match of inlineScripts) {
      const scriptContent = match[1];
      const opens = (scriptContent.match(/\{/g) || []).length;
      const closes = (scriptContent.match(/\}/g) || []).length;
      if (opens !== closes) {
        issues.push({ file: path, type: 'missing_file_ref', detail: `Inline <script> has unbalanced braces: ${opens} vs ${closes}` });
      }
    }
  }

  return issues;
}
