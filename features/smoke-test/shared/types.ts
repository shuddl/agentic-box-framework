/**
 * Smoke Test Shared Types — features/smoke-test/shared/types.ts
 *
 * Single source of truth for the smoke test report shape used by the
 * CLI script, the reusable backend runner, the admin API endpoint, and
 * the frontend panel. Neither backend nor frontend should redefine these.
 */

// ---------------------------------------------------------------------------
// Individual test result
// ---------------------------------------------------------------------------

export interface SmokeTestResult {
  name: string;
  endpoint: string;
  status: 'pass' | 'fail' | 'skip';
  statusCode?: number;
  durationMs: number;
  error?: string;
}

// ---------------------------------------------------------------------------
// Aggregate report
// ---------------------------------------------------------------------------

export interface SmokeTestReport {
  /** Base URL that was tested (e.g. "https://api.box.spencers.app") */
  target: string;
  /** ISO-8601 timestamp when the test run started */
  timestamp: string;
  results: SmokeTestResult[];
  passCount: number;
  failCount: number;
  skipCount: number;
  totalDurationMs: number;
}
