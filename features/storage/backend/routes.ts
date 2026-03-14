/**
 * Storage feature backend routes -- file upload and management via R2.
 *
 * Provides standalone async handler functions that operate against R2.
 * These are NOT yet registered in backend/src/index.ts -- registration
 * happens as a separate task. The API paths expected by the frontend are:
 *
 *   POST   /api/storage/upload      -- upload a single file (multipart/form-data)
 *   GET    /api/storage/files       -- list user's uploaded files
 *   GET    /api/storage/files/:id   -- get single file metadata
 *   DELETE /api/storage/files/:id   -- delete a file
 *
 * Assumptions:
 *   - R2 bucket is bound as `WORKSPACES` in the Worker env (same bucket
 *     used by existing /api/upload and /api/files/* routes in index.ts).
 *   - Files are stored at `uploads/{userId}/{fileId}/{filename}`.
 *   - File IDs are short random strings: `file_{12 hex chars}`.
 *   - No D1 table is used; metadata is derived from R2 object keys and
 *     httpMetadata. If structured queries are needed later, add a D1 table.
 *   - Auth is enforced by the caller verifying requestContext.userId before
 *     invoking these handlers. An empty userId is rejected here as a safety net.
 *   - Max file size: 50 MB (matches the existing /api/upload endpoint).
 *   - The `url` field in upload responses uses a preview subdomain pattern;
 *     adjust PREVIEW_BASE_URL if the deployment host changes.
 */

import type {
  UploadedFile,
  StorageFile,
  UploadResponse,
  ListFilesResponse,
  GetFileResponse,
  DeleteFileResponse,
  StorageErrorResponse,
} from '../shared/types';
import { MAX_UPLOAD_SIZE_MB } from '../shared/types';

// Re-export shared types so consumers can import from this file too.
export type {
  UploadedFile,
  StorageFile,
  UploadResponse,
  ListFilesResponse,
  GetFileResponse,
  DeleteFileResponse,
  StorageErrorResponse,
};

// ---------------------------------------------------------------------------
// Minimal R2 type stubs (avoids @cloudflare/workers-types cross-package dep)
// ---------------------------------------------------------------------------

interface R2Bucket {
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | string,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<R2Object>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(key: string | string[]): Promise<void>;
  list(options?: { prefix?: string; limit?: number; cursor?: string }): Promise<R2Objects>;
}

interface R2Object {
  key: string;
  size: number;
  uploaded: Date;
  httpMetadata?: { contentType?: string };
}

interface R2ObjectBody extends R2Object {
  body: ReadableStream;
}

interface R2Objects {
  objects: R2Object[];
  truncated: boolean;
  cursor?: string;
}

// ---------------------------------------------------------------------------
// Context types
// ---------------------------------------------------------------------------

interface RequestContext {
  userId: string;
}

