import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AgentPricingModal } from './AgentPricingModal';

afterEach(() => cleanup());

describe('AgentPricingModal', () => {
  it('renders three plan tiers', () => {
    render(<AgentPricingModal isOpen jobId="j1" onClose={() => {}} onActivate={() => {}} />);
    expect(screen.getByText('Lite')).toBeInTheDocument();
    expect(screen.getByText('Standard')).toBeInTheDocument();
    expect(screen.getByText('Power')).toBeInTheDocument();
  });
  it('defaults to Standard selected', () => {
    render(<AgentPricingModal isOpen jobId="j1" onClose={() => {}} onActivate={() => {}} />);
    const standardCard = screen.getByText('Standard').closest('[data-selected]');
    expect(standardCard?.getAttribute('data-selected')).toBe('true');
  });
  it('calls onActivate with selected plan', () => {
    const onActivate = vi.fn();
    render(<AgentPricingModal isOpen jobId="j1" onClose={() => {}} onActivate={onActivate} />);
    fireEvent.click(screen.getByRole('button', { name: /Activate/i }));
    expect(onActivate).toHaveBeenCalledWith('j1', 'agent_standard');
  });
  it('does not render when closed', () => {
    render(<AgentPricingModal isOpen={false} jobId="j1" onClose={() => {}} onActivate={() => {}} />);
    expect(screen.queryByText('Lite')).not.toBeInTheDocument();
  });
});
