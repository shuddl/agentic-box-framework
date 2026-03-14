/**
 * Progressive build strategy — skeleton first, then enhance.
 *
 * Splits a manifest into two phases:
 *   Phase 1 (Skeleton): App shell, routing, styles, data layer stubs
 *   Phase 2 (Features): Full page logic, interactions, integrations
 *
 * Each phase runs through Builder -> Validator -> Repair independently.
 * Phase 2 receives Phase 1 output as context, ensuring features build
 * on a verified working foundation.
 *
 * Manus-inspired: working software at every step, not just at the end.
 */

import type { ManifestFile } from './topo-sort';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface BuildPhase {
  name: 'skeleton' | 'features';
  files: ManifestFile[];
  promptModifier: string; // Additional instructions for this phase
}

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Minimum file count to justify splitting into two phases */
const PROGRESSIVE_THRESHOLD = 3;

/**
 * Path and purpose patterns that identify skeleton files.
 * Matched case-insensitively against both `path` and `purpose`.
 */
const SKELETON_PATH_PATTERNS = [
  'index.html',
  'styles.css',
  'style.css',
  'main.css',
  'global.css',
  'theme.css',
  'variables.css',
  'tokens.css',
];

const SKELETON_PURPOSE_KEYWORDS = [
  'shell',
  'layout',
  'navigation',
  'nav',
  'router',
  'routing',
  'data layer',
  'data-layer',
  'config',
  'configuration',
  'global style',
  'design token',
  'css variable',
  'theme',
  'app entry',
  'entry point',
  'main entry',
];

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

/**
 * Determines whether a manifest file belongs to the skeleton phase.
 *
 * A file is skeleton if:
 *  - Its path exactly matches a known skeleton file name, OR
 *  - Its `purpose` (lowercased) contains any skeleton keyword
 */
function isSkeletonFile(file: ManifestFile): boolean {
  const pathLower = file.path.toLowerCase();
  const purposeLower = file.purpose.toLowerCase();

  // Exact path match
  if (SKELETON_PATH_PATTERNS.includes(pathLower)) return true;

  // Purpose keyword match
  for (const keyword of SKELETON_PURPOSE_KEYWORDS) {
    if (purposeLower.includes(keyword)) return true;
  }

  return false;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Returns true when the manifest has enough files to benefit from a
 * two-phase progressive build. Small apps (<=3 files) build in one shot.
 */
export function shouldUseProgressiveBuild(manifest: ManifestFile[]): boolean {
  return manifest.length > PROGRESSIVE_THRESHOLD;
}

/**
 * Splits the manifest into ordered build phases.
 *
 * - If every file is classified as skeleton (common for very small apps),
 *   returns a single skeleton phase — no point splitting.
 * - Otherwise returns [skeleton, features] where skeleton runs first.
 */
export function splitIntoPhases(manifest: ManifestFile[]): BuildPhase[] {
  const skeleton: ManifestFile[] = [];
  const features: ManifestFile[] = [];

  for (const file of manifest) {
    if (isSkeletonFile(file)) {
      skeleton.push(file);
    } else {
      features.push(file);
    }
  }

  // If all files ended up in skeleton (small / simple app), return single phase
  if (features.length === 0) {
    return [
      {
        name: 'skeleton',
        files: skeleton,
        promptModifier: getSkeletonPromptModifier(),
      },
    ];
  }

  // If nothing matched as skeleton (unusual — no index.html or style file),
  // still return a single features phase rather than an empty skeleton
  if (skeleton.length === 0) {
    return [
      {
        name: 'features',
        files: features,
        promptModifier: getFeaturePromptModifier([]),
      },
    ];
  }

  return [
    {
      name: 'skeleton',
      files: skeleton,
      promptModifier: getSkeletonPromptModifier(),
    },
    {
      name: 'features',
      files: features,
      promptModifier: getFeaturePromptModifier(skeleton.map(f => f.path)),
    },
  ];
}

/**
 * Returns additional prompt instructions for the skeleton build phase.
 * Focuses the LLM on producing a minimal, working foundation.
 */
export function getSkeletonPromptModifier(): string {
  return [
    'PHASE: SKELETON — Build the foundational structure first.',
    'RULES FOR THIS PHASE:',
    '- Produce a MINIMAL but WORKING app shell that loads without errors.',
    '- Include navigation, routing stubs, and global styles.',
    '- Data layer should export function signatures with simple stub implementations (empty arrays, localStorage read/write).',
    '- Pages should render a heading and an empty-state placeholder — do NOT implement full feature logic yet.',
    '- The output must be loadable in a browser and display navigation between pages.',
    '- No complex interactions, no form handling, no API integrations in this phase.',
  ].join('\n');
}

/**
 * Returns additional prompt instructions for the feature build phase.
 * Tells the LLM to build on the existing skeleton without rewriting it.
 */
export function getFeaturePromptModifier(skeletonFiles: string[]): string {
  const fileList = skeletonFiles.length > 0
    ? skeletonFiles.map(f => `  - ${f}`).join('\n')
    : '  (none)';

  return [
    'PHASE: FEATURES — Build on the existing working skeleton.',
    'The following skeleton files have already been generated and validated:',
    fileList,
    'RULES FOR THIS PHASE:',
    '- Do NOT rewrite or duplicate any skeleton files — they are already working.',
    '- Import from skeleton files as needed (data layer, styles, router hooks).',
    '- Implement full feature logic: forms, interactions, validations, computed views.',
    '- Each file should be a complete, working module that integrates with the skeleton.',
    '- Handle loading, empty, error, and success states in every UI component.',
  ].join('\n');
}
