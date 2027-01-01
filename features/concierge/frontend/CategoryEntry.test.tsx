import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CategoryEntry from './CategoryEntry';

const BANNED_JARGON = /\b(LLM|D1|schema|token|webhook|prompt)\b/i;

describe('CategoryEntry', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows category cards and does not show a blank chat composer as the primary entry', async () => {
    const onStart = vi.fn();
    render(<CategoryEntry onStart={onStart} />);
    expect(screen.getByRole('button', { name: /Website/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Web App/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Pitch Deck/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Storefront/i })).toBeTruthy();
    expect(screen.queryByPlaceholderText(/book appointments/i)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /Website/i }));
    expect(screen.getByText(/business name/i)).toBeTruthy();
  });

  it('keeps Something else secondary to the category cards', async () => {
    const onStart = vi.fn();
    render(<CategoryEntry onStart={onStart} />);

    const cards = screen.getByRole('group', { name: /what do you need/i });
    const somethingElse = screen.getByLabelText(/something else/i);
    expect(cards.compareDocumentPosition(somethingElse) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await userEvent.type(somethingElse, 'Translate my employee handbook into Spanish');
    await userEvent.click(screen.getByRole('button', { name: /continue with this request/i }));

    expect(screen.getByText(/business name/i)).toBeTruthy();
    expect(onStart).not.toHaveBeenCalled();
  });

  it('does not count category selection as a buyer turn and asks at most 3 guided questions', async () => {
    const onStart = vi.fn();
    const user = userEvent.setup();
    render(<CategoryEntry onStart={onStart} />);

    await user.click(screen.getByRole('button', { name: /Website/i }));
    expect(screen.queryByRole('button', { name: /use recommended defaults/i })).toBeNull();
    expect(onStart).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/business name/i), 'North Shore Bakery');
    await user.click(screen.getByRole('button', { name: /^continue$/i }));

    expect(screen.getByText(/finished work/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /use recommended defaults/i })).toBeTruthy();

    await user.type(screen.getByLabelText(/finished work/i), 'A site customers can read and book from');
    await user.click(screen.getByRole('button', { name: /^continue$/i }));

    expect(screen.getByText(/included or left out/i)).toBeTruthy();
    await user.type(screen.getByLabelText(/included or left out/i), 'No online store');
    await user.click(screen.getByRole('button', { name: /^continue$/i }));

    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledWith({
      category: 'website',
      answers: [
        'North Shore Bakery',
        'A site customers can read and book from',
        'No online store',
      ],
      requestText: expect.stringMatching(/website/i),
    });
  });

  it('lets the buyer use recommended defaults from turn 2 onward', async () => {
    const onStart = vi.fn();
    const user = userEvent.setup();
    render(<CategoryEntry onStart={onStart} />);

    await user.click(screen.getByRole('button', { name: /Storefront/i }));
    await user.type(screen.getByLabelText(/business name/i), 'Harbor Tools');
    await user.click(screen.getByRole('button', { name: /^continue$/i }));
    await user.click(screen.getByRole('button', { name: /use recommended defaults/i }));

    expect(onStart).toHaveBeenCalledTimes(1);
    const payload = onStart.mock.calls[0][0];
    expect(payload.category).toBe('storefront');
    expect(payload.answers).toHaveLength(3);
    expect(payload.answers[0]).toBe('Harbor Tools');
    expect(payload.answers[1].length).toBeGreaterThan(0);
    expect(payload.answers[2].length).toBeGreaterThan(0);
  });

  it('keeps buyer-facing labels free of banned jargon', () => {
    const { container } = render(<CategoryEntry onStart={vi.fn()} />);
    expect(container.textContent ?? '').not.toMatch(BANNED_JARGON);
    for (const field of screen.queryAllByRole('textbox')) {
      expect(field.getAttribute('placeholder') ?? '').not.toMatch(BANNED_JARGON);
      expect(field.getAttribute('aria-label') ?? '').not.toMatch(BANNED_JARGON);
    }
  });
});
