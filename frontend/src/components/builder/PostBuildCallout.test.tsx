import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import PostBuildCallout from './PostBuildCallout';
import { useStore } from '@/store';

afterEach(() => {
  cleanup();
  useStore.setState({ selectedProjectId: null });
});

describe('PostBuildCallout add-on upsell cards', () => {
  it('renders three add-on upsell cards', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc/" />);
    expect(screen.getByText(/custom domain/i)).toBeDefined();
    expect(screen.getByText(/save your data/i)).toBeDefined();
    expect(screen.getByText(/accept payments/i)).toBeDefined();
  });

  it('renders prices on each add-on card', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc/" />);
    const priceTags = screen.getAllByText(/\$\d+\/mo/);
    expect(priceTags.length).toBeGreaterThanOrEqual(3);
  });

  it('renders a CTA button for each add-on card', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc/" />);
    expect(screen.getByText(/connect domain/i)).toBeDefined();
    expect(screen.getByText(/upgrade storage/i)).toBeDefined();
    expect(screen.getByText(/add payments/i)).toBeDefined();
  });

  it('clicking an add-on CTA shows an inline placeholder message', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc/" />);
    const cta = screen.getByText(/connect domain/i);
    fireEvent.click(cta);
    expect(screen.getByText(/upgrade to pro/i)).toBeDefined();
  });
});

describe('PostBuildCallout navigation buttons', () => {
  it('renders Get Users and Set Up Monitoring buttons', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc/" />);
    expect(screen.getByText(/get users/i)).toBeDefined();
    expect(screen.getByText(/set up monitoring/i)).toBeDefined();
  });

  it('renders Copy App Link button', () => {
    render(<PostBuildCallout previewUrl="https://preview.box.j--a.net/abc/" />);
    expect(screen.getByText(/copy app link/i)).toBeDefined();
  });

  it('does not crash when previewUrl is null', () => {
    render(<PostBuildCallout previewUrl={null} />);
    expect(screen.getByText(/build complete/i)).toBeDefined();
  });
});
