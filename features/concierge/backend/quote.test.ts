import { describe, expect, it } from 'vitest';
import { buildConciergeQuote } from './quote';

describe('buildConciergeQuote', () => {
  it('keeps a translation request and uses the model price, not hours times rate', () => {
    const quote = buildConciergeQuote({
      restatedRequest: 'Translate the employee handbook into Spanish and deliver a PDF',
      deliverable: 'Spanish handbook PDF',
      included: ['Translated handbook', 'PDF file', 'One terminology pass'],
      excluded: ['Printing', 'Legal certification', 'Other languages'],
      acceptanceChecks: ['PDF is Spanish', 'Handbook sections are present', 'File opens'],
      assumptions: ['US English source'],
      modelPriceCents: 42000,
      specialistHours: 3,
    });
    expect(quote.requestType).toBe('translation');
    expect(quote.priceCents).toBe(42000);
    expect(quote.firstMilestoneCents).toBe(21000);
    expect(quote.secondMilestoneCents).toBe(21000);
    expect(quote.paymentDue).toBe('half_upfront');
    expect(quote.revisionsIncluded).toBe(3);
  });
});
