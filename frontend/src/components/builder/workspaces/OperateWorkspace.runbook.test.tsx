import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('@/lib/api', () => ({
  getHealthChecks: vi.fn().mockResolvedValue({ checks: [], uptimePct: 100 }),
  triggerRedeploy: vi.fn(),
  getTaskErrors: vi.fn().mockResolvedValue({ errors: [] }),
  getAutoFixHistory: vi.fn().mockResolvedValue({ entries: [] }),
  getRunbook: vi.fn().mockResolvedValue({ runbookMd: '# My Runbook\nStep 1: Deploy.' }),
}));

import OperateWorkspace from './OperateWorkspace';

afterEach(() => cleanup());

describe('OperateWorkspace runbook tab', () => {
  it('fetches and displays runbook markdown when runbook tab is selected', async () => {
    render(
      <OperateWorkspace
        taskId="task_123"
        slos={[{ metric: 'uptime', target: 99, unit: '%' }]}
        checklist={[]}
        playbooks={[]}
        runbookUrl="https://r2.example.com/runbook.md"
      />
    );

    // Click the Runbook tab
    const runbookTab = screen.getByRole('button', { name: /runbook/i });
    await userEvent.click(runbookTab);

    // Should show fetched markdown content
    await waitFor(() => {
      expect(screen.getByText(/My Runbook/i)).toBeInTheDocument();
    });

    // Should NOT show the static placeholder
    expect(screen.queryByText('Loading runbook...')).not.toBeInTheDocument();
  });

  it('shows empty state when no runbook url and no markdown', async () => {
    const { getRunbook } = await import('@/lib/api');
    vi.mocked(getRunbook).mockResolvedValueOnce({ runbookMd: null });

    render(
      <OperateWorkspace
        taskId="task_123"
        slos={[{ metric: 'uptime', target: 99, unit: '%' }]}
      />
    );

    const runbookTab = screen.getByRole('button', { name: /runbook/i });
    await userEvent.click(runbookTab);

    await waitFor(() => {
      expect(screen.getByText(/No runbook generated yet/i)).toBeInTheDocument();
    });
  });
});
