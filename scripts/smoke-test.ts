#!/usr/bin/env npx tsx

/**
 * Production smoke test for AgentBox.
 *
 * Usage:
 *   npx tsx scripts/smoke-test.ts [BASE_URL]
 *
 * Defaults to http://localhost:8787 if no URL provided.
 * Set SMOKE_TEST_TOKEN env var for authenticated endpoint tests.
 *
 * Exit codes:
 *   0 — all non-skipped tests passed
 *   1 — one or more tests failed
 */

import { runSmokeTests, formatReportColorized } from '../features/smoke-test/backend/smoke-test-runner';

async function main() {
  const baseUrl = process.argv[2] ?? 'http://localhost:8787';
  const authToken = process.env.SMOKE_TEST_TOKEN;

  const report = await runSmokeTests({ baseUrl, authToken });

  console.log('');
  console.log(formatReportColorized(report));
  console.log('');

  process.exit(report.failCount > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Smoke test runner crashed:', err);
  process.exit(1);
});
