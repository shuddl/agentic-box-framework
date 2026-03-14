/**
 * Centralized Error Code Registry
 *
 * Single source of truth for all error codes used across backend and frontend.
 * This file has ZERO runtime dependencies — only pure types, a const map, and
 * a pure function — so it can be imported from any environment (Cloudflare
 * Workers, Next.js, Node tests, etc.).
 *
 * Backend returns `{ error: string, code?: ErrorCode }` in JSON responses.
 * Frontend uses `formatErrorForUser(code)` to display human-friendly messages
 * instead of raw codes.
 *
 * To add a new error code:
 *   1. Add it to the appropriate domain group in the ErrorCode union below.
 *   2. Add a human-friendly message to ERROR_MESSAGES.
 *   3. Use the code in your backend response: `{ error: 'short_desc', code: 'YOUR_CODE' }`.
 *   4. Frontend can call `formatErrorForUser('YOUR_CODE')` for display copy.
 */

// ---------------------------------------------------------------------------
// Error Code Union — grouped by domain
// ---------------------------------------------------------------------------

/** Authentication & authorization error codes. */
export type AuthErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'ADMIN_REQUIRED'
  | 'MISSING_AUTH_TOKEN'
  | 'INVALID_AUTH_TOKEN'
  | 'ACCESS_IDENTITY_MISMATCH'
  | 'MISSING_USER_IDENTITY'
  | 'INVALID_SESSION'
  | 'INVALID_CREDENTIALS'
  | 'INSUFFICIENT_PERMISSIONS';

/** Billing, payments, and plan-gating error codes. */
export type BillingErrorCode =
  | 'PAYMENT_REQUIRED'
  | 'BUILD_LIMIT_REACHED'
  | 'PLAN_LIMIT_REACHED'
  | 'PAYMENT_NOT_FOUND'
  | 'PAYMENT_NOT_CONFIRMED'
  | 'STRIPE_WEBHOOK_INVALID';

/** Build & task orchestration error codes. */
export type BuildErrorCode =
  | 'TASK_NOT_FOUND'
  | 'TASK_NOT_STARTED'
  | 'TASK_CANCEL_NOT_AT_CHECKPOINT'
  | 'NO_ACTIVE_INTAKE'
  | 'NO_ACTIVE_TASK'
  | 'BUILD_NOT_FOUND'
  | 'NO_PREVIEW_FOUND'
  | 'NO_BUILD_FOUND'
  | 'ROLLBACK_AT_V1'
  | 'ROLLBACK_NO_PREVIEW'
  | 'HUMAN_TASK_NOT_FOUND';

/** Collaboration & invite error codes. */
export type CollaborationErrorCode =
  | 'CANNOT_INVITE_SELF'
  | 'COLLABORATOR_ALREADY_EXISTS'
  | 'INVITE_NOT_FOUND'
  | 'INVITE_EXPIRED'
  | 'INVITE_WRONG_USER'
  | 'OWNER_CANNOT_REMOVE_SELF';

/** Validation & input error codes. */
export type ValidationErrorCode =
  | 'INVALID_REQUEST'
  | 'INSTRUCTION_TOO_SHORT'
  | 'TITLE_INVALID_LENGTH'
  | 'OBJECTIVE_MISSING_FIELDS'
  | 'OBJECTIVE_INVALID_VALUE'
  | 'COMMENT_TOO_SHORT'
  | 'PRD_DELTA_TOO_SHORT'
  | 'APPROVED_MUST_BE_TRUE'
  | 'INVALID_AMOUNT'
  | 'INVALID_DOMAIN_FORMAT'
  | 'SECRET_VALUE_INVALID'
  | 'INVALID_STATUS'
  | 'NO_UPDATE_FIELDS'
  | 'EVENTS_ARRAY_REQUIRED'
  | 'MISSING_REQUIRED_FIELDS';

/** Storage & file error codes. */
export type StorageErrorCode =
  | 'FILE_NOT_FOUND'
  | 'FILE_TOO_LARGE'
  | 'NO_FILE_PROVIDED'
  | 'UPLOAD_FAILED';

/** AI generation (image, video) error codes. */
export type GenerationErrorCode =
  | 'IMAGE_GEN_NOT_CONFIGURED'
  | 'VIDEO_GEN_NOT_CONFIGURED'
  | 'PROMPT_REQUIRED'
  | 'CONTENT_FILTER_BLOCKED'
  | 'GENERATION_FAILED'
  | 'GENERATION_TIMEOUT'
  | 'NO_OUTPUT_GENERATED'
  | 'OUTPUT_RETRIEVAL_FAILED'
  | 'INVALID_DURATION';

/** Rate limiting error codes. */
export type RateLimitErrorCode =
  | 'RATE_LIMIT_MINUTE'
  | 'RATE_LIMIT_DAILY'
  | 'RATE_LIMIT_GENERIC';

