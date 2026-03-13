import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TemplateGallery from './TemplateGallery';

describe('TemplateGallery', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            templates: [
              {
                id: 'tmpl-project',
                type: 'project',
                name: 'Project Template',
                category: 'landing',
                description: 'Project template description',
                goal_prompt: 'Build a project app',
                usage_count: 5,
              },
              {
                id: 'tmpl-task',
                type: 'task',
                slug: 'design-review',
                name: 'Task Template',
                category: 'design',
                description: 'Task template description',
                prompt_template: 'Run a design review',
                usage_count: 1,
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

  it('filters by template type and returns normalized prompt text on selection', async () => {
    const onSelect = vi.fn();
    render(<TemplateGallery onSelect={onSelect} />);

    await waitFor(() => {
      expect(screen.getByText('Project Template')).toBeDefined();
      expect(screen.getByText('Task Template')).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Apps' }));

    await waitFor(() => {
      expect(screen.getByText('Project Template')).toBeDefined();
      expect(screen.queryByText('Task Template')).toBeNull();
    });

    fireEvent.click(screen.getByText('Project Template'));
    expect(onSelect).toHaveBeenCalledWith('Build a project app');
  });
});
