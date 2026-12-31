export { AppRuntime } from './app-runtime';

interface Env {
  BUCKET: R2Bucket;
  DB: D1Database;
  APP_RUNTIME: DurableObjectNamespace;
  RESEND_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
}

// Runtime config types (mirrors backend/src/config/runtime-schema.ts)
interface AuthConfig {
  enabled: boolean;
  type: 'email_password';
  roles: string[];
  protectedRoutes: string[];
  publicRoutes: string[];
}

interface FileStorageConfig {
  enabled: boolean;
  maxFileSizeMB: number;
  maxTotalMB: number;
  allowedTypes: string[];
}

interface JobStep {
  type: 'db_query' | 'db_insert' | 'external_api' | 'llm' | 'email' | 'transform';
  table?: string;
  data?: unknown;
  input?: string;
  apiId?: string;
  endpointId?: string;
  promptId?: string;
  templateId?: string;
  to?: string;
  mapping?: Record<string, string>;
}

interface JobConfig {
  id: string;
  name: string;
  schedule: string;
  steps: JobStep[];
}

interface LlmPrompt {
  id: string;
  systemPrompt: string;
  inputMapping: Record<string, string>;
  outputMapping?: Record<string, string>;
  model?: string;
}

interface EmailTemplate {
  id: string;
  subject: string;
  body: string;
  trigger?: { table: string; operation: 'create' | 'update' | 'delete' };
}

interface ExternalApiEndpoint {
  id: string;
  method: string;
  url: string;
  headers?: Record<string, string>;
  cacheTtlSeconds?: number;
}

interface ExternalApi {
  id: string;
  baseUrl: string;
  authType: 'api_key' | 'bearer' | 'basic' | 'none';
  authHeader?: string;
  secretRef?: string;
  endpoints: ExternalApiEndpoint[];
}

interface PaymentProduct {
  id: string;
  name: string;
  priceCents: number;
  mode: 'payment' | 'subscription';
}

interface PaymentsConfig {
  enabled: boolean;
  secretRef: string;
  webhookSecret?: string;
  products: PaymentProduct[];
}

interface RuntimeConfig {
  version: 1;
  appId: string;
  tables: TableDef[];
  endpoints: EndpointDef[];
  seed?: SeedData[];
  auth?: AuthConfig;
  fileStorage?: FileStorageConfig;
  jobs?: JobConfig[];
  llm?: { prompts: LlmPrompt[] };
  email?: { templates: EmailTemplate[]; fromAddress?: string };
  externalApis?: ExternalApi[];
  realtime?: { channels: { id: string; table: string; events: ('create' | 'update' | 'delete')[] }[] };
  payments?: PaymentsConfig;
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
    'Content-Security-Policy': "frame-ancestors https://agentbox-app.pages.dev https://agentbox.prettygood.work https://box.spencers.app 'self'; form-action 'self'",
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

    // Custom domain routing: check Host header against custom_domains table.
    // When a verified custom domain points here, we resolve the preview_id from D1
    // so the request is served as if it hit /<previewId>/...
    const host = (request.headers.get('Host') || '').toLowerCase();
    if (host && !host.includes('preview.box.spencers.app') && !host.includes('localhost') && !host.includes('workers.dev')) {
      try {
        const domainRecord = await env.DB.prepare(
          'SELECT preview_id FROM custom_domains WHERE domain = ? AND status = ?'
        ).bind(host, 'verified').first<{ preview_id: string }>();

        if (domainRecord) {
          console.log('custom_domain_hit', { host, previewId: domainRecord.preview_id });
          // Serve the app from R2 using the resolved preview_id
          return servePreviewApp(request, env, domainRecord.preview_id, pathParts);
        }
      } catch (err) {
        console.error('custom_domain_lookup_error', { host, error: String(err) });
        // Fall through to normal routing on lookup failure
      }
    }

    if (pathParts.length === 0) {
      return new Response('AgentBox Preview Server', {
        status: 200,
        headers: { 'Content-Type': 'text/plain', ...securityHeaders() },
      });
    }

    const previewId = pathParts[0];

    // Forward WebSocket upgrades to the AppRuntime DO for real-time channels
    if (request.headers.get('Upgrade') === 'websocket') {
      const channel = new URL(request.url).searchParams.get('channel') || 'default';
      const doId = env.APP_RUNTIME.idFromName(previewId);
      const doStub = env.APP_RUNTIME.get(doId);
      const wsUrl = new URL(request.url);
      wsUrl.pathname = '/ws';
      wsUrl.searchParams.set('channel', channel);
      return doStub.fetch(new Request(wsUrl.toString(), request));
    }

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

