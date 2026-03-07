import type { AppEnv } from '../env';
import {
  STAGE2_ROUTE_MAP,
  type CreatePublishRequest,
  type CreatePublishResponse,
  type CreateRenderRequest,
  type CreateRenderResponse,
  type CreateStudioSessionRequest,
  type CreateStudioSessionResponse,
  type PublishResponse,
  type RenderAsset,
  type RenderAssetDownloadResponse,
  type RenderResponse,
  type SaveStudioConfigRequest,
  type SaveStudioConfigResponse,
  type ShopifyConnectStartResponse,
  type ShopifyConnectionResponse,
  type ShopifyProductsResponse,
  type ShopifyProductSummary,
  type Stage2ErrorCode,
  type Stage2ErrorPayload,
  type StudioSessionModelResponse,
} from './contracts';

interface Stage2RequestContext {
  userId: string;
}

interface ShopifyConnectionRow {
  user_id: string;
  status: string;
  shop_domain: string | null;
  scopes_json: string | null;
  updated_at: string;
}

interface StudioSessionRow {
  id: string;
  user_id: string;
  product_id: string;
  variant_id: string | null;
  status: string;
  model_status: string;
  config_json: string;
  config_version: number;
  created_at: string;
  updated_at: string;
}

interface RenderJobRow {
  id: string;
  user_id: string;
  session_id: string;
  status: string;
  progress: number;
  assets_json: string;
  error_code: string | null;
  idempotency_key: string | null;
}

interface PublishJobRow {
  id: string;
  user_id: string;
  product_id: string;
  render_id: string;
  status: string;
  shopify_media_id: string | null;
  error_code: string | null;
  idempotency_key: string | null;
}

const PRODUCT_FIXTURES: ShopifyProductSummary[] = [
  {
    id: 'gid://shopify/Product/1001',
    title: 'Astra Performance Hoodie',
    handle: 'astra-performance-hoodie',
    hasModel: true,
    variants: [
      { id: 'gid://shopify/ProductVariant/10011', title: 'Black / M', sku: 'AST-HOODIE-BLK-M' },
      { id: 'gid://shopify/ProductVariant/10012', title: 'Black / L', sku: 'AST-HOODIE-BLK-L' },
    ],
  },
  {
    id: 'gid://shopify/Product/1002',
    title: 'Helix Running Shoe',
    handle: 'helix-running-shoe',
    hasModel: true,
    variants: [
      { id: 'gid://shopify/ProductVariant/10021', title: 'White / 9', sku: 'HELIX-SHOE-WHT-9' },
      { id: 'gid://shopify/ProductVariant/10022', title: 'White / 10', sku: 'HELIX-SHOE-WHT-10' },
    ],
  },
  {
    id: 'gid://shopify/Product/1003',
    title: 'Northlight Everyday Tote',
    handle: 'northlight-everyday-tote',
    hasModel: false,
    variants: [{ id: 'gid://shopify/ProductVariant/10031', title: 'Sand', sku: 'NORTH-TOTE-SAND' }],
  },
];

