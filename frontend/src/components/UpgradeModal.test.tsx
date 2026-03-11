import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { UpgradeModal } from './UpgradeModal';

afterEach(() => cleanup());

describe('UpgradeModal', () => {
  it('renders heading when open', () => {
    render(<UpgradeModal isOpen reason="PAYMENT_REQUIRED" onClose={() => {}} onUpgrade={() => {}} />);
    expect(screen.getByRole('heading', { name: /Paid build required/i })).toBeInTheDocument();
  });
  it('does not render when closed', () => {
    render(<UpgradeModal isOpen={false} reason="PAYMENT_REQUIRED" onClose={() => {}} onUpgrade={() => {}} />);
    expect(screen.queryByRole('heading', { name: /Paid build required/i })).not.toBeInTheDocument();
  });
  it('calls onUpgrade when upgrade button clicked', () => {
    const onUpgrade = vi.fn();
    render(<UpgradeModal isOpen reason="PAYMENT_REQUIRED" onClose={() => {}} onUpgrade={onUpgrade} />);
    fireEvent.click(screen.getByRole('button', { name: /Start a build/i }));
    expect(onUpgrade).toHaveBeenCalled();
  });
  it('calls onClose when cancel button clicked', () => {
    const onClose = vi.fn();
    render(<UpgradeModal isOpen reason="PRO_REQUIRED" onClose={onClose} onUpgrade={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));
    expect(onClose).toHaveBeenCalled();
  });
});
