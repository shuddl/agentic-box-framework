/**
 * Stage 2 shared contracts — single source of truth for backend and frontend.
 *
 * Both `backend/src/stage2/` and `frontend/src/lib/stage2-contracts.ts` should
 * import from this file rather than defining their own copies.
 */

export const STAGE2_ROUTE_MAP = {
  shopifyConnection: '/api/shopify/connection',
  shopifyConnectStart: '/api/shopify/connect/start',
  shopifyProducts: '/api/shopify/products',
  shopifyProductById: '/api/shopify/products/:id',
  studioSessions: '/api/studio/sessions',
  studioSessionModel: '/api/studio/sessions/:id/model',
  studioSessionConfig: '/api/studio/sessions/:id/config',
  renders: '/api/renders',
  renderById: '/api/renders/:id',
  renderAssetDownload: '/api/renders/:id/assets/:assetId/download',
  publishShopify: '/api/publish/shopify',
  publishById: '/api/publish/:id',
} as const;

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnect_required';
export type ModelStatus = 'not_found' | 'loading' | 'ready' | 'failed';
export type RenderStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
export type PublishStatus = 'queued' | 'pushing' | 'published' | 'failed';

export type Stage2ErrorCode =
  | 'SHOPIFY_AUTH_REQUIRED'
  | 'SHOPIFY_SCOPE_MISSING'
  | 'SHOPIFY_THROTTLED'
  | 'PRODUCT_NOT_FOUND'
  | 'MODEL_UNSUPPORTED_FORMAT'
  | 'MODEL_MISSING'
  | 'SESSION_NOT_FOUND'
  | 'RENDER_NOT_FOUND'
  | 'PUBLISH_NOT_FOUND'
  | 'PLAN_LIMIT_REACHED'
  | 'INVALID_REQUEST'
  | 'INTERNAL_ERROR';

export interface Stage2ErrorPayload {
  error: string;
  code: Stage2ErrorCode;
  retryable?: boolean;
}

export interface ShopifyConnectionResponse {
  status: ConnectionStatus;
  shopDomain?: string;
  scopes: string[];
  updatedAt?: string;
}

export interface ShopifyConnectStartResponse {
  status: Extract<ConnectionStatus, 'connecting'>;
  redirectUrl: string;
  state: string;
}

export interface ShopifyProductVariant {
  id: string;
  title: string;
  sku: string;
}

export interface ShopifyProductSummary {
  id: string;
  title: string;
  handle: string;
  hasModel: boolean;
  variants: ShopifyProductVariant[];
}

export interface ShopifyProductsResponse {
  items: ShopifyProductSummary[];
  nextCursor: string | null;
}

export interface CreateStudioSessionRequest {
  productId: string;
  variantId?: string;
}

export interface CreateStudioSessionResponse {
  sessionId: string;
  status: 'ready';
  modelStatus: ModelStatus;
}

export interface StudioSessionModelResponse {
  sessionId: string;
  modelStatus: ModelStatus;
  assetUrl?: string;
  format?: 'glb' | 'gltf';
  errorCode?: Stage2ErrorCode;
}

export interface SaveStudioConfigRequest {
  config: Record<string, unknown>;
}

export interface SaveStudioConfigResponse {
  savedAt: string;
  configVersion: number;
}

export interface RenderAsset {
  assetId: string;
  format: 'png' | 'jpeg' | 'webp';
  width: number;
  height: number;
  downloadUrl: string;
}

export interface CreateRenderRequest {
  sessionId: string;
  preset?: 'hero' | 'angle_left' | 'angle_right';
  width?: number;
  height?: number;
}

export interface CreateRenderResponse {
  renderId: string;
  status: RenderStatus;
}

export interface RenderResponse {
  renderId: string;
  status: RenderStatus;
  progress: number;
  assets: RenderAsset[];
  errorCode?: Stage2ErrorCode;
}

export interface RenderAssetDownloadResponse {
  renderId: string;
  assetId: string;
  downloadUrl: string;
}

export interface CreatePublishRequest {
  productId: string;
  renderId: string;
}

export interface CreatePublishResponse {
  publishJobId: string;
  status: PublishStatus;
}

export interface PublishResponse {
  publishJobId: string;
  status: PublishStatus;
  productId: string;
  shopifyMediaId?: string;
  errorCode?: Stage2ErrorCode;
}
