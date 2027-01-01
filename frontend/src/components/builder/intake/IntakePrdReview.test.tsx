import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import IntakePrdReview from './IntakePrdReview';
import type { UserFacingProposal } from '@/types';
import type { VividAlignmentBlueprint } from '@features/concierge/shared/types';

const blueprint: VividAlignmentBlueprint = {
  businessName: 'North Shore Bakery',
  previewHeadline: 'A site customers can read and book from for North Shore Bakery',
  deliverables: [
    { id: 'DELIV-01', label: 'A finished website for North Shore Bakery' },
    { id: 'DELIV-02', label: 'North Shore Bakery menu that customers can read' },
    { id: 'DELIV-03', label: 'A booking path customers can use for North Shore Bakery' },
  ],
  exclusions: ['Online store checkout', 'Printed menus', 'A custom domain until the second payment'],
  assumedDefaults: [
    {
      id: 'layout',
      label: 'Page layout',
      choice: 'A clear home page with the main offer up front',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [{ id: 'multi-page', label: 'Separate pages for each main section', priceDeltaCents: 4000 }],
    },
    {
      id: 'hosting',
      label: 'Where it lives',
      choice: 'Hosted online so people can open it in a browser',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [{ id: 'files', label: 'Deliver the files for you to host', priceDeltaCents: -2000 }],
    },
    {
      id: 'auth',
      label: 'Customer accounts',
      choice: 'No customer accounts unless the request needs them',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [{ id: 'accounts', label: 'Let returning customers sign in', priceDeltaCents: 6000 }],
    },
    {
      id: 'responsive',
      label: 'Phone and desktop',
      choice: 'Looks right on phones and computers',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [{ id: 'desktop', label: 'Desktop-first layout only', priceDeltaCents: -1500 }],
    },
  ],
  totalPriceCents: 30000,
  firstMilestoneCents: 15000,
  secondMilestoneCents: 15000,
  revisionsIncluded: 3,
};

const proposal: UserFacingProposal = {
  productName: 'Bakery Menu',
  theIdea: 'A one-page menu.',
  whoItsFor: 'Bakery customers',
  whatItDoes: ['You can read the menu'],
  notIncluded: [{ item: 'Printing', reason: 'File only' }],
  howWeWillBuildIt: ['You receive the menu file'],
  whatSuccessLooksLike: 'The menu lists prices',
  ourAssumptions: ['English'],
  priceCents: 30000,
  firstMilestoneCents: 15000,
  secondMilestoneCents: 15000,
  deliverable: 'A markdown menu file',
  specialistHours: 3,
  returnAt: '2026-12-31T11:00:00.000Z',
  returnTimeZone: 'America/Los_Angeles',
  acceptanceChecks: ['The menu lists prices'],
  paymentDue: 'half_upfront',
  revisionsIncluded: 3,
  alignmentBlueprint: blueprint,
};

describe('IntakePrdReview quote', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the alignment blueprint with 50/50 copy, not paid-in-full copy', () => {
    render(
      <IntakePrdReview
        proposal={proposal}
        priceCents={30000}
        onApprove={vi.fn()}
        onRevise={vi.fn()}
      />
    );

    expect(screen.getAllByText(/North Shore Bakery/).length).toBeGreaterThan(0);
    expect(screen.getByText(/First 50%/i)).toBeTruthy();
    expect(screen.getByText(/Second 50%/i)).toBeTruthy();
    expect(screen.getByText(/3 included iterations/i)).toBeTruthy();
    expect(screen.queryByText('Paid in full before work starts')).toBeNull();
    expect(screen.queryByText(/tokens/i)).toBeNull();
  });
});
