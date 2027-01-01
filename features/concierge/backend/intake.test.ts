import { describe, expect, it } from 'vitest';
import { compileAlignment, parseGuidedIntake } from './intake';
import { composeIntakeInstruction } from '../shared/intake-copy';

describe('compileAlignment', () => {
  it('builds a vivid blueprint with real business name, 3 deliverables, 3 exclusions, 4 defaults, and 3 iterations', async () => {
    const result = await compileAlignment({
      businessName: 'North Shore Bakery',
      requestText: 'Website for North Shore Bakery with menu and booking',
      answers: ['North Shore Bakery', 'A site customers can read and book from', 'No online store'],
      modelPriceCents: 50000,
    });
    expect(result.blueprint.businessName).toBe('North Shore Bakery');
    expect(result.blueprint.previewHeadline.includes('Lorem Ipsum')).toBe(false);
    expect(result.blueprint.deliverables.length).toBeGreaterThanOrEqual(3);
    expect(result.blueprint.exclusions.length).toBeGreaterThanOrEqual(3);
    expect(result.blueprint.assumedDefaults.length).toBeGreaterThanOrEqual(4);
    expect(result.blueprint.revisionsIncluded).toBe(3);
    expect(result.blueprint.firstMilestoneCents).toBe(25000);
    expect(result.canonicalSpec.productName).toBeTruthy();
  });

  it('gives every assumed default 1-2 swaps with integer-cent deltas', async () => {
    const result = await compileAlignment({
      businessName: 'North Shore Bakery',
      requestText: 'Website for North Shore Bakery with menu and booking',
      answers: ['North Shore Bakery', 'A site customers can read and book from', 'No online store'],
      modelPriceCents: 50000,
    });
    for (const assumed of result.blueprint.assumedDefaults) {
      expect(assumed.swaps.length).toBeGreaterThanOrEqual(1);
      expect(assumed.swaps.length).toBeLessThanOrEqual(2);
      expect(Number.isInteger(assumed.priceDeltaCents)).toBe(true);
      for (const swap of assumed.swaps) {
        expect(Number.isInteger(swap.priceDeltaCents)).toBe(true);
        expect(swap.label.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps buyer-facing blueprint labels free of banned jargon', async () => {
    const result = await compileAlignment({
      businessName: 'North Shore Bakery',
      requestText: 'Website for North Shore Bakery with menu and booking',
      answers: ['North Shore Bakery', 'A site customers can read and book from', 'No online store'],
      modelPriceCents: 50000,
    });
    const labels = [
      result.blueprint.businessName,
      result.blueprint.previewHeadline,
      ...result.blueprint.deliverables.map((item) => item.label),
      ...result.blueprint.exclusions,
      ...result.blueprint.assumedDefaults.flatMap((item) => [
        item.label,
        item.choice,
        ...item.swaps.map((swap) => swap.label),
      ]),
    ];
    expect(labels.join(' ')).not.toMatch(/\b(LLM|D1|schema|token|webhook|prompt)\b/i);
  });

  it('reads the guided home answers from the composed instruction', () => {
    const instruction = composeIntakeInstruction({
      category: 'website',
      answers: ['North Shore Bakery', 'A site customers can read and book from', 'No online store'],
      requestText: 'Website for North Shore Bakery with menu and booking',
    });
    expect(parseGuidedIntake(instruction)).toEqual({
      businessName: 'North Shore Bakery',
      requestText: 'Website for North Shore Bakery with menu and booking',
      answers: ['North Shore Bakery', 'A site customers can read and book from', 'No online store'],
    });
  });
});