interface StorageEnv {
  WORKSPACES: R2Bucket;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const MAX_SIZE_BYTES = MAX_UPLOAD_SIZE_MB * 1024 * 1024;
const PREVIEW_BASE_URL = 'https://preview.agentbox.io';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function storageError(message: string, status: number): { body: StorageErrorResponse; status: number } {
  return { body: { error: message }, status };
}

/**
 * Parse a file entry from R2 object metadata into a StorageFile.
 * R2 key format: uploads/{userId}/{fileId}/{filename}
 */
function r2ObjectToStorageFile(obj: R2Object): StorageFile {
  const parts = obj.key.split('/');
  // parts: ["uploads", userId, fileId, ...filenameParts]
  const fileId = parts[2] ?? '';
  // Filename may contain slashes (unlikely but safe)
  const filename = parts.slice(3).join('/') || 'unknown';

  return {
    id: fileId,
    filename,
    mimeType: obj.httpMetadata?.contentType ?? 'application/octet-stream',
    size: obj.size,
    r2Key: obj.key,
    uploadedAt: obj.uploaded.toISOString(),
  };
}

// ---------------------------------------------------------------------------
// POST /api/storage/upload
// ---------------------------------------------------------------------------

/**
 * Upload a single file via multipart/form-data.
 *
 * Expects a `file` field in the form data. Returns the uploaded file metadata
 * in the shape the FileUploader component expects ({ url, name, type, size }).
 *
 * Also returns the extended StorageFile under `file` for callers that want
 * the full metadata (id, r2Key, uploadedAt).
 */
export async function handleStorageUpload(
  request: Request,
  env: StorageEnv,
  requestContext: RequestContext,
): Promise<{ body: UploadResponse & UploadedFile; status: number }> {
  if (!requestContext.userId) {
    return storageError('Authentication required.', 401) as never;
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return storageError('Invalid multipart/form-data request body.', 400) as never;
  }

  const file = formData.get('file') as File | null;
  if (!file || typeof file === 'string') {
    return storageError('No file provided. Send multipart/form-data with a "file" field.', 400) as never;
  }

  if (file.size > MAX_SIZE_BYTES) {
    return storageError(`File exceeds the ${MAX_UPLOAD_SIZE_MB} MB limit.`, 413) as never;
  }

  const fileId = `file_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const r2Key = `uploads/${requestContext.userId}/${fileId}/${file.name}`;

  await env.WORKSPACES.put(r2Key, file.stream(), {
    httpMetadata: { contentType: file.type },
  });

  const url = `${PREVIEW_BASE_URL}/${r2Key}`;

  console.log('[storage] upload_success', {
    userId: requestContext.userId,
    fileId,
    filename: file.name,
    size: file.size,
    mimeType: file.type,
  });

  // Return both the UploadedFile shape (for FileUploader compatibility)
  // and the extended file metadata.
  const uploadedFile: UploadedFile = {
    name: file.name,
    url,
    type: file.type,
    size: file.size,
  };

  return {
    body: {
      ...uploadedFile,
      file: uploadedFile,
    },
    status: 201,
  };
}

// ---------------------------------------------------------------------------
// GET /api/storage/files
// ---------------------------------------------------------------------------

/**
 * List all uploaded files for the authenticated user.
 *
 * Lists R2 objects under `uploads/{userId}/` prefix. Returns up to 200
 * objects (R2 list limit is 1000; 200 is a reasonable default).
 */
export async function handleStorageListFiles(
  env: StorageEnv,
  requestContext: RequestContext,
): Promise<{ body: ListFilesResponse; status: number }> {
  if (!requestContext.userId) {
    return storageError('Authentication required.', 401) as never;
  }

  const prefix = `uploads/${requestContext.userId}/`;
  const list = await env.WORKSPACES.list({ prefix, limit: 200 });

  const files: StorageFile[] = list.objects.map(r2ObjectToStorageFile);

  console.log('[storage] list_files', {
    userId: requestContext.userId,
    count: files.length,
  });

  return { body: { files }, status: 200 };
}

// ---------------------------------------------------------------------------
// GET /api/storage/files/:id
// ---------------------------------------------------------------------------

/**
 * Get metadata for a single uploaded file by its ID.
 *
 * Scans R2 objects under the user's uploads prefix to find the one matching
 * the given fileId. Returns 404 if not found.
 */
export async function handleStorageGetFile(
  fileId: string,
  env: StorageEnv,
  requestContext: RequestContext,
): Promise<{ body: GetFileResponse | StorageErrorResponse; status: number }> {
  if (!requestContext.userId) {
    return storageError('Authentication required.', 401);
  }

  if (!fileId) {
    return storageError('File ID is required.', 400);
  }

  const prefix = `uploads/${requestContext.userId}/`;
  const list = await env.WORKSPACES.list({ prefix });
  const match = list.objects.find((o) => o.key.includes(`/${fileId}/`));

  if (!match) {
    console.log('[storage] get_file_not_found', {
      userId: requestContext.userId,
      fileId,
    });
    return storageError('File not found.', 404);
  }

  const file = r2ObjectToStorageFile(match);

  console.log('[storage] get_file', {
    userId: requestContext.userId,
    fileId,
    filename: file.filename,
  });

  return { body: { file }, status: 200 };
}

// ---------------------------------------------------------------------------
// DELETE /api/storage/files/:id
// ---------------------------------------------------------------------------

/**
 * Delete a file by its ID.
 *
 * Finds the R2 object key matching the fileId under the user's uploads
 * prefix and deletes it. Returns 404 if the file does not exist. Returns
 * 200 with { deleted: true, id } on success.
 */
export async function handleStorageDeleteFile(
  fileId: string,
  env: StorageEnv,
  requestContext: RequestContext,
): Promise<{ body: DeleteFileResponse | StorageErrorResponse; status: number }> {
  if (!requestContext.userId) {
    return storageError('Authentication required.', 401);
  }

  if (!fileId) {
    return storageError('File ID is required.', 400);
  }

  const prefix = `uploads/${requestContext.userId}/`;
  const list = await env.WORKSPACES.list({ prefix });
  const match = list.objects.find((o) => o.key.includes(`/${fileId}/`));

  if (!match) {
    console.log('[storage] delete_file_not_found', {
      userId: requestContext.userId,
      fileId,
    });
    return storageError('File not found.', 404);
  }

  await env.WORKSPACES.delete(match.key);

  console.log('[storage] delete_success', {
    userId: requestContext.userId,
    fileId,
    r2Key: match.key,
  });

  return { body: { deleted: true, id: fileId }, status: 200 };
}
