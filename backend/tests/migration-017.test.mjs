import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync(
  new URL('../migrations/017_shared_platform_infra.sql', import.meta.url),
  'utf8'
);

test('share_links table exists with required columns', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS share_links/);
  assert.match(sql, /token TEXT UNIQUE NOT NULL/);
  assert.match(sql, /module TEXT NOT NULL/);
  assert.match(sql, /require_email INTEGER/);
  assert.match(sql, /watermark INTEGER/);
  assert.match(sql, /expires_at TEXT/);
});

test('share_views table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS share_views/);
  assert.match(sql, /viewer_hash TEXT NOT NULL/);
  assert.match(sql, /is_forwarded INTEGER/);
});

test('share_section_events table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS share_section_events/);
  assert.match(sql, /dwell_ms INTEGER NOT NULL/);
  assert.match(sql, /event_type TEXT NOT NULL/);
});

test('collaboration_sessions table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS collaboration_sessions/);
  assert.match(sql, /current_section TEXT/);
});

test('health_checks table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS health_checks/);
  assert.match(sql, /latency_ms INTEGER/);
  assert.match(sql, /status_code INTEGER/);
});
