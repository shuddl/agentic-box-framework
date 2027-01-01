import {
  classifyRequest,
  isRequestType,
  returnAtFromHours,
} from '../../../backend/src/quote/quote-contract';
import { splitMilestones } from '../shared/milestones';
import type { ConciergeQuote } from '../shared/types';

/**
 * Assumptions:
 * - The model returns priceCents as a positive integer (modelPriceCents).
 * - specialistHours may still inform return-time estimates. They do not set priceCents.
 * - Any Upwork-style request can be classified and priced; the catalog is not limited
 *   to four build categories.
 */
export function buildConciergeQuote(input: {
  restatedRequest: string;
  requestType?: string;
  deliverable: string;
  included: string[];
  excluded: string[];
  acceptanceChecks: string[];
  assumptions: string[];
  modelPriceCents: number;
  specialistHours: number;
  quotedAt?: Date;
}): ConciergeQuote {
  if (!Number.isInteger(input.modelPriceCents) || input.modelPriceCents < 50) {
    throw new Error('Model price must be integer cents of at least 50.');
  }

  const quotedAt = input.quotedAt ?? new Date();
  const requestType = input.requestType && isRequestType(input.requestType)
    ? input.requestType
    : classifyRequest(input.restatedRequest);
  const acceptanceChecks = input.acceptanceChecks.map((item) => item.trim()).filter(Boolean);
  if (!input.deliverable.trim()) throw new Error('Quote deliverable is required.');
  if (acceptanceChecks.length === 0) throw new Error('Quote needs at least one acceptance check.');

  const { firstMilestoneCents, secondMilestoneCents } = splitMilestones(input.modelPriceCents);

  return {
    restatedRequest: input.restatedRequest.trim(),
    requestType,
    deliverable: input.deliverable.trim(),
    included: input.included.map((item) => item.trim()).filter(Boolean),
    excluded: input.excluded.map((item) => item.trim()).filter(Boolean),
    acceptanceChecks,
    assumptions: input.assumptions.map((item) => item.trim()).filter(Boolean),
    specialistHours: input.specialistHours,
    priceCents: input.modelPriceCents,
    firstMilestoneCents,
    secondMilestoneCents,
    quotedAt: quotedAt.toISOString(),
    returnAt: returnAtFromHours(quotedAt, input.specialistHours),
    returnTimeZone: 'America/Los_Angeles',
    paymentDue: 'half_upfront',
    revisionsIncluded: 3,
  };
}
