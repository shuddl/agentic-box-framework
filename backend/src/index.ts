// backend/src/index.ts
// AgentBox Engine - Main Worker Entry Point

import { TaskOrchestrator } from './orchestrator/TaskOrchestrator';

export interface Env {
  DB: D1Database;
  WORKSPACES: R2Bucket;
  TASK_ORCHESTRATOR: DurableObjectNamespace;
  ANTHROPIC_API_KEY: string;
  ENVIRONMENT: string;
}

export { TaskOrchestrator };

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-user-id',
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: corsHeaders });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    try {
      // Health
      if (path === '/api/health') {
        return json({ status: 'ok', timestamp: new Date().toISOString(), version: '1.0.0' });
      }

      // Tasks
      if (path === '/api/tasks' && request.method === 'POST') {
        return handleCreateTask(request, env, ctx);
      }
      if (path === '/api/tasks' && request.method === 'GET') {
        return handleListTasks(request, env);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+$/) && request.method === 'GET') {
        return handleGetTask(path.split('/').pop()!, env);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+$/) && request.method === 'DELETE') {
        return handleCancelTask(path.split('/').pop()!, env);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/stream$/)) {
        return handleTaskStream(path.split('/')[3], env);
      }

      // Templates
      if (path === '/api/templates' && request.method === 'GET') {
        return handleListTemplates(env);
      }
      if (path.match(/^\/api\/templates\/[\w-]+$/) && request.method === 'GET') {
        return handleGetTemplate(path.split('/').pop()!, env);
      }

      // Files
      if (path === '/api/files/upload' && request.method === 'POST') {
        return handleFileUpload(request, env);
      }
      if (path.match(/^\/api\/files\/[\w-]+$/) && request.method === 'GET') {
        return handleGetFile(path.split('/').pop()!, env);
      }
      if (path === '/api/workspace/files' && request.method === 'GET') {
        return handleListWorkspaceFiles(request, env);
      }

      // Waitlist
      if (path === '/api/waitlist' && request.method === 'POST') {
        return handleWaitlistSubmission(request, env);
      }
      if (path === '/api/waitlist' && request.method === 'GET') {
        return handleGetWaitlistStats(env);
      }

      // Previews API
      if (path === '/api/previews' && request.method === 'GET') {
        return handleListPreviews(request, env);
      }
      if (path.match(/^\/api\/previews\/[\w-]+$/) && request.method === 'GET') {
        return handleGetPreview(path.split('/').pop()!, env);
      }
      if (path.match(/^\/api\/previews\/[\w-]+$/) && request.method === 'DELETE') {
        return handleDeletePreview(path.split('/').pop()!, env);
      }
      if (path.match(/^\/api\/previews\/[\w-]+$/) && request.method === 'PATCH') {
        return handleUpdatePreview(path.split('/').pop()!, request, env);
      }

      // Preview serving (no auth - public by URL)
      if (path.match(/^\/preview\/[\w-]+/)) {
        return handleServePreview(path, env);
      }

      return json({ error: 'Not found' }, 404);
    } catch (error) {
      console.error('Error:', error);
      return json({ error: 'Internal server error', message: error instanceof Error ? error.message : 'Unknown' }, 500);
    }
  }
};

// === HANDLERS ===

