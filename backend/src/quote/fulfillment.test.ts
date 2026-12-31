import { describe, expect, it } from 'vitest';
import { REQUEST_TYPES } from './quote-contract';
import { buildFulfillmentPrompt, fulfillmentPlan, normalizeDeliverable } from './fulfillment';

describe('fulfillment plans', () => {
  it('has a deliverable plan for every request type', () => {
    for (const requestType of REQUEST_TYPES) {
      const plan = fulfillmentPlan(requestType);
      expect(plan.filename.length).toBeGreaterThan(0);
      expect(plan.mimeType.length).toBeGreaterThan(0);
      expect(plan.instruction.length).toBeGreaterThan(0);
    }
  });

  it('puts the acceptance checks into the fulfillment prompt', () => {
    const prompt = buildFulfillmentPrompt({
      requestType: 'writing',
      restatedRequest: 'Write a bakery menu',
      deliverable: 'Menu file',
      acceptanceChecks: ['The menu lists prices'],
      sourceMaterial: 'Sourdough',
    });
    expect(prompt).toContain('The menu lists prices');
    expect(prompt).toContain('Write a bakery menu');
  });

  it('rejects an empty deliverable', () => {
    expect(() => normalizeDeliverable('writing', '  ')).toThrow(/empty/);
  });

  it('requires an SVG for design fulfillment', () => {
    expect(() => normalizeDeliverable('design', 'a logo concept')).toThrow(/SVG/);
    expect(normalizeDeliverable('design', '<svg xmlns="http://www.w3.org/2000/svg"></svg>')).toContain('<svg');
  });
});
