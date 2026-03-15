/**
 * Preview route handlers.
 *
 * Extracted from backend/src/index.ts — handles CRUD for preview deployments
 * and serves preview assets from R2.
 */

import type { AppEnv } from '../env';
import { json, readJsonBody, parseJson } from '../utils/response';
import { requireTaskAccessRole, type TaskAccessRole } from '../utils/access';

interface RequestContext {
  userId: string;
}

type PreviewAccessRecord = {
  id: string;
  task_id: string | null;
  user_id: string;
  name: string;
  status: string;
  framework: string | null;
  entry_file: string | null;
  r2_prefix: string;
  preview_url: string;
  build_log: string;
  file_manifest: string;
  created_at: string;
  updated_at: string;
  expires_at: string | null;
};

async function requirePreviewAccessRole(
  env: AppEnv,
  previewId: string,
  userId: string,
  minimumRole: TaskAccessRole
): Promise<{ role: TaskAccessRole; preview: PreviewAccessRecord } | null> {
  const preview = await env.DB.prepare(
    `SELECT id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, created_at, updated_at, expires_at
     FROM previews
     WHERE id = ?
     LIMIT 1`
  )
    .bind(previewId)
    .first<PreviewAccessRecord>()
    .catch(() => null);
  if (!preview) return null;

  if (preview.user_id === userId) {
    return { role: 'owner', preview };
  }

  if (preview.task_id) {
    const access = await requireTaskAccessRole(env, preview.task_id, userId, minimumRole);
    if (!access) return null;
    return { role: access.role, preview };
  }

  return null;
}

function mimeTypeFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  const types: Record<string, string> = {
    html: 'text/html',
    css: 'text/css',
    js: 'application/javascript',
    json: 'application/json',
    svg: 'image/svg+xml',
    png: 'image/png',
    jpg: 'image/jpeg',
    gif: 'image/gif',
    ico: 'image/x-icon',
    woff: 'font/woff',
    woff2: 'font/woff2',
    ttf: 'font/ttf',
  };
  return types[ext] || '';
}

export async function handleListPreviews(
  request: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const result = await env.DB.prepare(
    `SELECT DISTINCT p.id, p.task_id, p.name, p.status, p.framework, p.preview_url, p.file_manifest, p.created_at, p.updated_at
     FROM previews p
     LEFT JOIN task_collaborators tc ON tc.task_id = p.task_id AND tc.user_id = ?
     WHERE p.user_id = ? OR tc.user_id = ?
     ORDER BY p.created_at DESC
     LIMIT 50`
  )
    .bind(requestContext.userId, requestContext.userId, requestContext.userId)
    .all();

  const previews = result.results.map((r) => ({
    id: r.id,
    taskId: r.task_id,
    name: r.name,
    status: r.status,
    framework: r.framework,
    previewUrl: r.preview_url,
    files: parseJson((r.file_manifest as string) || '[]', []),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  return json(request, env, { previews });
}

export async function handleGetPreview(
  request: Request,
  previewId: string,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const previewAccess = await requirePreviewAccessRole(env, previewId, requestContext.userId, 'viewer');
  if (!previewAccess) return json(request, env, { error: 'Preview not found' }, 404);
  const r = previewAccess.preview;

  return json(request, env, {
    id: r.id,
    taskId: r.task_id,
    userId: r.user_id,
    name: r.name,
    status: r.status,
    framework: r.framework,
    entryFile: r.entry_file,
    r2Prefix: r.r2_prefix,
    previewUrl: r.preview_url,
    buildLog: parseJson((r.build_log as string) || '[]', []),
    files: parseJson((r.file_manifest as string) || '[]', []),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    expiresAt: r.expires_at,
  });
}

export async function handleDeletePreview(
  request: Request,
  previewId: string,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const previewAccess = await requirePreviewAccessRole(env, previewId, requestContext.userId, 'editor');
  if (!previewAccess) return json(request, env, { error: 'Preview not found' }, 404);
  const r = previewAccess.preview;

  const files = parseJson<string[]>((r.file_manifest as string) || '[]', []);
  for (const file of files) {
    await env.WORKSPACES.delete(`${r.r2_prefix}/${file}`);
  }

  await env.DB.prepare('UPDATE previews SET status = ?, updated_at = ? WHERE id = ?')
    .bind('stopped', new Date().toISOString(), previewId)
    .run();

  return json(request, env, { success: true });
}

export async function handleUpdatePreview(
  request: Request,
  previewId: string,
  bodyRequest: Request,
  env: AppEnv,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ name?: string; status?: string }>(bodyRequest);
  const previewAccess = await requirePreviewAccessRole(env, previewId, requestContext.userId, 'editor');
  if (!previewAccess) return json(request, env, { error: 'Preview not found' }, 404);

  const updates: string[] = [];
  const values: unknown[] = [];

  if (body.name) {
    updates.push('name = ?');
    values.push(body.name.slice(0, 120));
  }
  if (body.status) {
    updates.push('status = ?');
    values.push(body.status);
  }

  if (updates.length === 0) {
    return json(request, env, { error: 'No update fields provided' }, 400);
  }

  updates.push('updated_at = ?');
  values.push(new Date().toISOString());
  values.push(previewId);

  await env.DB.prepare(`UPDATE previews SET ${updates.join(', ')} WHERE id = ?`).bind(...values).run();

  return json(request, env, { success: true });
}

export async function handleServePreview(path: string, env: AppEnv): Promise<Response> {
  const parts = path.replace(/^\/preview\//, '').split('/');
  const previewId = parts[0];
  let filepath = parts.slice(1).join('/') || '';
  if (!filepath || filepath.endsWith('/')) filepath += 'index.html';

  const normalized = filepath
    .split('/')
    .filter((s) => s !== '.' && s !== '..' && s !== '')
    .join('/');
  if (normalized !== filepath.replace(/^\/+/, '')) return new Response('Invalid path', { status: 400 });
  filepath = normalized;

  const preview = await env.DB.prepare('SELECT r2_prefix, status, entry_file FROM previews WHERE id = ?')
    .bind(previewId)
    .first();

  if (!preview) return new Response('Preview not found', { status: 404 });
  if (preview.status === 'stopped') return new Response('Preview has been stopped', { status: 410 });

  const r2Key = `${preview.r2_prefix}/${filepath}`;
  const object = await env.WORKSPACES.get(r2Key);

  if (!object) {
    const fallbackKey = `${preview.r2_prefix}/${preview.entry_file || 'index.html'}`;
    const fallback = await env.WORKSPACES.get(fallbackKey);
    if (!fallback) return new Response('File not found', { status: 404 });
    return new Response(fallback.body, {
      headers: { 'Content-Type': 'text/html', 'Cache-Control': 'no-cache' },
    });
  }

  const contentType = mimeTypeFromPath(filepath) || object.httpMetadata?.contentType || 'application/octet-stream';
  return new Response(object.body, {
    headers: { 'Content-Type': contentType, 'Cache-Control': 'no-cache' },
  });
}
