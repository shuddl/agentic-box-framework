/**
 * Stage 2 Routes — features that were built but not yet wired into the main router.
 *
 * This module registers feature handlers that exist in the features/ directory
 * but weren't connected to the main fetch handler in index.ts. The Stage 2
 * router runs as a fallback after all Stage 1 routes — if no Stage 1 route
 * matches, Stage 2 gets a chance before returning 404.
 *
 * Currently registered:
 *   - Storage (file upload/list/get/delete via R2)
 *   - Collaboration (list/join/leave sessions)
 */

import type { AppEnv } from '../env';
import { recordMetric } from '../observability/structured-metrics';
import {
  handleStorageUpload,
  handleStorageListFiles,
  handleStorageGetFile,
  handleStorageDeleteFile,
} from '../../../features/storage/backend/routes';
import {
  handleCollabRoute,
} from '../../../features/collaboration/backend/routes';

interface RequestContext {
  userId: string;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export async function handleStage2Route(
  request: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  // -------------------------------------------------------------------------
  // Storage — POST /api/storage/upload
  // -------------------------------------------------------------------------
  if (path === '/api/storage/upload' && method === 'POST') {
    try {
      const result = await handleStorageUpload(
        request,
        { WORKSPACES: env.WORKSPACES },
        requestContext,
      );
      void recordMetric(env.DB as any, 'storage_upload', 1, { user_id: requestContext.userId });
      return jsonResponse(result.body, result.status);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      console.error('stage2_storage_upload_error', { userId: requestContext.userId, error: msg });
      return jsonResponse({ error: msg }, 400);
    }
  }

  // -------------------------------------------------------------------------
  // Storage — GET /api/storage/files
  // -------------------------------------------------------------------------
  if (path === '/api/storage/files' && method === 'GET') {
    try {
      const result = await handleStorageListFiles(
        { WORKSPACES: env.WORKSPACES },
        requestContext,
      );
      return jsonResponse(result.body, result.status);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'List failed';
      console.error('stage2_storage_list_error', { userId: requestContext.userId, error: msg });
      return jsonResponse({ error: msg }, 500);
    }
  }

  // -------------------------------------------------------------------------
  // Storage — GET /api/storage/files/:id
  // -------------------------------------------------------------------------
  const getFileMatch = path.match(/^\/api\/storage\/files\/([\w-]+)$/);
  if (getFileMatch && method === 'GET') {
    try {
      const result = await handleStorageGetFile(
        getFileMatch[1],
        { WORKSPACES: env.WORKSPACES },
        requestContext,
      );
      return jsonResponse(result.body, result.status);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Get file failed';
      console.error('stage2_storage_get_error', { fileId: getFileMatch[1], error: msg });
      return jsonResponse({ error: msg }, 500);
    }
  }

  // -------------------------------------------------------------------------
  // Storage — DELETE /api/storage/files/:id
  // -------------------------------------------------------------------------
  const deleteFileMatch = path.match(/^\/api\/storage\/files\/([\w-]+)$/);
  if (deleteFileMatch && method === 'DELETE') {
    try {
      const result = await handleStorageDeleteFile(
        deleteFileMatch[1],
        { WORKSPACES: env.WORKSPACES },
        requestContext,
      );
      void recordMetric(env.DB as any, 'storage_delete', 1, { user_id: requestContext.userId });
      return jsonResponse(result.body, result.status);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Delete failed';
      console.error('stage2_storage_delete_error', { fileId: deleteFileMatch[1], error: msg });
      return jsonResponse({ error: msg }, 500);
    }
  }

  // -------------------------------------------------------------------------
  // Collaboration — GET/POST /api/collab/:taskId/*
  // -------------------------------------------------------------------------
  const collabMatch = path.match(/^\/api\/collab\/([\w-]+)/);
  if (collabMatch) {
    const taskId = collabMatch[1];
    try {
      const result = await handleCollabRoute(request, taskId, env.DB as any, requestContext.userId);
      if (result) {
        void recordMetric(env.DB as any, 'collab_session_event', 1, {
          task_id: taskId,
          user_id: requestContext.userId,
        });
        return result;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Collaboration error';
      console.error('stage2_collab_error', { taskId, error: msg });
      return jsonResponse({ error: msg }, 500);
    }
  }

  // No Stage 2 route matched — fall through to 404
  return null;
}
