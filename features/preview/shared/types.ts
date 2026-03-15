/**
 * Preview feature -- shared types.
 *
 * Single source of truth for preview-related shapes used by both backend
 * (previews.ts route handlers) and frontend (preview UI components).
 */

export type PreviewStatus = 'active' | 'stopped' | 'expired';

export interface Preview {
  id: string;
  taskId: string;
  status: PreviewStatus;
  framework: string | null;
  previewUrl: string;
  r2Prefix: string;
  buildLog: string | null;
  fileManifest: string[] | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface PreviewFile {
  path: string;
  contentType: string;
  size: number;
}

/**
 * MIME type map used by both the preview worker and backend serving logic.
 * Kept here as a shared constant so the two stay in sync.
 */
export const PREVIEW_MIME_TYPES: Record<string, string> = {
  html: 'text/html',
  css: 'text/css',
  js: 'application/javascript',
  mjs: 'application/javascript',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  txt: 'text/plain',
  xml: 'application/xml',
  webp: 'image/webp',
  mp4: 'video/mp4',
  webm: 'video/webm',
  pdf: 'application/pdf',
  map: 'application/json',
} as const;