async function handleCreateTask(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const body = await request.json() as { instruction: string; title?: string; templateSlug?: string; inputs?: Record<string, any> };
  
  if (!body.instruction || body.instruction.length < 10) {
    return json({ error: 'Instruction must be at least 10 characters' }, 400);
  }

  const userId = request.headers.get('x-user-id') || 'anonymous';
  const taskId = `task_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  await env.DB.prepare(`
    INSERT INTO tasks (id, user_id, title, description, status, input_data, created_at, artifacts, execution_log)
    VALUES (?, ?, ?, ?, 'pending', ?, ?, '[]', '[]')
  `).bind(taskId, userId, body.title || body.instruction.slice(0, 50), body.instruction, JSON.stringify(body.inputs || {}), now).run();

  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);

  ctx.waitUntil(
    orchestrator.fetch(new Request('https://internal/start', {
      method: 'POST',
      body: JSON.stringify({ taskId, userId, instruction: body.instruction, inputs: body.inputs || {}, files: [], templateSlug: body.templateSlug })
    }))
  );

  return json({ id: taskId, status: 'pending', message: 'Task created and queued' }, 201);
}

async function handleListTasks(request: Request, env: Env): Promise<Response> {
  const userId = request.headers.get('x-user-id') || 'anonymous';
  const url = new URL(request.url);
  const limit = parseInt(url.searchParams.get('limit') || '20');
  
  const result = await env.DB.prepare(
    'SELECT id, title, status, current_step, total_steps, artifacts, llm_tokens_used, created_at, completed_at FROM tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT ?'
  ).bind(userId, limit).all();
  
  const tasks = result.results.map(r => ({
    id: r.id, title: r.title, status: r.status,
    currentStep: r.current_step, totalSteps: r.total_steps,
    artifacts: JSON.parse(r.artifacts as string || '[]'),
    tokensUsed: r.llm_tokens_used,
    createdAt: r.created_at, completedAt: r.completed_at
  }));
  
  return json({ tasks });
}

async function handleGetTask(taskId: string, env: Env): Promise<Response> {
  const r = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
  if (!r) return json({ error: 'Task not found' }, 404);
  
  return json({
    id: r.id, userId: r.user_id, title: r.title, description: r.description, status: r.status,
    plan: JSON.parse(r.plan as string || 'null'),
    currentStep: r.current_step, totalSteps: r.total_steps,
    inputData: JSON.parse(r.input_data as string || '{}'),
    outputData: JSON.parse(r.output_data as string || 'null'),
    artifacts: JSON.parse(r.artifacts as string || '[]'),
    executionLog: JSON.parse(r.execution_log as string || '[]'),
    tokensUsed: r.llm_tokens_used, costCents: r.cost_cents,
    createdAt: r.created_at, startedAt: r.started_at, completedAt: r.completed_at,
    errorMessage: r.error_message
  });
}

async function handleCancelTask(taskId: string, env: Env): Promise<Response> {
  await env.DB.prepare('UPDATE tasks SET status = ? WHERE id = ?').bind('cancelled', taskId).run();
  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
  await orchestrator.fetch(new Request('https://internal/cancel', { method: 'POST' }));
  return json({ success: true });
}

async function handleTaskStream(taskId: string, env: Env): Promise<Response> {
  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
  return orchestrator.fetch(new Request('https://internal/stream'));
}

async function handleListTemplates(env: Env): Promise<Response> {
  const result = await env.DB.prepare('SELECT * FROM task_templates WHERE is_public = 1 ORDER BY usage_count DESC').all();
  const templates = result.results.map(r => ({
    id: r.id, name: r.name, slug: r.slug, category: r.category, description: r.description,
    inputSchema: JSON.parse(r.input_schema as string),
    estimatedSteps: r.estimated_steps, estimatedSeconds: r.estimated_seconds, usageCount: r.usage_count
  }));
  return json({ templates });
}

async function handleGetTemplate(slug: string, env: Env): Promise<Response> {
  const r = await env.DB.prepare('SELECT * FROM task_templates WHERE slug = ?').bind(slug).first();
  if (!r) return json({ error: 'Template not found' }, 404);
  return json({
    id: r.id, name: r.name, slug: r.slug, category: r.category, description: r.description,
    promptTemplate: r.prompt_template, inputSchema: JSON.parse(r.input_schema as string),
    estimatedSteps: r.estimated_steps, estimatedSeconds: r.estimated_seconds
  });
}

async function handleFileUpload(request: Request, env: Env): Promise<Response> {
  const userId = request.headers.get('x-user-id') || 'anonymous';
  const formData = await request.formData();
  const files = formData.getAll('files') as File[];
  const uploaded = [];
  
  for (const file of files) {
    const fileId = `file_${crypto.randomUUID().slice(0, 12)}`;
    const r2Key = `uploads/${userId}/${fileId}/${file.name}`;
    await env.WORKSPACES.put(r2Key, file.stream(), { httpMetadata: { contentType: file.type } });
    uploaded.push({ id: fileId, filename: file.name, mimeType: file.type, size: file.size, r2Key });
  }
  return json({ files: uploaded });
}

async function handleGetFile(fileId: string, env: Env): Promise<Response> {
  const list = await env.WORKSPACES.list({ prefix: '' });
  const file = list.objects.find(o => o.key.includes(fileId));
  if (!file) return json({ error: 'File not found' }, 404);
  
  const object = await env.WORKSPACES.get(file.key);
  if (!object) return json({ error: 'File not found' }, 404);
  
  return new Response(object.body, {
    headers: { 'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream', ...corsHeaders }
  });
}

async function handleListWorkspaceFiles(request: Request, env: Env): Promise<Response> {
  const userId = request.headers.get('x-user-id') || 'anonymous';
  const list = await env.WORKSPACES.list({ prefix: `workspaces/${userId}/`, limit: 100 });
  const files = list.objects.map(o => {
    const parts = o.key.split('/');
    return { id: o.key, filename: parts[parts.length - 1], taskId: parts[2], size: o.size, uploadedAt: o.uploaded.toISOString() };
  });
  return json({ files });
}

async function handleWaitlistSubmission(request: Request, env: Env): Promise<Response> {
  const data = await request.json() as { email: string; name?: string; company?: string; role?: string; primary_use_case?: string; current_tools?: string; task_volume?: string };
  if (!data.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
    return json({ error: 'Valid email required' }, 400);
  }
  const existing = await env.DB.prepare('SELECT id FROM waitlist WHERE email = ?').bind(data.email.toLowerCase()).first();
  if (existing) return json({ success: true, message: 'Already on waitlist', existing: true });
  
  await env.DB.prepare(`INSERT INTO waitlist (email, name, company, role, primary_use_case, current_tools, task_volume) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(data.email.toLowerCase(), data.name || null, data.company || null, data.role || null, data.primary_use_case || null, data.current_tools || null, data.task_volume || null).run();
  return json({ success: true, message: 'Added to waitlist' });
}

