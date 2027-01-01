import { describe, expect, it } from 'vitest';
import {
  buildClientQuote,
  classifyRequest,
  parseHourlyRateCents,
  paymentMatchesQuote,
  priceFromHours,
  resolvePaymentAmountCents,
  returnAtFromHours,
} from './quote-contract';

describe('quote contract', () => {
  it('classifies Upwork-range requests', () => {
    expect(classifyRequest('Translate this contract into Spanish')).toBe('translation');
    expect(classifyRequest('Write a resume for a nurse')).toBe('writing');
    expect(classifyRequest('Build a booking website')).toBe('software');
    expect(classifyRequest('Design a logo for a bakery')).toBe('design');
    expect(classifyRequest('Clean this CSV and chart the totals')).toBe('data');
  });

  it('prices specialist hours from the hourly rate', () => {
    expect(priceFromHours(2, 15000)).toBe(30000);
    expect(priceFromHours(0.5, 100)).toBe(100);
  });

  it('rejects a missing hourly rate', () => {
    expect(() => parseHourlyRateCents(undefined)).toThrow(/SPECIALIST_HOURLY_RATE_CENTS/);
    expect(() => parseHourlyRateCents('0')).toThrow(/SPECIALIST_HOURLY_RATE_CENTS/);
  });

  it('sets the return time from specialist hours', () => {
    const quotedAt = new Date('2026-12-31T08:00:00.000Z');
    expect(returnAtFromHours(quotedAt, 2)).toBe('2026-12-31T10:00:00.000Z');
  });

  it('builds a half-upfront quote with acceptance checks', () => {
    const quote = buildClientQuote({
      restatedRequest: 'Write a one-page bakery menu',
      deliverable: 'A markdown menu file',
      included: ['Menu copy'],
      excluded: ['Printing'],
      acceptanceChecks: ['The menu lists prices'],
      assumptions: ['English'],
      specialistHours: 3,
      hourlyRateCents: 10000,
      quotedAt: new Date('2026-12-31T08:00:00.000Z'),
    });

    expect(quote.requestType).toBe('writing');
    expect(quote.priceCents).toBe(30000);
    expect(quote.firstMilestoneCents).toBe(15000);
    expect(quote.secondMilestoneCents).toBe(15000);
    expect(quote.paymentDue).toBe('half_upfront');
    expect(quote.revisionsIncluded).toBe(3);
    expect(quote.returnAt).toBe('2026-12-31T11:00:00.000Z');
    expect(quote.returnTimeZone).toBe('America/Los_Angeles');
    expect(paymentMatchesQuote(15000, quote)).toBe(true);
    expect(paymentMatchesQuote(30000, quote)).toBe(false);
  });

  it('charges the first milestone instead of a client-supplied amount', () => {
    expect(resolvePaymentAmountCents(JSON.stringify({ priceCents: 30000, firstMilestoneCents: 15000 }), 100)).toBe(15000);
    expect(resolvePaymentAmountCents(JSON.stringify({ priceCents: 30001 }), 100)).toBe(15001);
    expect(() => resolvePaymentAmountCents(JSON.stringify({}), 100)).toThrow(/Quote price is missing/);
    expect(() => resolvePaymentAmountCents(null, 20)).toThrow(/Invalid amount/);
  });

  it('refuses a quote with no acceptance check', () => {
    expect(() => buildClientQuote({
      restatedRequest: 'Write a menu',
      deliverable: 'Menu',
      included: [],
      excluded: [],
      acceptanceChecks: [],
      assumptions: [],
      specialistHours: 1,
      hourlyRateCents: 10000,
    })).toThrow(/acceptance check/);
  });
});
