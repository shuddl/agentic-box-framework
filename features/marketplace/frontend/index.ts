/**
 * Marketplace feature — frontend barrel export
 *
 * Import from this file rather than from individual modules so internal
 * paths remain stable as the feature evolves.
 */

export type {
  MarketplaceListing,
  MarketplaceCategory,
  PriceType,
  ListListingsOptions,
  ListListingsResult,
} from '../shared/types';

export { MarketplaceApiError, listListings, getListing, installListing, getUserInstalls } from './api';

export type { MarketplaceCardProps } from './MarketplaceCard';
export { MarketplaceCard } from './MarketplaceCard';
