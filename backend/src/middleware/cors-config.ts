/**
 * Centralized CORS configuration with origin restrictions.
 *
 * This module complements the origin-parsing utilities already in env.ts
 * (parseAllowedOrigins, isAllowedOrigin, resolveAllowedOrigin) by providing
 * higher-level functions that produce the full set of CORS headers a route
 * handler needs.
 *
 * Assumptions:
 * - When ALLOWED_ORIGINS is not set (development mode), all origins are allowed.
 *   This keeps local dev frictionless while production is locked down.
 * - When ALLOWED_ORIGINS is set, it is a comma-separated list of origin URLs.
 *   Wildcard subdomains (e.g., https://*.pages.dev) are supported via the
 *   existing isAllowedOrigin helper in env.ts.
 * - Credentials are always allowed (Access-Control-Allow-Credentials: true)
 *   to support credentialed browser requests and token-based auth headers.
 */

import { parseAllowedOrigins, isAllowedOrigin } from '../env';

export interface CorsEnv {
  ALLOWED_ORIGINS?: string;
}

/**
 * Return the list of allowed origins, or '*' when unrestricted (dev mode).
 */
export function getAllowedOrigins(env: CorsEnv): string[] | '*' {
  const origins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  if (origins.length === 0) {
    return '*';
  }
  return origins;
}

/**
 * Check whether a given request origin is allowed by the current configuration.
 * Returns true when:
 * - No ALLOWED_ORIGINS is configured (dev / open mode), or
 * - The origin matches one of the configured allowed origins.
 */
export function isOriginAllowed(
  origin: string | null,
  env: CorsEnv,
): boolean {
  const origins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  // No restrictions configured -- allow everything (dev mode)
  if (origins.length === 0) {
    return true;
  }
  if (!origin) {
    return false;
  }
  return isAllowedOrigin(origin, origins);
}

/**
 * Build a complete set of CORS response headers for the given request origin.
 *
 * If the origin is not allowed, an empty object is returned so the browser's
 * same-origin policy will block the request naturally (no Access-Control-*
 * headers = CORS failure).
 */
export function buildCorsHeaders(
  origin: string | null,
  env: CorsEnv,
): Record<string, string> {
  const origins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  const unrestricted = origins.length === 0;

  if (!unrestricted && !isOriginAllowed(origin, env)) {
    // Origin is NOT allowed -- return empty headers to deny the request
    return {};
  }

  // Determine the value for Access-Control-Allow-Origin
  // When unrestricted, reflect the request origin (or '*' if none provided).
  // When restricted, always reflect the specific matched origin.
  const allowOriginValue = unrestricted
    ? (origin ?? '*')
    : origin!; // origin is guaranteed non-null because isOriginAllowed passed

  return {
    'Access-Control-Allow-Origin': allowOriginValue,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Request-ID',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Max-Age': '86400',
  };
}
