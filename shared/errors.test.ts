import { describe, it, expect } from 'vitest';
import {
  formatErrorForUser,
  isKnownErrorCode,
  ERROR_MESSAGES,
  type ErrorCode,
} from './errors';

describe('formatErrorForUser', () => {
  it('returns a human-readable message for a known error code', () => {
    const msg = formatErrorForUser('UNAUTHORIZED');
    expect(msg).toBe('You need to sign in to continue.');
  });

  it('returns a human-readable message for billing codes', () => {
    const msg = formatErrorForUser('PAYMENT_REQUIRED');
    expect(msg).toBe('This feature requires a paid plan. Please upgrade to continue.');
  });

  it('returns the fallback message for an unknown code', () => {
    const msg = formatErrorForUser('TOTALLY_FAKE_CODE');
    expect(msg).toContain('Something went wrong');
  });

  it('returns the fallback message for undefined', () => {
    const msg = formatErrorForUser(undefined);
    expect(msg).toContain('Something went wrong');
  });

  it('returns the fallback message for null', () => {
    const msg = formatErrorForUser(null);
    expect(msg).toContain('Something went wrong');
  });

  it('returns the fallback message for an empty string', () => {
    const msg = formatErrorForUser('');
    expect(msg).toContain('Something went wrong');
  });
});

describe('isKnownErrorCode', () => {
  it('returns true for a known error code', () => {
    expect(isKnownErrorCode('UNAUTHORIZED')).toBe(true);
    expect(isKnownErrorCode('TASK_NOT_FOUND')).toBe(true);
    expect(isKnownErrorCode('FILE_NOT_FOUND')).toBe(true);
  });

  it('returns false for an unknown string', () => {
    expect(isKnownErrorCode('NOT_A_REAL_CODE')).toBe(false);
    expect(isKnownErrorCode('')).toBe(false);
  });

  it('returns true for every error code defined in ERROR_MESSAGES', () => {
    for (const code of Object.keys(ERROR_MESSAGES)) {
      expect(isKnownErrorCode(code)).toBe(true);
    }
  });
});

describe('ERROR_MESSAGES', () => {
  it('has a message for every domain of error codes', () => {
    // Spot-check at least one code from each domain
    const sampleCodes: ErrorCode[] = [
      'UNAUTHORIZED',
      'PAYMENT_REQUIRED',
      'TASK_NOT_FOUND',
      'CANNOT_INVITE_SELF',
      'INVALID_REQUEST',
      'FILE_NOT_FOUND',
      'IMAGE_GEN_NOT_CONFIGURED',
      'RATE_LIMIT_MINUTE',
      'API_KEY_NOT_CONFIGURED',
      'AGENT_NOT_FOUND',
      'GRAPH_REQUIRES_NODES',
      'EXPERIMENT_NOT_FOUND',
      'SHARE_LINK_NOT_FOUND',
      'TEMPLATE_NOT_FOUND',
      'DECK_NOT_FOUND',
      'PDF_NOT_READY',
      'SHOPIFY_AUTH_REQUIRED',
    ];

    for (const code of sampleCodes) {
      expect(ERROR_MESSAGES[code]).toBeDefined();
      expect(ERROR_MESSAGES[code].length).toBeGreaterThan(0);
    }
  });

  it('all messages are non-empty strings', () => {
    for (const [code, msg] of Object.entries(ERROR_MESSAGES)) {
      expect(typeof msg).toBe('string');
      expect(msg.length).toBeGreaterThan(0);
    }
  });
});