export async function handleStage2Route(
  request: Request,
  env: AppEnv,
  requestContext: Stage2RequestContext
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

  if (path === STAGE2_ROUTE_MAP.shopifyConnection && method === 'GET') {
    return handleGetShopifyConnection(env, requestContext.userId);
  }
  if (path === STAGE2_ROUTE_MAP.shopifyConnectStart && method === 'POST') {
    return handleStartShopifyConnect(request, env, requestContext.userId);
  }
  if (path === STAGE2_ROUTE_MAP.shopifyProducts && method === 'GET') {
    return handleListShopifyProducts(url);
  }

  const productMatch = path.match(/^\/api\/shopify\/products\/([^/]+)$/);
  if (productMatch && method === 'GET') {
    return handleGetShopifyProduct(decodeURIComponent(productMatch[1]));
  }

  if (path === STAGE2_ROUTE_MAP.studioSessions && method === 'POST') {
    return handleCreateStudioSession(request, env, requestContext.userId);
  }

  const sessionModelMatch = path.match(/^\/api\/studio\/sessions\/([^/]+)\/model$/);
  if (sessionModelMatch && method === 'GET') {
    return handleGetStudioSessionModel(env, requestContext.userId, decodeURIComponent(sessionModelMatch[1]));
  }

  const sessionConfigMatch = path.match(/^\/api\/studio\/sessions\/([^/]+)\/config$/);
  if (sessionConfigMatch && method === 'PATCH') {
    return handleSaveStudioConfig(request, env, requestContext.userId, decodeURIComponent(sessionConfigMatch[1]));
  }

  if (path === STAGE2_ROUTE_MAP.renders && method === 'POST') {
    return handleCreateRender(request, env, requestContext.userId);
  }

  const renderAssetDownloadMatch = path.match(/^\/api\/renders\/([^/]+)\/assets\/([^/]+)\/download$/);
  if (renderAssetDownloadMatch && method === 'GET') {
    return handleGetRenderAssetDownload(
      env,
      requestContext.userId,
      decodeURIComponent(renderAssetDownloadMatch[1]),
      decodeURIComponent(renderAssetDownloadMatch[2])
    );
  }

  const renderMatch = path.match(/^\/api\/renders\/([^/]+)$/);
  if (renderMatch && method === 'GET') {
    return handleGetRender(env, requestContext.userId, decodeURIComponent(renderMatch[1]));
  }

  if (path === STAGE2_ROUTE_MAP.publishShopify && method === 'POST') {
    return handleCreatePublish(request, env, requestContext.userId);
  }

  const publishMatch = path.match(/^\/api\/publish\/([^/]+)$/);
  if (publishMatch && method === 'GET') {
    return handleGetPublish(env, requestContext.userId, decodeURIComponent(publishMatch[1]));
  }

  return null;
}

async function handleGetShopifyConnection(env: AppEnv, userId: string): Promise<Response> {
  const row = await env.DB.prepare(
    'SELECT user_id, status, shop_domain, scopes_json, updated_at FROM stage2_shopify_connections WHERE user_id = ?'
  )
    .bind(userId)
    .first<ShopifyConnectionRow>();

  if (!row) {
    const payload: ShopifyConnectionResponse = { status: 'disconnected', scopes: [] };
    return json(payload);
  }

  const payload: ShopifyConnectionResponse = {
    status: toConnectionStatus(row.status),
    shopDomain: row.shop_domain || undefined,
    scopes: parseJsonArray(row.scopes_json),
    updatedAt: row.updated_at,
  };
  return json(payload);
}

async function handleStartShopifyConnect(request: Request, env: AppEnv, userId: string): Promise<Response> {
  const body = await readJsonBody<{ shopDomain?: string }>(request);
  const now = new Date().toISOString();
  const state = `st2_${crypto.randomUUID().slice(0, 16)}`;
  const shopDomain = (body.shopDomain || '').trim().toLowerCase();
  const redirectUrl = `https://shopify.com/oauth/authorize?state=${state}`;
  const scopes = ['read_products', 'write_products'];

  await env.DB.prepare(
    `INSERT INTO stage2_shopify_connections (user_id, status, shop_domain, scopes_json, updated_at)
     VALUES (?, 'connecting', ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       status = excluded.status,
       shop_domain = excluded.shop_domain,
       scopes_json = excluded.scopes_json,
       updated_at = excluded.updated_at`
  )
    .bind(userId, shopDomain || null, JSON.stringify(scopes), now)
    .run();

  const payload: ShopifyConnectStartResponse = {
    status: 'connecting',
    redirectUrl,
    state,
  };
  return json(payload, 201);
}

