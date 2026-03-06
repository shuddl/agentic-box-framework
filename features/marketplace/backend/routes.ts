/**
 * Marketplace route handlers — M6.1
 *
 * These functions are pure data handlers that receive a D1Database instance and
 * typed parameters. They are NOT registered as HTTP routes here; registration
 * happens in backend/src/index.ts during Wave 4B.
 *
 * Assumptions:
 *   - install_count is a denormalized int incremented on each new install.
 *     Double-install is prevented by the UNIQUE(listing_id, user_id) constraint;
 *     install_count is only incremented when a new row is inserted.
 *   - Pagination uses limit + offset for simplicity; cursor-based pagination is
 *     not required at this traffic level.
 *   - Full-text search uses LIKE matching on name + tagline. SQLite FTS5 can be
 *     added as a follow-up migration if needed.
 *   - The install ID is generated as a random hex string on the backend because
 *     the Worker runtime does not have access to the crypto.randomUUID() polyfill
 *     everywhere; a manual hex approach avoids that dependency.
 *   - getUserInstalls returns the full listing row for each install, not just IDs,
 *     so the UI can render installed agents without a second round-trip.
 *
 * API paths (for Wave 4B route registration):
 *   GET  /api/marketplace/listings
 *   GET  /api/marketplace/listings/:slug
 *   POST /api/marketplace/listings/:id/install
 *   GET  /api/marketplace/installed
 */

// ---------------------------------------------------------------------------
// Shared types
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

interface RawListingRow {
  id: string;
  creator_user_id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  category: string;
  icon_emoji: string;
  price_type: string;
  price_cents: number;
  install_count: number;
  is_featured: number;
  is_published: number;
  tags_json: string;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function mapRow(row: RawListingRow): MarketplaceListing {
  let tags: string[] = [];
  try {
    tags = JSON.parse(row.tags_json ?? '[]') as string[];
  } catch {
    tags = [];
  }

  return {
    id: row.id,
    creatorUserId: row.creator_user_id,
    name: row.name,
    slug: row.slug,
    tagline: row.tagline,
    description: row.description,
    category: row.category as MarketplaceCategory,
    iconEmoji: row.icon_emoji,
    priceType: row.price_type as PriceType,
    priceCents: row.price_cents,
    installCount: row.install_count,
    isFeatured: row.is_featured === 1,
    isPublished: row.is_published === 1,
    tags,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Generate a simple random hex ID without needing crypto.randomUUID */
function randomId(len = 16): string {
  let id = '';
  const chars = '0123456789abcdef';
  for (let i = 0; i < len; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

// ---------------------------------------------------------------------------
// listListings — GET /api/marketplace/listings
// ---------------------------------------------------------------------------

export interface ListListingsOptions {
  category?: string;
  q?: string;
  limit: number;
  offset: number;
}

export interface ListListingsResult {
  listings: MarketplaceListing[];
  total: number;
}

export async function listListings(
  db: D1Database,
  options: ListListingsOptions
): Promise<ListListingsResult> {
  const { category, q, limit, offset } = options;

  const conditions: string[] = ['is_published = 1'];
  const params: (string | number)[] = [];

  if (category && category !== 'all') {
    conditions.push('category = ?');
    params.push(category);
  }

  if (q && q.trim()) {
    const pattern = `%${q.trim()}%`;
    conditions.push('(name LIKE ? OR tagline LIKE ?)');
    params.push(pattern, pattern);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  // Count query — reuses same WHERE clause
  const countResult = await db
    .prepare(`SELECT COUNT(*) as total FROM marketplace_listings ${where}`)
    .bind(...params)
    .first<{ total: number }>();

  const total = countResult?.total ?? 0;

  // Data query — featured first, then by install_count desc
  const rows = await db
    .prepare(
      `SELECT * FROM marketplace_listings ${where}
       ORDER BY is_featured DESC, install_count DESC
       LIMIT ? OFFSET ?`
    )
    .bind(...params, limit, offset)
    .all<RawListingRow>();

  const listings = (rows.results ?? []).map(mapRow);

  console.log(`[marketplace] listListings category=${category ?? 'all'} q=${q ?? ''} → ${listings.length}/${total} results`);

  return { listings, total };
}

// ---------------------------------------------------------------------------
// getListing — GET /api/marketplace/listings/:slug
// ---------------------------------------------------------------------------

export async function getListing(
  db: D1Database,
  slug: string
): Promise<MarketplaceListing | null> {
  const row = await db
    .prepare('SELECT * FROM marketplace_listings WHERE slug = ? AND is_published = 1')
    .bind(slug)
    .first<RawListingRow>();

  if (!row) {
    console.log(`[marketplace] getListing slug=${slug} → not found`);
    return null;
  }

  console.log(`[marketplace] getListing slug=${slug} → found id=${row.id}`);
  return mapRow(row);
}

// ---------------------------------------------------------------------------
// installListing — POST /api/marketplace/listings/:id/install
// ---------------------------------------------------------------------------

export async function installListing(
  db: D1Database,
  listingId: string,
  userId: string
): Promise<{ installed: true; alreadyInstalled: boolean }> {
  const installId = randomId(24);
  const installedAt = new Date().toISOString();

  // INSERT OR IGNORE prevents duplicate errors; we detect duplicates by checking
  // whether a row already exists before the insert.
  const existing = await db
    .prepare('SELECT id FROM marketplace_installs WHERE listing_id = ? AND user_id = ?')
    .bind(listingId, userId)
    .first<{ id: string }>();

  if (existing) {
    console.log(`[marketplace] installListing listingId=${listingId} userId=${userId} → already installed`);
    return { installed: true, alreadyInstalled: true };
  }

  await db
    .prepare(
      'INSERT INTO marketplace_installs (id, listing_id, user_id, installed_at) VALUES (?, ?, ?, ?)'
    )
    .bind(installId, listingId, userId, installedAt)
    .run();

  // Increment denormalized install_count
  await db
    .prepare('UPDATE marketplace_listings SET install_count = install_count + 1, updated_at = ? WHERE id = ?')
    .bind(installedAt, listingId)
    .run();

  console.log(`[marketplace] installListing listingId=${listingId} userId=${userId} → installed id=${installId}`);
  return { installed: true, alreadyInstalled: false };
}

// ---------------------------------------------------------------------------
// getUserInstalls — GET /api/marketplace/installed
// ---------------------------------------------------------------------------

export async function getUserInstalls(
  db: D1Database,
  userId: string
): Promise<MarketplaceListing[]> {
  const rows = await db
    .prepare(
      `SELECT ml.* FROM marketplace_listings ml
       INNER JOIN marketplace_installs mi ON mi.listing_id = ml.id
       WHERE mi.user_id = ? AND ml.is_published = 1
       ORDER BY mi.installed_at DESC`
    )
    .bind(userId)
    .all<RawListingRow>();

  const listings = (rows.results ?? []).map(mapRow);
  console.log(`[marketplace] getUserInstalls userId=${userId} → ${listings.length} installs`);
  return listings;
}
