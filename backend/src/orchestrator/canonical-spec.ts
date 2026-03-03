import { z } from 'zod';
import type { GoalType } from '../env';

export const DESIGN_PHILOSOPHIES = [
  'void_glass',
  'editorial_precision',
  'raw_signal',
  'terra_warmth',
  'neon_flux',
] as const;

export type DesignPhilosophy = (typeof DESIGN_PHILOSOPHIES)[number];

export interface PrdPageSection {
  name: string;
  description: string;
}

export interface PrdPage {
  name: string;
  route: string;
  purpose: string;
  sections: PrdPageSection[];
  priority: 'must_have' | 'nice_to_have';
}

export interface PhaseGate {
  phase: number;
  name: string;
  description: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  checkpoint: boolean;
  skipIf?: string;
}

export interface CanonicalSpec {
  version: '1.0';
  productName: string;
  oneLiner: string;
  designPhilosophy: DesignPhilosophy;
  pages: PrdPage[];
  phaseGates: PhaseGate[];
  designTokens: Record<string, string>;
  fontImports: string;
  hasDataLayer: boolean;
  hasAuth: boolean;
  estimatedTokens: number;
  priceCents: number;
  outOfScope: string[];
  successDefinition: string;
}

const prdPageSectionSchema = z
  .object({
    name: z.string().trim().min(1, 'Section name is required'),
    description: z.string().trim().default(''),
  })
  .passthrough();

const prdPageSchema = z
  .object({
    name: z.string().trim().min(1, 'Page name is required'),
    route: z.string().trim().min(1, 'Page route is required'),
    purpose: z.string().trim().default(''),
    sections: z.array(prdPageSectionSchema).default([]),
    priority: z.enum(['must_have', 'nice_to_have']).default('must_have'),
  })
  .passthrough();

const phaseGateSchema = z
  .object({
    phase: z.number().int().min(1, 'Phase number must be >= 1'),
    name: z.string().trim().min(1, 'Phase name is required'),
    description: z.string().trim().default(''),
    deliverables: z.array(z.string().trim()).default([]),
    acceptanceCriteria: z.array(z.string().trim()).default([]),
    checkpoint: z.boolean().default(true),
    skipIf: z.string().trim().optional(),
  })
  .passthrough();

const canonicalSpecSchema = z
  .object({
    version: z.literal('1.0').default('1.0'),
    productName: z.string().trim().min(1, 'Product name is required'),
    oneLiner: z.string().trim().min(1, 'One-liner is required'),
    designPhilosophy: z.enum(DESIGN_PHILOSOPHIES),
    pages: z.array(prdPageSchema),
    phaseGates: z.array(phaseGateSchema),
    designTokens: z.record(z.string()),
    fontImports: z.string(),
    hasDataLayer: z.boolean(),
    hasAuth: z.boolean(),
    estimatedTokens: z.number().finite().min(0),
    priceCents: z.number().int().min(0),
    outOfScope: z.array(z.string()),
    successDefinition: z.string(),
  })
  .passthrough();

export type CanonicalSpecSource = 'model_output' | 'stored_canonical' | 'user_input';

export interface CanonicalSpecValidationIssue {
  path: string;
  code: string;
  message: string;
  strategy?: string;
}

export interface CanonicalSpecMeta {
  source: CanonicalSpecSource;
  rawLength: number;
  parseStrategiesTried: string[];
  parseStrategyUsed?: string;
  repairAttempted: boolean;
  repairSucceeded: boolean;
}

export type CanonicalSpecResult =
  | {
      ok: true;
      spec: CanonicalSpec;
      meta: CanonicalSpecMeta;
    }
  | {
      ok: false;
      kind: 'needs_more_info';
      issues: CanonicalSpecValidationIssue[];
      questions: string[];
      meta: CanonicalSpecMeta;
    };

export interface SafeParseCanonicalSpecOptions {
  source: CanonicalSpecSource;
  repair?: (prompt: string) => Promise<unknown>;
}

interface ParseCandidate {
  strategy: string;
  value: unknown;
}