/** Configuration & infrastructure error codes. */
export type ConfigErrorCode =
  | 'API_KEY_NOT_CONFIGURED'
  | 'FEATURE_NOT_ENABLED'
  | 'COLLABORATION_NOT_AVAILABLE'
  | 'APP_RUNTIME_NOT_CONFIGURED'
  | 'INTERNAL_ERROR';

/** Agent & automation error codes. */
export type AgentErrorCode =
  | 'AGENT_NOT_FOUND'
  | 'AGENT_NOT_IN_TASK'
  | 'AGENT_KEY_INVALID'
  | 'AGENT_MESSAGE_INVALID_PARTICIPANTS'
  | 'RETRY_BUDGET_EXHAUSTED';

/** Capability & task graph error codes. */
export type GraphErrorCode =
  | 'GRAPH_REQUIRES_NODES'
  | 'GRAPH_DEPENDENCY_CYCLE'
  | 'CAPABILITY_GRAPH_NOT_FOUND'
  | 'CAPABILITY_NODE_NOT_FOUND';

/** Growth & marketing error codes. */
export type GrowthErrorCode =
  | 'EXPERIMENT_NOT_FOUND'
  | 'AD_KIT_NOT_FOUND';

/** Share & preview error codes. */
export type ShareErrorCode =
  | 'SHARE_LINK_NOT_FOUND'
  | 'SHARE_LINK_EXPIRED'
  | 'SHARE_FORBIDDEN';

/** Marketplace & template error codes. */
export type MarketplaceErrorCode =
  | 'TEMPLATE_NOT_FOUND'
  | 'LISTING_NOT_FOUND';

/** Presentation / deck error codes. */
export type DeckErrorCode =
  | 'DECK_NOT_FOUND'
  | 'SLIDE_REWRITE_FAILED'
  | 'SLIDE_ACTION_MISSING_FIELDS';

/** Proposal / PDF error codes. */
export type ProposalErrorCode =
  | 'PDF_NOT_READY'
  | 'PROPOSAL_NOT_AVAILABLE';

/**
 * Stage 2 (Shopify / 3D studio) error codes.
 * Mirrors Stage2ErrorCode from features/stage2/shared/contracts.ts.
 */
export type Stage2ErrorCode =
  | 'SHOPIFY_AUTH_REQUIRED'
  | 'SHOPIFY_SCOPE_MISSING'
  | 'SHOPIFY_THROTTLED'
  | 'PRODUCT_NOT_FOUND'
  | 'MODEL_UNSUPPORTED_FORMAT'
  | 'MODEL_MISSING'
  | 'SESSION_NOT_FOUND'
  | 'RENDER_NOT_FOUND'
  | 'PUBLISH_NOT_FOUND';

// ---------------------------------------------------------------------------
// Combined ErrorCode type
// ---------------------------------------------------------------------------

/**
 * Union of ALL error codes used across the AgentBox platform.
 * Grouped by domain for readability — each domain type is exported
 * individually if you need narrower typing.
 */
export type ErrorCode =
  | AuthErrorCode
  | BillingErrorCode
  | BuildErrorCode
  | CollaborationErrorCode
  | ValidationErrorCode
  | StorageErrorCode
  | GenerationErrorCode
  | RateLimitErrorCode
  | ConfigErrorCode
  | AgentErrorCode
  | GraphErrorCode
  | GrowthErrorCode
  | ShareErrorCode
  | MarketplaceErrorCode
  | DeckErrorCode
  | ProposalErrorCode
  | Stage2ErrorCode;

// ---------------------------------------------------------------------------
// Human-friendly error messages
// ---------------------------------------------------------------------------

