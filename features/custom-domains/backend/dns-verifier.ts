/**
 * DNS Verification Service for Custom Domains
 *
 * Verifies that a custom domain's CNAME record points to our preview endpoint
 * using Cloudflare's DNS-over-HTTPS API (cloudflare-dns.com/dns-query).
 *
 * Assumptions:
 * - We use Cloudflare's DoH endpoint (no external dependencies needed)
 * - DNS propagation may take up to 48 hours; we retry up to MAX_CHECK_ATTEMPTS
 * - A domain is "verified" when its CNAME record points to CNAME_TARGET
 * - After MAX_CHECK_ATTEMPTS failed checks, domain status moves to 'failed'
 * - Domains marked 'failed' can be re-registered by the user (which resets attempts)
 */

import type { VerificationResult, VerificationBatchResult } from '../shared/types';
import { recordMetric } from '../../../backend/src/observability/structured-metrics';

/** The expected CNAME target for custom domains */
export const CNAME_TARGET = 'preview.box.j--a.net';

/** Maximum number of verification attempts before marking as failed */
export const MAX_CHECK_ATTEMPTS = 10;

/** DNS CNAME record type number per RFC 1035 */
const DNS_TYPE_CNAME = 5;

interface DnsAnswer {
  type: number;
  data: string;
}

interface DnsResponse {
  Answer?: DnsAnswer[];
}

interface PendingDomainRow {
  id: string;
  domain: string;
  check_attempts: number;
}

/**
 * Verify a single domain's DNS CNAME record points to our preview endpoint.
 *
 * Uses Cloudflare's DNS-over-HTTPS API for reliable, infrastructure-free lookups.
 * No Node.js APIs used - runs on Workers V8 runtime.
 */
export async function verifyDomain(domain: string): Promise<VerificationResult> {
  try {
    const response = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=CNAME`,
      { headers: { Accept: 'application/dns-json' } }
    );

    if (!response.ok) {
      return {
        domain,
        verified: false,
        cnameTarget: null,
        error: `DNS lookup failed (HTTP ${response.status}). This is usually temporary — try again in a few minutes.`,
      };
    }

    const data = (await response.json()) as DnsResponse;
    const cnameRecord = data.Answer?.find((a) => a.type === DNS_TYPE_CNAME);

    if (!cnameRecord) {
      return {
        domain,
        verified: false,
        cnameTarget: null,
        error: `No CNAME record found for ${domain}. Add a CNAME record pointing to ${CNAME_TARGET} in your DNS provider, then check again. DNS changes can take up to 48 hours to propagate.`,
      };
    }

    // Normalize: DNS responses often include a trailing dot (e.g. "preview.box.j--a.net.")
    const cnameTarget = cnameRecord.data.replace(/\.$/, '');
    const verified = cnameTarget.toLowerCase() === CNAME_TARGET.toLowerCase();

    return {
      domain,
      verified,
      cnameTarget,
      error: verified ? null : `CNAME points to ${cnameTarget} instead of ${CNAME_TARGET}. Update your CNAME record to point to ${CNAME_TARGET}.`,
    };
  } catch (err) {
    return {
      domain,
      verified: false,
      cnameTarget: null,
      error: err instanceof Error ? err.message : 'DNS verification failed',
    };
  }
}

/**
 * Run verification for all domains with status 'pending_verification'.
 *
 * For each pending domain:
 * - If CNAME matches: status -> 'verified', verified_at set
 * - If max attempts reached: status -> 'failed'
 * - Otherwise: check_attempts incremented, stays pending
 *
 * Returns a summary of which domains were verified, failed, or remain pending.
 */
export async function verifyPendingDomains(
  db: D1Database
): Promise<VerificationBatchResult> {
  const rows = await db
    .prepare(
      "SELECT id, domain, check_attempts FROM custom_domains WHERE status = 'pending_verification'"
    )
    .all();

  const results: VerificationBatchResult = {
    verified: [],
    failed: [],
    pending: [],
  };

  for (const row of (rows.results || []) as PendingDomainRow[]) {
    const result = await verifyDomain(row.domain);
    const attempts = (row.check_attempts || 0) + 1;
    const now = new Date().toISOString();

    if (result.verified) {
      await db
        .prepare(
          "UPDATE custom_domains SET status = 'verified', verified_at = datetime('now'), check_attempts = ?, last_check_at = ? WHERE id = ?"
        )
        .bind(attempts, now, row.id)
        .run();
      results.verified.push(row.domain);
      console.log('domain_verified', { domain: row.domain, attempts });
    } else if (attempts >= MAX_CHECK_ATTEMPTS) {
      await db
        .prepare(
          "UPDATE custom_domains SET status = 'failed', check_attempts = ?, last_check_at = ? WHERE id = ?"
        )
        .bind(attempts, now, row.id)
        .run();
      results.failed.push(row.domain);
      console.log('domain_verification_failed', {
        domain: row.domain,
        attempts,
        error: result.error,
      });
    } else {
      await db
        .prepare(
          'UPDATE custom_domains SET check_attempts = ?, last_check_at = ? WHERE id = ?'
        )
        .bind(attempts, now, row.id)
        .run();
      results.pending.push(row.domain);
    }
  }

  console.log('domain_verification_batch', results);
  return results;
}

/**
 * Verify a single domain by its task ID.
 *
 * Used for user-initiated verification checks (e.g. "Check DNS Now" button).
 * Returns the verification result and updates the database accordingly.
 */
export async function verifySingleDomain(
  db: D1Database,
  taskId: string
): Promise<VerificationResult & { status: string }> {
  const row = await db
    .prepare(
      'SELECT id, domain, status, check_attempts FROM custom_domains WHERE task_id = ? LIMIT 1'
    )
    .bind(taskId)
    .first<{ id: string; domain: string; status: string; check_attempts: number }>();

  if (!row) {
    return {
      domain: '',
      verified: false,
      cnameTarget: null,
      error: 'No custom domain configured for this task',
      status: 'not_found',
    };
  }

  const result = await verifyDomain(row.domain);
  const attempts = (row.check_attempts || 0) + 1;
  const now = new Date().toISOString();

  if (result.verified) {
    await db
      .prepare(
        "UPDATE custom_domains SET status = 'verified', verified_at = datetime('now'), check_attempts = ?, last_check_at = ? WHERE id = ?"
      )
      .bind(attempts, now, row.id)
      .run();
    console.log('domain_verified_manual', { domain: row.domain, taskId, attempts });
    void recordMetric(db as any, 'domain_verified', 1, { domain: row.domain, trigger: 'manual', attempts });
    return { ...result, status: 'verified' };
  }

  const newStatus = attempts >= MAX_CHECK_ATTEMPTS ? 'failed' : 'pending_verification';
  await db
    .prepare(
      'UPDATE custom_domains SET status = ?, check_attempts = ?, last_check_at = ? WHERE id = ?'
    )
    .bind(newStatus, attempts, now, row.id)
    .run();

  console.log('domain_verify_manual_result', {
    domain: row.domain,
    taskId,
    verified: false,
    attempts,
    newStatus,
  });

  return { ...result, status: newStatus };
}