interface ParseAttempt {
  parsedObject: Record<string, unknown> | null;
  parseStrategiesTried: string[];
  parseStrategyUsed?: string;
  issues: CanonicalSpecValidationIssue[];
}

export function requiresCanonicalSpec(goalType: GoalType): boolean {
  return goalType === 'build' || goalType === 'grow' || goalType === 'operate';
}

export function canonicalSpecToContextText(spec: CanonicalSpec): string {
  const pages = spec.pages
    .map((page) => `- ${page.name} (${page.route}): ${page.purpose || 'No purpose provided.'}`)
    .join('\n');
  const phaseGates = spec.phaseGates
    .map((gate) => `- Phase ${gate.phase} ${gate.name}: ${gate.description || 'No description provided.'}`)
    .join('\n');
  return `Product: ${spec.productName}
One-liner: ${spec.oneLiner}
Design philosophy: ${spec.designPhilosophy}
Has data layer: ${spec.hasDataLayer}
Has auth: ${spec.hasAuth}
Pages:
${pages || '- None'}
Phase gates:
${phaseGates || '- None'}
Success definition: ${spec.successDefinition || 'Not specified'}
Out of scope: ${spec.outOfScope.join(', ') || 'None specified'}
Estimated tokens: ${spec.estimatedTokens}
Price cents: ${spec.priceCents}`;
}

export function toCanonicalIntakeQuestions(questions: string[]): string[] {
  return questions.slice(0, 3);
}

export function buildCanonicalRepairPrompt(input: unknown, issues: CanonicalSpecValidationIssue[]): string {
  const sourceText =
    typeof input === 'string' ? input : (() => {
      try {
        return JSON.stringify(input);
      } catch {
        return String(input);
      }
    })();
  const issueLines = issues.slice(0, 10).map((issue) => `- ${issue.path || '(root)'}: ${issue.message}`).join('\n');
  return `Return ONLY valid JSON that matches this schema. Do not include markdown or prose.

Schema:
{
  "version": "1.0",
  "productName": "string",
  "oneLiner": "string",
  "designPhilosophy": "void_glass|editorial_precision|raw_signal|terra_warmth|neon_flux",
  "pages": [{"name":"string","route":"string","purpose":"string","sections":[{"name":"string","description":"string"}],"priority":"must_have|nice_to_have"}],
  "phaseGates": [{"phase":1,"name":"string","description":"string","deliverables":["string"],"acceptanceCriteria":["string"],"checkpoint":true,"skipIf":"string(optional)"}],
  "designTokens": {"key":"value"},
  "fontImports": "string",
  "hasDataLayer": true,
  "hasAuth": false,
  "estimatedTokens": 12000,
  "priceCents": 499,
  "outOfScope": ["string"],
  "successDefinition": "string"
}

Validation issues:
${issueLines || '- None (response was not valid JSON)'}

Input to repair:
${sourceText}`;
}

export async function safeParseCanonicalSpec(
  input: unknown,
  options: SafeParseCanonicalSpecOptions
): Promise<CanonicalSpecResult> {
  const initial = parseAndValidate(input);
  if (initial.ok) {
    return {
      ok: true,
      spec: initial.spec,
      meta: {
        source: options.source,
        rawLength: rawLength(input),
        parseStrategiesTried: initial.parseStrategiesTried,
        parseStrategyUsed: initial.parseStrategyUsed,
        repairAttempted: false,
        repairSucceeded: false,
      },
    };
  }

  let finalIssues = initial.issues;
  let parseStrategiesTried = initial.parseStrategiesTried;
  let parseStrategyUsed = initial.parseStrategyUsed;
  let repairSucceeded = false;
  let repairAttempted = false;

  if (options.source === 'model_output' && options.repair) {
    repairAttempted = true;
    try {
      const repairedInput = await options.repair(buildCanonicalRepairPrompt(input, initial.issues));
      const repaired = parseAndValidate(repairedInput);
      parseStrategiesTried = mergeStrategies(parseStrategiesTried, repaired.parseStrategiesTried.map((s) => `repair:${s}`));
      if (repaired.ok) {
        repairSucceeded = true;
        parseStrategyUsed = repaired.parseStrategyUsed ? `repair:${repaired.parseStrategyUsed}` : parseStrategyUsed;
        return {
          ok: true,
          spec: repaired.spec,
          meta: {
            source: options.source,
            rawLength: rawLength(input),
            parseStrategiesTried,
            parseStrategyUsed,
            repairAttempted,
            repairSucceeded,
          },
        };
      }
      finalIssues = repaired.issues.length ? repaired.issues : finalIssues;
    } catch (error) {
      finalIssues = [
        ...finalIssues,
        {
          path: '(repair)',
          code: 'repair_failed',
          message: `Repair call failed: ${error instanceof Error ? error.message : String(error)}`,
        },
      ];
    }
  }

  return {
    ok: false,
    kind: 'needs_more_info',
    issues: finalIssues,
    questions: buildTargetedQuestions(finalIssues),
    meta: {
      source: options.source,
      rawLength: rawLength(input),
      parseStrategiesTried,
      parseStrategyUsed,
      repairAttempted,
      repairSucceeded,
    },
  };
}

