import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';

vi.mock('@/store', () => ({
  useStore: vi.fn(),
}));

vi.mock('@/components/builder/TopBar', () => ({
  default: () => null,
}));

vi.mock('./ProjectCard', () => ({
  default: () => null,
}));

vi.mock('@clerk/clerk-react', () => ({
  SignInButton: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({ isSignedIn: true }),
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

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
};

describe('HomeView template chips', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    mockUseStore.mockImplementation((selector: (state: typeof storeState) => unknown) => selector(storeState));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);

        if (url.includes('/api/tasks?limit=50')) {
          return new Response(JSON.stringify({ tasks: [] }), { status: 200 });
        }

        if (url.includes('/api/templates')) {
          return new Response(
            JSON.stringify({
              templates: [
                {
                  id: 'tmpl-valid',
                  type: 'project',
                  name: 'Valid Template',
                  category: 'landing',
                  description: 'Visible and selectable',
                  goal_prompt: 'Build a valid app',
                  usage_count: 12,
                },
                {
                  id: 'tmpl-broken',
                  type: 'project',
                  name: 'Broken Template',
                  category: 'landing',
                  description: 'Missing prompt data',
                  usage_count: 2,
                },
              ],
            }),
            { status: 200 }
          );
        }

        throw new Error(`Unexpected fetch: ${url}`);
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows only promptable API template chips and clicking one populates the controlled input', async () => {
    render(<HomeView clerkEnabled={false} />);

    await waitFor(() => {
      expect(screen.getByText('Valid Template')).toBeDefined();
    });

    expect(screen.queryByText('Broken Template')).toBeNull();

    fireEvent.click(screen.getByText('Valid Template'));

    expect(
      (screen.getByPlaceholderText(
        'e.g. Track my client projects and send weekly status emails...'
      ) as HTMLTextAreaElement).value
    ).toBe('Build a valid app');
  });
});
