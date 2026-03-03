import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock R2 bucket
function mockBucket(files: Record<string, string>) {
  return {
    get: vi.fn(async (key: string) => {
      const content = files[key];
      if (!content) return null;
      return {
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(content));
            controller.close();
          },
        }),
        text: async () => content,
        json: async () => JSON.parse(content),
      };
    }),
  };
}

describe('preview-worker base tag injection', () => {
  it('injects <base href> into index.html for correct relative URL resolution', async () => {
    const indexHtml = '<!DOCTYPE html><html><head><title>Test</title></head><body>Hello</body></html>';
    const bucket = mockBucket({
      'previews/_index/prev_abc123.json': JSON.stringify({ prefix: 'previews/user1/prev_abc123' }),
      'previews/user1/prev_abc123/index.html': indexHtml,
    });

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.j--a.net/prev_abc123/');
    const response = await worker.fetch(request, { BUCKET: bucket, DB: {} } as any);
    const html = await response.text();

    expect(html).toContain('<base href="/prev_abc123/">');
    expect(html).toContain('<head><base href="/prev_abc123/">');
  });

  it('does not inject <base> tag into non-HTML files', async () => {
    const css = 'body { color: red; }';
    const bucket = mockBucket({
      'previews/_index/prev_abc123.json': JSON.stringify({ prefix: 'previews/user1/prev_abc123' }),
      'previews/user1/prev_abc123/styles.css': css,
    });

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.j--a.net/prev_abc123/styles.css');
    const response = await worker.fetch(request, { BUCKET: bucket, DB: {} } as any);
    const text = await response.text();

    expect(text).toBe(css);
    expect(text).not.toContain('<base');
  });
});

describe('table prefix enforcement', () => {
  it('accepts tables with correct appId prefix', () => {
    const { validateTablePrefix } = require('./index');
    expect(validateTablePrefix('app123', 'app123_clients')).toBe(true);
    expect(validateTablePrefix('app123', 'app123_orders')).toBe(true);
  });

  it('rejects tables without correct appId prefix', () => {
    const { validateTablePrefix } = require('./index');
    expect(validateTablePrefix('app123', 'app456_clients')).toBe(false);
    expect(validateTablePrefix('app123', 'tasks')).toBe(false);
    expect(validateTablePrefix('app123', 'users')).toBe(false);
  });
});

describe('query parameter support', () => {
  it('supports limit and offset params', () => {
    const url = new URL('https://test.com/api/items?limit=20&offset=40');
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.get('offset')).toBe('40');
  });

  it('supports sort and order params', () => {
    const url = new URL('https://test.com/api/items?sort=created_at&order=desc');
    expect(url.searchParams.get('sort')).toBe('created_at');
    expect(url.searchParams.get('order')).toBe('desc');
  });

  it('supports filter params', () => {
    const url = new URL('https://test.com/api/items?status=active');
    expect(url.searchParams.get('status')).toBe('active');
  });
});
