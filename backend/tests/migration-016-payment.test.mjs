import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync(new URL('../migrations/016_payment_and_deliverables.sql', import.meta.url), 'utf8');

test('build_payments table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS build_payments/);
  assert.match(sql, /stripe_payment_intent_id/);
  assert.match(sql, /amount_cents/);
});

test('build_retry_log table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS build_retry_log/);
  assert.match(sql, /attempt INTEGER/);
  assert.match(sql, /diagnosis TEXT/);
});

test('deliverables table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS deliverables/);
  assert.match(sql, /r2_key/);
  assert.match(sql, /download_url/);
});
