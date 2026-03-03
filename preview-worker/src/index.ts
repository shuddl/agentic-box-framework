interface Env {
  BUCKET: R2Bucket;
  DB: D1Database;
}

// Runtime config types (mirrors backend/src/config/runtime-schema.ts)
interface RuntimeConfig {
  version: 1;
  appId: string;
  tables: TableDef[];
  endpoints: EndpointDef[];
  seed?: SeedData[];
}

interface TableDef {
  name: string;
  columns: ColumnDef[];
}

interface ColumnDef {
  name: string;
  type: 'text' | 'integer' | 'real' | 'blob';
  primaryKey?: boolean;
  notNull?: boolean;
  defaultValue?: string | number | null;
}

interface EndpointDef {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  path: string;
  operation: 'list' | 'get' | 'create' | 'update' | 'delete' | 'query';
  table: string;
  filter?: string;
  orderBy?: string;
  searchColumns?: string[];
}

interface SeedData {
  table: string;
  rows: Record<string, unknown>[];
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
    const url = new URL(request.url);
    const pathParts = url.pathname.split('/').filter(Boolean);

    // Check if this is an API request so we can use the right CORS preflight
    const isApiRequest = pathParts.length >= 2 && pathParts[1] === 'api';

    // Handle CORS preflight — API routes allow mutations, static routes only GET/HEAD
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': isApiRequest
            ? 'GET, POST, PUT, DELETE, OPTIONS'
            : 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': isApiRequest
            ? 'Content-Type, Authorization'
            : '*',
          'Access-Control-Max-Age': '86400',
        },
      });
    }

    if (pathParts.length === 0) {
      return new Response('AgentBox Preview Server', {
        status: 200,
        headers: { 'Content-Type': 'text/plain', ...securityHeaders() },
      });
    }

    const previewId = pathParts[0];

    // Handle API requests — route /<previewId>/api/* to the runtime interpreter
    if (isApiRequest) {
      const apiPath = '/' + pathParts.slice(1).join('/');
      return handleApiRequest(request, env, previewId, apiPath);
    }

    let filePath = pathParts.slice(1).join('/') || 'index.html';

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
      if (obj) filePath = 'index.html'; // Fix MIME type for base tag injection
    }

    if (!obj) {
      return new Response(notFoundPage(previewId), {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...securityHeaders() },
      });
    }

    const contentType = getMimeType(filePath);

    // Inject <base href> into HTML files so relative URLs (fetch('/api/...'), <link href="/styles.css">)
    // resolve correctly within the /{previewId}/ path prefix
    if (contentType.startsWith('text/html')) {
      let html = await obj.text();
      // Insert <base> tag right after <head> (or <head ...attributes>)
      html = html.replace(/<head([^>]*)>/i, `<head$1><base href="/${previewId}/">`);
      return new Response(html, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': 'public, max-age=10, s-maxage=60, stale-while-revalidate=3600',
          ...securityHeaders(),
        },
      });
    }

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

// --- API Runtime Interpreter ---