function handleListShopifyProducts(url: URL): Response {
  const query = (url.searchParams.get('query') || '').trim().toLowerCase();
  const cursor = Number.parseInt(url.searchParams.get('cursor') || '0', 10);
  const limit = Math.min(Math.max(Number.parseInt(url.searchParams.get('limit') || '20', 10) || 20, 1), 50);
  const start = Number.isFinite(cursor) && cursor > 0 ? cursor : 0;

  const filtered = query
    ? PRODUCT_FIXTURES.filter(
        (item) => item.title.toLowerCase().includes(query) || item.handle.toLowerCase().includes(query)
      )
    : PRODUCT_FIXTURES;

  const items = filtered.slice(start, start + limit);
  const nextCursor = start + limit < filtered.length ? String(start + limit) : null;
  const payload: ShopifyProductsResponse = { items, nextCursor };
  return json(payload);
}

function handleGetShopifyProduct(productId: string): Response {
  const product = PRODUCT_FIXTURES.find((item) => item.id === productId);
  if (!product) {
    return error('PRODUCT_NOT_FOUND', 'Shopify product not found', 404);
  }
  return json(product);
}

async function handleCreateStudioSession(request: Request, env: AppEnv, userId: string): Promise<Response> {
  const body = await readJsonBody<CreateStudioSessionRequest>(request);
  const productId = (body.productId || '').trim();
  const variantId = (body.variantId || '').trim();

  if (!productId) return error('INVALID_REQUEST', 'productId is required', 400);
  const product = PRODUCT_FIXTURES.find((item) => item.id === productId);
  if (!product) return error('PRODUCT_NOT_FOUND', 'Shopify product not found', 404);

  const sessionId = `sess_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const modelStatus = product.hasModel ? 'ready' : 'not_found';

  await env.DB.prepare(
    `INSERT INTO stage2_studio_sessions
      (id, user_id, product_id, variant_id, status, model_status, config_json, config_version, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'ready', ?, '{}', 1, ?, ?)`
  )
    .bind(sessionId, userId, productId, variantId || null, modelStatus, now, now)
    .run();

  const payload: CreateStudioSessionResponse = { sessionId, status: 'ready', modelStatus };
  return json(payload, 201);
}

async function handleGetStudioSessionModel(env: AppEnv, userId: string, sessionId: string): Promise<Response> {
  const session = await env.DB.prepare(
    'SELECT id, user_id, product_id, variant_id, status, model_status, config_json, config_version, created_at, updated_at FROM stage2_studio_sessions WHERE id = ? AND user_id = ?'
  )
    .bind(sessionId, userId)
    .first<StudioSessionRow>();
  if (!session) return error('SESSION_NOT_FOUND', 'Studio session not found', 404);

  if (session.model_status !== 'ready') {
    const missingPayload: StudioSessionModelResponse = {
      sessionId,
      modelStatus: 'not_found',
      errorCode: 'MODEL_MISSING',
    };
    return json(missingPayload);
  }

  const modelPayload: StudioSessionModelResponse = {
    sessionId,
    modelStatus: 'ready',
    assetUrl: `https://assets.agentbox.dev/models/${encodeURIComponent(session.product_id)}.glb`,
    format: 'glb',
  };
  return json(modelPayload);
}

async function handleSaveStudioConfig(
  request: Request,
  env: AppEnv,
  userId: string,
  sessionId: string
): Promise<Response> {
  const body = await readJsonBody<SaveStudioConfigRequest>(request);
  const config = body.config || {};

  const existing = await env.DB.prepare(
    'SELECT id, user_id, product_id, variant_id, status, model_status, config_json, config_version, created_at, updated_at FROM stage2_studio_sessions WHERE id = ? AND user_id = ?'
  )
    .bind(sessionId, userId)
    .first<StudioSessionRow>();
  if (!existing) return error('SESSION_NOT_FOUND', 'Studio session not found', 404);

  const nextVersion = Math.max(1, Number(existing.config_version || 0) + 1);
  const savedAt = new Date().toISOString();
  await env.DB.prepare('UPDATE stage2_studio_sessions SET config_json = ?, config_version = ?, updated_at = ? WHERE id = ?')
    .bind(JSON.stringify(config), nextVersion, savedAt, sessionId)
    .run();

  const payload: SaveStudioConfigResponse = { savedAt, configVersion: nextVersion };
  return json(payload);
}