async function handleGetWaitlistStats(env: Env): Promise<Response> {
  const total = await env.DB.prepare('SELECT COUNT(*) as count FROM waitlist').first();
  const byUseCase = await env.DB.prepare('SELECT primary_use_case, COUNT(*) as count FROM waitlist WHERE primary_use_case IS NOT NULL GROUP BY primary_use_case').all();
  const recent = await env.DB.prepare('SELECT email, name, company, primary_use_case, created_at FROM waitlist ORDER BY created_at DESC LIMIT 10').all();
  return json({ total: total?.count || 0, byUseCase: byUseCase.results, recentSignups: recent.results });
}

// === PREVIEW HANDLERS ===

async function handleListPreviews(request: Request, env: Env): Promise<Response> {
  const userId = request.headers.get('x-user-id') || 'anonymous';
  const result = await env.DB.prepare(
    'SELECT id, task_id, name, status, framework, preview_url, file_manifest, created_at, updated_at FROM previews WHERE user_id = ? ORDER BY created_at DESC LIMIT 50'
  ).bind(userId).all();
  const previews = result.results.map(r => ({
    id: r.id, taskId: r.task_id, name: r.name, status: r.status, framework: r.framework,
    previewUrl: r.preview_url, files: JSON.parse(r.file_manifest as string || '[]'),
    createdAt: r.created_at, updatedAt: r.updated_at
  }));
  return json({ previews });
}

