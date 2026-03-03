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