function parseAndValidate(input: unknown): {
  ok: true;
  spec: CanonicalSpec;
  parseStrategiesTried: string[];
  parseStrategyUsed?: string;
} | {
  ok: false;
  issues: CanonicalSpecValidationIssue[];
  parseStrategiesTried: string[];
  parseStrategyUsed?: string;
} {
  const parseAttempt = parseToObject(input);
  if (!parseAttempt.parsedObject) {
    return {
      ok: false,
      issues: parseAttempt.issues,
      parseStrategiesTried: parseAttempt.parseStrategiesTried,
      parseStrategyUsed: parseAttempt.parseStrategyUsed,
    };
  }

  const validated = canonicalSpecSchema.safeParse(parseAttempt.parsedObject);
  if (!validated.success) {
    return {
      ok: false,
      issues: validated.error.issues.map((issue) => ({
        path: issue.path.join('.') || '(root)',
        code: issue.code,
        message: issue.message,
        strategy: parseAttempt.parseStrategyUsed,
      })),
      parseStrategiesTried: parseAttempt.parseStrategiesTried,
      parseStrategyUsed: parseAttempt.parseStrategyUsed,
    };
  }

  return {
    ok: true,
    spec: validated.data as CanonicalSpec,
    parseStrategiesTried: parseAttempt.parseStrategiesTried,
    parseStrategyUsed: parseAttempt.parseStrategyUsed,
  };
}

function parseToObject(input: unknown): ParseAttempt {
  const parseCandidates = buildParseCandidates(input);
  const parseStrategiesTried: string[] = [];
  const issues: CanonicalSpecValidationIssue[] = [];

  for (const candidate of parseCandidates) {
    parseStrategiesTried.push(candidate.strategy);
    if (candidate.value && typeof candidate.value === 'object' && !Array.isArray(candidate.value)) {
      return {
        parsedObject: candidate.value as Record<string, unknown>,
        parseStrategiesTried,
        parseStrategyUsed: candidate.strategy,
        issues,
      };
    }

    if (typeof candidate.value !== 'string') {
      issues.push({
        path: '(root)',
        code: 'invalid_input',
        message: 'Input must be a JSON object or JSON string',
        strategy: candidate.strategy,
      });
      continue;
    }

    try {
      const parsed = JSON.parse(candidate.value);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          parsedObject: parsed as Record<string, unknown>,
          parseStrategiesTried,
          parseStrategyUsed: candidate.strategy,
          issues,
        };
      }

      if (Array.isArray(parsed) && parsed.length === 1 && parsed[0] && typeof parsed[0] === 'object' && !Array.isArray(parsed[0])) {
        return {
          parsedObject: parsed[0] as Record<string, unknown>,
          parseStrategiesTried,
          parseStrategyUsed: `${candidate.strategy}:singleton_array`,
          issues,
        };
      }

      issues.push({
        path: '(root)',
        code: 'json_not_object',
        message: 'Parsed JSON was not an object',
        strategy: candidate.strategy,
      });
    } catch (error) {
      issues.push({
        path: '(root)',
        code: 'json_parse_error',
        message: error instanceof Error ? error.message : 'Invalid JSON',
        strategy: candidate.strategy,
      });
    }
  }

  if (issues.length === 0) {
    issues.push({
      path: '(root)',
      code: 'empty_input',
      message: 'No canonical spec content was provided',
    });
  }

  return {
    parsedObject: null,
    parseStrategiesTried,
    issues,
  };
}

