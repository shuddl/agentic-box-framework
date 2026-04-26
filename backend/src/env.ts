export type GoalType = 'build' | 'grow' | 'operate' | 'custom' | 'pitch_deck' | 'plan_only';

export interface AppEnv {
  DB: D1Database;
  WORKSPACES: R2Bucket;
  TASK_ORCHESTRATOR: DurableObjectNamespace;
  ANTHROPIC_API_KEY: string;
  SECRETS_ENCRYPTION_KEY?: string;
  ENVIRONMENT: string;
  ALLOWED_ORIGINS?: string;
  REQUIRE_CLOUDFLARE_ACCESS?: string;
  ENABLE_CLERK_AUTH?: string;
  DEV_BYPASS_AUTH?: string;
  REQUIRE_PAYMENT?: string;
  INTEGRATIONS_ENABLED?: string;
  GROW_ENABLED?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUDIENCE?: string;
  ACCESS_ISSUER?: string;
  CLERK_ISSUER?: string;
  CLERK_AUDIENCE?: string;
  CLERK_JWKS_URL?: string;
  OPS_TRIGGER_TOKEN?: string;
  SLACK_ALERT_WEBHOOK?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_PUBLISHABLE_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  // M3 Payments — subscription plan price IDs from the Stripe dashboard
  STRIPE_PRICE_PRO?: string;
  STRIPE_PRICE_TEAM?: string;
  GEMINI_API_KEY?: string;
  GEMINI_QA_MODEL?: string;
  RELEASE_OWNER?: string;
  ROLLBACK_OWNER?: string;
  RESEND_API_KEY?: string;
  // Platform admin — comma-separated list of Clerk user IDs (user_xxxxx) with admin access
  ADMIN_USER_IDS?: string;
  // Legacy single-user fallback (deprecated, use ADMIN_USER_IDS)
  ADMIN_USER_ID?: string;
  // Internal billing bypass — declared in feature-flag registry but not consumed by any backend logic.
  // Kept for type parity with wrangler.toml. Value in production must remain "false".
  ENABLE_INTERNAL_BILLING_BYPASS?: string;
  INTERNAL_BYPASS_USER_IDS?: string;
  // M9.1 — AppRuntime Durable Object for per-app background job execution
  APP_RUNTIME?: DurableObjectNamespace;
  // M9.3 Per-agent billing price IDs (Stripe) — set after creating Stripe prices
  // Create prices in Stripe: $3/mo lite, $5/mo standard, $9/mo power, then paste IDs here
  STRIPE_PRICE_AGENT_LITE?: string;
  STRIPE_PRICE_AGENT_STANDARD?: string;
  STRIPE_PRICE_AGENT_POWER?: string;
  // Iteration 3 — Post-build add-on price IDs
  // Create prices in Stripe: $29/mo custom domain, $19/mo real database, $29/mo payments, then paste IDs here
  STRIPE_PRICE_CUSTOM_DOMAIN?: string;
  STRIPE_PRICE_REAL_DATABASE?: string;
  STRIPE_PRICE_PAYMENTS?: string;
  // App URL for Stripe redirect — e.g. https://box.j--a.net
  APP_URL?: string;
  // Per-build pricing — $23/mo flat hosting subscription after successful build
  STRIPE_HOSTING_PRICE_ID?: string;
  // Iteration 4 — Plausible analytics injection into generated apps
  // Set to the Plausible instance domain (e.g. plausible.io) to auto-inject analytics into each built app
  PLAUSIBLE_DOMAIN?: string;
  // Iteration 6/7 — Cloudflare REST API credentials for D1 provisioning + Custom Hostname registration
  CF_ACCOUNT_ID?: string;
  CF_API_TOKEN?: string;
  CF_ZONE_ID?: string;
  // Collaboration Durable Object — real-time co-editing presence
  COLLABORATION?: DurableObjectNamespace;
}

export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw.split(',').map((v) => v.trim()).filter(Boolean);
}

function parseOriginUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isPagesPreviewMatch(origin: URL, allowed: URL): boolean {
  if (origin.protocol !== allowed.protocol) return false;
  if (!allowed.hostname.endsWith('.pages.dev')) return false;
  return origin.hostname === allowed.hostname || origin.hostname.endsWith(`.${allowed.hostname}`);
}

function isWildcardAllowedMatch(origin: URL, allowedOrigin: string): boolean {
  const wildcard = allowedOrigin.match(/^(https?):\/\/\*\.(.+)$/i);
  if (!wildcard) return false;
  const protocol = `${wildcard[1].toLowerCase()}:`;
  const hostSuffix = wildcard[2].toLowerCase();
  if (origin.protocol.toLowerCase() !== protocol) return false;
  const host = origin.hostname.toLowerCase();
  return host === hostSuffix || host.endsWith(`.${hostSuffix}`);
}

export function isAllowedOrigin(origin: string, allowedOrigins: string[]): boolean {
  if (!origin) return false;

  for (const candidate of allowedOrigins) {
    if (origin === candidate) return true;

    const originUrl = parseOriginUrl(origin);
    if (!originUrl) return false;

    const allowedUrl = parseOriginUrl(candidate);
    if (allowedUrl && isPagesPreviewMatch(originUrl, allowedUrl)) return true;
    if (isWildcardAllowedMatch(originUrl, candidate)) return true;
  }

  return false;
}

export function resolveAllowedOrigin(origin: string | null, allowedOrigins: string[]): string | null {
  if (origin && isAllowedOrigin(origin, allowedOrigins)) {
    return origin;
  }
  if (allowedOrigins.length > 0) return allowedOrigins[0];
  return null;
}
