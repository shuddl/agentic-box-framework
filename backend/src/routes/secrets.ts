/**
 * Secret management route handlers.
 *
 * Extracted from backend/src/index.ts — handles CRUD for user secret profiles
 * and secret audit event retrieval.
 */

import type { AppEnv } from '../env';
import { json, readJsonBody, parseJson } from '../utils/response';
import { encryptSecret } from '../crypto/secrets';
import { logSecretAuditEvent } from '../observability/metrics';
import { recordMetric } from '../observability/structured-metrics';

export const SECRET_PROVIDERS = ['anthropic', 'openai', 'github', 'stripe', 'resend'] as const;
export type SecretProvider = (typeof SECRET_PROVIDERS)[number];

interface RequestContext {
  userId: string;
}

export async function handleGetSecretStatus(
  request: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const rows = await env.DB.prepare(
    'SELECT provider, updated_at, version FROM user_secret_profiles WHERE user_id = ? ORDER BY provider ASC'
  )
    .bind(requestContext.userId)
    .all();

  return json(request, env, {
    secrets: rows.results.map((row) => ({
      provider: row.provider,
      configured: true,
      updatedAt: row.updated_at,
      version: row.version || 1,
    })),
  });
}

export async function handleUpsertSecret(
  request: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ provider?: string; value?: string }>(request);
  const provider = (body.provider || '').trim().toLowerCase();
  const value = body.value || '';

  if (!SECRET_PROVIDERS.includes(provider as SecretProvider)) {
    return json(request, env, { error: `provider must be one of: ${SECRET_PROVIDERS.join(', ')}` }, 400);
  }
  if (value.trim().length < 8) {
    return json(request, env, { error: 'Secret value appears invalid' }, 400);
  }

  const encrypted = await encryptSecret(value, env);
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO user_secret_profiles (user_id, provider, ciphertext, iv, version, updated_at)
     VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(user_id, provider) DO UPDATE SET
       ciphertext = excluded.ciphertext,
       iv = excluded.iv,
       version = user_secret_profiles.version + 1,
       updated_at = excluded.updated_at`
  )
    .bind(requestContext.userId, provider, encrypted.ciphertext, encrypted.iv, now)
    .run();
  void recordMetric(env.DB as any, 'secret_upsert_count', 1, { provider, userId: requestContext.userId });
  await logSecretAuditEvent(env, requestContext.userId, provider, 'upserted', { source: 'api' });

  return json(request, env, { provider, configured: true, updatedAt: now });
}

export async function handleDeleteSecret(
  request: Request,
  providerPath: string,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const provider = providerPath.toLowerCase();
  if (!SECRET_PROVIDERS.includes(provider as SecretProvider)) {
    return json(request, env, { error: `provider must be one of: ${SECRET_PROVIDERS.join(', ')}` }, 400);
  }

  await env.DB.prepare('DELETE FROM user_secret_profiles WHERE user_id = ? AND provider = ?')
    .bind(requestContext.userId, provider)
    .run();
  void recordMetric(env.DB as any, 'secret_delete_count', 1, { provider, userId: requestContext.userId });
  await logSecretAuditEvent(env, requestContext.userId, provider, 'deleted', { source: 'api' });

  return json(request, env, { provider, deleted: true });
}

export async function handleGetSecretAuditEvents(
  request: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const rawLimit = Number(new URL(request.url).searchParams.get('limit') || '30');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 200) : 30;

  const rows = await env.DB.prepare(
    `SELECT id, provider, action, metadata_json, created_at
     FROM secret_audit_events
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?`
  )
    .bind(requestContext.userId, limit)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    events: rows.results.map((row) => ({
      id: row.id,
      provider: row.provider,
      action: row.action,
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
    })),
  });
}
