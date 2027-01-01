import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AlignmentBlueprint from './AlignmentBlueprint';
import type { VividAlignmentBlueprint } from '../shared/types';

const blueprint: VividAlignmentBlueprint = {
  businessName: 'North Shore Bakery',
  previewHeadline: 'Fresh bread and easy booking for North Shore Bakery',
  deliverables: [
    { id: 'DELIV-01', label: 'A public website with the bakery name and menu' },
    { id: 'DELIV-02', label: 'A booking path customers can use from the site' },
    { id: 'DELIV-03', label: 'A mobile-friendly layout for phone visitors' },
  ],
  exclusions: ['Online store checkout', 'Custom domain setup', 'Printed menus'],
  assumedDefaults: [
    {
      id: 'layout',
      label: 'Page layout',
      choice: 'A simple home page with menu and booking',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [{ id: 'multi-page', label: 'Separate menu and booking pages', priceDeltaCents: 4000 }],
    },
    {
      id: 'hosting',
      label: 'Where it lives',
      choice: 'Hosted online so customers can open it in a browser',
      priceDeltaCents: 0,
      selectedSwapId: null,
      swaps: [{ id: 'files', label: 'Deliver the files for you to host', priceDeltaCents: -2000 }],
    },
    {
      id: 'auth',
      label: 'Customer accounts',
      choice: 'No customer accounts required to browse or book',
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
  totalPriceCents: 50000,
  firstMilestoneCents: 25000,
  secondMilestoneCents: 25000,
  revisionsIncluded: 3,
};

describe('AlignmentBlueprint', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows the real business name, deliverables, exclusions, 3 iterations, and 50/50 amounts', () => {
    render(
      <AlignmentBlueprint
        blueprint={blueprint}
        onApprove={vi.fn()}
        onRevise={vi.fn()}
      />
    );

    expect(screen.getAllByText(/North Shore Bakery/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Fresh bread and easy booking/)).toBeTruthy();
    expect(screen.queryByText(/Lorem Ipsum/i)).toBeNull();
    expect(screen.getByText('DELIV-01')).toBeTruthy();
    expect(screen.getByText('DELIV-02')).toBeTruthy();
    expect(screen.getByText('DELIV-03')).toBeTruthy();
    expect(screen.getByText(/Not Included/i)).toBeTruthy();
    expect(screen.getByText('Online store checkout')).toBeTruthy();
    expect(screen.getByText(/3 included iterations/i)).toBeTruthy();
    expect(screen.getByText(/Total Fixed Price/i)).toBeTruthy();
    expect(screen.getByText(/First 50%/i)).toBeTruthy();
    expect(screen.getByText(/due now/i)).toBeTruthy();
    expect(screen.getByText(/Second 50%/i)).toBeTruthy();
    expect(screen.getByText(/charged automatically/i)).toBeTruthy();
    expect(screen.getAllByText('$500.00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$250.00').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/Paid in full before work starts/i)).toBeNull();
  });

  it('updates milestone amounts from a swap without a network call', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    render(
      <AlignmentBlueprint
        blueprint={blueprint}
        onApprove={vi.fn()}
        onRevise={vi.fn()}
      />
    );

    await user.click(screen.getByRole('button', { name: /Separate menu and booking pages/i }));

    expect(screen.getAllByText('$540.00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$270.00').length).toBeGreaterThan(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('locks toggles after approval', () => {
    render(
      <AlignmentBlueprint
        blueprint={blueprint}
        approved
        onApprove={vi.fn()}
        onRevise={vi.fn()}
      />
    );

    expect(screen.queryByRole('button', { name: /Separate menu and booking pages/i })).toBeNull();
  });
});
