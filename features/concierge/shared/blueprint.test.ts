import { describe, expect, it } from 'vitest';
import { blueprintWalkthrough } from './blueprint';
import type { VividAlignmentBlueprint } from './types';

const blueprint: VividAlignmentBlueprint = {
  businessName: 'North Shore Bakery',
  previewHeadline: 'A site customers can read and book from for North Shore Bakery',
  deliverables: [
    { id: 'DELIV-01', label: 'A finished website for North Shore Bakery' },
    { id: 'DELIV-02', label: 'A menu customers can read' },
    { id: 'DELIV-03', label: 'A booking path customers can use' },
  ],
  exclusions: ['Online store checkout', 'Printed menus', 'Custom domain setup'],
  assumedDefaults: [],
  totalPriceCents: 25000,
  firstMilestoneCents: 12500,
  secondMilestoneCents: 12500,
  revisionsIncluded: 3,
};

describe('blueprintWalkthrough', () => {
  it('walks through the document without quoting a price that can change before approval', () => {
    const text = blueprintWalkthrough(blueprint);
    expect(text).toMatch(/North Shore Bakery/);
    expect(text).toMatch(/3 free iterations/);
    expect(text).toMatch(/alignment document/i);
    expect(text).not.toMatch(/250\.00/);
    expect(text).not.toMatch(/\b(LLM|D1|schema|token|webhook|prompt)\b/i);
  });
});
