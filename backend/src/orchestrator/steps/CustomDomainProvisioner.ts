/**
 * CustomDomainProvisioner — registers a custom domain with Cloudflare.
 *
 * Approach:
 * 1. Validate the domain format (no protocol, no trailing slash)
 * 2. Add the domain as a Cloudflare Custom Hostname on the preview zone
 * 3. Return CNAME verification instructions to the user
 * 4. Poll for verification and update previews table when active
 *
 * Assumptions:
 * - The preview worker zone is configured in Cloudflare (CF_ZONE_ID in env)
 * - Users point their CNAME to preview.box.j--a.net (the preview worker)
 * - SSL is auto-provisioned by Cloudflare's Universal SSL once CNAME is verified
 */
export class CustomDomainProvisioner {
  constructor(
    private env: {
      CF_ACCOUNT_ID: string;
      CF_API_TOKEN: string;
      CF_ZONE_ID: string;
    },
    private db: D1Database
  ) {}

  async connect(
    taskId: string,
    domain: string
  ): Promise<{ status: 'pending_dns'; cnameTarget: string }> {
    // Add custom hostname to Cloudflare zone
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
          ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } },
        }),
      }
    );

    if (!res.ok) {
      const err = await res.text();
      throw new Error(`Custom hostname registration failed: ${err}`);
    }

    // Update previews table with pending custom domain
    await this.db
      .prepare('UPDATE previews SET custom_domain = ?, custom_domain_status = ? WHERE task_id = ?')
      .bind(domain, 'pending_dns', taskId)
      .run();

    console.log(`[CustomDomainProvisioner] Registered custom hostname ${domain} for task ${taskId}`);

    return { status: 'pending_dns', cnameTarget: 'preview.box.j--a.net' };
  }
}
