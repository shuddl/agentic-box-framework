import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import PostBuildCallout from './PostBuildCallout';
import { useStore } from '@/store';

vi.mock('@/lib/api', () => ({
  createAddonCheckout: vi.fn().mockResolvedValue({ checkoutUrl: 'https://checkout.stripe.com/test' }),
}));

afterEach(() => {
  cleanup();
  useStore.setState({ selectedProjectId: null });
});

describe('PostBuildCallout add-on upsell cards', () => {
  it('renders three add-on upsell cards', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.spencers.app/abc/" />);
    expect(screen.getByText(/custom domain/i)).toBeDefined();
    expect(screen.getByText(/save your data/i)).toBeDefined();
    expect(screen.getByText(/accept payments/i)).toBeDefined();
  });

  it('renders prices on each add-on card', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.spencers.app/abc/" />);
    const priceTags = screen.getAllByText(/\$\d+\b/);
    expect(priceTags.length).toBeGreaterThanOrEqual(3);
  });

  it('renders a CTA button for each add-on card', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.spencers.app/abc/" />);
    expect(screen.getByText(/connect domain/i)).toBeDefined();
    expect(screen.getByText(/upgrade storage/i)).toBeDefined();
    expect(screen.getByText(/add payments/i)).toBeDefined();
  });

  it('clicking an add-on CTA shows an inline placeholder message', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.spencers.app/abc/" />);
    const cta = screen.getByText(/connect domain/i);
    fireEvent.click(cta);
    expect(screen.getByText(/coming soon/i)).toBeDefined();
  });
});

describe('PostBuildCallout add-on billing', () => {
  it('CTA button is present and clickable for custom-domain add-on', () => {
    const { getByText } = render(<PostBuildCallout previewUrl="https://preview.box.spencers.app/abc" />);
    const btn = getByText('Connect domain');
    expect(btn).toBeDefined();
    // Clicking should not throw
    fireEvent.click(btn);
  });
});

describe('PostBuildCallout analytics add-on card', () => {
  it('shows Analytics add-on card when showAnalyticsCard prop is true', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.spencers.app/abc" showAnalyticsCard />);
    expect(screen.getByText(/track your visitors/i)).toBeDefined();
  });

  it('does not show Analytics add-on card by default', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.spencers.app/abc" />);
    expect(screen.queryByText(/track your visitors/i)).toBeNull();
  });
});

describe('PostBuildCallout navigation buttons', () => {
  it('renders Get Users and Set Up Monitoring buttons', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.spencers.app/abc/" />);
    expect(screen.getByText(/get users/i)).toBeDefined();
    expect(screen.getByText(/set up monitoring/i)).toBeDefined();
  });

  it('renders Copy App Link button', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.spencers.app/abc/" />);
    expect(screen.getByText(/copy app link/i)).toBeDefined();
  });

  it('does not crash when previewUrl is null', () => {
    render(<PostBuildCallout previewUrl={null} />);
    expect(screen.getByText(/build complete/i)).toBeDefined();
  });
});
