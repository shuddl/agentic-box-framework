/**
 * Custom Domain Routes
 *
 * Allows users to map a custom domain to their deployed app's preview.
 *
 * Endpoints:
 *   POST   /api/tasks/:taskId/custom-domain  — register a domain
 *   GET    /api/tasks/:taskId/custom-domain   — get current domain status
 *   DELETE /api/tasks/:taskId/custom-domain   — remove domain mapping
 *
 * D1 table: custom_domains
 *   id TEXT PRIMARY KEY
 *   task_id TEXT NOT NULL
 *   domain TEXT NOT NULL UNIQUE
 *   status TEXT NOT NULL DEFAULT 'pending_verification'
 *   preview_id TEXT NOT NULL
 *   dns_instructions TEXT (JSON)
 *   verified_at TEXT
 *   created_at TEXT NOT NULL DEFAULT (datetime('now'))
 *
 * Assumptions:
 *   - Domain verification is manual (DNS CNAME check). A background job or
 *     admin action would flip status to 'verified'. This keeps the initial
 *     implementation simple while still being production-safe.
 *   - One custom domain per task (latest wins). If a task already has a domain,
 *     the old record is replaced.
 *   - The CNAME target is always preview.box.spencers.app. Changeable via the
 *     PREVIEW_HOST constant below.
 */

import type { AppEnv } from '../env';
import { CustomDomainProvisioner } from '../orchestrator/steps/CustomDomainProvisioner';
import { recordMetric } from '../observability/structured-metrics';

const PREVIEW_HOST = 'preview.box.spencers.app';

/** Lightweight domain format validation (RFC-ish, not exhaustive). */
function isValidDomain(domain: string): boolean {
  if (!domain || domain.length > 253) return false;
  // Must contain at least one dot, no spaces, no protocol prefix
  const re = /^(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})*\.[a-zA-Z]{2,}$/;
  return re.test(domain);
}

export interface CustomDomainRow {
  id: string;
  task_id: string;
  domain: string;
  status: string;
  preview_id: string;
  dns_instructions: string | null;
  verified_at: string | null;
  created_at: string;
}

export type CustomDomainStatus = 'pending_verification' | 'verified' | 'failed';

export interface CustomDomainResponse {
  domain: string;
  status: CustomDomainStatus;
  previewId: string;
  dnsInstructions: Array<{ type: string; name: string; value: string; ttl: number }>;
  verifiedAt: string | null;
  createdAt: string;
}

function buildDnsInstructions(domain: string): Array<{ type: string; name: string; value: string; ttl: number }> {
  return [
    {
      type: 'CNAME',
      name: domain,
      value: PREVIEW_HOST,
      ttl: 3600,
    },
  ];
}

function formatRow(row: CustomDomainRow): CustomDomainResponse {
  let dnsInstructions: Array<{ type: string; name: string; value: string; ttl: number }> = [];
  if (row.dns_instructions) {
    try {
      dnsInstructions = JSON.parse(row.dns_instructions);
    } catch {
      dnsInstructions = buildDnsInstructions(row.domain);
    }
  }
  return {
    domain: row.domain,
    status: row.status as CustomDomainStatus,
    previewId: row.preview_id,
    dnsInstructions,
    verifiedAt: row.verified_at,
    createdAt: row.created_at,
  };
}

/**
 * POST /api/tasks/:taskId/custom-domain
 *
 * Registers a custom domain for the task's latest preview deployment.
 */
