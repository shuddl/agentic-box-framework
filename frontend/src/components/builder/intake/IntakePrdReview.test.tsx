import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import IntakePrdReview from './IntakePrdReview';
import type { UserFacingProposal } from '@/types';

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
  deliverable: 'A markdown menu file',
  specialistHours: 3,
  returnAt: '2026-12-31T11:00:00.000Z',
  returnTimeZone: 'America/Los_Angeles',
  acceptanceChecks: ['The menu lists prices'],
  paymentDue: 'half_upfront',
};

describe('IntakePrdReview quote', () => {
  it('shows hours, return time, acceptance checks, and full payment', () => {
    render(
      <IntakePrdReview
        proposal={proposal}
        priceCents={30000}
        onApprove={vi.fn()}
        onRevise={vi.fn()}
      />
    );

    expect(screen.getByText('3 specialist hours')).toBeTruthy();
    expect(screen.getByText('A markdown menu file')).toBeTruthy();
    expect(screen.getAllByText('The menu lists prices').length).toBeGreaterThan(0);
    expect(screen.getByText('Acceptance checks')).toBeTruthy();
    expect(screen.getByText('Return time')).toBeTruthy();
    expect(screen.getByText('Paid in full before work starts')).toBeTruthy();
    expect(screen.getByText('Agree and pay')).toBeTruthy();
    expect(screen.queryByText(/tokens/i)).toBeNull();
  });
});