async function handleCreateRender(request: Request, env: AppEnv, userId: string): Promise<Response> {
  const body = await readJsonBody<CreateRenderRequest>(request);
  const sessionId = (body.sessionId || '').trim();
  if (!sessionId) return error('INVALID_REQUEST', 'sessionId is required', 400);

  const idempotencyKey = request.headers.get('Idempotency-Key')?.trim() || null;
  if (idempotencyKey) {
    const existing = await env.DB.prepare(
      'SELECT id, user_id, session_id, status, progress, assets_json, error_code, idempotency_key FROM stage2_render_jobs WHERE user_id = ? AND idempotency_key = ?'
    )
      .bind(userId, idempotencyKey)
      .first<RenderJobRow>();
    if (existing) {
      await logStage2Metric(env, userId, 'stage2.render.idempotent_hit', 1, {
        renderId: existing.id,
        status: existing.status,
      });
      const payload: CreateRenderResponse = { renderId: existing.id, status: toRenderStatus(existing.status) };
      return json(payload);
    }
  }

  const session = await env.DB.prepare(
    'SELECT id, user_id, product_id, variant_id, status, model_status, config_json, config_version, created_at, updated_at FROM stage2_studio_sessions WHERE id = ? AND user_id = ?'
  )
    .bind(sessionId, userId)
    .first<StudioSessionRow>();
  if (!session) return error('SESSION_NOT_FOUND', 'Studio session not found', 404);

  const renderId = `rnd_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  let status: RenderResponse['status'] = 'completed';
  let progress = 100;
  let errorCode: Stage2ErrorCode | undefined;
  let assets: RenderAsset[] = [];

  if (session.model_status !== 'ready') {
    status = 'failed';
    progress = 0;
    errorCode = 'MODEL_MISSING';
  } else {
    const width = clampDimension(body.width, 1400);
    const height = clampDimension(body.height, 1400);
    const preset = body.preset || 'hero';
    assets = [
      {
        assetId: 'asset_main',
        format: 'png',
        width,
        height,
        downloadUrl: `/api/renders/${encodeURIComponent(renderId)}/assets/asset_main/download?preset=${preset}`,
      },
    ];
  }

  await env.DB.prepare(
    `INSERT INTO stage2_render_jobs
      (id, user_id, session_id, status, progress, assets_json, error_code, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      renderId,
      userId,
      sessionId,
      status,
      progress,
      JSON.stringify(assets),
      errorCode || null,
      idempotencyKey,
      now,
      now
    )
    .run();

  await logStage2Metric(env, userId, 'stage2.render.created', 1, {
    renderId,
    sessionId,
    status,
    idempotencyKey: idempotencyKey || undefined,
  });
  if (status === 'completed') {
    await logStage2Metric(env, userId, 'stage2.render.completed', 1, {
      renderId,
      sessionId,
      assetCount: assets.length,
    });
  }

  const payload: CreateRenderResponse = { renderId, status };
  return json(payload, 201);
}

async function handleGetRender(env: AppEnv, userId: string, renderId: string): Promise<Response> {
  const row = await env.DB.prepare(
    'SELECT id, user_id, session_id, status, progress, assets_json, error_code, idempotency_key FROM stage2_render_jobs WHERE id = ? AND user_id = ?'
  )
    .bind(renderId, userId)
    .first<RenderJobRow>();
  if (!row) return error('RENDER_NOT_FOUND', 'Render job not found', 404);

  const payload: RenderResponse = {
    renderId: row.id,
    status: toRenderStatus(row.status),
    progress: Number(row.progress || 0),
    assets: parseJsonArray<RenderAsset>(row.assets_json),
    errorCode: toOptionalStage2ErrorCode(row.error_code),
  };
  return json(payload);
}