export async function handleSetCustomDomain(
  request: Request,
  taskId: string,
  env: AppEnv,
  ctx: { userId: string }
): Promise<Response> {
  // Parse body
  let body: { domain?: string };
  try {
    body = (await request.json()) as { domain?: string };
  } catch {
    return jsonError('Invalid JSON body', 400);
  }

  const domain = (body.domain || '').trim().toLowerCase();
  if (!domain) {
    return jsonError('Missing required field: domain', 400);
  }
  if (!isValidDomain(domain)) {
    return jsonError('Invalid domain format. Provide a valid domain like app.example.com', 400);
  }

  // Look up the task's latest preview
  const preview = await env.DB.prepare(
    'SELECT id FROM previews WHERE task_id = ? ORDER BY created_at DESC LIMIT 1'
  )
    .bind(taskId)
    .first<{ id: string }>();

  if (!preview) {
    return jsonError('No preview deployment found for this task. Deploy your app first.', 404);
  }

  const previewId = preview.id;
  const dnsInstructions = buildDnsInstructions(domain);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  // Upsert: remove any existing domain for this task, then insert
  await env.DB.batch([
    env.DB.prepare('DELETE FROM custom_domains WHERE task_id = ?').bind(taskId),
    env.DB.prepare(
      `INSERT INTO custom_domains (id, task_id, domain, status, preview_id, dns_instructions, created_at)
       VALUES (?, ?, ?, 'pending_verification', ?, ?, ?)`
    ).bind(id, taskId, domain, previewId, JSON.stringify(dnsInstructions), now),
  ]);

  console.log('custom_domain_set', { taskId, domain, previewId, userId: ctx.userId });
  void recordMetric(env.DB as any, 'domain_registered', 1, { domain, task_id: taskId });

  // Register with Cloudflare Custom Hostnames API for SSL provisioning (if configured)
  const provisioner = new CustomDomainProvisioner(env as any, env.DB as any);
  try {
    const cfResult = await provisioner.registerHostname(id, domain, taskId);
    if (cfResult.registered) {
      console.log('custom_domain_cf_provisioned', { taskId, domain, sslStatus: cfResult.sslStatus });
    }
  } catch (cfErr) {
    // Non-blocking: domain is registered in our DB, Cloudflare registration can be retried
    console.warn('custom_domain_cf_registration_failed', {
      taskId,
      domain,
      error: cfErr instanceof Error ? cfErr.message : String(cfErr),
    });
  }

  return jsonOk({
    domain,
    status: 'pending_verification' as CustomDomainStatus,
    previewId,
    dnsInstructions,
    verifiedAt: null,
    createdAt: now,
  }, 201);
}

/**
 * GET /api/tasks/:taskId/custom-domain
 *
 * Returns the current custom domain configuration for a task.
 */
export async function handleGetCustomDomain(
  _request: Request,
  taskId: string,
  env: AppEnv,
  _ctx: { userId: string }
): Promise<Response> {
  const row = await env.DB.prepare(
    'SELECT id, task_id, domain, status, preview_id, dns_instructions, verified_at, created_at FROM custom_domains WHERE task_id = ? LIMIT 1'
  )
    .bind(taskId)
    .first<CustomDomainRow>();

  if (!row) {
    return jsonOk({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
  }

  return jsonOk(formatRow(row));
}

/**
 * DELETE /api/tasks/:taskId/custom-domain
 *
 * Removes the custom domain mapping for a task.
 */
export async function handleDeleteCustomDomain(
  _request: Request,
  taskId: string,
  env: AppEnv,
  ctx: { userId: string }
): Promise<Response> {
  const existing = await env.DB.prepare(
    'SELECT domain FROM custom_domains WHERE task_id = ? LIMIT 1'
  )
    .bind(taskId)
    .first<{ domain: string }>();

  if (!existing) {
    return jsonError('No custom domain configured for this task', 404);
  }

  await env.DB.prepare('DELETE FROM custom_domains WHERE task_id = ?').bind(taskId).run();

  // Remove from Cloudflare Custom Hostnames (best-effort, non-blocking)
  const provisioner = new CustomDomainProvisioner(env as any, env.DB as any);
  try {
    await provisioner.removeHostname(existing.domain, taskId);
  } catch {
    // Swallowed — DB record is already gone, CF cleanup is best-effort
  }

  console.log('custom_domain_removed', { taskId, domain: existing.domain, userId: ctx.userId });
  void recordMetric(env.DB as any, 'domain_removed', 1, { domain: existing.domain, task_id: taskId });

  return jsonOk({ ok: true, message: `Domain ${existing.domain} removed` });
}

// --- Helpers ---

function jsonOk(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
