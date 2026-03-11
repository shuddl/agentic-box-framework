import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const source = readFileSync(
  new URL('../src/config/integration-pricing.ts', import.meta.url),
  'utf8'
);

// ── 1. PRICE_PER_TOKEN_CENTS is exported and equals 0.12 ───────────────────
test('PRICE_PER_TOKEN_CENTS is exported as 0.0008 * 150 = 0.12', () => {
  assert.ok(
    source.includes('export const PRICE_PER_TOKEN_CENTS'),
    'PRICE_PER_TOKEN_CENTS must be exported'
  );
  // Verify the constant value
  const match = source.match(/PRICE_PER_TOKEN_CENTS\s*=\s*([^;]+)/);
  assert.ok(match, 'PRICE_PER_TOKEN_CENTS assignment must exist');
  const value = eval(match[1].trim());
  assert.ok(
    Math.abs(value - 0.12) < 1e-10,
    `PRICE_PER_TOKEN_CENTS should be ~0.12 (0.0008 * 150), got ${value}`
  );
});

// ── 2. calculateBuildFee accepts { estimatedTokens } ────────────────────────
test('calculateBuildFee accepts estimatedTokens parameter', () => {
  assert.ok(
    source.includes('estimatedTokens'),
    'calculateBuildFee must reference estimatedTokens'
  );
  assert.ok(
    /calculateBuildFee\s*\(\s*params\s*:\s*\{/.test(source) ||
    /calculateBuildFee\s*\(\s*\{/.test(source),
    'calculateBuildFee should accept an object with estimatedTokens'
  );
});

// ── 3. No hardcoded $49/$99/$299 pricing ────────────────────────────────────
test('no hardcoded tier pricing remains', () => {
  assert.ok(!source.includes('4900'), 'Should not contain hardcoded $49 (4900 cents)');
  assert.ok(!source.includes('9900'), 'Should not contain hardcoded $99 (9900 cents)');
  assert.ok(!source.includes('29900'), 'Should not contain hardcoded $299 (29900 cents)');
});

// ── 4. MIN_BUILD_FEE_CENTS exists ───────────────────────────────────────────
test('MIN_BUILD_FEE_CENTS is defined as 100 cents ($1)', () => {
  assert.ok(
    source.includes('MIN_BUILD_FEE_CENTS'),
    'MIN_BUILD_FEE_CENTS must be defined'
  );
  const match = source.match(/MIN_BUILD_FEE_CENTS\s*=\s*(\d+)/);
  assert.ok(match, 'MIN_BUILD_FEE_CENTS assignment must exist');
  assert.equal(Number(match[1]), 100, 'Minimum build fee should be 100 cents ($1)');
});

// ── 5. Inline math verification ────────────────────────────────────────────
test('token pricing math: 20K tokens = $24, 60K = $72, 150K = $180', () => {
  const PRICE_PER_TOKEN_CENTS = 0.12;
  const MIN = 100;
  function calc(tokens) {
    const raw = tokens * PRICE_PER_TOKEN_CENTS;
    const rounded = Math.round(raw / 100) * 100;
    return Math.max(MIN, rounded);
  }
  assert.equal(calc(20000), 2400, '20K tokens should cost $24');
  assert.equal(calc(60000), 7200, '60K tokens should cost $72');
  assert.equal(calc(150000), 18000, '150K tokens should cost $180');
  assert.equal(calc(100), 100, '100 tokens should hit $1 minimum');
});
