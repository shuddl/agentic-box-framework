/**
 * Tests for handleServePreview — the serving logic in previews.ts.
 *
 * Covers MIME types, stopped/expired previews, SPA fallback, path traversal
 * blocking, and empty R2 prefix handling.
 */

import { describe, it, expect, vi } from 'vitest';
import { handleServePreview } from './previews';

vi.mock('../utils/access', () => ({
  requireTaskAccessRole: vi.fn().mockResolvedValue({ role: 'editor' }),
}));

function makeEnv() {
  return {
    DB: {
      prepare: vi.fn().mockReturnValue({
        bind: vi.fn().mockReturnValue({
          all: vi.fn().mockResolvedValue({ results: [] }),
          run: vi.fn().mockResolvedValue({ success: true }),
          first: vi.fn().mockResolvedValue(null),
        }),
      }),
    },
    WORKSPACES: {
      get: vi.fn().mockResolvedValue(null),
      delete: vi.fn().mockResolvedValue(undefined),
    },
    ALLOWED_ORIGINS: '',
  } as unknown as import('../env').AppEnv;
}

/** Helper: set up env so the preview exists and is running */
function withRunningPreview(env: ReturnType<typeof makeEnv>) {
  (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
    bind: vi.fn().mockReturnValue({
      first: vi.fn().mockResolvedValue({
        r2_prefix: 'ws/prev-1',
        status: 'running',
        entry_file: 'index.html',
      }),
    }),
  });
}

