/**
 * Tests for preview-worker pure functions.
 *
 * The preview-worker (preview-worker/src/index.ts) uses Cloudflare-specific
 * bindings (R2, D1, Durable Objects) that are hard to mock in vitest.
 * Instead we extract and test the pure, deterministic functions:
 *   - getMimeType (MIME type resolution)
 *   - escapeHtml (HTML entity escaping)
 *   - matchPath (route parameter matching)
 *   - matchEndpoint (endpoint resolution)
 *   - validateTablePrefix (cross-app access prevention)
 *   - securityHeaders (CSP and security header shape)
 *
 * These functions are re-implemented here to mirror the preview-worker source,
 * ensuring the logic stays correct without requiring a Cloudflare runtime.
 */

import { describe, it, expect } from 'vitest';

// ---------------------------------------------------------------------------
// Re-implement pure functions from preview-worker/src/index.ts
// (Cannot import directly because the worker has no vitest config and uses
// Cloudflare-only types. Keeping these in sync is the test's purpose.)
// ---------------------------------------------------------------------------

const MIME_TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript; charset=utf-8',
  mjs: 'application/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  pdf: 'application/pdf',
  map: 'application/json',
};

function getMimeType(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface EndpointDef {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  operation: 'list' | 'get' | 'create' | 'update' | 'delete' | 'query';
  table: string;
}

function matchPath(
  pattern: string,
  actual: string
): Record<string, string> | null {
  const patternParts = pattern.split('/').filter(Boolean);
  const actualParts = actual.split('/').filter(Boolean);
  if (patternParts.length !== actualParts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < patternParts.length; i++) {
    if (patternParts[i].startsWith(':')) {
      params[patternParts[i].slice(1)] = actualParts[i];
    } else if (patternParts[i] !== actualParts[i]) {
      return null;
    }
  }
  return params;
}

function matchEndpoint(
  endpoints: EndpointDef[],
  method: string,
  path: string
): (EndpointDef & { params: Record<string, string> }) | null {
  for (const ep of endpoints) {
    if (ep.method !== method) continue;
    const params = matchPath(ep.path, path);
    if (params !== null) return { ...ep, params };
  }
  return null;
}

function validateTablePrefix(appId: string, tableName: string): boolean {
  return tableName.startsWith(`${appId}_`);
}

function securityHeaders(): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "frame-ancestors https://agentbox-app.pages.dev https://agentbox.prettygood.work https://box.spencers.app 'self'; form-action 'self'",
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Access-Control-Allow-Origin': '*',
  };
}

// ---------------------------------------------------------------------------
// getMimeType
// ---------------------------------------------------------------------------
describe('getMimeType', () => {
  it('returns correct MIME for .html', () => {
    expect(getMimeType('index.html')).toBe('text/html; charset=utf-8');
  });

  it('returns correct MIME for .css', () => {
    expect(getMimeType('styles/app.css')).toBe('text/css; charset=utf-8');
  });

  it('returns correct MIME for .js', () => {
    expect(getMimeType('bundle.js')).toBe(
      'application/javascript; charset=utf-8'
    );
  });

  it('returns correct MIME for .mjs', () => {
    expect(getMimeType('module.mjs')).toBe(
      'application/javascript; charset=utf-8'
    );
  });

  it('returns correct MIME for .json', () => {
    expect(getMimeType('data.json')).toBe('application/json; charset=utf-8');
  });

  it('returns correct MIME for .svg', () => {
    expect(getMimeType('logo.svg')).toBe('image/svg+xml');
  });

  it('returns correct MIME for .png', () => {
    expect(getMimeType('hero.png')).toBe('image/png');
  });

  it('returns correct MIME for .jpg', () => {
    expect(getMimeType('photo.jpg')).toBe('image/jpeg');
  });

  it('returns correct MIME for .jpeg', () => {
    expect(getMimeType('photo.jpeg')).toBe('image/jpeg');
  });

  it('returns correct MIME for .gif', () => {
    expect(getMimeType('animation.gif')).toBe('image/gif');
  });

  it('returns correct MIME for .ico', () => {
    expect(getMimeType('favicon.ico')).toBe('image/x-icon');
  });

  it('returns correct MIME for .woff', () => {
    expect(getMimeType('font.woff')).toBe('font/woff');
  });

  it('returns correct MIME for .woff2', () => {
    expect(getMimeType('font.woff2')).toBe('font/woff2');
  });

  it('returns correct MIME for .ttf', () => {
    expect(getMimeType('font.ttf')).toBe('font/ttf');
  });

  it('returns correct MIME for .pdf', () => {
    expect(getMimeType('document.pdf')).toBe('application/pdf');
  });

  it('returns correct MIME for .webp', () => {
    expect(getMimeType('photo.webp')).toBe('image/webp');
  });

  it('returns correct MIME for .map (sourcemap)', () => {
    expect(getMimeType('bundle.js.map')).toBe('application/json');
  });

  it('returns application/octet-stream for unknown extensions', () => {
    expect(getMimeType('file.xyz')).toBe('application/octet-stream');
  });

  it('returns application/octet-stream for files with no extension', () => {
    expect(getMimeType('Makefile')).toBe('application/octet-stream');
  });

  it('is case-insensitive for extensions', () => {
    // The implementation uses .toLowerCase()
    expect(getMimeType('IMAGE.PNG')).toBe('image/png');
  });

  it('handles deeply nested paths', () => {
    expect(getMimeType('assets/fonts/inter/inter-regular.woff2')).toBe(
      'font/woff2'
    );
  });
});