function buildParseCandidates(input: unknown): ParseCandidate[] {
  if (input && typeof input === 'object') {
    return [{ strategy: 'object_input', value: input }];
  }

  if (typeof input !== 'string') {
    return [{ strategy: 'non_string_input', value: input }];
  }

  const trimmed = input.trim();
  if (!trimmed) return [{ strategy: 'empty_string', value: '' }];

  const seen = new Set<string>();
  const candidates: ParseCandidate[] = [];
  const pushCandidate = (strategy: string, value: string | unknown) => {
    if (typeof value === 'string') {
      const normalized = value.trim();
      if (!normalized) return;
      if (seen.has(normalized)) return;
      seen.add(normalized);
      candidates.push({ strategy, value: normalized });
      return;
    }
    candidates.push({ strategy, value });
  };

  pushCandidate('raw', trimmed);

  const strippedFence = stripCodeFence(trimmed);
  if (strippedFence && strippedFence !== trimmed) {
    pushCandidate('strip_code_fence', strippedFence);
  }

  const objectSlice = extractBalancedSubstring(trimmed, '{', '}');
  if (objectSlice) pushCandidate('balanced_object', objectSlice);
  if (strippedFence && strippedFence !== trimmed) {
    const fencedObjectSlice = extractBalancedSubstring(strippedFence, '{', '}');
    if (fencedObjectSlice) pushCandidate('balanced_object_from_fence', fencedObjectSlice);
  }

  const arraySlice = extractBalancedSubstring(trimmed, '[', ']');
  if (arraySlice) pushCandidate('balanced_array', arraySlice);
  if (strippedFence && strippedFence !== trimmed) {
    const fencedArraySlice = extractBalancedSubstring(strippedFence, '[', ']');
    if (fencedArraySlice) pushCandidate('balanced_array_from_fence', fencedArraySlice);
  }

  return candidates;
}

function stripCodeFence(input: string): string {
  const fullFence = input.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fullFence?.[1]) return fullFence[1].trim();
  return input.replace(/```json/gi, '').replace(/```/g, '').trim();
}

function extractBalancedSubstring(input: string, open: '{' | '[', close: '}' | ']'): string | null {
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === open) {
      if (depth === 0) start = i;
      depth += 1;
      continue;
    }

    if (ch === close && depth > 0) {
      depth -= 1;
      if (depth === 0 && start >= 0) {
        return input.slice(start, i + 1);
      }
    }
  }

  return null;
}

function buildTargetedQuestions(issues: CanonicalSpecValidationIssue[]): string[] {
  const fieldQuestionMap: Record<string, string> = {
    productName: 'What is the product or app name?',
    oneLiner: 'What is the one-sentence value proposition?',
    designPhilosophy: 'Which design philosophy should I use (void_glass, editorial_precision, raw_signal, terra_warmth, neon_flux)?',
    pages: 'Which core pages/routes should be included first?',
    phaseGates: 'What are the key build phases and acceptance criteria?',
    successDefinition: 'How should we define success for this build?',
  };

  const questions: string[] = [];
  const seen = new Set<string>();

  for (const issue of issues) {
    const field = issue.path.split('.')[0];
    const candidate = fieldQuestionMap[field];
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate);
      questions.push(candidate);
    }
    if (questions.length >= 3) break;
  }

  if (questions.length === 0) {
    questions.push('Please describe the product name, one-liner, and required pages so I can create a valid canonical plan.');
  }

  return questions.slice(0, 3);
}

function rawLength(input: unknown): number {
  if (typeof input === 'string') return input.length;
  try {
    return JSON.stringify(input).length;
  } catch {
    return 0;
  }
}

function mergeStrategies(base: string[], next: string[]): string[] {
  const merged = [...base];
  for (const value of next) {
    if (!merged.includes(value)) merged.push(value);
  }
  return merged;
}