// ---------------------------------------------------------------------------
// MIME type tests
// ---------------------------------------------------------------------------
describe('handleServePreview — MIME types', () => {
  const extensions: Array<{ ext: string; expected: string }> = [
    { ext: 'css', expected: 'text/css' },
    { ext: 'js', expected: 'application/javascript' },
    { ext: 'html', expected: 'text/html' },
    { ext: 'json', expected: 'application/json' },
    { ext: 'svg', expected: 'image/svg+xml' },
    { ext: 'png', expected: 'image/png' },
    { ext: 'jpg', expected: 'image/jpeg' },
    { ext: 'gif', expected: 'image/gif' },
    { ext: 'ico', expected: 'image/x-icon' },
    { ext: 'woff', expected: 'font/woff' },
    { ext: 'woff2', expected: 'font/woff2' },
    { ext: 'ttf', expected: 'font/ttf' },
  ];

  for (const { ext, expected } of extensions) {
    it(`returns Content-Type ${expected} for .${ext} files`, async () => {
      const env = makeEnv();
      withRunningPreview(env);
      (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockResolvedValue({
        body: new ReadableStream(),
        httpMetadata: {},
      });

      const res = await handleServePreview(`/preview/prev-1/file.${ext}`, env);
      expect(res.status).toBe(200);
      expect(res.headers.get('Content-Type')).toBe(expected);
    });
  }

  it('falls back to R2 httpMetadata content type for unknown extensions', async () => {
    const env = makeEnv();
    withRunningPreview(env);
    (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      body: new ReadableStream(),
      httpMetadata: { contentType: 'application/wasm' },
    });

    const res = await handleServePreview('/preview/prev-1/module.wasm', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/wasm');
  });

  it('falls back to application/octet-stream when no type is known', async () => {
    const env = makeEnv();
    withRunningPreview(env);
    (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      body: new ReadableStream(),
      httpMetadata: {},
    });

    const res = await handleServePreview('/preview/prev-1/file.xyz123', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/octet-stream');
  });
});

// ---------------------------------------------------------------------------
// Stopped / expired previews
// ---------------------------------------------------------------------------
describe('handleServePreview — stopped/expired previews', () => {
  it('returns 410 for stopped previews', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({
          r2_prefix: 'ws/prev-1',
          status: 'stopped',
          entry_file: 'index.html',
        }),
      }),
    });

    const res = await handleServePreview('/preview/prev-1/index.html', env);
    expect(res.status).toBe(410);
    const body = await res.text();
    expect(body).toMatch(/stopped/i);
  });

  it('returns 404 for non-existent preview IDs', async () => {
    const env = makeEnv();
    const res = await handleServePreview('/preview/does-not-exist/index.html', env);
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// SPA fallback
// ---------------------------------------------------------------------------
describe('handleServePreview — SPA fallback', () => {
  it('serves index.html for non-file paths when exact file is not found', async () => {
    const env = makeEnv();
    withRunningPreview(env);

    let callCount = 0;
    (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockImplementation((key: string) => {
      callCount++;
      // First call: the exact path (e.g., "ws/prev-1/about") => not found
      // Second call: the fallback (e.g., "ws/prev-1/index.html") => found
      if (callCount === 1) return Promise.resolve(null);
      return Promise.resolve({
        body: new ReadableStream(),
        httpMetadata: { contentType: 'text/html' },
      });
    });

    const res = await handleServePreview('/preview/prev-1/about', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/html');
  });

  it('returns 404 when both exact path and fallback index.html are missing', async () => {
    const env = makeEnv();
    withRunningPreview(env);
    // All R2 gets return null
    (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    const res = await handleServePreview('/preview/prev-1/about', env);
    expect(res.status).toBe(404);
  });

  it('serves root path as index.html', async () => {
    const env = makeEnv();
    withRunningPreview(env);
    (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      body: new ReadableStream(),
      httpMetadata: { contentType: 'text/html' },
    });

    const res = await handleServePreview('/preview/prev-1/', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/html');
  });
});

// ---------------------------------------------------------------------------
// Path traversal
// ---------------------------------------------------------------------------
describe('handleServePreview — path traversal blocking', () => {
  it('rejects ../../../etc/passwd', async () => {
    const env = makeEnv();
    const res = await handleServePreview('/preview/prev-1/../../../etc/passwd', env);
    expect(res.status).toBe(400);
  });

  it('rejects ../../ double-dot sequences', async () => {
    const env = makeEnv();
    const res = await handleServePreview('/preview/prev-1/../../secret', env);
    expect(res.status).toBe(400);
  });

  it('rejects single dot segments (./file)', async () => {
    const env = makeEnv();
    const res = await handleServePreview('/preview/prev-1/./hidden.html', env);
    expect(res.status).toBe(400);
  });

  it('rejects .. in deeper nested paths', async () => {
    const env = makeEnv();
    const res = await handleServePreview('/preview/prev-1/assets/../../../etc/passwd', env);
    expect(res.status).toBe(400);
  });
});

// ---------------------------------------------------------------------------
// Empty R2 prefix
// ---------------------------------------------------------------------------
describe('handleServePreview — empty R2 prefix', () => {
  it('handles empty r2_prefix gracefully', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({
          r2_prefix: '',
          status: 'running',
          entry_file: 'index.html',
        }),
      }),
    });

    // With empty prefix, key becomes "/index.html" — R2 should still be queried
    (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      body: new ReadableStream(),
      httpMetadata: { contentType: 'text/html' },
    });

    const res = await handleServePreview('/preview/prev-1/', env);
    expect(res.status).toBe(200);
    // Verify the R2 key used includes the file path
    const getCall = (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mock.calls[0][0] as string;
    expect(getCall).toContain('index.html');
  });

  it('returns 404 when R2 returns null for empty prefix', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({
          r2_prefix: '',
          status: 'running',
          entry_file: 'index.html',
        }),
      }),
    });
    (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockResolvedValue(null);

    const res = await handleServePreview('/preview/prev-1/app.js', env);
    expect(res.status).toBe(404);
  });
});

// ---------------------------------------------------------------------------
// Cache-Control header
// ---------------------------------------------------------------------------
describe('handleServePreview — response headers', () => {
  it('sets Cache-Control to no-cache', async () => {
    const env = makeEnv();
    withRunningPreview(env);
    (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      body: new ReadableStream(),
      httpMetadata: {},
    });

    const res = await handleServePreview('/preview/prev-1/style.css', env);
    expect(res.headers.get('Cache-Control')).toBe('no-cache');
  });
});
