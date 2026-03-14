/**
 * Storage feature shared types -- single source of truth.
 *
 * Both the backend (features/storage/backend/routes.ts) and frontend
 * (features/storage/frontend/FileUploader.tsx) import from this file.
 * Do NOT duplicate these interfaces elsewhere; import from here instead.
 *
 * Assumptions:
 *   - Files are stored in R2 under `uploads/{userId}/{fileId}/{filename}`.
 *   - A file's `id` is a short random string (e.g. `file_abc123def456`).
 *   - `url` is the publicly readable URL via the preview worker.
 *   - Max file size is 50 MB (configurable via MAX_UPLOAD_SIZE_MB).
 *   - There is no D1 table for file metadata yet; metadata is derived from
 *     R2 object keys and HTTP metadata. If structured queries (search, tags,
 *     folder hierarchy) are needed later, a D1 `files` table should be added.
 */

// ---------------------------------------------------------------------------
// Core file entity
// ---------------------------------------------------------------------------

/** Shape returned after a successful single-file upload (POST /api/storage/upload). */
export interface UploadedFile {
  /** Display name of the file (original filename). */
  name: string;
  /** Publicly readable URL for the file. */
  url: string;
  /** MIME type (e.g. "image/png", "application/pdf"). */
  type: string;
  /** File size in bytes. */
  size: number;
}

/** Extended metadata for a file stored in R2, returned by list/get endpoints. */
export interface StorageFile {
  /** Short unique identifier (e.g. "file_abc123def456"). */
  id: string;
  /** Original filename. */
  filename: string;
  /** MIME type. */
  mimeType: string;
  /** File size in bytes. */
  size: number;
  /** Full R2 object key (not exposed to client directly, used internally). */
  r2Key: string;
  /** ISO 8601 timestamp of when the file was uploaded. */
  uploadedAt: string;
}

// ---------------------------------------------------------------------------
// API response shapes
// ---------------------------------------------------------------------------

/** POST /api/storage/upload response. */
export interface UploadResponse {
  file: UploadedFile;
}

/** GET /api/storage/files response. */
export interface ListFilesResponse {
  files: StorageFile[];
}

/** GET /api/storage/files/:id response. */
export interface GetFileResponse {
  file: StorageFile;
}

/** DELETE /api/storage/files/:id response. */
export interface DeleteFileResponse {
  deleted: true;
  id: string;
}

/** Standard error shape returned on 4xx/5xx. */
export interface StorageErrorResponse {
  error: string;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Maximum upload size in megabytes. Shared between frontend validation and backend enforcement. */
export const MAX_UPLOAD_SIZE_MB = 50;

/** Default accepted file types for the uploader UI. */
export const DEFAULT_ACCEPTED_TYPES = 'image/*,.pdf,.csv,.zip,.txt,.md';
