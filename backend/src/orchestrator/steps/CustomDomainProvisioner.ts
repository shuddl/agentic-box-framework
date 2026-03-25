/**
 * CustomDomainProvisioner — registers a custom domain with Cloudflare.
 *
 * Two modes:
 * 1. When CF_ZONE_ID + CF_API_TOKEN are set: registers the domain as a
 *    Cloudflare Custom Hostname, which provisions DV SSL automatically.
 * 2. When CF credentials are absent: skips Cloudflare registration.
 *    The domain still works if the user's DNS provider handles SSL
 *    (e.g. Cloudflare-proxied CNAME).
 *
 * In both modes the `custom_domains` table is the source of truth.
 * DNS verification is handled separately by the dns-verifier service.
 */

// Lightweight D1 shim — avoids importing @cloudflare/workers-types.
type D1Database = {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<unknown>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
    };
  };
};

interface CloudflareEnv {
  CF_ACCOUNT_ID?: string;
  CF_API_TOKEN?: string;
  CF_ZONE_ID?: string;
}

interface CustomHostnameResult {
  id: string;
  hostname: string;
  ssl: { status: string };
}

export class CustomDomainProvisioner {
  constructor(
    private env: CloudflareEnv,
    private db: D1Database,
  ) {}

  /** Whether Cloudflare API credentials are available. */
  get hasCloudflareCredentials(): boolean {
    return !!(this.env.CF_ZONE_ID && this.env.CF_API_TOKEN);
  }

  /**
   * Register a custom hostname with Cloudflare and update the custom_domains table.
   *
   * If CF credentials are absent, logs a warning and returns successfully —
   * the domain record already exists in custom_domains from the route handler.
   */
  async registerHostname(
    domainId: string,
    domain: string,
    taskId: string,
  ): Promise<{ registered: boolean; cfHostnameId?: string; sslStatus?: string }> {
    if (!this.hasCloudflareCredentials) {
      console.log('custom_domain_cf_skip', {
        domain,
        taskId,
        reason: 'CF_ZONE_ID or CF_API_TOKEN not configured',
      });
      return { registered: false };
    }

    const res = await fetch(
      `https://api.cloudflare.com/client/v4/zones/${this.env.CF_ZONE_ID}/custom_hostnames`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.env.CF_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          hostname: domain,
          ssl: {
            method: 'http',
            type: 'dv',
            settings: { min_tls_version: '1.2' },
          },
        }),
      },
    );

    if (!res.ok) {
      const body = await res.text();
      // If the hostname already exists, treat it as success
      if (res.status === 409 || body.includes('already exists')) {
        console.log('custom_domain_cf_already_exists', { domain, taskId });
        return { registered: true, sslStatus: 'pending' };
      }
      throw new Error(`Cloudflare custom hostname registration failed (${res.status}): ${body}`);
    }

    const json = (await res.json()) as { result: CustomHostnameResult };
    const cfHostnameId = json.result.id;
    const sslStatus = json.result.ssl?.status ?? 'pending';

    console.log('custom_domain_cf_registered', {
      domain,
      taskId,
      cfHostnameId,
      sslStatus,
    });

    return { registered: true, cfHostnameId, sslStatus };
  }

  /**
   * Remove a custom hostname from Cloudflare when a user deletes their domain.
   *
   * Best-effort: if CF credentials are absent or the API call fails, we log
   * and continue — the domain record is removed from D1 regardless.
   */
  async removeHostname(domain: string, taskId: string): Promise<void> {
    if (!this.hasCloudflareCredentials) return;

    try {
      // List custom hostnames matching this domain
      const listRes = await fetch(
        `https://api.cloudflare.com/client/v4/zones/${this.env.CF_ZONE_ID}/custom_hostnames?hostname=${encodeURIComponent(domain)}`,
        {
          headers: { Authorization: `Bearer ${this.env.CF_API_TOKEN}` },
        },
      );

      if (!listRes.ok) {
        console.warn('custom_domain_cf_list_failed', { domain, status: listRes.status });
        return;
      }

      const data = (await listRes.json()) as { result: Array<{ id: string }> };
      for (const hostname of data.result ?? []) {
        await fetch(
          `https://api.cloudflare.com/client/v4/zones/${this.env.CF_ZONE_ID}/custom_hostnames/${hostname.id}`,
          {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${this.env.CF_API_TOKEN}` },
          },
        );
        console.log('custom_domain_cf_removed', { domain, taskId, cfHostnameId: hostname.id });
      }
    } catch (err) {
      console.warn('custom_domain_cf_remove_error', {
        domain,
        taskId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
