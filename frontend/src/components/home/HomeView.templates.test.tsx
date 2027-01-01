import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/store', () => ({
  useStore: vi.fn(),
}));

vi.mock('@/components/builder/TopBar', () => ({
  default: () => null,
}));

vi.mock('./ProjectCard', () => ({
  default: () => null,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

const createGoal = vi.fn();

vi.mock('@/lib/api', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api')>('@/lib/api');
  return {
    ...actual,
    createGoal: (...args: unknown[]) => createGoal(...args),
  };
});

import { useStore } from '@/store';
import HomeView from './HomeView';

const mockUseStore = useStore as unknown as ReturnType<typeof vi.fn>;

const storeState = {
  projects: [],
  setProjects: vi.fn(),
  setHydrated: vi.fn(),
  addProject: vi.fn(),
  setSelectedProject: vi.fn(),
  addMessage: vi.fn(),
  setPreviewUrl: vi.fn(),
};

describe('HomeView guided entry', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    createGoal.mockResolvedValue({
      id: 'task_guided_1',
      message: 'created',
    });
    mockUseStore.mockImplementation((selector: (state: typeof storeState) => unknown) => selector(storeState));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);

        if (url.includes('/api/tasks?limit=50')) {
          return new Response(JSON.stringify({ tasks: [] }), { status: 200 });
        }

        if (url.includes('/api/factory/standing')) {
          return new Response(JSON.stringify({
            generatedAt: '2026-12-30T19:00:00.000Z',
            timeZone: 'America/Los_Angeles',
            day: '2026-12-30',
            releasesToday: 0,
            releaseTarget: 2,
            slots: [],
            humanQueue: [],
            products: [],
            platform: { standing: 'Local factory API answered.', nextAction: 'None' },
          }), { status: 200 });
        }

        throw new Error(`Unexpected fetch: ${url}`);
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('starts from category cards and guided questions instead of a blank chat composer', async () => {
    render(<HomeView />);

    expect(screen.getByRole('button', { name: /Website/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Web App/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Pitch Deck/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Storefront/i })).toBeDefined();
    expect(screen.getByLabelText(/something else/i)).toBeDefined();
    expect(
      screen.queryByPlaceholderText(
        'e.g. I need my clients to book appointments and pay online...'
      )
    ).toBeNull();

    await waitFor(() => {
      expect(screen.getByText('Local factory API answered.')).toBeDefined();
    });
    expect(screen.getByRole('link', { name: /Get More Customers/i })).toBeDefined();
  });

  it('creates a request from a category card after the guided questions', async () => {
    const user = userEvent.setup();
    render(<HomeView />);

    await user.click(screen.getByRole('button', { name: /Website/i }));
    expect(createGoal).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/business name/i), 'North Shore Bakery');
    await user.click(screen.getByRole('button', { name: /^continue$/i }));
    await user.type(screen.getByLabelText(/finished work/i), 'A site customers can read and book from');
    await user.click(screen.getByRole('button', { name: /^continue$/i }));
    await user.type(screen.getByLabelText(/included or left out/i), 'No online store');
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    await waitFor(() => {
      expect(createGoal).toHaveBeenCalledTimes(1);
    });

    const instruction = String(createGoal.mock.calls[0][0]);
    expect(instruction.length).toBeGreaterThanOrEqual(10);
    expect(instruction).toMatch(/North Shore Bakery/);
    expect(instruction).toMatch(/Website/i);
    expect(createGoal.mock.calls[0][1]).toBe('North Shore Bakery');
    expect(createGoal.mock.calls[0][2]).toBe('build');
  });
});
