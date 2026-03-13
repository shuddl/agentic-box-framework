import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { TemplateBrowser } from './TemplateBrowser';

describe('TemplateBrowser', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            templates: [
              {
                id: 'tmpl-waitlist',
                type: 'project',
                name: 'Waitlist Landing Page',
                category: 'landing',
                description: 'Collect emails before launch',
                goal_prompt: 'Build a waitlist landing page',
                usage_count: 7,
              },
            ],
          }),
          { status: 200 }
        );
      })
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('renders usageCount from the normalized template payload', async () => {
    render(<TemplateBrowser />);

    await waitFor(() => {
      expect(screen.getByText('Waitlist Landing Page')).toBeDefined();
      expect(screen.getByText('7 uses')).toBeDefined();
    });
  });
});
