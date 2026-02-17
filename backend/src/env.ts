export type GoalType = 'build' | 'grow' | 'operate' | 'custom';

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
  RUNTIME_V2_DUAL_WRITE?: string;
  RUNTIME_V2_READ_MODE?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUDIENCE?: string;
  ACCESS_ISSUER?: string;
  CLERK_ISSUER?: string;
  CLERK_AUDIENCE?: string;
  CLERK_JWKS_URL?: string;
  OPS_TRIGGER_TOKEN?: string;
  SLACK_ALERT_WEBHOOK?: string;
  RELEASE_OWNER?: string;
  ROLLBACK_OWNER?: string;
}

export function parseAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw.split(',').map((v) => v.trim()).filter(Boolean);
}
