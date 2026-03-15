import { describe, it, expect } from 'vitest';
import {
  getAllowedOrigins,
  isOriginAllowed,
  buildCorsHeaders,
} from './cors-config';

describe('getAllowedOrigins', () => {
  it('returns "*" when env var is not set', () => {
    expect(getAllowedOrigins({})).toBe('*');
  });

  it('returns "*" when env var is empty string', () => {
    expect(getAllowedOrigins({ ALLOWED_ORIGINS: '' })).toBe('*');
  });

  it('parses a single origin', () => {
    const result = getAllowedOrigins({
      ALLOWED_ORIGINS: 'https://example.com',
    });
    expect(result).toEqual(['https://example.com']);
  });

  it('parses comma-separated origins', () => {
    const result = getAllowedOrigins({
      ALLOWED_ORIGINS: 'https://example.com, https://staging.example.com',
    });
    expect(result).toEqual([
      'https://example.com',
      'https://staging.example.com',
    ]);
  });

  it('trims whitespace around origins', () => {
    const result = getAllowedOrigins({
      ALLOWED_ORIGINS: '  https://a.com , https://b.com  ',
    });
    expect(result).toEqual(['https://a.com', 'https://b.com']);
  });

  it('filters out empty entries from extra commas', () => {
    const result = getAllowedOrigins({
      ALLOWED_ORIGINS: 'https://a.com,,https://b.com,',
    });
    expect(result).toEqual(['https://a.com', 'https://b.com']);
  });
});

describe('isOriginAllowed', () => {
  it('returns true when no restriction is configured (dev mode)', () => {
    expect(isOriginAllowed('https://anything.com', {})).toBe(true);
  });

  it('returns true when origin is null and no restriction is configured', () => {
    expect(isOriginAllowed(null, {})).toBe(true);
  });

  it('returns true for matching origin', () => {
    const env = { ALLOWED_ORIGINS: 'https://example.com' };
    expect(isOriginAllowed('https://example.com', env)).toBe(true);
  });

  it('returns false for non-matching origin', () => {
    const env = { ALLOWED_ORIGINS: 'https://example.com' };
    expect(isOriginAllowed('https://evil.com', env)).toBe(false);
  });

  it('returns false when origin is null and restrictions are configured', () => {
    const env = { ALLOWED_ORIGINS: 'https://example.com' };
    expect(isOriginAllowed(null, env)).toBe(false);
  });

  it('matches one of multiple allowed origins', () => {
    const env = {
      ALLOWED_ORIGINS: 'https://a.com, https://b.com, https://c.com',
    };
    expect(isOriginAllowed('https://b.com', env)).toBe(true);
  });

  it('rejects origin not in the allowed list', () => {
    const env = {
      ALLOWED_ORIGINS: 'https://a.com, https://b.com',
    };
    expect(isOriginAllowed('https://d.com', env)).toBe(false);
  });

  it('supports wildcard subdomain matching', () => {
    const env = { ALLOWED_ORIGINS: 'https://*.pages.dev' };
    expect(isOriginAllowed('https://my-app.pages.dev', env)).toBe(true);
    expect(isOriginAllowed('https://preview-123.my-app.pages.dev', env)).toBe(true);
    expect(isOriginAllowed('https://evil.com', env)).toBe(false);
  });
});

describe('buildCorsHeaders', () => {
  it('includes Access-Control-Allow-Origin when origin is allowed', () => {
    const headers = buildCorsHeaders('https://example.com', {
      ALLOWED_ORIGINS: 'https://example.com',
    });
    expect(headers['Access-Control-Allow-Origin']).toBe('https://example.com');
  });

  it('includes standard CORS headers', () => {
    const headers = buildCorsHeaders('https://example.com', {
      ALLOWED_ORIGINS: 'https://example.com',
    });
    expect(headers['Access-Control-Allow-Methods']).toContain('GET');
    expect(headers['Access-Control-Allow-Methods']).toContain('POST');
    expect(headers['Access-Control-Allow-Methods']).toContain('DELETE');
    expect(headers['Access-Control-Allow-Headers']).toContain('Authorization');
    expect(headers['Access-Control-Allow-Headers']).toContain('Content-Type');
    expect(headers['Access-Control-Allow-Credentials']).toBe('true');
    expect(headers['Access-Control-Max-Age']).toBe('86400');
  });

  it('returns empty headers when origin is not allowed', () => {
    const headers = buildCorsHeaders('https://evil.com', {
      ALLOWED_ORIGINS: 'https://example.com',
    });
    expect(Object.keys(headers)).toHaveLength(0);
  });

  it('reflects request origin in dev mode (no restrictions)', () => {
    const headers = buildCorsHeaders('https://localhost:5173', {});
    expect(headers['Access-Control-Allow-Origin']).toBe('https://localhost:5173');
  });

  it('returns "*" for Allow-Origin when origin is null in dev mode', () => {
    const headers = buildCorsHeaders(null, {});
    expect(headers['Access-Control-Allow-Origin']).toBe('*');
  });

  it('returns empty headers when origin is null and restrictions are configured', () => {
    const headers = buildCorsHeaders(null, {
      ALLOWED_ORIGINS: 'https://example.com',
    });
    expect(Object.keys(headers)).toHaveLength(0);
  });
});
