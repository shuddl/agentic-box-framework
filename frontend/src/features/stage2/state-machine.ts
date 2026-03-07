import type { ConnectionStatus, ModelStatus, PublishStatus, RenderStatus, Stage2ErrorCode } from '@/lib/stage2-contracts';

export type Stage2StepId =
  | 'connect_shopify'
  | 'select_product'
  | 'load_model'
  | 'configure_scene'
  | 'render_export'
  | 'publish_shopify';

export type Stage2VisualState = 'empty' | 'loading' | 'success' | 'recoverable_error' | 'blocking_error';

export interface Stage2StepState {
  id: Stage2StepId;
  label: string;
  state: Stage2VisualState;
  message?: string;
}

export interface Stage2FlowState {
  activeStep: Stage2StepId;
  steps: Record<Stage2StepId, Stage2StepState>;
}

const STEP_LABELS: Record<Stage2StepId, string> = {
  connect_shopify: 'Connect Shopify',
  select_product: 'Select Product',
  load_model: 'Load Model',
  configure_scene: 'Configure Scene',
  render_export: 'Render and Export',
  publish_shopify: 'Publish to Shopify',
};

export function createInitialStage2FlowState(): Stage2FlowState {
  return {
    activeStep: 'connect_shopify',
    steps: {
      connect_shopify: createStep('connect_shopify'),
      select_product: createStep('select_product'),
      load_model: createStep('load_model'),
      configure_scene: createStep('configure_scene'),
      render_export: createStep('render_export'),
      publish_shopify: createStep('publish_shopify'),
    },
  };
}

export function updateStepState(
  current: Stage2FlowState,
  stepId: Stage2StepId,
  state: Stage2VisualState,
  message?: string
): Stage2FlowState {
  return {
    ...current,
    activeStep: stepId,
    steps: {
      ...current.steps,
      [stepId]: {
        ...current.steps[stepId],
        state,
        message,
      },
    },
  };
}

export function mapConnectionToVisualState(status: ConnectionStatus): Stage2VisualState {
  if (status === 'connected') return 'success';
  if (status === 'connecting') return 'loading';
  if (status === 'reconnect_required') return 'recoverable_error';
  return 'empty';
}

export function mapModelToVisualState(status: ModelStatus): Stage2VisualState {
  if (status === 'ready') return 'success';
  if (status === 'loading') return 'loading';
  if (status === 'failed') return 'recoverable_error';
  return 'empty';
}

export function mapRenderToVisualState(status: RenderStatus): Stage2VisualState {
  if (status === 'completed') return 'success';
  if (status === 'queued' || status === 'processing') return 'loading';
  if (status === 'failed') return 'recoverable_error';
  return 'empty';
}

export function mapPublishToVisualState(status: PublishStatus): Stage2VisualState {
  if (status === 'published') return 'success';
  if (status === 'queued' || status === 'pushing') return 'loading';
  if (status === 'failed') return 'recoverable_error';
  return 'empty';
}

export function mapErrorCodeToVisualState(code: Stage2ErrorCode | undefined): Stage2VisualState {
  if (!code) return 'recoverable_error';
  if (code === 'SHOPIFY_AUTH_REQUIRED' || code === 'SHOPIFY_SCOPE_MISSING' || code === 'PLAN_LIMIT_REACHED') {
    return 'blocking_error';
  }
  return 'recoverable_error';
}

function createStep(stepId: Stage2StepId): Stage2StepState {
  return {
    id: stepId,
    label: STEP_LABELS[stepId],
    state: 'empty',
  };
}
