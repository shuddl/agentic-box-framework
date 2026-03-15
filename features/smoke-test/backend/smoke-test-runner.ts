/**
 * Smoke Test Runner — features/smoke-test/backend/smoke-test-runner.ts
 *
 * Reusable module that runs a standard set of health checks against a
 * deployed AgentBox instance. Works in both Workers (admin endpoint) and
 * Node/tsx (CLI script) since it only uses `fetch` and standard APIs.
 *
 * Assumptions:
 *   - The target exposes the standard AgentBox API surface (/api/health, etc.)
 *   - Authenticated checks are skipped when no authToken is provided.
 *   - A 10-second per-request timeout is used unless overridden.
 */

import type { SmokeTestResult, SmokeTestReport } from '../shared/types';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface SmokeTestConfig {
  baseUrl: string;
  authToken?: string;
  /** Per-request timeout in milliseconds (default 10 000) */
  timeoutMs?: number;
}

// ---------------------------------------------------------------------------
// Check definitions
// ---------------------------------------------------------------------------

interface CheckDef {
  name: string;
  endpoint: string;
  method: string;
  /** When true the check is skipped if no authToken is provided */
  requiresAuth?: boolean;
  /**
   * Validate the response. Return undefined on success or an error string.
   * `acceptableStatuses` is checked first; this runs only when the status
   * is in the acceptable set.
   */
  validate?: (res: Response, body: unknown) => string | undefined;
  /** Status codes that count as a pass. Defaults to [200]. */
  acceptableStatuses?: number[];
}

const CHECKS: CheckDef[] = [
  {
    name: 'Health check',
    endpoint: '/api/health',
    method: 'GET',
    validate: (_res, body) => {
      const b = body as Record<string, unknown> | null;
      if (!b || b.status !== 'ok') return 'Expected body.status === "ok"';
      return undefined;
    },
  },
  {
    name: 'Templates list',
    endpoint: '/api/templates',
    method: 'GET',
    validate: (_res, body) => {
      const b = body as Record<string, unknown> | null;
      if (!b || !Array.isArray(b.templates)) return 'Expected body.templates to be an array';
      return undefined;
    },
  },
  {
    name: 'CORS headers',
    endpoint: '/api/health',
    method: 'OPTIONS',
    acceptableStatuses: [204, 200],
    validate: (res) => {
      if (!res.headers.get('Access-Control-Allow-Methods')) {
        return 'Missing Access-Control-Allow-Methods header';
      }
      return undefined;
    },
  },
  {
    name: 'Auth required',
    endpoint: '/api/tasks',
    method: 'GET',
    acceptableStatuses: [401],
  },
  {
    name: 'Not found',
    endpoint: '/api/nonexistent',
    method: 'GET',
    acceptableStatuses: [404],
  },
  {
    name: 'Template detail',
    endpoint: '/api/templates/waitlist-builder',
    method: 'GET',
    acceptableStatuses: [200, 404],
  },
  {
    name: 'User plan (auth)',
    endpoint: '/api/user/plan',
    method: 'GET',
    requiresAuth: true,
  },
  {
    name: 'User builds (auth)',
    endpoint: '/api/user/builds',
    method: 'GET',
    requiresAuth: true,
  },
  {
    name: 'Onboarding status (auth)',
    endpoint: '/api/onboarding/status',
    method: 'GET',
    requiresAuth: true,
  },
  {
    name: 'Preview 404',
    endpoint: '/preview/nonexistent-id',
    method: 'GET',
    acceptableStatuses: [404],
  },
];

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

/**
 * Execute all smoke test checks against the target and return a full report.
 */
export async function runSmokeTests(config: SmokeTestConfig): Promise<SmokeTestReport> {
  const { baseUrl, authToken, timeoutMs = 10_000 } = config;
  const target = baseUrl.replace(/\/+$/, '');
  const timestamp = new Date().toISOString();
  const results: SmokeTestResult[] = [];
  const overallStart = Date.now();

  for (const check of CHECKS) {
    // Skip auth-gated checks when no token is available
    if (check.requiresAuth && !authToken) {
      results.push({
        name: check.name,
        endpoint: check.endpoint,
        status: 'skip',
        durationMs: 0,
        error: 'no token',
      });
      continue;
    }

    const start = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      const headers: Record<string, string> = {};
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      const res = await fetch(`${target}${check.endpoint}`, {
        method: check.method,
        headers,
        signal: controller.signal,
      });

      clearTimeout(timer);

      const durationMs = Date.now() - start;
      const acceptable = check.acceptableStatuses ?? [200];

      if (!acceptable.includes(res.status)) {
        results.push({
          name: check.name,
          endpoint: check.endpoint,
          status: 'fail',
          statusCode: res.status,
          durationMs,
          error: `Expected status ${acceptable.join('|')}, got ${res.status}`,
        });
        continue;
      }

      // Run body validation if provided (skip for OPTIONS / 204)
      if (check.validate && res.status !== 204) {
        let body: unknown = null;
        try {
          body = await res.json();
        } catch {
          // Body may not be JSON for some responses — that is OK for
          // checks that don't validate the body.
        }
        const validationError = check.validate(res, body);
        if (validationError) {
          results.push({
            name: check.name,
            endpoint: check.endpoint,
            status: 'fail',
            statusCode: res.status,
            durationMs,
            error: validationError,
          });
          continue;
        }
      }

      results.push({
        name: check.name,
        endpoint: check.endpoint,
        status: 'pass',
        statusCode: res.status,
        durationMs,
      });
    } catch (err: unknown) {
      const durationMs = Date.now() - start;
      const message =
        err instanceof Error
          ? err.name === 'AbortError'
            ? `Timeout after ${timeoutMs}ms`
            : err.message
          : 'Unknown error';
      results.push({
        name: check.name,
        endpoint: check.endpoint,
        status: 'fail',
        durationMs,
        error: message,
      });
    }
  }

  const totalDurationMs = Date.now() - overallStart;

  return {
    target,
    timestamp,
    results,
    passCount: results.filter((r) => r.status === 'pass').length,
    failCount: results.filter((r) => r.status === 'fail').length,
    skipCount: results.filter((r) => r.status === 'skip').length,
    totalDurationMs,
  };
}