async function handleGetRenderAssetDownload(
  env: AppEnv,
  userId: string,
  renderId: string,
  assetId: string
): Promise<Response> {
  const row = await env.DB.prepare(
    'SELECT id, user_id, session_id, status, progress, assets_json, error_code, idempotency_key FROM stage2_render_jobs WHERE id = ? AND user_id = ?'
  )
    .bind(renderId, userId)
    .first<RenderJobRow>();
  if (!row) return error('RENDER_NOT_FOUND', 'Render job not found', 404);

  const assets = parseJsonArray<RenderAsset>(row.assets_json);
  const asset = assets.find((candidate) => candidate.assetId === assetId);
  if (!asset) return error('INVALID_REQUEST', 'Render asset not found', 404);

  const payload: RenderAssetDownloadResponse = {
    renderId,
    assetId,
    downloadUrl: `https://assets.agentbox.dev/renders/${encodeURIComponent(renderId)}/${encodeURIComponent(assetId)}.${asset.format}`,
  };
  return json(payload);
}

async function handleCreatePublish(request: Request, env: AppEnv, userId: string): Promise<Response> {
  const body = await readJsonBody<CreatePublishRequest>(request);
  const productId = (body.productId || '').trim();
  const renderId = (body.renderId || '').trim();
  if (!productId || !renderId) {
    return error('INVALID_REQUEST', 'productId and renderId are required', 400);
  }
  const idempotencyKey = request.headers.get('Idempotency-Key')?.trim() || null;
  if (idempotencyKey) {
    const existing = await env.DB.prepare(
      'SELECT id, user_id, product_id, render_id, status, shopify_media_id, error_code, idempotency_key FROM stage2_publish_jobs WHERE user_id = ? AND idempotency_key = ?'
    )
      .bind(userId, idempotencyKey)
      .first<PublishJobRow>();
    if (existing) {
      await logStage2Metric(env, userId, 'stage2.publish.idempotent_hit', 1, {
        publishJobId: existing.id,
        status: existing.status,
      });
      const payload: CreatePublishResponse = { publishJobId: existing.id, status: toPublishStatus(existing.status) };
      return json(payload);
    }
  }

  const render = await env.DB.prepare(
    'SELECT id, user_id, session_id, status, progress, assets_json, error_code, idempotency_key FROM stage2_render_jobs WHERE id = ? AND user_id = ?'
  )
    .bind(renderId, userId)
    .first<RenderJobRow>();
  if (!render) return error('RENDER_NOT_FOUND', 'Render job not found', 404);
  if (render.status !== 'completed') {
    await logStage2Metric(env, userId, 'stage2.error.publish_invalid_render', 1, {
      renderId,
      renderStatus: render.status,
    });
    return error('INVALID_REQUEST', 'Render is not completed', 409, true);
  }

  const publishJobId = `pub_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO stage2_publish_jobs
      (id, user_id, product_id, render_id, status, shopify_media_id, error_code, idempotency_key, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'queued', NULL, NULL, ?, ?, ?)`
  )
    .bind(publishJobId, userId, productId, renderId, idempotencyKey, now, now)
    .run();

  await logStage2Metric(env, userId, 'stage2.publish.created', 1, {
    publishJobId,
    productId,
    renderId,
    idempotencyKey: idempotencyKey || undefined,
  });

  const payload: CreatePublishResponse = { publishJobId, status: 'queued' };
  return json(payload, 201);
}