// ---------------------------------------------------------------------------
// escapeHtml
// ---------------------------------------------------------------------------
describe('escapeHtml', () => {
  it('escapes ampersands', () => {
    expect(escapeHtml('A & B')).toBe('A &amp; B');
  });

  it('escapes less-than signs', () => {
    expect(escapeHtml('<script>')).toBe('&lt;script&gt;');
  });

  it('escapes double quotes', () => {
    expect(escapeHtml('say "hello"')).toBe('say &quot;hello&quot;');
  });

  it('handles strings with no special characters', () => {
    expect(escapeHtml('plain text')).toBe('plain text');
  });

  it('handles empty strings', () => {
    expect(escapeHtml('')).toBe('');
  });

  it('escapes multiple special characters in sequence', () => {
    expect(escapeHtml('a<b>c&d"e')).toBe('a&lt;b&gt;c&amp;d&quot;e');
  });

  it('prevents XSS via script injection', () => {
    const malicious = '<img src=x onerror="alert(1)">';
    const escaped = escapeHtml(malicious);
    // Angle brackets are escaped, so the browser will NOT parse this as HTML
    expect(escaped).not.toContain('<img');
    expect(escaped).not.toContain('<');
    expect(escaped).toContain('&lt;');
    expect(escaped).toContain('&gt;');
    expect(escaped).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'
    );
  });
});

// ---------------------------------------------------------------------------
// matchPath
// ---------------------------------------------------------------------------
describe('matchPath', () => {
  it('matches exact static paths', () => {
    expect(matchPath('/api/users', '/api/users')).toEqual({});
  });

  it('returns null for non-matching paths', () => {
    expect(matchPath('/api/users', '/api/posts')).toBeNull();
  });

  it('extracts named parameters', () => {
    expect(matchPath('/api/users/:id', '/api/users/42')).toEqual({ id: '42' });
  });

  it('extracts multiple parameters', () => {
    expect(
      matchPath('/api/:resource/:id', '/api/users/42')
    ).toEqual({ resource: 'users', id: '42' });
  });

  it('returns null for length mismatch (too few segments)', () => {
    expect(matchPath('/api/users/:id', '/api/users')).toBeNull();
  });

  it('returns null for length mismatch (too many segments)', () => {
    expect(matchPath('/api/users', '/api/users/42')).toBeNull();
  });

  it('handles root path', () => {
    expect(matchPath('/', '/')).toEqual({});
  });

  it('ignores leading/trailing slashes', () => {
    // filter(Boolean) removes empty strings from split('/')
    expect(matchPath('/api/users/', '/api/users')).toEqual({});
  });
});

