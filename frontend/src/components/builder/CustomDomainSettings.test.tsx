import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import CustomDomainSettings from './CustomDomainSettings';

vi.mock('@/lib/api', () => ({
  getCustomDomain: vi.fn().mockResolvedValue({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null }),
  setCustomDomain: vi.fn().mockResolvedValue({ domain: 'app.example.com', status: 'pending_verification', dnsInstructions: [], verifiedAt: null, createdAt: null }),
  removeCustomDomain: vi.fn().mockResolvedValue({}),
  connectCustomDomain: vi.fn().mockResolvedValue({ status: 'pending_dns', cnameTarget: 'preview.box.j--a.net' }),
}));

afterEach(cleanup);

describe('CustomDomainSettings', () => {
  it('renders the domain input field', async () => {
    render(<CustomDomainSettings taskId="task-abc" />);
    // Click to expand the panel
    fireEvent.click(screen.getByText(/custom domain/i));
    expect(await screen.findByPlaceholderText(/yourdomain\.com/i)).toBeDefined();
  });

  it('renders the Connect Domain button', async () => {
    render(<CustomDomainSettings taskId="task-abc" />);
    fireEvent.click(screen.getByText(/custom domain/i));
    expect(await screen.findByRole('button', { name: /connect domain/i })).toBeDefined();
  });
});
