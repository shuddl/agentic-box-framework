import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ImageGenerator from './ImageGenerator';
import { useStore } from '@/store';

vi.mock('@/lib/api', () => ({
  generateLogo: vi.fn(),
  uploadBrandKit: vi.fn(),
}));

describe('LogoGenerator', () => {
  afterEach(() => {
    cleanup();
    // Reset store to defaults
    useStore.setState({ selectedProjectId: null });
  });

  it('renders logo prompt, brand name input, and generate button', () => {
    render(<ImageGenerator />);

    expect(screen.getByTestId('logo-prompt')).toBeDefined();
    expect(screen.getByTestId('brand-name')).toBeDefined();
    expect(screen.getByText('Generate')).toBeDefined();
    expect(screen.getByText('Logo Generator')).toBeDefined();
  });

  it('generate button is disabled when prompt is empty', () => {
    render(<ImageGenerator />);
    const button = screen.getByText('Generate');
    expect(button.hasAttribute('disabled')).toBe(true);
  });

  it('generate button is enabled when prompt has text', () => {
    render(<ImageGenerator />);
    const textarea = screen.getByTestId('logo-prompt');
    fireEvent.change(textarea, { target: { value: 'a coffee shop' } });
    const button = screen.getByText('Generate');
    expect(button.hasAttribute('disabled')).toBe(false);
  });

  it('shows empty state with design philosophy explanation', () => {
    render(<ImageGenerator />);
    expect(screen.getByText('Describe a logo concept to generate')).toBeDefined();
    expect(screen.getByText(/augmented with avant-garde design philosophies/)).toBeDefined();
  });

  it('shows character count', () => {
    render(<ImageGenerator />);
    expect(screen.getByText('0/2000')).toBeDefined();
    const textarea = screen.getByTestId('logo-prompt');
    fireEvent.change(textarea, { target: { value: 'hello' } });
    expect(screen.getByText('5/2000')).toBeDefined();
  });

  it('has reference image upload button', () => {
    render(<ImageGenerator />);
    expect(screen.getByText('Add reference')).toBeDefined();
  });

  it('shows design philosophy selector with Random default', () => {
    render(<ImageGenerator />);
    expect(screen.getByText('Random')).toBeDefined();
    expect(screen.getByText('Bauhaus Minimalism')).toBeDefined();
    expect(screen.getByText('Swiss Typographic Style')).toBeDefined();
    expect(screen.getByText('Brutalist / Anti-Design')).toBeDefined();
    expect(screen.getByText('Paul Rand Corporate Modernism')).toBeDefined();
  });

  it('allows selecting a specific philosophy', () => {
    render(<ImageGenerator />);
    const bauhaus = screen.getByText('Bauhaus Minimalism');
    fireEvent.click(bauhaus);
    expect(bauhaus).toBeDefined();
  });

  it('accepts brand name input', () => {
    render(<ImageGenerator />);
    const brandInput = screen.getByTestId('brand-name');
    fireEvent.change(brandInput, { target: { value: 'Acme Corp' } });
    expect((brandInput as HTMLInputElement).value).toBe('Acme Corp');
  });

  it('does not show "Use as App Logo" button when no project is selected', () => {
    render(<ImageGenerator />);
    expect(screen.queryByTestId('apply-logo')).toBeNull();
  });

  it('shows "Use as App Logo" button when project is selected and result exists', async () => {
    // Set project in store
    useStore.setState({ selectedProjectId: 'proj_123' });

    // We need a result to see the actions bar — simulate by mocking generateLogo
    const { generateLogo } = await import('@/lib/api');
    (generateLogo as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
      image: 'dGVzdA==',
      mimeType: 'image/png',
      text: 'Test logo',
      philosophy: { id: 'bauhaus', name: 'Bauhaus Minimalism' },
      enhancedPrompt: 'test prompt',
    });

    render(<ImageGenerator />);
    const textarea = screen.getByTestId('logo-prompt');
    fireEvent.change(textarea, { target: { value: 'a coffee shop' } });
    fireEvent.click(screen.getByText('Generate'));

    // Wait for the result to render
    const applyButton = await screen.findByTestId('apply-logo');
    expect(applyButton).toBeDefined();
    expect(applyButton.textContent).toBe('Use as App Logo');
  });
});