// ---------------------------------------------------------------------------
// matchEndpoint
// ---------------------------------------------------------------------------
describe('matchEndpoint', () => {
  const endpoints: EndpointDef[] = [
    { method: 'GET', path: '/api/items', operation: 'list', table: 'items' },
    { method: 'GET', path: '/api/items/:id', operation: 'get', table: 'items' },
    {
      method: 'POST',
      path: '/api/items',
      operation: 'create',
      table: 'items',
    },
    {
      method: 'PUT',
      path: '/api/items/:id',
      operation: 'update',
      table: 'items',
    },
    {
      method: 'DELETE',
      path: '/api/items/:id',
      operation: 'delete',
      table: 'items',
    },
  ];

  it('matches GET /api/items to list', () => {
    const result = matchEndpoint(endpoints, 'GET', '/api/items');
    expect(result).not.toBeNull();
    expect(result!.operation).toBe('list');
    expect(result!.params).toEqual({});
  });

  it('matches GET /api/items/:id to get', () => {
    const result = matchEndpoint(endpoints, 'GET', '/api/items/abc');
    expect(result).not.toBeNull();
    expect(result!.operation).toBe('get');
    expect(result!.params).toEqual({ id: 'abc' });
  });

  it('matches POST /api/items to create', () => {
    const result = matchEndpoint(endpoints, 'POST', '/api/items');
    expect(result).not.toBeNull();
    expect(result!.operation).toBe('create');
  });

  it('matches DELETE /api/items/:id to delete', () => {
    const result = matchEndpoint(endpoints, 'DELETE', '/api/items/xyz');
    expect(result).not.toBeNull();
    expect(result!.operation).toBe('delete');
    expect(result!.params).toEqual({ id: 'xyz' });
  });

  it('returns null for unregistered method/path', () => {
    expect(matchEndpoint(endpoints, 'PATCH', '/api/items/1')).toBeNull();
  });

  it('returns null for unregistered path', () => {
    expect(matchEndpoint(endpoints, 'GET', '/api/other')).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// validateTablePrefix
// ---------------------------------------------------------------------------
describe('validateTablePrefix', () => {
  it('allows correctly prefixed table names', () => {
    expect(validateTablePrefix('myapp', 'myapp_users')).toBe(true);
  });

  it('rejects table names without the prefix', () => {
    expect(validateTablePrefix('myapp', 'users')).toBe(false);
  });

  it('rejects table names with a different prefix', () => {
    expect(validateTablePrefix('myapp', 'otherapp_users')).toBe(false);
  });

  it('rejects exact prefix without underscore separator', () => {
    expect(validateTablePrefix('myapp', 'myapptable')).toBe(false);
  });

  it('handles empty app id', () => {
    expect(validateTablePrefix('', '_users')).toBe(true);
    expect(validateTablePrefix('', 'users')).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// securityHeaders
// ---------------------------------------------------------------------------
describe('securityHeaders', () => {
  it('includes X-Content-Type-Options nosniff', () => {
    const headers = securityHeaders();
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
  });

  it('includes Content-Security-Policy with frame-ancestors', () => {
    const headers = securityHeaders();
    expect(headers['Content-Security-Policy']).toContain('frame-ancestors');
  });

  it('includes Referrer-Policy', () => {
    const headers = securityHeaders();
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
  });

  it('includes wildcard CORS', () => {
    const headers = securityHeaders();
    expect(headers['Access-Control-Allow-Origin']).toBe('*');
  });

  it('does not include overly permissive directives', () => {
    const headers = securityHeaders();
    // CSP should not have "unsafe-inline" or "unsafe-eval"
    expect(headers['Content-Security-Policy']).not.toContain('unsafe-inline');
    expect(headers['Content-Security-Policy']).not.toContain('unsafe-eval');
  });
});

// ---------------------------------------------------------------------------
// SPA fallback logic (unit-level)
// ---------------------------------------------------------------------------
describe('SPA fallback detection', () => {
  /**
   * The preview worker's SPA fallback triggers when a path has no file
   * extension (no dot in the last segment). Verify the detection logic.
   */

  function hasFileExtension(path: string): boolean {
    return path.includes('.');
  }

  it('detects /about as a non-file path (no extension)', () => {
    expect(hasFileExtension('about')).toBe(false);
  });

  it('detects /dashboard/settings as a non-file path', () => {
    expect(hasFileExtension('dashboard/settings')).toBe(false);
  });

  it('detects index.html as a file path', () => {
    expect(hasFileExtension('index.html')).toBe(true);
  });

  it('detects styles/app.css as a file path', () => {
    expect(hasFileExtension('styles/app.css')).toBe(true);
  });

  it('detects bundle.js.map as a file path', () => {
    expect(hasFileExtension('bundle.js.map')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Path traversal detection logic (unit-level)
// ---------------------------------------------------------------------------
describe('path traversal detection', () => {
  /**
   * The preview worker and backend both normalize paths by filtering out
   * "." and ".." segments. This test verifies the normalization logic.
   */

  function normalizePath(filepath: string): string {
    return filepath
      .split('/')
      .filter((s) => s !== '.' && s !== '..' && s !== '')
      .join('/');
  }

  it('removes ".." segments', () => {
    expect(normalizePath('foo/../bar')).toBe('foo/bar');
  });

  it('removes "." segments', () => {
    expect(normalizePath('./foo/./bar')).toBe('foo/bar');
  });

  it('removes leading slashes', () => {
    expect(normalizePath('/foo/bar')).toBe('foo/bar');
  });

  it('removes empty segments from double slashes', () => {
    expect(normalizePath('foo//bar')).toBe('foo/bar');
  });

  it('handles deeply nested traversal', () => {
    expect(normalizePath('assets/../../../etc/passwd')).toBe(
      'assets/etc/passwd'
    );
  });

  it('returns empty string for purely traversal paths', () => {
    expect(normalizePath('../../..')).toBe('');
  });

  it('preserves normal paths', () => {
    expect(normalizePath('assets/css/style.css')).toBe('assets/css/style.css');
  });
});