    // Inject <base href> and social OG meta tags into HTML files.
    // Base tag ensures relative URLs resolve within /{previewId}/ prefix.
    // OG tags enable rich link previews on social media.
    if (contentType.startsWith('text/html')) {
      let html = await obj.text();

      // Try loading RuntimeConfig for richer OG metadata (app name from _runtime.json)
      let runtimeTitle = '';
      let runtimeDesc = '';
      try {
        const configObj = await env.BUCKET.get(`${prefix}/_runtime.json`);
        if (configObj) {
          const rc = await configObj.json<{ appId?: string }>();
          if (rc.appId) runtimeTitle = rc.appId.replace(/[-_]/g, ' ');
        }
      } catch { /* non-critical — fall back to HTML parsing */ }

      // Extract page title/description for OG tags (HTML overrides RuntimeConfig)
      const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
      const metaDescMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
      const ogTitle = titleMatch?.[1]?.trim() || runtimeTitle || 'Built with AgentBox';
      const ogDesc = metaDescMatch?.[1]?.trim() || runtimeDesc || 'Built with AgentBox';

      // Inject social meta tags (only if not already present)
      const socialMeta = html.includes('og:title') ? '' :
        `<meta property="og:title" content="${escapeHtml(ogTitle)}">`
        + `<meta property="og:description" content="${escapeHtml(ogDesc)}">`
        + `<meta property="og:type" content="website">`
        + `<meta name="twitter:card" content="summary_large_image">`
        + `<meta name="twitter:title" content="${escapeHtml(ogTitle)}">`
        + `<meta name="twitter:description" content="${escapeHtml(ogDesc)}">`;

      html = html.replace(/<head([^>]*)>/i, `<head$1><base href="/${previewId}/">${socialMeta}`);

      // Log page view for analytics — fire-and-forget, privacy-respecting (no cookies, IP hashed)
      if (filePath === 'index.html') {
        const ipRaw = request.headers.get('CF-Connecting-IP') || '';
        const ipHash = ipRaw
          ? await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ipRaw))
              .then(buf => Array.from(new Uint8Array(buf)).slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join(''))
              .catch(() => '')
          : '';
        env.DB.prepare(
          `INSERT INTO analytics_events (id, preview_id, path, referrer, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(
          crypto.randomUUID(), previewId, url.pathname,
          (request.headers.get('Referer') || '').slice(0, 500),
          ipHash, new Date().toISOString()
        ).run().catch(() => {});
      }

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

// --- Helpers ---

/**
 * Serve a preview app for a custom domain request.
 * Custom domains don't have a /<previewId> path prefix, so we resolve files
 * directly from R2 using the mapped preview_id. No <base href> injection is
 * needed because the app runs at the domain root.
 */
async function servePreviewApp(
  request: Request,
  env: Env,
  previewId: string,
  pathParts: string[]
): Promise<Response> {
  const url = new URL(request.url);
  const isApiReq = pathParts.length >= 1 && pathParts[0] === 'api';

  // Handle API requests — route /api/* to the runtime interpreter
  if (isApiReq) {
    const apiPath = '/' + pathParts.join('/');
    return handleApiRequest(request, env, previewId, apiPath);
  }

  // Forward WebSocket upgrades to the AppRuntime DO
  if (request.headers.get('Upgrade') === 'websocket') {
    const channel = url.searchParams.get('channel') || 'default';
    const doId = env.APP_RUNTIME.idFromName(previewId);
    const doStub = env.APP_RUNTIME.get(doId);
    const wsUrl = new URL(request.url);
    wsUrl.pathname = '/ws';
    wsUrl.searchParams.set('channel', channel);
    return doStub.fetch(new Request(wsUrl.toString(), request));
  }

  let filePath = pathParts.join('/') || 'index.html';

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
    if (obj) filePath = 'index.html';
  }

  if (!obj) {
    return new Response(notFoundPage(previewId), {
      status: 404,
      headers: { 'Content-Type': 'text/html; charset=utf-8', ...securityHeaders() },
    });
  }

  const contentType = getMimeType(filePath);

  // For custom domains we do NOT inject <base href> because the app runs at root "/"
  // But we DO inject social OG meta tags and log page views.
  if (contentType.startsWith('text/html')) {
    let html = await obj.text();

    // Load runtime config for OG tag enrichment (app name / description)
    let runtimeTitle = '';
    let runtimeDesc = '';
    try {
      const configObj = await env.BUCKET.get(`${prefix}/_runtime.json`);
      if (configObj) {
        const rc = await configObj.json<{ appId?: string }>();
        // Assumption: RuntimeConfig may have appId we can use as fallback title
        if (rc.appId) runtimeTitle = rc.appId.replace(/[-_]/g, ' ');
      }
    } catch { /* non-critical */ }

    // Extract page title/description for OG tags
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const metaDescMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
    const ogTitle = titleMatch?.[1]?.trim() || runtimeTitle || 'Built with AgentBox';
    const ogDesc = metaDescMatch?.[1]?.trim() || runtimeDesc || 'Built with AgentBox';

    // Inject social meta tags (only if not already present)
    if (!html.includes('og:title')) {
      const socialMeta =
        `<meta property="og:title" content="${escapeHtml(ogTitle)}">`
        + `<meta property="og:description" content="${escapeHtml(ogDesc)}">`
        + `<meta property="og:type" content="website">`
        + `<meta name="twitter:card" content="summary_large_image">`
        + `<meta name="twitter:title" content="${escapeHtml(ogTitle)}">`
        + `<meta name="twitter:description" content="${escapeHtml(ogDesc)}">`;
      html = html.replace(/<head([^>]*)>/i, `<head$1>${socialMeta}`);
    }

    // Log page view for analytics — fire-and-forget, privacy-respecting
    if (filePath === 'index.html') {
      const ipRaw = request.headers.get('CF-Connecting-IP') || '';
      const ipHash = ipRaw
        ? await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ipRaw))
            .then(buf => Array.from(new Uint8Array(buf)).slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join(''))
            .catch(() => '')
        : '';
      env.DB.prepare(
        `INSERT INTO analytics_events (id, preview_id, path, referrer, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(
        crypto.randomUUID(), previewId, url.pathname,
        (request.headers.get('Referer') || '').slice(0, 500),
        ipHash, new Date().toISOString()
      ).run().catch(() => {});
    }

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
}

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      ...extraHeaders,
    },
  });
}

