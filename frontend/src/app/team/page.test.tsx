import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup } from '@testing-library/react';
import TeamPage from './page';

afterEach(() => cleanup());

describe('TeamPage', () => {
  it('renders a level-1 heading', () => {
    render(<TeamPage />);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('renders all three agent cards', () => {
    render(<TeamPage />);
    expect(screen.getByText('Sam, the Social Media Manager')).toBeInTheDocument();
    expect(screen.getByText('Nancy, the Newsletter Nerd')).toBeInTheDocument();
    expect(screen.getByText('Gary, the Growth Hacker')).toBeInTheDocument();
  });

  it('has an enabled Hire button for Sam', () => {
    render(<TeamPage />);
    const hireBtn = screen.getByRole('button', { name: /Hire Sam/i });
    expect(hireBtn).not.toBeDisabled();
  });

  it('has disabled Coming Soon buttons for planned agents', () => {
    render(<TeamPage />);
    const comingSoon = screen.getAllByRole('button', { name: /Coming Soon/i });
    expect(comingSoon.length).toBeGreaterThan(0);
    comingSoon.forEach(btn => expect(btn).toBeDisabled());
  });
});
