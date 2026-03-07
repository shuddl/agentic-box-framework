'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  createPublishJob,
  createRenderJob,
  createStudioSession,
  getPublishJob,
  getRenderJob,
  getShopifyConnection,
  getStudioSessionModel,
  listShopifyProducts,
  saveStudioSessionConfig,
  startShopifyConnect,
  toStage2ErrorPayload,
  trackAnalytics,
} from '@/lib/api';
import type { RenderAsset, ShopifyProductSummary } from '@/lib/stage2-contracts';
import {
  createInitialStage2FlowState,
  mapConnectionToVisualState,
  mapErrorCodeToVisualState,
  mapModelToVisualState,
  mapPublishToVisualState,
  mapRenderToVisualState,
  updateStepState,
  type Stage2FlowState,
  type Stage2StepId,
  type Stage2VisualState,
} from '@/features/stage2/state-machine';

const STEP_ORDER: Stage2StepId[] = [
  'connect_shopify',
  'select_product',
  'load_model',
  'configure_scene',
  'render_export',
  'publish_shopify',
];

export function StudioWorkflow() {
  const [flow, setFlow] = useState<Stage2FlowState>(() => createInitialStage2FlowState());
  const [statusMessage, setStatusMessage] = useState('Stage 2 workflow ready.');
  const [connected, setConnected] = useState(false);
  const [products, setProducts] = useState<ShopifyProductSummary[]>([]);
  const [query, setQuery] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [renderId, setRenderId] = useState('');
  const [publishJobId, setPublishJobId] = useState('');
  const [renderAssets, setRenderAssets] = useState<RenderAsset[]>([]);
  const [publishGuidance, setPublishGuidance] = useState('');
  const [publishRetryPending, setPublishRetryPending] = useState(false);
  const [configColor, setConfigColor] = useState('#9aa3af');
  const [configBackground, setConfigBackground] = useState('studio');

  useEffect(() => {
    const run = async () => {
      setStep('connect_shopify', 'loading', 'Checking Shopify connection...');
      try {
        const connection = await getShopifyConnection();
        const visual = mapConnectionToVisualState(connection.status);
        setConnected(connection.status === 'connected');
        setStep(
          'connect_shopify',
          visual,
          connection.status === 'connected'
            ? `Connected to ${connection.shopDomain || 'Shopify'}`
            : 'Connect Shopify to continue.'
        );
      } catch (error) {
        const parsed = toStage2ErrorPayload(error);
        const visual = mapErrorCodeToVisualState(parsed?.code);
        setStep('connect_shopify', visual, parsed ? `${parsed.code}: ${parsed.error}` : 'Unexpected error');
      }
    };
    void run();
  }, []);

  async function handleConnect() {
    setStep('connect_shopify', 'loading', 'Starting Shopify OAuth...');
    try {
      const response = await startShopifyConnect('demo-store.myshopify.com');
      // OAuth callback wiring is not complete yet in Sprint 1. Marking local connected state
      // keeps the MVP flow testable while backend contracts are hardened.
      setConnected(true);
      setStep('connect_shopify', 'success', `Connection initiated (${response.state.slice(0, 8)}...).`);
      setStatusMessage('Shopify connection step completed.');
      await trackAnalytics([{ name: 'shopify_connect_started', properties: { state: response.state } }]).catch(() => {});
      await trackAnalytics([{ name: 'shopify_connect_succeeded' }]).catch(() => {});
    } catch (error) {
      applyError('connect_shopify', error);
      await trackAnalytics([{ name: 'error_shopify_connect' }]).catch(() => {});
    }
  }

  async function handleLoadProducts() {
    setStep('select_product', 'loading', 'Loading Shopify catalog...');
    try {
      const response = await listShopifyProducts({ query: query || undefined, limit: 20 });
      setProducts(response.items);
      const nextState: Stage2VisualState = response.items.length > 0 ? 'success' : 'empty';
      setStep('select_product', nextState, response.items.length > 0 ? 'Choose a product to continue.' : 'No products found.');
    } catch (error) {
      applyError('select_product', error);
    }
  }

  async function handleSelectProduct(productId: string) {
    setSelectedProductId(productId);
    setStep('select_product', 'success', 'Product selected.');
    await trackAnalytics([{ name: 'product_selected', properties: { productId } }]).catch(() => {});

    setStep('load_model', 'loading', 'Creating studio session and loading model...');
    try {
      const session = await createStudioSession({ productId });
      setSessionId(session.sessionId);
      const model = await getStudioSessionModel(session.sessionId);
      const visual = mapModelToVisualState(model.modelStatus);
      setStep('load_model', visual, model.modelStatus === 'ready' ? 'Model loaded and ready.' : 'Model not available.');
      if (model.modelStatus === 'ready') {
        await trackAnalytics([{ name: 'model_load_succeeded', properties: { productId } }]).catch(() => {});
      }
    } catch (error) {
      applyError('load_model', error);
      await trackAnalytics([{ name: 'error_model_load', properties: { productId } }]).catch(() => {});
    }
  }

  async function handleSaveConfig() {
    if (!sessionId) {
      setStep('configure_scene', 'blocking_error', 'Load a model before configuring scene settings.');
      return;
    }
    setStep('configure_scene', 'loading', 'Saving scene configuration...');
    try {
      await saveStudioSessionConfig(sessionId, {
        config: {
          color: configColor,
          background: configBackground,
        },
      });
      setStep('configure_scene', 'success', 'Configuration saved.');
    } catch (error) {
      applyError('configure_scene', error);
    }
  }

  async function handleRender() {
    if (!sessionId) {
      setStep('render_export', 'blocking_error', 'Create a studio session before rendering.');
      return;
    }
    setStep('render_export', 'loading', 'Rendering product images...');
    try {
      const created = await createRenderJob(
        { sessionId, preset: 'hero', width: 1400, height: 1400 },
        { idempotencyKey: `render-${sessionId}` }
      );
      setRenderId(created.renderId);
      await trackAnalytics([{ name: 'render_started', properties: { renderId: created.renderId } }]).catch(() => {});
      const render = await getRenderJob(created.renderId);
      setRenderAssets(render.assets);
      setStep('render_export', mapRenderToVisualState(render.status), `Render status: ${render.status}`);
      if (render.status === 'completed') {
        await trackAnalytics([{ name: 'render_completed', properties: { renderId: created.renderId } }]).catch(() => {});
      }
    } catch (error) {
      applyError('render_export', error);
      await trackAnalytics([{ name: 'error_render', properties: { sessionId } }]).catch(() => {});
    }
  }

  async function handlePublish() {
    if (!selectedProductId || !renderId) {
      setStep('publish_shopify', 'blocking_error', 'Select a product and complete render before publishing.');
      return;
    }
    setStep('publish_shopify', 'loading', 'Publishing to Shopify...');
    try {
      await trackAnalytics([{ name: 'publish_started', properties: { productId: selectedProductId, renderId } }]).catch(() => {});
      const created = await createPublishJob(
        { productId: selectedProductId, renderId },
        { idempotencyKey: `publish-${selectedProductId}-${renderId}` }
      );
      setPublishJobId(created.publishJobId);
      setPublishRetryPending(false);
      setPublishGuidance('');
      setStep('publish_shopify', mapPublishToVisualState(created.status), `Publish status: ${created.status}`);

      let finalStatus = created.status;
      for (let i = 0; i < 4; i += 1) {
        if (finalStatus === 'published' || finalStatus === 'failed') break;
        await sleep(250);
        const publish = await getPublishJob(created.publishJobId);
        finalStatus = publish.status;
        setStep('publish_shopify', mapPublishToVisualState(publish.status), `Publish status: ${publish.status}`);
      }

      if (finalStatus === 'published') {
        await trackAnalytics([{ name: 'publish_succeeded', properties: { publishJobId: created.publishJobId } }]).catch(() => {});
      } else {
        setStep('publish_shopify', 'recoverable_error', 'Publish is still processing. Retry to continue.');
        setPublishRetryPending(true);
      }
    } catch (error) {
      applyError('publish_shopify', error);
      await trackAnalytics([{ name: 'error_publish', properties: { renderId, selectedProductId } }]).catch(() => {});
    }
  }

  function applyError(stepId: Stage2StepId, error: unknown) {
    const parsed = toStage2ErrorPayload(error);
    const visual = mapErrorCodeToVisualState(parsed?.code);
    setStep(stepId, visual, parsed ? `${parsed.code}: ${parsed.error}` : 'Unexpected error');
    if (stepId === 'publish_shopify') {
      setPublishGuidance(resolvePublishGuidance(parsed?.code));
      setPublishRetryPending(visual === 'recoverable_error');
    }
  }

  function setStep(stepId: Stage2StepId, state: Stage2VisualState, message?: string) {
    setFlow((current) => updateStepState(current, stepId, state, message));
    if (message) setStatusMessage(message);
  }

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === selectedProductId) || null,
    [products, selectedProductId]
  );

  return (
    <section className="panel p-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] mb-3">
      <div className="flex flex-col gap-1 mb-2">
        <p className="mono-face text-[10px] uppercase tracking-[0.1em] text-[var(--muted-foreground)]">Stage 2 MVP Studio</p>
        <h2 className="display-face text-xl">Shopify to 3D to Render to Publish</h2>
        <p className="text-xs text-[var(--foreground-soft)]">Contract-first workflow using typed Stage 2 APIs.</p>
        <p aria-live="polite" className="text-[11px] text-[var(--muted-foreground)]">
          {statusMessage}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-3">
        <div className="space-y-1.5">
          {STEP_ORDER.map((stepId, index) => {
            const step = flow.steps[stepId];
            return (
              <div key={stepId} className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] px-2 py-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] text-[var(--foreground-soft)]">
                    {index + 1}. {step.label}
                  </span>
                  <span className={`mono-face text-[9px] uppercase ${tone(step.state)}`}>{step.state.replace('_', ' ')}</span>
                </div>
                {step.message ? <p className="text-[10px] text-[var(--muted-foreground)] mt-1">{step.message}</p> : null}
              </div>
            );
          })}
        </div>

        <div className="space-y-3">
          <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-2">
            <div className="flex items-center gap-2">
              <button onClick={handleConnect} className="text-[10px] px-2 py-1 rounded border border-[var(--border)]">
                Connect Shopify
              </button>
              <span className="text-[10px] text-[var(--foreground-soft)]">{connected ? 'Connected (staging)' : 'Not connected'}</span>
            </div>
          </div>

          <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-2">
            <div className="flex items-center gap-2 mb-2">
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search products..."
                className="flex-1 rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[10px]"
              />
              <button onClick={handleLoadProducts} className="text-[10px] px-2 py-1 rounded border border-[var(--border)]">
                Load Products
              </button>
            </div>
            <div className="max-h-[120px] overflow-y-auto space-y-1">
              {products.map((product) => (
                <button
                  key={product.id}
                  onClick={() => void handleSelectProduct(product.id)}
                  className={`w-full text-left rounded border px-2 py-1 text-[10px] ${
                    selectedProductId === product.id ? 'border-[var(--accent)]' : 'border-[var(--border)]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span>{product.title}</span>
                    <span className="mono-face text-[9px] text-[var(--muted-foreground)]">
                      {product.hasModel ? '3D ready' : 'No model'}
                    </span>
                  </div>
                </button>
              ))}
              {products.length === 0 ? <p className="text-[10px] text-[var(--muted-foreground)]">No products loaded.</p> : null}
            </div>
          </div>

          <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-2">
            <p className="text-[10px] text-[var(--foreground-soft)] mb-1">Scene configuration</p>
            <div className="flex items-center gap-2 mb-2">
              <label className="text-[10px] text-[var(--muted-foreground)]" htmlFor="stage2-color">
                Color
              </label>
              <input
                id="stage2-color"
                type="color"
                value={configColor}
                onChange={(event) => setConfigColor(event.target.value)}
                className="h-6 w-8 rounded border border-[var(--border)] bg-transparent"
              />
              <label className="text-[10px] text-[var(--muted-foreground)]" htmlFor="stage2-bg">
                Background
              </label>
              <select
                id="stage2-bg"
                value={configBackground}
                onChange={(event) => setConfigBackground(event.target.value)}
                className="rounded border border-[var(--border)] bg-[var(--surface)] px-1 py-1 text-[10px]"
              >
                <option value="studio">studio</option>
                <option value="outdoor">outdoor</option>
                <option value="dramatic">dramatic</option>
              </select>
              <button onClick={handleSaveConfig} className="text-[10px] px-2 py-1 rounded border border-[var(--border)]">
                Save
              </button>
            </div>
          </div>

          <div className="rounded-md border border-[var(--border)] bg-[var(--background-alt)] p-2">
            <div className="flex items-center gap-2">
              <button onClick={handleRender} className="text-[10px] px-2 py-1 rounded border border-[var(--border)]">
                Render
              </button>
              <button onClick={handlePublish} className="text-[10px] px-2 py-1 rounded border border-[var(--border)]">
                Publish
              </button>
              {publishRetryPending ? (
                <button
                  onClick={() => {
                    void trackAnalytics([{ name: 'retry_clicked', properties: { stage: 'publish_shopify', publishJobId } }]).catch(() => {});
                    void handlePublish();
                  }}
                  className="text-[10px] px-2 py-1 rounded border border-[var(--warning)]"
                >
                  Retry Publish
                </button>
              ) : null}
              <span className="text-[10px] text-[var(--muted-foreground)]">
                {selectedProduct ? `Selected: ${selectedProduct.title}` : 'Pick a product'}
              </span>
            </div>
            {renderAssets.length > 0 ? (
              <div className="mt-2 space-y-1">
                {renderAssets.map((asset) => (
                  <a
                    key={asset.assetId}
                    href={asset.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block text-[10px] rounded border border-[var(--border)] px-2 py-1 hover:border-[var(--accent)]"
                  >
                    {asset.assetId} · {asset.format} · {asset.width}x{asset.height}
                  </a>
                ))}
              </div>
            ) : null}
            {renderId ? <p className="text-[10px] text-[var(--muted-foreground)] mt-1">Render: {renderId}</p> : null}
            {publishJobId ? <p className="text-[10px] text-[var(--muted-foreground)]">Publish job: {publishJobId}</p> : null}
            {publishGuidance ? <p className="text-[10px] text-[var(--warning)] mt-1">{publishGuidance}</p> : null}
          </div>
        </div>
      </div>
    </section>
  );
}

function tone(state: Stage2VisualState): string {
  if (state === 'success') return 'text-[var(--ok)]';
  if (state === 'loading') return 'text-[var(--accent)]';
  if (state === 'recoverable_error' || state === 'blocking_error') return 'text-[var(--warning)]';
  return 'text-[var(--muted-foreground)]';
}

function resolvePublishGuidance(code?: string): string {
  if (code === 'SHOPIFY_THROTTLED') return 'Shopify is rate-limiting requests. Retry in a few seconds.';
  if (code === 'SHOPIFY_SCOPE_MISSING') return 'Reconnect Shopify with product media write scopes.';
  if (code === 'SHOPIFY_AUTH_REQUIRED') return 'Reconnect Shopify to refresh authentication.';
  if (code === 'PLAN_LIMIT_REACHED') return 'Your plan limit was reached. Upgrade to continue publishing.';
  return 'Publish failed. Retry or reconnect Shopify if the issue continues.';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
