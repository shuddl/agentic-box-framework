interface Env {
  BUCKET: R2Bucket;
  DB: D1Database;
}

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
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function securityHeaders(): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "frame-ancestors https://agentbox-app.pages.dev https://agentbox.prettygood.work https://box.j--a.net 'self'; form-action 'self'",
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Access-Control-Allow-Origin': '*',
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': '*',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    const url = new URL(request.url);
    const pathParts = url.pathname.split('/').filter(Boolean);

    if (pathParts.length === 0) {
      return new Response('AgentBox Preview Server', {
        status: 200,
        headers: { 'Content-Type': 'text/plain', ...securityHeaders() },
      });
    }

    const previewId = pathParts[0];
    const filePath = pathParts.slice(1).join('/') || 'index.html';

    // Resolve R2 prefix via index mapping
    const indexObj = await env.BUCKET.get(`previews/_index/${previewId}.json`);
    if (!indexObj) {
      return new Response(notFoundPage(previewId), {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...securityHeaders() },
      });
    }

    const { prefix } = await indexObj.json<{ prefix: string }>();

    // Try exact file path
    let obj = await env.BUCKET.get(`${prefix}/${filePath}`);

    // SPA fallback: if path has no extension and file not found, serve index.html
    if (!obj && !filePath.includes('.')) {
      obj = await env.BUCKET.get(`${prefix}/index.html`);
    }

    if (!obj) {
      return new Response(notFoundPage(previewId), {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...securityHeaders() },
      });
    }

    const contentType = getMimeType(filePath);
    return new Response(obj.body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=10, s-maxage=60, stale-while-revalidate=3600',
        ...securityHeaders(),
      },
    });
  },
};

function notFoundPage(previewId: string): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Preview Not Found</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#0a0a0a;color:#999}
.c{text-align:center}h1{color:#fff;font-size:1.5rem;margin-bottom:0.5rem}p{font-size:0.875rem}</style>
</head><body><div class="c"><h1>Preview not found</h1><p>${escapeHtml(previewId)}</p></div></body></html>`;
}
