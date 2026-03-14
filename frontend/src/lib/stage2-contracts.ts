/**
 * Re-export all Stage 2 contracts from the single source of truth.
 *
 * Frontend code should import from this file (preserving existing import paths).
 * The canonical definitions live in features/stage2/shared/contracts.ts.
 */
export {
  STAGE2_ROUTE_MAP,
  type ConnectionStatus,
  type ModelStatus,
  type RenderStatus,
  type PublishStatus,
  type Stage2ErrorCode,
  type Stage2ErrorPayload,
  type ShopifyConnectionResponse,
  type ShopifyConnectStartResponse,
  type ShopifyProductVariant,
  type ShopifyProductSummary,
  type ShopifyProductsResponse,
  type CreateStudioSessionRequest,
  type CreateStudioSessionResponse,
  type StudioSessionModelResponse,
  type SaveStudioConfigRequest,
  type SaveStudioConfigResponse,
  type RenderAsset,
  type CreateRenderRequest,
  type CreateRenderResponse,
  type RenderResponse,
  type RenderAssetDownloadResponse,
  type CreatePublishRequest,
  type CreatePublishResponse,
  type PublishResponse,
} from '../../../features/stage2/shared/contracts';