async function handleGetPublish(env: AppEnv, userId: string, publishJobId: string): Promise<Response> {
  const row = await env.DB.prepare(
    'SELECT id, user_id, product_id, render_id, status, shopify_media_id, error_code, idempotency_key FROM stage2_publish_jobs WHERE id = ? AND user_id = ?'
  )
    .bind(publishJobId, userId)
    .first<PublishJobRow>();
  if (!row) return error('PUBLISH_NOT_FOUND', 'Publish job not found', 404);

  let status = row.status;
  let shopifyMediaId = row.shopify_media_id;
  if (row.status === 'queued') {
    status = 'pushing';
    await env.DB.prepare('UPDATE stage2_publish_jobs SET status = ?, updated_at = ? WHERE id = ?')
      .bind(status, new Date().toISOString(), publishJobId)
      .run();
  } else if (row.status === 'pushing') {
    status = 'published';
    shopifyMediaId = row.shopify_media_id || `gid://shopify/MediaImage/${crypto.randomUUID().slice(0, 12)}`;
    await env.DB.prepare('UPDATE stage2_publish_jobs SET status = ?, shopify_media_id = ?, updated_at = ? WHERE id = ?')
      .bind(status, shopifyMediaId, new Date().toISOString(), publishJobId)
      .run();
    await logStage2Metric(env, userId, 'stage2.publish.completed', 1, {
      publishJobId,
      productId: row.product_id,
      renderId: row.render_id,
    });
  }

  const payload: PublishResponse = {
    publishJobId: row.id,
    status: toPublishStatus(status),
    productId: row.product_id,
    shopifyMediaId: shopifyMediaId || undefined,
    errorCode: toOptionalStage2ErrorCode(row.error_code),
  };
  return json(payload);
}

function clampDimension(value: unknown, fallback: number): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.round(parsed), 256), 4096);
}

async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    return {} as T;
  }
}

function parseJsonArray<T = string>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function toConnectionStatus(value: string): ShopifyConnectionResponse['status'] {
  if (value === 'connecting' || value === 'connected' || value === 'reconnect_required') return value;
  return 'disconnected';
}

function toRenderStatus(value: string): RenderResponse['status'] {
  if (value === 'queued' || value === 'processing' || value === 'completed' || value === 'failed' || value === 'cancelled') {
    return value;
  }
  return 'queued';
}

function toPublishStatus(value: string): PublishResponse['status'] {
  if (value === 'queued' || value === 'pushing' || value === 'published' || value === 'failed') return value;
  return 'queued';
}

function toOptionalStage2ErrorCode(value: string | null): Stage2ErrorCode | undefined {
  if (!value) return undefined;
  const known: Stage2ErrorCode[] = [
    'SHOPIFY_AUTH_REQUIRED',
    'SHOPIFY_SCOPE_MISSING',
    'SHOPIFY_THROTTLED',
    'PRODUCT_NOT_FOUND',
    'MODEL_UNSUPPORTED_FORMAT',
    'MODEL_MISSING',
    'SESSION_NOT_FOUND',
    'RENDER_NOT_FOUND',
    'PUBLISH_NOT_FOUND',
    'PLAN_LIMIT_REACHED',
    'INVALID_REQUEST',
    'INTERNAL_ERROR',
  ];
  return known.includes(value as Stage2ErrorCode) ? (value as Stage2ErrorCode) : undefined;
}

function json(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function error(code: Stage2ErrorCode, message: string, status: number, retryable = false): Response {
  const payload: Stage2ErrorPayload = { error: message, code, retryable };
  return json(payload, status);
}

async function logStage2Metric(
  env: AppEnv,
  userId: string,
  metricName: string,
  metricValue: number,
  dimensions: Record<string, unknown>
): Promise<void> {
  try {
    await env.DB.prepare(
      'INSERT INTO operational_metrics (id, metric_name, metric_value, dimensions_json, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(
        `met_${crypto.randomUUID().slice(0, 12)}`,
        metricName,
        metricValue,
        JSON.stringify({ userId, ...dimensions }),
        new Date().toISOString()
      )
      .run();
  } catch {
    // Metrics must not block Stage 2 request flow.
  }
}
