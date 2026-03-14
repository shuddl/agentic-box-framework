/**
 * Centralized Feature Flag Registry
 *
 * Single source of truth for all feature flags used across backend and frontend.
 * This file has ZERO runtime dependencies — only pure types, constants, and a
 * pure evaluation function — so it can be imported from any environment
 * (Cloudflare Workers, Next.js, Node tests, etc.).
 *
 * Backend reads flags from env vars (AppEnv / wrangler.toml).
 * Frontend reads flags from NEXT_PUBLIC_* env vars or a config API.
 *
 * To add a new flag:
 *   1. Add an entry to FEATURE_FLAG_DEFINITIONS below.
 *   2. Add the corresponding env var to AppEnv (backend/src/env.ts).
 *   3. If the frontend needs it, add NEXT_PUBLIC_<FLAG_NAME> to .env.example.
 *   4. Use `isFeatureEnabled(envRecord, 'FLAG_NAME')` to check it.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * Union of all known feature flag names.
 * Each corresponds to an env var key on the backend and optionally a
 * NEXT_PUBLIC_<name> var on the frontend.
 */
export type FeatureFlag =
  | 'ENABLE_CLERK_AUTH'
  | 'DEV_BYPASS_AUTH'
  | 'REQUIRE_CLOUDFLARE_ACCESS'
  | 'REQUIRE_PAYMENT'
  | 'INTEGRATIONS_ENABLED'
  | 'GROW_ENABLED'
  | 'ENABLE_INTERNAL_BILLING_BYPASS';

/** Metadata for a single feature flag. */
export interface FeatureFlagDefinition {
  /** The env var key (same as the FeatureFlag union member). */
  name: FeatureFlag;

  /** Human-readable description shown in admin tooling and docs. */
  description: string;

  /**
   * Default value when the env var is unset/undefined.
   * - `true`  = enabled by default (stable, production-ready feature)
   * - `false` = disabled by default (in development or opt-in only)
   */
  defaultEnabled: boolean;

  /**
   * Which high-level product areas this flag gates.
   * Informational only — helps devs understand blast radius.
   */
  gates: string[];

  /**
   * The backend env var key. Always identical to `name`.
   * Listed explicitly for grep-ability.
   */
  backendEnvVar: string;

  /**
   * The frontend env var key, if applicable.
   * null means the flag is backend-only.
   */
  frontendEnvVar: string | null;
}

// ---------------------------------------------------------------------------
// Flag Definitions
// ---------------------------------------------------------------------------

/**
 * Master registry of every feature flag in AgentBox.
 *
 * **Conventions used in the existing codebase:**
 * - Flags checked with `=== 'true'`  → opt-in, default OFF (defaultEnabled: false)
 * - Flags checked with `!== 'false'` → opt-out, default ON  (defaultEnabled: true)
 *
 * The `defaultEnabled` value here matches the existing codebase behavior so that
 * `isFeatureEnabled(envRecord, flag)` returns the same boolean the current
 * inline checks produce when the env var is missing.
 */