/**
 * Maps every ErrorCode to a user-friendly message suitable for display in the UI.
 * No raw codes should ever reach the user — use `formatErrorForUser()` instead.
 */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  // Auth
  UNAUTHORIZED: 'You need to sign in to continue.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  ADMIN_REQUIRED: 'This action requires administrator access.',
  MISSING_AUTH_TOKEN: 'Your session could not be verified. Please sign in again.',
  INVALID_AUTH_TOKEN: 'Your session has expired. Please sign in again.',
  ACCESS_IDENTITY_MISMATCH: 'Your identity could not be verified. Please sign in again.',
  MISSING_USER_IDENTITY: 'Your identity could not be determined. Please sign in again.',
  INVALID_SESSION: 'Your session is no longer valid. Please sign in again.',
  INVALID_CREDENTIALS: 'The email or password you entered is incorrect.',
  INSUFFICIENT_PERMISSIONS: 'You do not have the required permissions for this action.',

  // Billing
  PAYMENT_REQUIRED: 'This feature requires a paid plan. Please upgrade to continue.',
  BUILD_LIMIT_REACHED: 'You have reached the build limit for your current plan.',
  PLAN_LIMIT_REACHED: 'You have reached the limit for your current plan. Please upgrade to continue.',
  PAYMENT_NOT_FOUND: 'Payment record not found. Please try again or contact support.',
  PAYMENT_NOT_CONFIRMED: 'Your payment has not been confirmed yet. Please wait a moment and try again.',
  STRIPE_WEBHOOK_INVALID: 'Payment verification failed. Please contact support if the issue persists.',

  // Build & orchestration
  TASK_NOT_FOUND: 'The requested build could not be found.',
  TASK_NOT_STARTED: 'This build has not been started yet.',
  TASK_CANCEL_NOT_AT_CHECKPOINT: 'The build can only be cancelled at a checkpoint. Please wait for the current step to finish.',
  NO_ACTIVE_INTAKE: 'There is no active intake session for this build.',
  NO_ACTIVE_TASK: 'There is no active task to perform this action on.',
  BUILD_NOT_FOUND: 'The requested build could not be found.',
  NO_PREVIEW_FOUND: 'No preview is available for this build yet.',
  NO_BUILD_FOUND: 'No build output is available yet.',
  ROLLBACK_AT_V1: 'This is already the first version — there is nothing to roll back to.',
  ROLLBACK_NO_PREVIEW: 'No previous version is available to roll back to.',
  HUMAN_TASK_NOT_FOUND: 'The requested action item could not be found.',

  // Collaboration
  CANNOT_INVITE_SELF: 'You cannot send an invite to yourself.',
  COLLABORATOR_ALREADY_EXISTS: 'This person already has access to the project.',
  INVITE_NOT_FOUND: 'The invite could not be found. It may have been revoked.',
  INVITE_EXPIRED: 'This invite has expired. Please ask the project owner for a new one.',
  INVITE_WRONG_USER: 'This invite was sent to a different user.',
  OWNER_CANNOT_REMOVE_SELF: 'The project owner cannot remove themselves.',

  // Validation
  INVALID_REQUEST: 'The request was invalid. Please check your input and try again.',
  INSTRUCTION_TOO_SHORT: 'Please provide a more detailed description (at least 10 characters).',
  TITLE_INVALID_LENGTH: 'The title must be between 1 and 120 characters.',
  OBJECTIVE_MISSING_FIELDS: 'An objective requires a metric and a numeric target value.',
  OBJECTIVE_INVALID_VALUE: 'The target value must be greater than zero.',
  COMMENT_TOO_SHORT: 'Comments must be at least 3 characters long.',
  PRD_DELTA_TOO_SHORT: 'The change description must be at least 5 characters.',
  APPROVED_MUST_BE_TRUE: 'The approval field must be set to true.',
  INVALID_AMOUNT: 'The amount provided is not valid.',
  INVALID_DOMAIN_FORMAT: 'The domain format is invalid. Please use a valid domain name.',
  SECRET_VALUE_INVALID: 'The secret value appears to be invalid.',
  INVALID_STATUS: 'The provided status value is not valid.',
  NO_UPDATE_FIELDS: 'No fields were provided to update.',
  EVENTS_ARRAY_REQUIRED: 'An events array is required.',
  MISSING_REQUIRED_FIELDS: 'One or more required fields are missing.',

  // Storage
  FILE_NOT_FOUND: 'The requested file could not be found.',
  FILE_TOO_LARGE: 'The file exceeds the maximum upload size of 50 MB.',
  NO_FILE_PROVIDED: 'No file was included in the upload. Please select a file and try again.',
  UPLOAD_FAILED: 'The file upload failed. Please try again.',

  // AI generation
  IMAGE_GEN_NOT_CONFIGURED: 'Image generation is not available at this time.',
  VIDEO_GEN_NOT_CONFIGURED: 'Video generation is not available at this time.',
  PROMPT_REQUIRED: 'A prompt is required to generate content.',
  CONTENT_FILTER_BLOCKED: 'Your prompt was flagged by content filters. Please try rephrasing it.',
  GENERATION_FAILED: 'Content generation failed. Please try again.',
  GENERATION_TIMEOUT: 'Content generation timed out. Try a simpler prompt.',
  NO_OUTPUT_GENERATED: 'No output was produced. Please try a different prompt.',
  OUTPUT_RETRIEVAL_FAILED: 'The generated content could not be retrieved. Please try again.',
  INVALID_DURATION: 'The specified duration is not valid.',

  // Rate limiting
  RATE_LIMIT_MINUTE: 'You are making requests too quickly. Please wait a moment and try again.',
  RATE_LIMIT_DAILY: 'You have reached the daily request limit. Please try again tomorrow.',
  RATE_LIMIT_GENERIC: 'Please wait a few seconds between requests.',

  // Config & infrastructure
  API_KEY_NOT_CONFIGURED: 'A required service is not configured. Please contact support.',
  FEATURE_NOT_ENABLED: 'This feature is not currently enabled.',
  COLLABORATION_NOT_AVAILABLE: 'Real-time collaboration is temporarily unavailable.',
  APP_RUNTIME_NOT_CONFIGURED: 'The application runtime is not configured. Please contact support.',
  INTERNAL_ERROR: 'An unexpected error occurred. Please try again or contact support.',

  // Agents
  AGENT_NOT_FOUND: 'The requested agent could not be found.',
  AGENT_NOT_IN_TASK: 'The specified agent is not part of this project.',
  AGENT_KEY_INVALID: 'The agent key is required and must be 120 characters or fewer.',
  AGENT_MESSAGE_INVALID_PARTICIPANTS: 'Message participants must belong to this project.',
  RETRY_BUDGET_EXHAUSTED: 'The maximum number of retries has been reached for this operation.',

  // Graphs
  GRAPH_REQUIRES_NODES: 'A capability graph requires at least one node.',
  GRAPH_DEPENDENCY_CYCLE: 'The graph contains a dependency cycle which is not allowed.',
  CAPABILITY_GRAPH_NOT_FOUND: 'The capability graph could not be found.',
  CAPABILITY_NODE_NOT_FOUND: 'The requested capability node could not be found.',

  // Growth
  EXPERIMENT_NOT_FOUND: 'The requested experiment could not be found.',
  AD_KIT_NOT_FOUND: 'The requested ad kit could not be found.',

  // Share & preview
  SHARE_LINK_NOT_FOUND: 'The share link could not be found. It may have been deleted.',
  SHARE_LINK_EXPIRED: 'This share link has expired.',
  SHARE_FORBIDDEN: 'You do not have access to this shared resource.',

  // Marketplace
  TEMPLATE_NOT_FOUND: 'The requested template could not be found.',
  LISTING_NOT_FOUND: 'The requested marketplace listing could not be found.',

  // Deck / presentation
  DECK_NOT_FOUND: 'No presentation was found for this project.',
  SLIDE_REWRITE_FAILED: 'The slide could not be rewritten. Please try again.',
  SLIDE_ACTION_MISSING_FIELDS: 'The slide action requires a slide index and action type.',

  // Proposal / PDF
  PDF_NOT_READY: 'The PDF is available after the build is complete.',
  PROPOSAL_NOT_AVAILABLE: 'The proposal document is not available yet.',

  // Stage 2 — Shopify / 3D studio
  SHOPIFY_AUTH_REQUIRED: 'Please connect your Shopify store to continue.',
  SHOPIFY_SCOPE_MISSING: 'Additional Shopify permissions are needed. Please reconnect your store.',
  SHOPIFY_THROTTLED: 'Shopify rate limit reached. Please wait a moment and try again.',
  PRODUCT_NOT_FOUND: 'The requested product could not be found.',
  MODEL_UNSUPPORTED_FORMAT: 'The 3D model format is not supported.',
  MODEL_MISSING: 'No 3D model was found for this product.',
  SESSION_NOT_FOUND: 'The studio session could not be found.',
  RENDER_NOT_FOUND: 'The requested render could not be found.',
  PUBLISH_NOT_FOUND: 'The publish job could not be found.',
} as const;

