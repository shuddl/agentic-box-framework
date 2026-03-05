import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';

vi.mock('@/lib/api', () => ({
  getTaskAnalytics: vi.fn().mockResolvedValue(null),
}));

vi.mock('@features/growth/frontend/api', () => ({
  listExperiments: vi.fn().mockResolvedValue([
    {
      id: 'exp_1',
      task_id: 'task_abc',
      experiment_index: 0,
      title: 'A/B test CTA button',
      hypothesis: 'Changing the CTA will increase clicks',
      metric: 'click_rate',
      target_value: '5%',
      baseline_value: '2%',
      impact: 8,
      confidence: 7,
      ease: 9,
      ice_score: 8,
      status: 'run_this_week',
      ad_kit_json: null,
      created_at: '2026-03-05T00:00:00Z',
    },
  ]),
  GrowthApiError: class GrowthApiError extends Error { status = 404; },
}));

import GrowthWorkspace from './GrowthWorkspace';

afterEach(() => cleanup());

describe('GrowthWorkspace experiment persistence', () => {
  it('fetches experiments from backend on mount when none passed as props', async () => {
    render(<GrowthWorkspace taskId="task_abc" />);

    await waitFor(() => {
      expect(screen.getByText('A/B test CTA button')).toBeInTheDocument();
    });
  });

  it('prefers prop experiments over fetched ones', async () => {
    render(
      <GrowthWorkspace
        taskId="task_abc"
        experiments={[{
          title: 'Prop experiment',
          hypothesis: 'from props',
          primaryMetric: 'conversions',
          targetValue: '10%',
          baselineValue: '5%',
          impact: 5, confidence: 5, ease: 5, iceScore: 5,
          status: 'backlog',
        }]}
      />
    );

    // Prop experiment should show
    await waitFor(() => {
      expect(screen.getByText('Prop experiment')).toBeInTheDocument();
    });

    // Fetched experiment should NOT show (props take priority)
    expect(screen.queryByText('A/B test CTA button')).not.toBeInTheDocument();
  });
});