// ---------------------------------------------------------------------------
// Report formatting (plain text — no ANSI)
// ---------------------------------------------------------------------------

/**
 * Format a SmokeTestReport as a human-readable plain-text string.
 * Uses box-drawing characters but no ANSI color codes (safe for JSON
 * logs, CI output, etc.)
 */
export function formatReport(report: SmokeTestReport): string {
  const lines: string[] = [];
  const SEP = '\u2550'.repeat(43); // heavy horizontal
  const THIN = '\u2500'.repeat(43); // light horizontal

  lines.push(SEP);
  lines.push(` AgentBox Smoke Test \u2014 ${report.target}`);
  lines.push(` ${report.timestamp}`);
  lines.push(SEP);
  lines.push('');

  const maxNameLen = Math.max(...report.results.map((r) => r.name.length));

  for (const r of report.results) {
    const icon = r.status === 'pass' ? '\u2713' : r.status === 'skip' ? '\u25CB' : '\u2717';
    const pad = '.'.repeat(Math.max(2, maxNameLen - r.name.length + 2));
    const timing =
      r.status === 'skip'
        ? `SKIP (${r.error ?? 'skipped'})`
        : `${r.durationMs}ms${r.error ? ` [${r.error}]` : ''}`;
    lines.push(` ${icon} ${r.name} ${pad} ${timing}`);
  }

  lines.push('');
  lines.push(THIN);
  lines.push(
    ` ${report.passCount} passed, ${report.failCount} failed, ${report.skipCount} skipped (${report.totalDurationMs}ms total)`,
  );
  lines.push(SEP);

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Colorized report formatting (ANSI codes for CLI)
// ---------------------------------------------------------------------------

/**
 * Format a SmokeTestReport with ANSI color codes for terminal output.
 */
export function formatReportColorized(report: SmokeTestReport): string {
  const RESET = '\x1b[0m';
  const GREEN = '\x1b[32m';
  const RED = '\x1b[31m';
  const YELLOW = '\x1b[33m';
  const DIM = '\x1b[2m';
  const BOLD = '\x1b[1m';
  const CYAN = '\x1b[36m';

  const lines: string[] = [];
  const SEP = '\u2550'.repeat(43);
  const THIN = '\u2500'.repeat(43);

  lines.push(`${DIM}${SEP}${RESET}`);
  lines.push(`${BOLD} AgentBox Smoke Test${RESET} ${DIM}\u2014${RESET} ${CYAN}${report.target}${RESET}`);
  lines.push(`${DIM} ${report.timestamp}${RESET}`);
  lines.push(`${DIM}${SEP}${RESET}`);
  lines.push('');

  const maxNameLen = Math.max(...report.results.map((r) => r.name.length));

  for (const r of report.results) {
    const pad = `${DIM}${'.'.repeat(Math.max(2, maxNameLen - r.name.length + 2))}${RESET}`;
    if (r.status === 'pass') {
      lines.push(` ${GREEN}\u2713${RESET} ${r.name} ${pad} ${DIM}${r.durationMs}ms${RESET}`);
    } else if (r.status === 'skip') {
      lines.push(
        ` ${YELLOW}\u25CB${RESET} ${r.name} ${pad} ${YELLOW}SKIP${RESET} ${DIM}(${r.error ?? 'skipped'})${RESET}`,
      );
    } else {
      lines.push(
        ` ${RED}\u2717${RESET} ${r.name} ${pad} ${RED}FAIL${RESET} ${DIM}${r.error ?? ''}${RESET}`,
      );
    }
  }

  lines.push('');
  lines.push(`${DIM}${THIN}${RESET}`);

  const summary = [
    report.passCount > 0 ? `${GREEN}${report.passCount} passed${RESET}` : `${report.passCount} passed`,
    report.failCount > 0 ? `${RED}${report.failCount} failed${RESET}` : `${report.failCount} failed`,
    report.skipCount > 0 ? `${YELLOW}${report.skipCount} skipped${RESET}` : `${report.skipCount} skipped`,
  ].join(', ');

  lines.push(` ${summary} ${DIM}(${report.totalDurationMs}ms total)${RESET}`);
  lines.push(`${DIM}${SEP}${RESET}`);

  return lines.join('\n');
}
