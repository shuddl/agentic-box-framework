import { describe, it, expect } from 'vitest';
import { parseJson, resolveAnalyticsWindow, json, readJsonBody, CORS_METHODS } from './response';

describe('parseJson', () => {
  it('parses valid JSON and returns the parsed value', () => {
    expect(parseJson('{"a":1}', {})).toEqual({ a: 1 });
  });

  it('returns the fallback for invalid JSON', () => {
    expect(parseJson('not-json', { fallback: true })).toEqual({ fallback: true });
  });

  it('returns the fallback for an empty string', () => {
    expect(parseJson('', [])).toEqual([]);
  });

  it('parses a JSON array', () => {
    expect(parseJson('[1,2,3]', [])).toEqual([1, 2, 3]);
  });

  it('parses nested objects', () => {
    const result = parseJson('{"a":{"b":"c"}}', {});
    expect(result).toEqual({ a: { b: 'c' } });
  });
});

describe('resolveAnalyticsWindow', () => {
  it('defaults to a 7-day window when no params are provided', () => {
    const result = resolveAnalyticsWindow(new Request('http://localhost/api/analytics'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      const from = new Date(result.from);
      const to = new Date(result.to);
      const diffMs = to.getTime() - from.getTime();
      const diffDays = Math.round(diffMs / (24 * 60 * 60 * 1000));
      expect(diffDays).toBe(7);
    }
  });

  it('uses provided from and to values', () => {
    const result = resolveAnalyticsWindow(
      new Request('http://localhost/api/analytics?from=2024-01-01&to=2024-01-31')
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.from).toContain('2024-01-01');
      expect(result.to).toContain('2024-01-31');
    }
  });

  it('returns an error when from > to', () => {
    const result = resolveAnalyticsWindow(
      new Request('http://localhost/api/analytics?from=2025-01-01&to=2024-01-01')
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/from/i);
    }
  });

  it('returns an error for invalid date strings', () => {
    const result = resolveAnalyticsWindow(
      new Request('http://localhost/api/analytics?from=not-a-date&to=2024-01-01')
    );
    expect(result.ok).toBe(false);
  });

  it('handles only a to param (from defaults to 7 days before)', () => {
    const result = resolveAnalyticsWindow(
      new Request('http://localhost/api/analytics?to=2024-06-15')
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.to).toContain('2024-06-15');
      const from = new Date(result.from);
      const to = new Date(result.to);
      expect(to.getTime() - from.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
    }
  });
});

describe('json', () => {
  it('returns a JSON response with status 200 by default', () => {
    const env = { ALLOWED_ORIGINS: '' } as unknown as import('../env').AppEnv;
    const res = json(new Request('http://localhost'), env, { ok: true });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/json');
  });

  it('allows a custom status code', () => {
    const env = { ALLOWED_ORIGINS: '' } as unknown as import('../env').AppEnv;
    const res = json(new Request('http://localhost'), env, { error: 'bad' }, 400);
    expect(res.status).toBe(400);
  });
});

describe('readJsonBody', () => {
  it('parses a valid JSON body', async () => {
    const req = new Request('http://localhost', {
      method: 'POST',
      body: JSON.stringify({ key: 'value' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const body = await readJsonBody<{ key: string }>(req);
    expect(body.key).toBe('value');
  });

  it('throws on invalid JSON', async () => {
    const req = new Request('http://localhost', {
      method: 'POST',
      body: 'not json',
    });
    await expect(readJsonBody(req)).rejects.toThrow('Invalid JSON');
  });
});

describe('CORS_METHODS', () => {
  it('includes standard HTTP methods', () => {
    expect(CORS_METHODS).toContain('GET');
    expect(CORS_METHODS).toContain('POST');
    expect(CORS_METHODS).toContain('DELETE');
  });
});
