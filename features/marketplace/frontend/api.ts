/**
 * Marketplace frontend API wrappers — M6.1
 *
 * Self-contained fetch layer; no dependency on frontend/src/lib/api.ts so this
 * feature module can be composed independently of the main app shell.
 *
 * Assumptions:
 *   - Auth token is obtained via the Clerk getToken callback passed to each call.
 *     If getToken returns null the request is sent without an Authorization header
 *     (public browsing is allowed; only install requires auth).
 *   - All errors are re-thrown as MarketplaceApiError instances so callers can
 *     display human-readable messages without inspecting raw codes.
 *   - Base URL defaults to the production API; overrideable via NEXT_PUBLIC_API_URL.
 */

// ---------------------------------------------------------------------------
// Shared types (mirrored from backend/routes.ts for frontend use)
// ---------------------------------------------------------------------------

export type MarketplaceCategory = 'build' | 'grow' | 'operate' | 'utility';
export type PriceType = 'free' | 'per_use' | 'subscription';

export interface MarketplaceListing {
  id: string;
  creatorUserId: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  category: MarketplaceCategory;
  iconEmoji: string;
  priceType: PriceType;
  priceCents: number;
  installCount: number;
  isFeatured: boolean;
  isPublished: boolean;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ListListingsOptions {
  category?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface ListListingsResult {
  listings: MarketplaceListing[];
  total: number;
}

// ---------------------------------------------------------------------------
// Error class
// ---------------------------------------------------------------------------

export class MarketplaceApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'MarketplaceApiError';
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const API_BASE =
  (process.env.NEXT_PUBLIC_API_URL ?? 'https://api.box.j--a.net').replace(/\/+$/, '');

type GetToken = () => Promise<string | null>;

async function request<T>(
  path: string,
  options: RequestInit,
  getToken?: GetToken
): Promise<T> {
  const headers = new Headers(options.headers);

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (getToken) {
    const token = await getToken().catch(() => null);
    if (token) headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` })) as { error?: string };
    throw new MarketplaceApiError(res.status, body.error ?? `HTTP ${res.status}`);
  }

  return res.json() as Promise<T>;
}

// ---------------------------------------------------------------------------
// Public API functions
// ---------------------------------------------------------------------------

/**
 * List marketplace listings with optional category filter and search query.
 * Public — no auth required for browsing.
 */
export async function listListings(
  options: ListListingsOptions = {},
  getToken?: GetToken
): Promise<ListListingsResult> {
  const params = new URLSearchParams();
  if (options.category && options.category !== 'all') params.set('category', options.category);
  if (options.q?.trim()) params.set('q', options.q.trim());
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.offset !== undefined) params.set('offset', String(options.offset));

  const qs = params.toString();
  const path = `/api/marketplace/listings${qs ? `?${qs}` : ''}`;

  return request<ListListingsResult>(path, { method: 'GET' }, getToken);
}

/**
 * Fetch a single listing by slug.
 * Public — no auth required.
 */
export async function getListing(
  slug: string,
  getToken?: GetToken
): Promise<MarketplaceListing | null> {
  try {
    return await request<MarketplaceListing>(
      `/api/marketplace/listings/${encodeURIComponent(slug)}`,
      { method: 'GET' },
      getToken
    );
  } catch (err) {
    if (err instanceof MarketplaceApiError && err.status === 404) return null;
    throw err;
  }
}

/**
 * Install (pin) a listing for the current user.
 * Requires auth — getToken must return a valid Clerk JWT.
 */
export async function installListing(
  id: string,
  getToken: GetToken
): Promise<{ installed: true; alreadyInstalled: boolean }> {
  return request<{ installed: true; alreadyInstalled: boolean }>(
    `/api/marketplace/listings/${encodeURIComponent(id)}/install`,
    { method: 'POST', body: '{}' },
    getToken
  );
}

/**
 * Fetch the listings the current user has installed.
 * Requires auth.
 */
export async function getUserInstalls(
  getToken: GetToken
): Promise<MarketplaceListing[]> {
  const result = await request<{ listings: MarketplaceListing[] }>(
    '/api/marketplace/installed',
    { method: 'GET' },
    getToken
  );
  return result.listings;
}
