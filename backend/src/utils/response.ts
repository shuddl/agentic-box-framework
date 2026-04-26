/**
 * Response & request utility functions for the Workers API.
 *
 * Extracted from backend/src/index.ts to keep the main router file focused
 * on route wiring. All CORS handling, JSON helpers, and request-parsing
 * utilities live here.
 */

import type { AppEnv } from '../env';
import { parseAllowedOrigins, resolveAllowedOrigin } from '../env';

// ---------------------------------------------------------------------------
// CORS constants
// ---------------------------------------------------------------------------

export const CORS_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
export const CORS_HEADERS =
  'Content-Type, Authorization, x-user-id, cf-access-authenticated-user-email, cf-access-jwt-assertion';

// ---------------------------------------------------------------------------
// CORS wrapper
// ---------------------------------------------------------------------------

/**
 * Clone a Response with the appropriate CORS headers attached.
 */
export function withCors(request: Request, env: AppEnv, response: Response): Response {
  const headers = new Headers(response.headers);
  const origin = request.headers.get('Origin');
  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  const resolvedOrigin = resolveAllowedOrigin(origin, allowedOrigins);

  headers.set('Access-Control-Allow-Origin', resolvedOrigin || '*');

  headers.set('Vary', 'Origin');
  headers.set('Access-Control-Allow-Methods', CORS_METHODS);
  headers.set('Access-Control-Allow-Headers', CORS_HEADERS);

  return new Response(response.body, { status: response.status, headers });
}

// ---------------------------------------------------------------------------
// JSON response helper
// ---------------------------------------------------------------------------

/**
 * Return a JSON response with CORS headers.
 */
export function json(request: Request, env: AppEnv, data: unknown, status = 200): Response {
  return withCors(
    request,
    env,
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  );
}

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------

/**
 * Derive the API base URL (protocol + host) from the incoming request.
 */
export function API_BASE_FROM_REQUEST(request: Request): string {
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

/**
 * Parse `from` / `to` query-string parameters into an ISO date window.
 * Defaults to the last 7 days when parameters are omitted.
 */
export function resolveAnalyticsWindow(
  request: Request
): { ok: true; from: string; to: string } | { ok: false; error: string } {
  const params = new URL(request.url).searchParams;
  const fromRaw = params.get('from');
  const toRaw = params.get('to');
  const to = toRaw ? new Date(toRaw) : new Date();
  const from = fromRaw ? new Date(fromRaw) : new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return { ok: false, error: 'from/to must be valid ISO timestamps' };
  }
  if (from.getTime() > to.getTime()) {
    return { ok: false, error: 'from must be less than or equal to to' };
  }
  return { ok: true, from: from.toISOString(), to: to.toISOString() };
}

/**
 * Safely parse the request body as JSON, throwing a descriptive error on
 * malformed input.
 */
const MAX_BODY_BYTES = 512 * 1024; // 512 KB

export async function readJsonBody<T>(request: Request): Promise<T> {
  const contentLength = request.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
    throw new Error(`Request body too large (max ${MAX_BODY_BYTES} bytes)`);
  }
  try {
    const text = await request.text();
    if (text.length > MAX_BODY_BYTES) {
      throw new Error(`Request body too large (max ${MAX_BODY_BYTES} bytes)`);
    }
    return JSON.parse(text) as T;
  } catch (err) {
    if (err instanceof Error && err.message.includes('too large')) throw err;
    throw new Error('Invalid JSON request body');
  }
}

// ---------------------------------------------------------------------------
// JSON parse helper
// ---------------------------------------------------------------------------

/**
 * Safely parse a JSON string, returning a fallback value on failure.
 */
export function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
