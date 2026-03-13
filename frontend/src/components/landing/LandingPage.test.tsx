import React from 'react';
import { describe, it, expect, afterEach, vi, beforeAll } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import LandingPage from './LandingPage';

// JSDOM doesn't include IntersectionObserver — mock it for the scroll counter hook
beforeAll(() => {
  global.IntersectionObserver = class {
    observe() {}
    disconnect() {}
    unobserve() {}
  } as unknown as typeof IntersectionObserver;
});

// LandingPage is purely presentational — no API calls, no store
afterEach(cleanup);

describe('LandingPage', () => {
  it('renders the tagline', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    // h1 tagline — "all in a conversation" is on its own line within the h1
    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toMatch(/builds/i);
  });

  it('renders the three mode cards', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    expect(screen.getAllByText(/create app/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/growth plan/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/ops runbook/i).length).toBeGreaterThan(0);
  });

  it('renders the CTA button', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    expect(screen.getAllByRole('button', { name: /start building/i }).length).toBeGreaterThan(0);
  });

  it('renders Jennifer story section', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    expect(screen.getAllByText(/jennifer/i).length).toBeGreaterThan(0);
  });

  it('renders the comparison table', () => {
    render(<LandingPage onGetStarted={vi.fn()} />);
    expect(screen.getByText(/upwork freelancer/i)).toBeDefined();
  });
});