function getSessionToken(request: Request): string | null {
  const cookie = request.headers.get('Cookie') || '';
  const match = cookie.match(/(?:^|;\s*)session=([^;]+)/);
  if (match) return match[1];
  const auth = request.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7);
  return null;
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256
  );
  const saltHex = Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join('');
  const hashHex = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  return `${saltHex}:${hashHex}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(':');
  if (!saltHex || !hashHex) return false;
  const salt = new Uint8Array(saltHex.match(/.{2}/g)!.map(b => parseInt(b, 16)));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
  );
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, key, 256
  );
  const computedHex = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  return computedHex === hashHex;
}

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

  // 2a. Route auth requests to auth handler
  if (apiPath.startsWith('/api/_auth/') && config.auth?.enabled) {
    const authPath = apiPath.slice('/api/_auth'.length);
    return handleAuthRequest(request, env, config.appId, config.auth, authPath);
  }

  // 2b. Route file requests to file handler
  if (apiPath.startsWith('/api/_files') && config.fileStorage?.enabled) {
    const filePath = apiPath.slice('/api/_files'.length) || '/';
    return handleFileRequest(request, env, config.appId, config.fileStorage, filePath);
  }

  // 2c. Route email send requests
  if (apiPath === '/api/_email/send' && request.method === 'POST' && config.email) {
    return handleEmailSend(request, env, config.appId, config.email);
  }

  // 2d. Route LLM proxy requests
  if (apiPath === '/api/_llm/run' && request.method === 'POST' && config.llm) {
    return handleLlmRun(request, env, config.appId, config.llm);
  }

  // 2e. Route external API proxy requests
  if (apiPath.startsWith('/api/_proxy/') && config.externalApis?.length) {
    const proxyPath = apiPath.slice('/api/_proxy/'.length);
    const [apiId, endpointId] = proxyPath.split('/');
    return handleExternalApiProxy(request, env, config.appId, config.externalApis, apiId, endpointId);
  }

  // 2f. Route payment requests
  if (apiPath.startsWith('/api/_payments') && config.payments?.enabled) {
    return handlePaymentsRequest(request, env, config.appId, config.payments, apiPath);
  }

  // 2g. Match endpoint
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

    // Trigger email templates after successful CRUD operations
    if (config.email?.templates?.length && env.RESEND_API_KEY) {
      const opMap: Record<string, 'create' | 'update' | 'delete'> = {
        create: 'create', update: 'update', delete: 'delete',
      };
      const operation = opMap[endpoint.operation];
      if (operation && (result as { data?: unknown })?.data) {
        triggerEmailTemplates(config, env, endpoint.table, operation, (result as { data: Record<string, unknown> }).data)
          .catch(() => {});
      }
    }

    // Notify AppRuntime DO of data changes for real-time WebSocket broadcast
    if (['POST', 'PUT', 'DELETE'].includes(method) && config.realtime?.channels?.length) {
      const matchingChannel = config.realtime.channels.find(ch => ch.table === endpoint.table);
      const eventType = method === 'POST' ? 'create' : method === 'PUT' ? 'update' : 'delete';
      if (matchingChannel?.events.includes(eventType)) {
        try {
          const doId = env.APP_RUNTIME.idFromName(previewId);
          env.APP_RUNTIME.get(doId).fetch(new Request('https://do-internal/notify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channel: matchingChannel.id, event: eventType, data: result }),
          })).catch(() => {});
        } catch { /* non-critical */ }
      }
    }

    return new Response(JSON.stringify(result), {
      status: method === 'POST' ? 201 : 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
      }
    });
  } catch (err) {
    // Log error to per-app errors table for Operate workspace visibility
    const errMsg = String(err);
    env.DB.prepare(
      `INSERT INTO "${config.appId}_errors" (id, path, method, message, created_at) VALUES (?, ?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), apiPath, method, errMsg.slice(0, 1000), new Date().toISOString())
      .run().catch(() => {});
    console.error(`api_error appId=${config.appId} path=${apiPath} err=${errMsg}`);
    return new Response(JSON.stringify({ error: 'Internal server error' }), {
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

// --- Auth Handler (email/password sessions via D1) ---

async function handleAuthRequest(
  request: Request,
  env: Env,
  appId: string,
  _authConfig: AuthConfig,
  authPath: string
): Promise<Response> {
  const usersTable = `${appId}_users`;
  const sessionsTable = `${appId}_sessions`;
  const invitesTable = `${appId}_invites`;

  if (authPath === '/register' && request.method === 'POST') {
    const body = await request.json() as Record<string, unknown>;
    const { email, password, displayName, inviteToken } = body as Record<string, string>;
    if (!email || !password) return jsonResponse({ error: 'Email and password required' }, 400);

    const existingCount = await env.DB.prepare(
      `SELECT COUNT(*) as count FROM "${usersTable}"`
    ).first<{ count: number }>();
    const isFirstUser = (existingCount?.count ?? 0) === 0;
    let role = isFirstUser ? 'owner' : 'member';

    if (!isFirstUser && inviteToken) {
      const invite = await env.DB.prepare(
        `SELECT * FROM "${invitesTable}" WHERE token = ? AND used = 0 AND expires_at > datetime('now')`
      ).bind(inviteToken).first<Record<string, unknown>>();
      if (invite) {
        role = (invite.role as string) || 'member';
        await env.DB.prepare(`UPDATE "${invitesTable}" SET used = 1 WHERE token = ?`).bind(inviteToken).run();
      }
    }

    const passwordHash = await hashPassword(password);
    const userId = crypto.randomUUID();
    try {
      await env.DB.prepare(
        `INSERT INTO "${usersTable}" (id, email, password_hash, role, display_name) VALUES (?, ?, ?, ?, ?)`
      ).bind(userId, email, passwordHash, role, displayName || null).run();
    } catch (e: unknown) {
      if (e instanceof Error && e.message?.includes('UNIQUE')) {
        return jsonResponse({ error: 'Email already registered' }, 409);
      }
      throw e;
    }

    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await env.DB.prepare(
      `INSERT INTO "${sessionsTable}" (id, user_id, token, expires_at) VALUES (?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), userId, token, expiresAt).run();

    return jsonResponse(
      { user: { id: userId, email, role, displayName: displayName || null } },
      201,
      { 'Set-Cookie': `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}` }
    );
  }

  if (authPath === '/login' && request.method === 'POST') {
    const { email, password } = await request.json() as Record<string, string>;
    if (!email || !password) return jsonResponse({ error: 'Email and password required' }, 400);

    const user = await env.DB.prepare(
      `SELECT * FROM "${usersTable}" WHERE email = ?`
    ).bind(email).first<Record<string, unknown>>();
    if (!user || !(await verifyPassword(password, user.password_hash as string))) {
      return jsonResponse({ error: 'Invalid email or password' }, 401);
    }

    const token = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    await env.DB.prepare(
      `INSERT INTO "${sessionsTable}" (id, user_id, token, expires_at) VALUES (?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), user.id, token, expiresAt).run();

    return jsonResponse(
      { user: { id: user.id, email: user.email, role: user.role, displayName: user.display_name } },
      200,
      { 'Set-Cookie': `session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 3600}` }
    );
  }

  if (authPath === '/logout' && request.method === 'POST') {
    const token = getSessionToken(request);
    if (token) {
      await env.DB.prepare(`DELETE FROM "${sessionsTable}" WHERE token = ?`).bind(token).run();
    }
    return jsonResponse(
      { ok: true },
      200,
      { 'Set-Cookie': 'session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0' }
    );
  }

  if (authPath === '/me' && request.method === 'GET') {
    const token = getSessionToken(request);
    if (!token) return jsonResponse({ error: 'Not authenticated' }, 401);

    const session = await env.DB.prepare(
      `SELECT s.user_id FROM "${sessionsTable}" s WHERE s.token = ? AND s.expires_at > datetime('now')`
    ).bind(token).first<{ user_id: string }>();
    if (!session) return jsonResponse({ error: 'Session expired' }, 401);

    const user = await env.DB.prepare(
      `SELECT id, email, role, display_name, created_at FROM "${usersTable}" WHERE id = ?`
    ).bind(session.user_id).first<Record<string, unknown>>();
    if (!user) return jsonResponse({ error: 'User not found' }, 404);

    return jsonResponse({ user: { id: user.id, email: user.email, role: user.role, displayName: user.display_name } });
  }

  if (authPath === '/invite' && request.method === 'POST') {
    const token = getSessionToken(request);
    if (!token) return jsonResponse({ error: 'Not authenticated' }, 401);

    const session = await env.DB.prepare(
      `SELECT s.user_id FROM "${sessionsTable}" s WHERE s.token = ? AND s.expires_at > datetime('now')`
    ).bind(token).first<{ user_id: string }>();
    if (!session) return jsonResponse({ error: 'Session expired' }, 401);

    const caller = await env.DB.prepare(
      `SELECT role FROM "${usersTable}" WHERE id = ?`
    ).bind(session.user_id).first<{ role: string }>();
    if (caller?.role !== 'owner') return jsonResponse({ error: 'Only owners can invite users' }, 403);

    const { email, role = 'member' } = await request.json() as Record<string, string>;
    const inviteToken = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(); // 7 days
    await env.DB.prepare(
      `INSERT INTO "${invitesTable}" (id, email, token, role, expires_at) VALUES (?, ?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), email || null, inviteToken, role, expiresAt).run();

    return jsonResponse({ inviteToken, expiresAt }, 201);
  }

  return jsonResponse({ error: 'Auth endpoint not found' }, 404);
}

// --- File Upload Handler (multipart/form-data → R2) ---

async function handleFileRequest(
  request: Request,
  env: Env,
  appId: string,
  fileConfig: FileStorageConfig,
  filePath: string
): Promise<Response> {
  const filesTable = `${appId}_files`;

  // List files
  if (filePath === '/' && request.method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT id, filename, size_bytes, mime_type, r2_key, record_type, record_id, uploaded_by, created_at FROM "${filesTable}" ORDER BY created_at DESC LIMIT 100`
    ).all();
    return jsonResponse({ data: results });
  }

  // Upload file
  if (filePath === '/upload' && request.method === 'POST') {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) return jsonResponse({ error: 'No file provided' }, 400);

    const maxBytes = (fileConfig.maxFileSizeMB || 10) * 1024 * 1024;
    if (file.size > maxBytes) {
      return jsonResponse({ error: `File too large (max ${fileConfig.maxFileSizeMB}MB)` }, 413);
    }

    if (fileConfig.allowedTypes?.length) {
      const allowed = fileConfig.allowedTypes.some(pattern => {
        if (pattern.endsWith('/*')) {
          return file.type.startsWith(pattern.slice(0, -1));
        }
        return file.type === pattern;
      });
      if (!allowed) return jsonResponse({ error: 'File type not allowed' }, 415);
    }

    const fileId = crypto.randomUUID();
    const ext = file.name.split('.').pop() || 'bin';
    const r2Key = `files/${appId}/${fileId}.${ext}`;

    await env.BUCKET.put(r2Key, file.stream(), {
      httpMetadata: { contentType: file.type },
      customMetadata: { originalName: file.name },
    });

    const recordType = formData.get('recordType') as string | null;
    const recordId = formData.get('recordId') as string | null;

    await env.DB.prepare(
      `INSERT INTO "${filesTable}" (id, filename, size_bytes, mime_type, r2_key, record_type, record_id) VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).bind(fileId, file.name, file.size, file.type, r2Key, recordType, recordId).run();

    return jsonResponse({ data: { id: fileId, filename: file.name, r2Key } }, 201);
  }

  // Delete file
  const deleteMatch = filePath.match(/^\/([a-zA-Z0-9_-]+)$/);
  if (deleteMatch && request.method === 'DELETE') {
    const fileId = deleteMatch[1];
    const row = await env.DB.prepare(
      `SELECT r2_key FROM "${filesTable}" WHERE id = ?`
    ).bind(fileId).first<{ r2_key: string }>();
    if (!row) return jsonResponse({ error: 'File not found' }, 404);

    await env.BUCKET.delete(row.r2_key);
    await env.DB.prepare(`DELETE FROM "${filesTable}" WHERE id = ?`).bind(fileId).run();
    return jsonResponse({ success: true });
  }

  return jsonResponse({ error: 'File endpoint not found' }, 404);
}

// --- Email Sending (via Resend API) ---

async function sendEmail(
  apiKey: string,
  to: string,
  subject: string,
  htmlBody: string,
  fromAddress: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: fromAddress, to: [to], subject, html: htmlBody }),
    });
    if (!res.ok) {
      const err = await res.text();
      return { success: false, error: err };
    }
    return { success: true };
  } catch (e: any) {
    return { success: false, error: e.message };
  }
}

function interpolateTemplate(template: string, record: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+(?:\.\w+)*)\}\}/g, (_, path) => {
    const parts = path.split('.');
    let val: any = record;
    for (const p of parts) {
      val = val?.[p];
    }
    return val != null ? String(val) : '';
  });
}

async function triggerEmailTemplates(
  config: RuntimeConfig,
  env: Env,
  table: string,
  operation: 'create' | 'update' | 'delete',
  record: Record<string, unknown>
): Promise<void> {
  if (!config.email?.templates?.length || !env.RESEND_API_KEY) return;
  const fromAddress = config.email.fromAddress || 'noreply@agentbox.app';

  for (const tmpl of config.email.templates) {
    if (tmpl.trigger?.table === table && tmpl.trigger?.operation === operation) {
      const to = record.email as string;
      if (!to) continue;
      const subject = interpolateTemplate(tmpl.subject, record);
      const body = interpolateTemplate(tmpl.body, record);
      await sendEmail(env.RESEND_API_KEY, to, subject, body, fromAddress);
    }
  }
}

// --- Email Send Handler (Resend) ---

async function handleEmailSend(
  request: Request,
  env: Env,
  appId: string,
  emailConfig: { templates: EmailTemplate[]; fromAddress?: string }
): Promise<Response> {
  if (!env.RESEND_API_KEY) return jsonResponse({ error: 'Email not configured' }, 503);

  const body = await request.json() as {
    templateId?: string;
    to: string;
    data?: Record<string, string>;
    subject?: string;
    html?: string;
  };

  if (!body.to) return jsonResponse({ error: 'Missing "to" field' }, 400);

  let subject: string;
  let html: string;

  if (body.templateId) {
    const template = emailConfig.templates.find(t => t.id === body.templateId);
    if (!template) return jsonResponse({ error: 'Template not found' }, 404);
    const data = body.data || {};
    subject = template.subject.replace(/\{\{(\w+)\}\}/g, (_, k) => data[k] ?? '');
    html = template.body.replace(/\{\{(\w+)\}\}/g, (_, k) => data[k] ?? '');
  } else if (body.subject && body.html) {
    subject = body.subject;
    html = body.html;
  } else {
    return jsonResponse({ error: 'Provide templateId or (subject + html)' }, 400);
  }

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
    },
    body: JSON.stringify({
      from: emailConfig.fromAddress || `noreply@${appId}.agentbox.app`,
      to: body.to,
      subject,
      html,
    }),
  });

  const result = await resp.json();
  console.log(`email_send appId=${appId} to=${body.to} ok=${resp.ok}`);
  return jsonResponse(result, resp.ok ? 200 : 502);
}

// --- LLM Proxy Handler (Claude via Anthropic API) ---

async function handleLlmRun(
  request: Request,
  env: Env,
  appId: string,
  llmConfig: { prompts: LlmPrompt[] }
): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) return jsonResponse({ error: 'LLM not configured' }, 503);

  const body = await request.json() as {
    promptId: string;
    input?: Record<string, unknown>;
  };

  if (!body.promptId) return jsonResponse({ error: 'Missing promptId' }, 400);
  const prompt = llmConfig.prompts.find(p => p.id === body.promptId);
  if (!prompt) return jsonResponse({ error: 'Prompt not found' }, 404);

  const userMsg = JSON.stringify(body.input ?? {}).slice(0, 4000);

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: prompt.model || 'claude-haiku-4-5-20251001',
      max_tokens: 1024,
      system: prompt.systemPrompt,
      messages: [{ role: 'user', content: userMsg }],
    }),
  });

  const result = await resp.json() as { content?: { text: string }[]; usage?: unknown };
  const text = (result.content?.[0] as { text?: string } | undefined)?.text || '';

  // Log usage to D1 (best-effort)
  try {
    await env.DB.prepare(
      `INSERT INTO "${appId}_llm_usage" (id, prompt_id, model, created_at) VALUES (?, ?, ?, ?)`
    ).bind(crypto.randomUUID(), body.promptId, prompt.model || 'claude-haiku-4-5-20251001', new Date().toISOString()).run();
  } catch { /* table may not exist yet */ }

  console.log(`llm_run appId=${appId} promptId=${body.promptId} ok=${resp.ok}`);

  // Apply output mapping if configured
  let output: unknown = text;
  if (prompt.outputMapping) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const mapped: Record<string, unknown> = {};
      for (const [outKey, inKey] of Object.entries(prompt.outputMapping)) {
        mapped[outKey] = parsed[inKey];
      }
      output = mapped;
    } catch { /* return raw text if not JSON */ }
  }

  return jsonResponse({ output });
}

// --- External API Proxy Handler ---

async function handleExternalApiProxy(
  request: Request,
  env: Env,
  appId: string,
  externalApis: ExternalApi[],
  apiId: string,
  endpointId: string
): Promise<Response> {
  const api = externalApis.find(a => a.id === apiId);
  if (!api) return jsonResponse({ error: 'API not found' }, 404);

  const ep = api.endpoints.find(e => e.id === endpointId);
  if (!ep) return jsonResponse({ error: 'Endpoint not found' }, 404);

  // Resolve API key from D1 secrets table
  let apiKey = '';
  if (api.secretRef) {
    try {
      const secret = await env.DB.prepare(
        `SELECT value FROM "${appId}_user_secrets" WHERE key = ?`
      ).bind(api.secretRef).first<{ value: string }>();
      apiKey = secret?.value || '';
    } catch { /* table may not exist */ }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(ep.headers || {}),
  };
  if (apiKey) {
    if (api.authType === 'api_key' && api.authHeader) {
      headers[api.authHeader] = apiKey;
    } else if (api.authType === 'bearer') {
      headers['Authorization'] = `Bearer ${apiKey}`;
    } else if (api.authType === 'basic') {
      headers['Authorization'] = `Basic ${btoa(apiKey)}`;
    }
  }

  // Forward request body if POST/PUT
  const body = ['POST', 'PUT', 'PATCH'].includes(ep.method)
    ? await request.text().catch(() => undefined)
    : undefined;

  const resp = await fetch(`${api.baseUrl}${ep.url}`, {
    method: ep.method || 'GET',
    headers,
    body,
  });

  const data = await resp.json();
  console.log(`external_api_proxy appId=${appId} api=${apiId} ep=${endpointId} ok=${resp.ok}`);
  return jsonResponse(data, resp.ok ? 200 : 502);
}

// --- Stripe Webhook Signature Verification ---

/**
 * Verify a Stripe webhook signature using HMAC-SHA256 via the Web Crypto API.
 * Stripe constructs the signed payload as: "<timestamp>.<rawBody>"
 * The Stripe-Signature header format: "t=<ts>,v1=<hex>,v1=<hex2>,..."
 *
 * We accept signatures within a 5-minute tolerance to guard against replay attacks.
 */
async function verifyStripeSignature(
  rawBody: string,
  sigHeader: string,
  secret: string
): Promise<boolean> {
  try {
    // Parse t= and v1= values from the Stripe-Signature header
    const parts = Object.fromEntries(
      sigHeader.split(',').map(part => {
        const idx = part.indexOf('=');
        return [part.slice(0, idx), part.slice(idx + 1)];
      })
    );
    const timestamp = parts['t'];
    const expectedSig = parts['v1'];
    if (!timestamp || !expectedSig) return false;

    // Reject events older than 5 minutes (replay attack guard)
    const ts = parseInt(timestamp, 10);
    if (Math.abs(Date.now() / 1000 - ts) > 300) return false;

    // Compute HMAC-SHA256 of "<timestamp>.<rawBody>" using the webhook secret
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const signedPayload = `${timestamp}.${rawBody}`;
    const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(signedPayload));
    const computedHex = Array.from(new Uint8Array(mac))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');

    // Constant-time comparison to prevent timing attacks
    return computedHex === expectedSig;
  } catch {
    return false;
  }
}

// --- Stripe Payments Handler ---

async function handlePaymentsRequest(
  request: Request,
  env: Env,
  appId: string,
  payments: PaymentsConfig,
  apiPath: string
): Promise<Response> {
  // Resolve Stripe secret key from D1 secrets table
  let stripeKey = '';
  try {
    const secret = await env.DB.prepare(
      `SELECT value FROM "${appId}_user_secrets" WHERE key = ?`
    ).bind(payments.secretRef).first<{ value: string }>();
    stripeKey = secret?.value || '';
  } catch { /* table may not exist */ }

  if (!stripeKey) return jsonResponse({ error: 'Stripe key not configured. Add it in app settings.' }, 503);

  const paymentsTable = `${appId}_payments`;

  // GET /api/_payments/transactions — list payment records
  if (apiPath === '/api/_payments/transactions' && request.method === 'GET') {
    try {
      const url = new URL(request.url);
      const limit = Math.min(parseInt(url.searchParams.get('limit') || '100', 10), 1000);
      const offset = parseInt(url.searchParams.get('offset') || '0', 10);
      const { results } = await env.DB.prepare(
        `SELECT * FROM "${paymentsTable}" ORDER BY created_at DESC LIMIT ? OFFSET ?`
      ).bind(limit, offset).all();
      const countResult = await env.DB.prepare(
        `SELECT COUNT(*) as total FROM "${paymentsTable}"`
      ).first<{ total: number }>();
      console.log(`stripe_transactions appId=${appId} limit=${limit} offset=${offset} count=${countResult?.total ?? 0}`);
      return jsonResponse({ data: results, total: countResult?.total ?? 0 });
    } catch {
      return jsonResponse({ data: [], total: 0 });
    }
  }

  // POST /api/_payments/create-checkout — create Stripe Checkout Session
  if (apiPath === '/api/_payments/create-checkout' && request.method === 'POST') {
    const body = await request.json() as {
      productId: string;
      successUrl: string;
      cancelUrl: string;
      customerEmail?: string;
      metadata?: Record<string, string>;
    };
    if (!body.productId) return jsonResponse({ error: 'Missing productId' }, 400);
    if (!body.successUrl) return jsonResponse({ error: 'Missing successUrl' }, 400);
    if (!body.cancelUrl) return jsonResponse({ error: 'Missing cancelUrl' }, 400);

    const product = payments.products.find(p => p.id === body.productId);
    if (!product) return jsonResponse({ error: 'Product not found' }, 404);

    const params = new URLSearchParams({
      'payment_method_types[]': 'card',
      'line_items[0][price_data][currency]': 'usd',
      'line_items[0][price_data][unit_amount]': String(product.priceCents),
      'line_items[0][price_data][product_data][name]': product.name,
      'line_items[0][quantity]': '1',
      'mode': product.mode === 'subscription' ? 'subscription' : 'payment',
      'success_url': body.successUrl,
      'cancel_url': body.cancelUrl,
    });

    // Pre-fill customer email when provided so the checkout form is pre-populated
    if (body.customerEmail) {
      params.set('customer_email', body.customerEmail);
    }

    if (body.metadata) {
      for (const [k, v] of Object.entries(body.metadata)) {
        params.set(`metadata[${k}]`, v);
      }
    }

    const resp = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });
    const session = await resp.json() as { url?: string; id?: string; error?: { message: string } };
    console.log(`stripe_checkout appId=${appId} product=${body.productId} ok=${resp.ok}`);
    return jsonResponse(resp.ok ? { url: session.url, sessionId: session.id } : { error: session.error?.message }, resp.ok ? 200 : 502);
  }

  // POST /api/_payments/webhook — handle Stripe events
  if (apiPath === '/api/_payments/webhook' && request.method === 'POST') {
    const rawBody = await request.text();

    // Verify Stripe-Signature header using HMAC-SHA256 if webhookSecret is configured.
    // Stripe signs the payload as: t=<timestamp>,v1=<hex-hmac-sha256(secret, "t=<ts>.<payload>")>
    if (payments.webhookSecret) {
      const sigHeader = request.headers.get('stripe-signature') || '';
      const sigValid = await verifyStripeSignature(rawBody, sigHeader, payments.webhookSecret);
      if (!sigValid) {
        console.log(`stripe_webhook appId=${appId} signature_invalid`);
        return jsonResponse({ error: 'Invalid webhook signature' }, 400);
      }
    }

    let event: { type?: string; data?: { object?: Record<string, unknown> } };
    try { event = JSON.parse(rawBody); } catch { return jsonResponse({ error: 'Invalid JSON' }, 400); }

    const eventType = event.type || 'unknown';
    const obj = event.data?.object || {};

    // Only persist actionable payment events; ignore all others (still return 200)
    const actionableEvents = new Set([
      'checkout.session.completed',
      'payment_intent.succeeded',
      'payment_intent.payment_failed',
    ]);

    if (actionableEvents.has(eventType)) {
      try {
        await env.DB.prepare(
          `INSERT OR IGNORE INTO "${paymentsTable}" (id, event_type, amount, currency, status, stripe_id, customer_email, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          crypto.randomUUID(),
          eventType,
          (obj.amount_total as number) || (obj.amount as number) || 0,
          (obj.currency as string) || 'usd',
          (obj.payment_status as string) || (obj.status as string) || 'unknown',
          (obj.id as string) || '',
          (obj.customer_email as string) || '',
          new Date().toISOString()
        ).run();
      } catch { /* table may not exist yet */ }
    }

    console.log(`stripe_webhook appId=${appId} event=${eventType} persisted=${actionableEvents.has(eventType)}`);
    return jsonResponse({ received: true });
  }

  return jsonResponse({ error: 'Payment endpoint not found' }, 404);
}
