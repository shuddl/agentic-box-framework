import { describe, expect, test } from 'vitest';
import {
  createInitialStage2FlowState,
  mapConnectionToVisualState,
  mapErrorCodeToVisualState,
  mapModelToVisualState,
  mapPublishToVisualState,
  mapRenderToVisualState,
  updateStepState,
} from '@/features/stage2/state-machine';

describe('stage2 state machine', () => {
  test('initial state starts at connect step', () => {
    const state = createInitialStage2FlowState();
    expect(state.activeStep).toBe('connect_shopify');
    expect(state.steps.connect_shopify.state).toBe('empty');
  });

  test('connection/model/render/publish mappings preserve FE-BE parity', () => {
    expect(mapConnectionToVisualState('connected')).toBe('success');
    expect(mapConnectionToVisualState('connecting')).toBe('loading');
    expect(mapConnectionToVisualState('reconnect_required')).toBe('recoverable_error');
    expect(mapModelToVisualState('ready')).toBe('success');
    expect(mapModelToVisualState('loading')).toBe('loading');
    expect(mapRenderToVisualState('completed')).toBe('success');
    expect(mapRenderToVisualState('processing')).toBe('loading');
    expect(mapPublishToVisualState('published')).toBe('success');
    expect(mapPublishToVisualState('pushing')).toBe('loading');
  });

  test('blocking and recoverable errors are classified correctly', () => {
    expect(mapErrorCodeToVisualState('SHOPIFY_AUTH_REQUIRED')).toBe('blocking_error');
    expect(mapErrorCodeToVisualState('PLAN_LIMIT_REACHED')).toBe('blocking_error');
    expect(mapErrorCodeToVisualState('MODEL_MISSING')).toBe('recoverable_error');
  });

  test('step updates keep message and active step', () => {
    const initial = createInitialStage2FlowState();
    const next = updateStepState(initial, 'render_export', 'loading', 'Rendering image...');
    expect(next.activeStep).toBe('render_export');
    expect(next.steps.render_export.state).toBe('loading');
    expect(next.steps.render_export.message).toBe('Rendering image...');
  });
});
