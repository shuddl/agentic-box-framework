/**
 * Marketplace frontend API wrappers — M6.1
 *
 * Self-contained fetch layer; no dependency on frontend/src/lib/api.ts so this
 * feature module can be composed independently of the main app shell.
 *
 * Assumptions:
 *   - Requests identify the caller with the x-user-id header. Local development
 *     uses NEXT_PUBLIC_DEV_USER_ID, matching the main API client.
 *     Public browsing is allowed; install uses the same identity header.
 *   - All errors are re-thrown as MarketplaceApiError instances so callers can
 *     display human-readable messages without inspecting raw codes.
 *   - Base URL defaults to the production API; overrideable via NEXT_PUBLIC_API_URL.
 */

// ---------------------------------------------------------------------------
// Shared types — imported from single source of truth
// ---------------------------------------------------------------------------

import type {
  MarketplaceCategory,
  PriceType,
  MarketplaceListing,
  ListListingsOptions,
  ListListingsResult,
} from '../shared/types';

export type { MarketplaceCategory, PriceType, MarketplaceListing, ListListingsOptions, ListListingsResult };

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
  (process.env.NEXT_PUBLIC_API_URL ?? 'https://api.box.spencers.app').replace(/\/+$/, '');

const USER_ID = process.env.NEXT_PUBLIC_DEV_USER_ID || 'owner';

async function request<T>(
  path: string,
  options: RequestInit
): Promise<T> {
  const headers = new Headers(options.headers);

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!headers.has('x-user-id')) {
    headers.set('x-user-id', USER_ID);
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
  options: ListListingsOptions = {}
): Promise<ListListingsResult> {
  const params = new URLSearchParams();
  if (options.category && options.category !== 'all') params.set('category', options.category);
  if (options.q?.trim()) params.set('q', options.q.trim());
  if (options.limit !== undefined) params.set('limit', String(options.limit));
  if (options.offset !== undefined) params.set('offset', String(options.offset));

  const qs = params.toString();
  const path = `/api/marketplace/listings${qs ? `?${qs}` : ''}`;

  return request<ListListingsResult>(path, { method: 'GET' });
}

/**
 * Fetch a single listing by slug.
 * Public — no auth required.
 */
export async function getListing(
  slug: string
): Promise<MarketplaceListing | null> {
  try {
    return await request<MarketplaceListing>(
      `/api/marketplace/listings/${encodeURIComponent(slug)}`,
      { method: 'GET' }
    );
  } catch (err) {
    if (err instanceof MarketplaceApiError && err.status === 404) return null;
    throw err;
  }
}

/**
 * Install (pin) a listing for the current user.
 */
export async function installListing(
  id: string
): Promise<{ installed: true; alreadyInstalled: boolean }> {
  return request<{ installed: true; alreadyInstalled: boolean }>(
    `/api/marketplace/listings/${encodeURIComponent(id)}/install`,
    { method: 'POST', body: '{}' }
  );
}

/**
 * Fetch the listings the current user has installed.
 */
export async function getUserInstalls(): Promise<MarketplaceListing[]> {
  const result = await request<{ listings: MarketplaceListing[] }>(
    '/api/marketplace/installed',
    { method: 'GET' }
  );
  return result.listings;
}
