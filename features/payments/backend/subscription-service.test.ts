import { describe, it, expect } from 'vitest';
import { requirePlan } from './subscription-service';

describe('requirePlan', () => {
  it('allows Pro user to use Pro-gated feature', () => {
    expect(() => requirePlan('pro', { plan: 'pro', status: 'active' })).not.toThrow();
  });
  it('allows Team user to use Pro-gated feature', () => {
    expect(() => requirePlan('pro', { plan: 'team', status: 'active' })).not.toThrow();
  });
  it('throws for Free user on Pro-gated feature', () => {
    expect(() => requirePlan('pro', { plan: 'free', status: 'active' }))
      .toThrow('PRO_REQUIRED');
  });
  it('throws for past_due user', () => {
    expect(() => requirePlan('pro', { plan: 'pro', status: 'past_due' }))
      .toThrow('SUBSCRIPTION_PAST_DUE');
  });
});
