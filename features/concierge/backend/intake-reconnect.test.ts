import { describe, expect, it } from 'vitest';
import { prdReviewReconnect } from './intake';
import type { VividAlignmentBlueprint } from '../shared/types';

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

describe('prdReviewReconnect', () => {
  it('replays the alignment walkthrough with the unapproved blueprint card', () => {
    const replay = prdReviewReconnect({
      consultantPhase: 'PRD_REVIEW',
      prdApproved: false,
      userFacingProposal: {
        priceCents: 25000,
        alignmentBlueprint: blueprint,
      },
    });

    expect(replay?.walkthrough).toMatch(/alignment document for North Shore Bakery/);
    expect(replay?.walkthrough).not.toMatch(/\b(LLM|D1|schema|token|webhook|prompt)\b/i);
    expect(replay?.priceCents).toBe(25000);
    expect(replay?.proposal.alignmentBlueprint?.businessName).toBe('North Shore Bakery');
  });

  it('does not replay after the buyer approves the plan', () => {
    expect(prdReviewReconnect({
      consultantPhase: 'APPROVED',
      prdApproved: true,
      userFacingProposal: {
        priceCents: 25000,
        alignmentBlueprint: blueprint,
      },
    })).toBeNull();
  });
});
