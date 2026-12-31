import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import CustomDomainSettings from './CustomDomainSettings';

// Mock the API module
vi.mock('@/lib/api', () => ({
  getCustomDomain: vi.fn(),
  setCustomDomain: vi.fn(),
  removeCustomDomain: vi.fn(),
}));

import { getCustomDomain, setCustomDomain } from '@/lib/api';

const mockGet = getCustomDomain as ReturnType<typeof vi.fn>;
const mockSet = setCustomDomain as ReturnType<typeof vi.fn>;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('CustomDomainSettings', () => {
  it('renders the collapsed header', () => {
    mockGet.mockResolvedValue({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
    render(<CustomDomainSettings taskId="task-1" />);
    expect(screen.getByText(/custom domain/i)).toBeDefined();
  });

  it('expands when header is clicked and shows domain input', async () => {
    mockGet.mockResolvedValue({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
    render(<CustomDomainSettings taskId="task-1" />);

    // The header button contains "Custom Domain" text
    const headerBtn = screen.getAllByRole('button').find(
      (b) => b.textContent?.toLowerCase().includes('custom domain')
    );
    expect(headerBtn).toBeDefined();
    fireEvent.click(headerBtn!);

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/app\.yourdomain\.com/i)).toBeDefined();
    });
  });

  it('calls setCustomDomain when domain is entered and Connect domain is clicked', async () => {
    mockGet.mockResolvedValue({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
    mockSet.mockResolvedValue({
      domain: 'app.example.com',
      status: 'pending_verification',
      dnsInstructions: [{ type: 'CNAME', name: 'app.example.com', value: 'preview.box.spencers.app', ttl: 3600 }],
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    });

    render(<CustomDomainSettings taskId="task-1" />);

    const headerBtn = screen.getAllByRole('button').find(
      (b) => b.textContent?.toLowerCase().includes('custom domain')
    );
    fireEvent.click(headerBtn!);

    await waitFor(() => screen.getByPlaceholderText(/app\.yourdomain\.com/i));

    fireEvent.change(screen.getByPlaceholderText(/app\.yourdomain\.com/i), {
      target: { value: 'app.example.com' },
    });

    // Wait for loading to complete so Connect domain button appears
    await waitFor(() => screen.getByRole('button', { name: /connect domain/i }));
    fireEvent.click(screen.getByRole('button', { name: /connect domain/i }));

    await waitFor(() => {
      expect(mockSet).toHaveBeenCalledWith('task-1', 'app.example.com');
    });
  });

  it('shows DNS instructions when a domain is already configured', async () => {
    mockGet.mockResolvedValue({
      domain: 'app.example.com',
      status: 'pending_verification',
      dnsInstructions: [{ type: 'CNAME', name: 'app.example.com', value: 'preview.box.spencers.app', ttl: 3600 }],
      verifiedAt: null,
      createdAt: new Date().toISOString(),
    });

    render(<CustomDomainSettings taskId="task-1" />);

    const headerBtn = screen.getAllByRole('button')[0];
    fireEvent.click(headerBtn);

    await waitFor(() => {
      expect(screen.getByText(/preview\.box\.spencers\.app/i)).toBeDefined();
    });
  });

  it('shows error message when setCustomDomain fails', async () => {
    mockGet.mockResolvedValue({ domain: null, status: null, dnsInstructions: [], verifiedAt: null, createdAt: null });
    mockSet.mockRejectedValue(new Error('Invalid domain format'));

    render(<CustomDomainSettings taskId="task-1" />);

    const headerBtn = screen.getAllByRole('button').find(
      (b) => b.textContent?.toLowerCase().includes('custom domain')
    );
    fireEvent.click(headerBtn!);

    await waitFor(() => screen.getByPlaceholderText(/app\.yourdomain\.com/i));

    fireEvent.change(screen.getByPlaceholderText(/app\.yourdomain\.com/i), {
      target: { value: 'bad-domain' },
    });

    await waitFor(() => screen.getByRole('button', { name: /connect domain/i }));
    fireEvent.click(screen.getByRole('button', { name: /connect domain/i }));

    await waitFor(() => {
      expect(screen.getByText(/invalid domain format/i)).toBeDefined();
    });
  });
});