async function handleGetPreview(previewId: string, env: Env): Promise<Response> {
  const r = await env.DB.prepare('SELECT * FROM previews WHERE id = ?').bind(previewId).first();
  if (!r) return json({ error: 'Preview not found' }, 404);
  return json({
    id: r.id, taskId: r.task_id, userId: r.user_id, name: r.name, status: r.status,
    framework: r.framework, entryFile: r.entry_file, r2Prefix: r.r2_prefix,
    previewUrl: r.preview_url, buildLog: JSON.parse(r.build_log as string || '[]'),
    files: JSON.parse(r.file_manifest as string || '[]'),
    createdAt: r.created_at, updatedAt: r.updated_at, expiresAt: r.expires_at
  });
}

async function handleDeletePreview(previewId: string, env: Env): Promise<Response> {
  const r = await env.DB.prepare('SELECT r2_prefix, file_manifest FROM previews WHERE id = ?').bind(previewId).first();
  if (!r) return json({ error: 'Preview not found' }, 404);
  const files = JSON.parse(r.file_manifest as string || '[]') as string[];
  for (const file of files) {
    await env.WORKSPACES.delete(`${r.r2_prefix}/${file}`);
  }
  await env.DB.prepare('UPDATE previews SET status = ? WHERE id = ?').bind('stopped', previewId).run();
  return json({ success: true });
}

async function handleUpdatePreview(previewId: string, request: Request, env: Env): Promise<Response> {
  const body = await request.json() as { name?: string; status?: string };
  const r = await env.DB.prepare('SELECT id FROM previews WHERE id = ?').bind(previewId).first();
  if (!r) return json({ error: 'Preview not found' }, 404);
  const updates: string[] = [];
  const values: any[] = [];
  if (body.name) { updates.push('name = ?'); values.push(body.name); }
  if (body.status) { updates.push('status = ?'); values.push(body.status); }
  updates.push('updated_at = ?'); values.push(new Date().toISOString());
  values.push(previewId);
  await env.DB.prepare(`UPDATE previews SET ${updates.join(', ')} WHERE id = ?`).bind(...values).run();
  return json({ success: true });
}

async function handleServePreview(path: string, env: Env): Promise<Response> {
  const parts = path.replace(/^\/preview\//, '').split('/');
  const previewId = parts[0];
  let filepath = parts.slice(1).join('/') || '';
  if (!filepath || filepath.endsWith('/')) filepath += 'index.html';

  // Prevent path traversal attacks
  const normalized = filepath.split('/').filter(s => s !== '.' && s !== '..' && s !== '').join('/');
  if (normalized !== filepath.replace(/^\/+/, '')) return new Response('Invalid path', { status: 400 });
  filepath = normalized;

  const preview = await env.DB.prepare('SELECT r2_prefix, status, entry_file FROM previews WHERE id = ?').bind(previewId).first();
  if (!preview) return new Response('Preview not found', { status: 404 });
  if (preview.status === 'stopped') return new Response('Preview has been stopped', { status: 410 });

  const r2Key = `${preview.r2_prefix}/${filepath}`;
  const object = await env.WORKSPACES.get(r2Key);
  if (!object) {
    // Fallback to entry file for SPA routing
    const fallbackKey = `${preview.r2_prefix}/${preview.entry_file || 'index.html'}`;
    const fallback = await env.WORKSPACES.get(fallbackKey);
    if (!fallback) return new Response('File not found', { status: 404 });
    return new Response(fallback.body, { headers: { 'Content-Type': 'text/html', 'Cache-Control': 'no-cache' } });
  }

  const contentType = mimeTypeFromPath(filepath) || object.httpMetadata?.contentType || 'application/octet-stream';
  return new Response(object.body, { headers: { 'Content-Type': contentType, 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' } });
}

function mimeTypeFromPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() || '';
  const types: Record<string, string> = {
    html: 'text/html', css: 'text/css', js: 'application/javascript', json: 'application/json',
    svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', ico: 'image/x-icon',
    woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf',
  };
  return types[ext] || '';
}

function json(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
