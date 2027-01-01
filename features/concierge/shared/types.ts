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

export interface AlignmentSwap {
  id: string;
  label: string;
  priceDeltaCents: number;
}

export interface AssumedDefault {
  id: string;
  label: string;
  choice: string;
  priceDeltaCents: number;
  selectedSwapId: string | null;
  swaps: AlignmentSwap[];
}

export interface BlueprintDeliverable {
  id: string;
  label: string;
}

/**
 * Buyer-facing alignment document compiled before payment.
 * Toggles stay open until approval. Approval records a SHA-256 of this object.
 */
export interface VividAlignmentBlueprint {
  businessName: string;
  previewHeadline: string;
  deliverables: BlueprintDeliverable[];
  exclusions: string[];
  assumedDefaults: AssumedDefault[];
  totalPriceCents: number;
  firstMilestoneCents: number;
  secondMilestoneCents: number;
  revisionsIncluded: 3;
}