async function handleApiRequest(
  request: Request,
  env: Env,
  previewId: string,
  apiPath: string
): Promise<Response> {
  // 1. Load runtime config
  const indexObj = await env.BUCKET.get(`previews/_index/${previewId}.json`);
  if (!indexObj) return new Response('App not found', { status: 404 });
  const { prefix } = await indexObj.json<{ prefix: string }>();

  const configObj = await env.BUCKET.get(`${prefix}/_runtime.json`);
  if (!configObj) {
    return new Response('No API configured for this app', { status: 404 });
  }
  const config = await configObj.json<RuntimeConfig>();

  // 2. Match endpoint
  const method = request.method;
  const endpoint = matchEndpoint(config.endpoints, method, apiPath);
  if (!endpoint) {
    return new Response(JSON.stringify({ error: 'Endpoint not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // 3. Execute operation
  try {
    const result = await executeOperation(env.DB, config.appId, endpoint, request, config);
    return new Response(JSON.stringify(result), {
      status: method === 'POST' ? 201 : 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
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

function matchPath(pattern: string, actual: string): Record<string, string> | null {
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

/**
 * Validate that a table name starts with the app's prefix.
 * Prevents cross-app data access.
 */
export function validateTablePrefix(appId: string, tableName: string): boolean {
  return tableName.startsWith(`${appId}_`);
}

async function executeOperation(
  db: D1Database,
  appId: string,
  endpoint: EndpointDef & { params: Record<string, string> },
  request: Request,
  config?: RuntimeConfig
): Promise<unknown> {
  const table = `${appId}_${endpoint.table}`;

  // Defense in depth: verify the constructed table name has the correct prefix
  if (!validateTablePrefix(appId, table)) {
    throw new Error(`Table access denied: ${endpoint.table}`);
  }

  switch (endpoint.operation) {
    case 'list': {
      const url = new URL(request.url);
      const search = url.searchParams.get('q');
      const limit = Math.min(parseInt(url.searchParams.get('limit') || '100', 10), 1000);
      const offset = parseInt(url.searchParams.get('offset') || '0', 10);
      const sortCol = url.searchParams.get('sort');
      const sortOrder = url.searchParams.get('order')?.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

      let sql = `SELECT * FROM "${table}"`;
      const bindings: unknown[] = [];
      const whereClauses: string[] = [];

      // Full-text search across configured columns
      if (search && endpoint.searchColumns?.length) {
        const searchClauses = endpoint.searchColumns.map(col => `"${col}" LIKE ?`);
        whereClauses.push(`(${searchClauses.join(' OR ')})`);
        endpoint.searchColumns.forEach(() => bindings.push(`%${search}%`));
      }

      // Filter by query params matching column names
      const tableConfig = config?.tables?.find(t => t.name === endpoint.table);
      if (tableConfig) {
        for (const [key, value] of url.searchParams.entries()) {
          if (['q', 'limit', 'offset', 'sort', 'order'].includes(key)) continue;
          const col = tableConfig.columns.find(c => c.name === key);
          if (col) {
            whereClauses.push(`"${key}" = ?`);
            bindings.push(value);
          }
        }
      }

      if (whereClauses.length > 0) {
        sql += ` WHERE ${whereClauses.join(' AND ')}`;
      }

      // Sorting
      if (sortCol && tableConfig?.columns.find(c => c.name === sortCol)) {
        sql += ` ORDER BY "${sortCol}" ${sortOrder}`;
      } else if (endpoint.orderBy) {
        sql += ` ORDER BY ${endpoint.orderBy}`;
      }

      sql += ` LIMIT ? OFFSET ?`;
      bindings.push(limit, offset);

      const { results } = await db.prepare(sql).bind(...bindings).all();

      // Count total for pagination
      let countSql = `SELECT COUNT(*) as total FROM "${table}"`;
      const countBindings: unknown[] = [];
      if (whereClauses.length > 0) {
        countSql += ` WHERE ${whereClauses.join(' AND ')}`;
        countBindings.push(...bindings.slice(0, bindings.length - 2));
      }
      const countResult = await db.prepare(countSql).bind(...countBindings).first<{ total: number }>();

      return { data: results, total: countResult?.total || 0, limit, offset };
    }

    case 'get': {
      const id = endpoint.params.id;
      const { results } = await db.prepare(`SELECT * FROM "${table}" WHERE id = ?`).bind(id).all();
      if (!results.length) throw new Error('Not found');
      return { data: results[0] };
    }

    case 'create': {
      const body = await request.json() as Record<string, unknown>;
      if (!body.id) body.id = crypto.randomUUID();
      body.created_at = body.created_at || new Date().toISOString();
      body.updated_at = new Date().toISOString();
      const keys = Object.keys(body);
      const placeholders = keys.map(() => '?').join(', ');
      const sql = `INSERT INTO "${table}" (${keys.map(k => `"${k}"`).join(', ')}) VALUES (${placeholders})`;
      await db.prepare(sql).bind(...keys.map(k => body[k])).run();
      return { data: body };
    }

    case 'update': {
      const id = endpoint.params.id;
      const body = await request.json() as Record<string, unknown>;
      body.updated_at = new Date().toISOString();
      const keys = Object.keys(body).filter(k => k !== 'id');
      const sets = keys.map(k => `"${k}" = ?`).join(', ');
      const sql = `UPDATE "${table}" SET ${sets} WHERE id = ?`;
      await db.prepare(sql).bind(...keys.map(k => body[k]), id).run();
      return { data: { id, ...body } };
    }

    case 'delete': {
      const id = endpoint.params.id;
      await db.prepare(`DELETE FROM "${table}" WHERE id = ?`).bind(id).run();
      return { success: true };
    }

    case 'query': {
      const sql = `SELECT * FROM "${table}" ${endpoint.filter ? 'WHERE ' + endpoint.filter : ''} ${endpoint.orderBy ? 'ORDER BY ' + endpoint.orderBy : ''} LIMIT 1000`;
      const { results } = await db.prepare(sql).all();
      return { data: results };
    }

    default:
      throw new Error(`Unknown operation: ${(endpoint as EndpointDef).operation}`);
  }
}

function notFoundPage(previewId: string): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Preview Not Found</title>
<style>body{font-family:system-ui,-apple-system,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;background:#0a0a0a;color:#999}
.c{text-align:center}h1{color:#fff;font-size:1.5rem;margin-bottom:0.5rem}p{font-size:0.875rem}</style>
</head><body><div class="c"><h1>Preview not found</h1><p>${escapeHtml(previewId)}</p></div></body></html>`;
}
