/**
 * Marketplace shared types — single source of truth.
 *
 * Both backend (routes.ts) and frontend (api.ts, MarketplaceCard.tsx) import
 * from this file. Do NOT duplicate these definitions elsewhere.
 *
 * If you need to change a type shape, update it here and fix both consumers.
 */

// ---------------------------------------------------------------------------
// Enum-like unions
// ---------------------------------------------------------------------------

export type MarketplaceCategory = 'build' | 'grow' | 'operate' | 'utility';

export type PriceType = 'free' | 'per_use' | 'subscription';

// ---------------------------------------------------------------------------
// Core entities
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// API request / response shapes
// ---------------------------------------------------------------------------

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
