import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const sql = readFileSync(new URL('../migrations/018_module_tables.sql', import.meta.url), 'utf8');

test('pitch_decks table exists with deck_spec_json and brand_kit_json', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS pitch_decks/);
  assert.match(sql, /deck_spec_json TEXT/);
  assert.match(sql, /brand_kit_json TEXT/);
  assert.match(sql, /investor_variant TEXT/);
  assert.match(sql, /version INTEGER/);
});

test('pitch_deck_exports table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS pitch_deck_exports/);
  assert.match(sql, /format TEXT NOT NULL/);
  assert.match(sql, /r2_key TEXT/);
});

test('prd_documents table exists with evaluator scores', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS prd_documents/);
  assert.match(sql, /content_markdown TEXT/);
  assert.match(sql, /evaluator_scores_json TEXT/);
});

test('growth_experiments table exists with ICE scores', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS growth_experiments/);
  assert.match(sql, /ice_score REAL/);
  assert.match(sql, /hypothesis TEXT/);
});

test('operate_runbooks table exists', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS operate_runbooks/);
  assert.match(sql, /runbook_markdown TEXT/);
  assert.match(sql, /slos_json TEXT/);
});
