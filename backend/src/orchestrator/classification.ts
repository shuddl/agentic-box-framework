/**
 * Classification prompt builder and response parser for the intake engine.
 * Extracted from TaskOrchestrator to reduce file size.
 */

import type { IntegrationType } from '../config/integration-pricing';

export type DesignPhilosophy =
  | 'void_glass'
  | 'editorial_precision'
  | 'raw_signal'
  | 'terra_warmth'
  | 'neon_flux';

export interface IntegrationManifestItem {
  type: IntegrationType;
  reason: string;
}

export interface Classification {
  appType: string;
  complexity: 'simple' | 'medium' | 'complex';
  hasDataLayer: boolean;
  hasAuth: boolean;
  hasPayments: boolean;
  hasExternalApis: boolean;
  ambiguityScore: number;
  missingRequirements: string[];
  estimatedTokens: number;
  priceCents: number;
  suggestedPhilosophy: DesignPhilosophy;
  buildType?: 'general' | 'presentation' | 'prd_studio' | 'growth_lab' | 'deploy_operate';
  integrations: IntegrationManifestItem[];
  addOnMonthlyCents: number;
}

/**
 * Builds the Claude prompt for classifying a user request.
 */
export function buildClassificationPrompt(instruction: string): string {
  return `Classify this app build request and estimate its scope.

REQUEST: "${instruction}"

Respond ONLY with JSON (no markdown fences):
{
  "appType": "landing_page|web_app|dashboard|portfolio|ecommerce|blog|tool|saas|game|other",
  "complexity": "simple|medium|complex",
  "hasDataLayer": true,
  "hasAuth": false,
  "hasPayments": false,
  "hasExternalApis": false,
  "ambiguityScore": 5,
  "missingRequirements": [],
  "estimatedTokens": 60000,
  "suggestedPhilosophy": "void_glass",
  "buildType": "general|presentation|growth_lab|deploy_operate",
  "rationale": "one sentence"
}

COMPLEXITY RULES:
- simple: landing page, portfolio, static site — 15000-25000 tokens
- medium: web app, dashboard, multi-page — 40000-80000 tokens
- complex: auth + data + APIs + multiple pages — 100000-200000 tokens

AMBIGUITY RULES:
- 0-2: Clear enough to build with no questions
- 3-5: 2-3 targeted questions needed
- 6-10: 4-5 questions needed

PHILOSOPHY SELECTION:
- landing_page, portfolio, blog → editorial_precision
- web_app, dashboard, tool, saas → void_glass
- ecommerce, lifestyle, wellness → terra_warmth
- game, crypto, AI → neon_flux
- creative agencies, indie → raw_signal`;
}

const PHILOSOPHY_AUTO_SELECT: Record<string, DesignPhilosophy> = {
  landing_page: 'editorial_precision',
  web_app: 'void_glass',
  dashboard: 'void_glass',
  portfolio: 'editorial_precision',
  ecommerce: 'terra_warmth',
  blog: 'editorial_precision',
  tool: 'void_glass',
  saas: 'void_glass',
  game: 'neon_flux',
  other: 'void_glass',
};

const DEFAULT_CLASSIFICATION_RAW: Record<string, unknown> = {
  appType: 'web_app',
  complexity: 'medium',
  hasDataLayer: false,
  hasAuth: false,
  hasPayments: false,
  hasExternalApis: false,
  ambiguityScore: 5,
  missingRequirements: [],
  estimatedTokens: 60000,
  suggestedPhilosophy: 'void_glass',
  buildType: 'general',
  integrations: [],
  addOnMonthlyCents: 0,
};

const TOKEN_ESTIMATES_BY_COMPLEXITY: Record<'simple' | 'medium' | 'complex', number> = {
  simple: 20000,
  medium: 60000,
  complex: 150000,
};

/**
 * Parses a raw JSON response string from Claude into a Classification object.
 * Falls back to defaults when parsing fails.
 */
export function parseClassificationResult(
  text: string,
  instruction: string,
  parseJsonObject: (text: string, label: string) => Record<string, unknown>,
  calculateBuildFee: (opts: { estimatedTokens: number }) => number,
  calculateAddOnTotal: (types: IntegrationType[]) => number,
): Classification {
  let raw: Record<string, unknown>;
  try {
    raw = parseJsonObject(text, 'classification');
  } catch {
    console.log('classification_parse_fallback', { instruction: instruction.slice(0, 60) });
    raw = { ...DEFAULT_CLASSIFICATION_RAW };
  }

  const complexityRaw = raw.complexity as string;
  const complexity: 'simple' | 'medium' | 'complex' =
    complexityRaw === 'simple' ? 'simple' : complexityRaw === 'medium' ? 'medium' : 'complex';

  const estimatedTokens = (raw.estimatedTokens as number) || TOKEN_ESTIMATES_BY_COMPLEXITY[complexity];
  const priceCents = calculateBuildFee({ estimatedTokens });

  const parsed: Classification = {
    appType: (raw.appType as string) || 'web_app',
    complexity,
    hasDataLayer: Boolean(raw.hasDataLayer),
    hasAuth: Boolean(raw.hasAuth),
    hasPayments: Boolean(raw.hasPayments),
    hasExternalApis: Boolean(raw.hasExternalApis),
    ambiguityScore: (raw.ambiguityScore as number) || 5,
    missingRequirements: (raw.missingRequirements as string[]) || [],
    estimatedTokens,
    priceCents,
    suggestedPhilosophy:
      (raw.suggestedPhilosophy as DesignPhilosophy) ||
      PHILOSOPHY_AUTO_SELECT[raw.appType as string] ||
      'void_glass',
    buildType: (raw.buildType as 'general' | 'presentation' | 'prd_studio' | 'growth_lab' | 'deploy_operate') || 'general',
    integrations: [],
    addOnMonthlyCents: 0,
  };

  // Derive integration manifest from classification flags
  const integrations: IntegrationManifestItem[] = [];

  if (parsed.hasDataLayer) {
    integrations.push({ type: 'database' as IntegrationType, reason: 'App stores and manages data' });
  }
  if (parsed.hasAuth) {
    integrations.push({ type: 'auth_basic' as IntegrationType, reason: 'App needs login or access control' });
  }
  if (parsed.hasPayments) {
    integrations.push({ type: 'payments' as IntegrationType, reason: 'App processes payments or transactions' });
  }
  if (parsed.hasExternalApis) {
    integrations.push({ type: 'external_api' as IntegrationType, reason: 'App connects to third-party services' });
  }

  // Always include basic email and file storage when data layer is present
  if (parsed.hasDataLayer) {
    if (!integrations.find(i => i.type === 'email_basic')) {
      integrations.push({ type: 'email_basic' as IntegrationType, reason: 'Notifications for data changes' });
    }
    if (!integrations.find(i => i.type === 'file_storage_basic')) {
      integrations.push({ type: 'file_storage_basic' as IntegrationType, reason: 'Basic file upload support' });
    }
  }

  parsed.integrations = integrations;
  parsed.addOnMonthlyCents = calculateAddOnTotal(integrations.map(i => i.type));

  // M1: Most requests go through the consultative general build flow.
  // Presentations use the SlideSpec pipeline; everything else is forced to 'general'.
  if (parsed.buildType !== 'presentation') {
    parsed.buildType = 'general';
  }

  return parsed;
}
