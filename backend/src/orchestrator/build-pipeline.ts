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
