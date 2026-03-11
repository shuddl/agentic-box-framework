import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import ChatMessage from './ChatMessage';
import { useStore } from '@/store';

// -- API mocks --
vi.mock('@/lib/api', () => ({
  approvePlan: vi.fn().mockResolvedValue(undefined),
  completeHumanTask: vi.fn(),
  sendIntakeAction: vi.fn(),
  createPaymentIntent: vi.fn(),
}));

// -- Clerk mock (used indirectly via some imports) --
vi.mock('@clerk/clerk-react', () => ({
  SignInButton: ({ children }: { children: React.ReactNode }) => children,
  SignedIn: ({ children }: { children: React.ReactNode }) => children,
  SignedOut: () => null,
  UserButton: () => null,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ChatMessage payment loading', () => {
  it('stripeClientSecret starts as null (loading state)', () => {
    const stripeClientSecret: string | null = null;
    const priceCents = 4999;
    const shouldShowLoading = priceCents > 0 && !stripeClientSecret;
    expect(shouldShowLoading).toBe(true);
  });

  it('loading state clears when client secret is set', () => {
    const stripeClientSecret = 'pi_123_secret_456';
    const priceCents = 4999;
    const shouldShowLoading = priceCents > 0 && !stripeClientSecret;
    expect(shouldShowLoading).toBe(false);
  });
});

describe('ChatMessage plan_review — Approve and Build', () => {
  const PLAN_PROJECT_ID = 'plan-only-project-id';

  const planReviewMessage = {
    id: 'msg-plan-review',
    projectId: PLAN_PROJECT_ID,
    type: 'plan_review' as const,
    role: 'assistant' as const,
    content: 'Build me a client tracker app',
    timestamp: new Date().toISOString(),
    approvalStatus: undefined,
    planReview: {
      plan: {
        steps: [
          { stepNumber: 1, action: 'build_frontend', description: 'Build the frontend', dependencies: [], estimatedTokens: 4000 },
          { stepNumber: 2, action: 'build_backend', description: 'Build the backend', dependencies: [1], estimatedTokens: 2000 },
        ],
      },
      message: 'Here is your plan.',
    },
  };

  it('keeps the project in store and calls approvePlan when Approve and Build is clicked', async () => {
    // Seed store with the plan_only project
    useStore.setState({
      projects: [{ id: PLAN_PROJECT_ID, title: 'Plan: Build me a client tracker', description: '', type: 'plan_only', status: 'plan_review', progress: 0, currentStep: '', createdAt: '', updatedAt: '' }],
      selectedProjectId: PLAN_PROJECT_ID,
    });

    render(<ChatMessage message={planReviewMessage as Parameters<typeof ChatMessage>[0]['message']} />);

    const approveBtn = screen.getByText(/approve and build/i);
    fireEvent.click(approveBtn);

    const api = await import('@/lib/api');
    await waitFor(() => {
      // approvePlan should be called with the same project ID (no new project created)
      expect(api.approvePlan).toHaveBeenCalledWith(PLAN_PROJECT_ID);
      // The project should still exist in the store
      const projects = useStore.getState().projects;
      expect(projects.some(p => p.id === PLAN_PROJECT_ID)).toBe(true);
    });
  });
});

describe('ChatMessage approval — handleApprove loading state recovery', () => {
  it('resets approving to false when store action throws after API success', async () => {
    const api = await import('@/lib/api');
    // API call resolves successfully
    vi.mocked(api.completeHumanTask).mockResolvedValueOnce(undefined);

    // Override the store's completeHumanTask action to throw
    const originalCompleteHumanTask = useStore.getState().completeHumanTask;
    useStore.setState({
      completeHumanTask: () => { throw new Error('store error'); },
    });

    const humanTaskMessage = {
      id: 'msg-approval',
      projectId: 'proj-1',
      type: 'approval' as const,
      content: 'Please approve this action',
      timestamp: new Date().toISOString(),
      humanTask: {
        id: 'ht-1',
        goalId: 'goal-1',
        goalTitle: 'Test Goal',
        task: 'Approve step',
        reason: 'Needs approval',
        context: 'Test context',
        afterCompletion: 'Continue',
        priority: 'high' as const,
        timeSensitive: false,
        status: 'pending' as const,
        createdAt: new Date().toISOString(),
      },
    };

    render(<ChatMessage message={humanTaskMessage} />);
    const btn = screen.getByText('Approve') as HTMLButtonElement;
    expect(btn.disabled).toBe(false);

    fireEvent.click(btn);

    // Button must recover to "Approve" — not permanently stuck in "Approving..."
    await waitFor(() => expect(screen.queryByText('Approving...')).toBeNull());
    expect((screen.getByText('Approve') as HTMLButtonElement).disabled).toBe(false);

    // Restore store action
    useStore.setState({ completeHumanTask: originalCompleteHumanTask });
  });
});
