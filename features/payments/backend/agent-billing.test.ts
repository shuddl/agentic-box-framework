import { describe, it, expect } from 'vitest';
import { enableAgentBilling, getAgentSubscription } from './agent-billing';

const mockDb = {
  prepare: (_sql: string) => ({
    bind: (..._args: unknown[]) => ({
      first: async () => null,
      run: async () => undefined,
      all: async () => ({ results: [] }),
    }),
  }),
};

const mockStripe = {
  subscriptionItems: {
    create: async () => ({ id: 'si_test123' }),
    del: async () => ({}),
  },
};

describe('enableAgentBilling', () => {
  it('returns a new agent subscription row', async () => {
    // Mock db that returns a row after insert
    const dbWithReturn = {
      prepare: (sql: string) => ({
        bind: (..._args: unknown[]) => ({
          first: async () => {
            if (sql.startsWith('SELECT')) {
              return {
                id: 'asub_test',
                user_id: 'u1',
                task_id: 't1',
                job_id: 'j1',
                stripe_item_id: 'si_test123',
                plan_type: 'agent_standard',
                status: 'active',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              };
            }
            return null;
          },
          run: async () => undefined,
          all: async () => ({ results: [] }),
        }),
      }),
    };

    const result = await enableAgentBilling(
      dbWithReturn as any,
      mockStripe as any,
      { userId: 'u1', taskId: 't1', jobId: 'j1', planType: 'agent_standard', stripeSubscriptionId: 'sub_123' }
    );
    expect(result.job_id).toBe('j1');
    expect(result.plan_type).toBe('agent_standard');
  });
});

describe('getAgentSubscription', () => {
  it('returns null when no row exists', async () => {
    const result = await getAgentSubscription(mockDb as any, 'u1', 't1', 'j1');
    expect(result).toBeNull();
  });
});
