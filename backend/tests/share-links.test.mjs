import assert from 'node:assert/strict';
import test from 'node:test';

function generateToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map(b => b.toString(16).padStart(2, '0')).join('');
}

function isExpired(expiresAt) {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

function detectForwarded(viewerHash, originalViewerHash, timeSinceFirstAccess) {
  if (viewerHash === originalViewerHash) return false;
  return timeSinceFirstAccess < 5 * 60 * 1000;
}

test('generateToken produces 32-char hex string', () => {
  const token = generateToken();
  assert.equal(token.length, 32);
  assert.match(token, /^[0-9a-f]+$/);
});

test('isExpired returns false for null expiry', () => {
  assert.equal(isExpired(null), false);
});

test('isExpired returns true for past date', () => {
  assert.equal(isExpired('2020-01-01T00:00:00Z'), true);
});

test('isExpired returns false for future date', () => {
  assert.equal(isExpired('2030-01-01T00:00:00Z'), false);
});

test('detectForwarded flags different viewer within 5 min', () => {
  assert.equal(detectForwarded('hash_b', 'hash_a', 2 * 60 * 1000), true);
});

test('detectForwarded ignores different viewer after 5 min', () => {
  assert.equal(detectForwarded('hash_b', 'hash_a', 10 * 60 * 1000), false);
});

test('detectForwarded ignores same viewer', () => {
  assert.equal(detectForwarded('hash_a', 'hash_a', 1000), false);
});
