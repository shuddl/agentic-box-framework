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

function json(data: any, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