// ---------------------------------------------------------------------------
// Helper function
// ---------------------------------------------------------------------------

/** Default message returned when the code is unknown or undefined. */
const UNKNOWN_ERROR_MESSAGE = 'Something went wrong. Please try again or contact support.';

/**
 * Returns a human-friendly error message for the given error code.
 *
 * If the code is not recognized (or undefined), returns a generic fallback
 * message so the UI never displays a raw error code to the user.
 *
 * @example
 * ```ts
 * // Backend response: { error: 'Forbidden', code: 'ADMIN_REQUIRED' }
 * const msg = formatErrorForUser('ADMIN_REQUIRED');
 * // => "This action requires administrator access."
 *
 * // Unknown or missing code
 * const fallback = formatErrorForUser(undefined);
 * // => "Something went wrong. Please try again or contact support."
 * ```
 */
export function formatErrorForUser(code: string | undefined | null): string {
  if (!code) return UNKNOWN_ERROR_MESSAGE;
  return (ERROR_MESSAGES as Record<string, string>)[code] ?? UNKNOWN_ERROR_MESSAGE;
}

/**
 * Type guard that checks whether a string is a known ErrorCode.
 *
 * Useful when receiving error codes from API responses where the type is
 * `string` and you need to narrow it before passing to typed consumers.
 */
export function isKnownErrorCode(code: string): code is ErrorCode {
  return code in ERROR_MESSAGES;
}
