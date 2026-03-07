import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ChatInput from './ChatInput';
import { getTemplates } from '@/lib/suggestions';

describe('ChatInput template picker', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows templates when [+] button is clicked', () => {
    render(<ChatInput onSend={vi.fn()} />);

    // Template picker should not be visible initially
    expect(screen.queryByTestId('template-picker')).toBeNull();

    // Click the [+] actions button
    const actionsButton = screen.getByLabelText('Actions menu');
    fireEvent.click(actionsButton);

    // Template picker should now be visible with the "Templates" header
    expect(screen.getByTestId('template-picker')).toBeDefined();
    expect(screen.getByText('Templates')).toBeDefined();

    // All templates should be listed
    const templates = getTemplates();
    for (const t of templates) {
      expect(screen.getByText(t.label)).toBeDefined();
      expect(screen.getByText(t.description)).toBeDefined();
    }
  });

  it('clicking a template populates the input via onValueChange in controlled mode', () => {
    const onValueChange = vi.fn();
    render(
      <ChatInput
        onSend={vi.fn()}
        value=""
        onValueChange={onValueChange}
      />,
    );

    // Open template picker
    fireEvent.click(screen.getByLabelText('Actions menu'));

    // Click the first template
    const templates = getTemplates();
    fireEvent.click(screen.getByText(templates[0].label));

    // onValueChange should have been called with the template prompt
    expect(onValueChange).toHaveBeenCalledWith(templates[0].prompt);
  });

  it('closes dropdown after template selection', () => {
    render(<ChatInput onSend={vi.fn()} />);

    // Open template picker
    fireEvent.click(screen.getByLabelText('Actions menu'));
    expect(screen.getByTestId('template-picker')).toBeDefined();

    // Click a template
    const templates = getTemplates();
    fireEvent.click(screen.getByText(templates[0].label));

    // Dropdown should be closed
    expect(screen.queryByTestId('template-picker')).toBeNull();
  });

  it('does NOT show "Soon" placeholders anywhere', () => {
    render(<ChatInput onSend={vi.fn()} />);

    // Open template picker
    fireEvent.click(screen.getByLabelText('Actions menu'));

    // No "Soon", "Attach file", or "Import URL" text should be present
    expect(screen.queryByText('Soon')).toBeNull();
    expect(screen.queryByText('Attach file')).toBeNull();
    expect(screen.queryByText('Import URL')).toBeNull();
  });
});

describe('ChatInput usage counter', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows update usage counter when updatesRemaining prop is provided', () => {
    render(<ChatInput onSend={vi.fn()} updatesRemaining={2} updatesLimit={5} />);
    expect(screen.getByText(/2 of 5 free updates/i)).toBeDefined();
  });

  it('shows upgrade prompt when updatesRemaining is 0', () => {
    render(<ChatInput onSend={vi.fn()} updatesRemaining={0} updatesLimit={5} />);
    expect(screen.getByText(/upgrade for unlimited/i)).toBeDefined();
  });
});