export const FEATURE_FLAG_DEFINITIONS: Record<FeatureFlag, FeatureFlagDefinition> = {
  // ── Auth ──────────────────────────────────────────────────────────────────

  /**
   * Clerk JWT authentication.
   * Checked with `=== 'true'` in backend/src/index.ts — opt-in, default OFF.
   * When enabled, every non-public request must carry a valid Clerk JWT.
   */
  ENABLE_CLERK_AUTH: {
    name: 'ENABLE_CLERK_AUTH',
    description:
      'Enable Clerk JWT authentication for API requests. When false, auth falls through to Cloudflare Access or dev bypass.',
    defaultEnabled: false,
    gates: ['auth', 'api'],
    backendEnvVar: 'ENABLE_CLERK_AUTH',
    frontendEnvVar: 'NEXT_PUBLIC_ENABLE_CLERK_AUTH',
  },

  /**
   * Development auth bypass.
   * Checked with `=== 'true'` — opt-in, default OFF.
   * Skips all auth and uses x-user-id header or 'dev-user' fallback.
   * MUST remain false in production.
   */
  DEV_BYPASS_AUTH: {
    name: 'DEV_BYPASS_AUTH',
    description:
      'Skip all authentication and use a synthetic dev user. For local development only — never enable in production.',
    defaultEnabled: false,
    gates: ['auth', 'development'],
    backendEnvVar: 'DEV_BYPASS_AUTH',
    frontendEnvVar: null,
  },

  /**
   * Cloudflare Access JWT gate.
   * Checked with `!== 'false'` — opt-out, default ON.
   * Validates Cloudflare Access JWT on ops endpoints when no other auth mode applies.
   */
  REQUIRE_CLOUDFLARE_ACCESS: {
    name: 'REQUIRE_CLOUDFLARE_ACCESS',
    description:
      'Require Cloudflare Access JWT for ops/admin API paths. Disable only when Clerk or dev bypass is the primary auth mode.',
    defaultEnabled: true,
    gates: ['auth', 'ops'],
    backendEnvVar: 'REQUIRE_CLOUDFLARE_ACCESS',
    frontendEnvVar: null,
  },

  // ── Billing ───────────────────────────────────────────────────────────────

  /**
   * Payment requirement before build approval.
   * Checked with `!== 'false'` AND `DEV_BYPASS_AUTH !== 'true'` — opt-out, default ON.
   * When enabled, the approve action requires a valid paymentIntentId.
   */
  REQUIRE_PAYMENT: {
    name: 'REQUIRE_PAYMENT',
    description:
      'Require Stripe payment before a build can be approved. Disable for free-tier testing or local development.',
    defaultEnabled: true,
    gates: ['billing', 'build-approval'],
    backendEnvVar: 'REQUIRE_PAYMENT',
    frontendEnvVar: null,
  },

  /**
   * Internal billing bypass for admin/test users.
   * Checked with `=== 'true'` — opt-in, default OFF.
   * Grants full billing access to users listed in INTERNAL_BYPASS_USER_IDS
   * or ADMIN_USER_IDS without requiring a real Stripe subscription.
   */
  ENABLE_INTERNAL_BILLING_BYPASS: {
    name: 'ENABLE_INTERNAL_BILLING_BYPASS',
    description:
      'Allow admin and listed internal users to bypass Stripe billing checks. Requires INTERNAL_BYPASS_USER_IDS or ADMIN_USER_IDS to also be set.',
    defaultEnabled: false,
    gates: ['billing', 'admin'],
    backendEnvVar: 'ENABLE_INTERNAL_BILLING_BYPASS',
    frontendEnvVar: null,
  },

  // ── Product Capabilities ──────────────────────────────────────────────────

  /**
   * Integration add-ons (database, payments, custom domain, etc.).
   * Checked with `!== 'false'` in TaskOrchestrator — opt-out, default ON.
   * When disabled, classifier still runs but integration line items
   * are stripped from proposals and builds.
   */
  INTEGRATIONS_ENABLED: {
    name: 'INTEGRATIONS_ENABLED',
    description:
      'Enable integration add-on detection and pricing (real database, payments, custom domain). When false, all integration line items are suppressed.',
    defaultEnabled: true,
    gates: ['integrations', 'build-pipeline', 'pricing'],
    backendEnvVar: 'INTEGRATIONS_ENABLED',
    frontendEnvVar: 'NEXT_PUBLIC_INTEGRATIONS_ENABLED',
  },

  /**
   * Growth/marketing phase (landing page generation).
   * Checked with `!== 'false'` in TaskOrchestrator — opt-out, default ON.
   * When disabled, the generate_landing_page action returns an error.
   */
  GROW_ENABLED: {
    name: 'GROW_ENABLED',
    description:
      'Enable the Grow phase — landing page generation, growth experiments, and marketing tools. When false, grow-phase actions return a descriptive error.',
    defaultEnabled: true,
    gates: ['grow', 'landing-pages', 'marketing'],
    backendEnvVar: 'GROW_ENABLED',
    frontendEnvVar: null,
  },
} as const;

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

/**
 * Check whether a feature flag is enabled.
 *
 * @param flags - A record of env-var-like key/value pairs.
 *   On the backend this is typically `env` (AppEnv).
 *   On the frontend this could be `process.env` or a fetched config object.
 *   Keys should match the `backendEnvVar` (or `frontendEnvVar`) of the flag.
 *
 * @param flag - The feature flag name to evaluate.
 *
 * @returns `true` if the flag is enabled, `false` otherwise.
 *
 * Resolution logic:
 *   1. Look up `flags[flag]`. If the value is a string, normalize it.
 *   2. `'true'`  → enabled.
 *   3. `'false'` → disabled.
 *   4. Any other string or `undefined` → fall back to `defaultEnabled`.
 *
 * This handles the two patterns found in the codebase:
 *   - `env.FLAG === 'true'`   (opt-in flags, default false) ✔
 *   - `env.FLAG !== 'false'`  (opt-out flags, default true)  ✔
 */
export function isFeatureEnabled(
  flags: Record<string, string | undefined>,
  flag: FeatureFlag
): boolean {
  const definition = FEATURE_FLAG_DEFINITIONS[flag];
  const raw = flags[flag];

  if (raw === undefined || raw === null || raw === '') {
    return definition.defaultEnabled;
  }

  const normalized = String(raw).trim().toLowerCase();

  if (normalized === 'true') return true;
  if (normalized === 'false') return false;

  // Unrecognized value — treat as unset, fall back to default.
  return definition.defaultEnabled;
}

/**
 * Return all flag definitions as an array, useful for admin UIs
 * that want to enumerate and display every flag.
 */
export function getAllFlagDefinitions(): FeatureFlagDefinition[] {
  return Object.values(FEATURE_FLAG_DEFINITIONS);
}

/**
 * Evaluate all flags against a given env record and return
 * a map of flag name to current enabled state.
 * Useful for sending the full flag state to the frontend in one API call.
 */
export function evaluateAllFlags(
  flags: Record<string, string | undefined>
): Record<FeatureFlag, boolean> {
  const result = {} as Record<FeatureFlag, boolean>;
  for (const flag of Object.keys(FEATURE_FLAG_DEFINITIONS) as FeatureFlag[]) {
    result[flag] = isFeatureEnabled(flags, flag);
  }
  return result;
}
