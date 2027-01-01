import type { RequestType } from '../../../backend/src/quote/quote-contract';

/**
 * Shared concierge quote contract.
 * The model prices the request. The catalog is not limited to four build categories.
 * SPECIALIST_HOURLY_RATE_CENTS does not set priceCents.
 */
export interface ConciergeQuote {
  restatedRequest: string;
  requestType: RequestType;
  deliverable: string;
  included: string[];
  excluded: string[];
  acceptanceChecks: string[];
  assumptions: string[];
  specialistHours: number;
  priceCents: number;
  firstMilestoneCents: number;
  secondMilestoneCents: number;
  quotedAt: string;
  returnAt: string;
  returnTimeZone: 'America/Los_Angeles';
  paymentDue: 'half_upfront';
  revisionsIncluded: 3;
}
