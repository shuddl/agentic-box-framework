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

// Single-user: no multi-tenant auth needed
const OWNER_ID = 'owner';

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
        return json({ status: 'ok', timestamp: new Date().toISOString(), version: '2.0.0' });
      }

      // Goals (creates tasks under the hood)
      if (path === '/api/tasks' && request.method === 'POST') {
        return handleCreateGoal(request, env, ctx);
      }
      if (path === '/api/tasks' && request.method === 'GET') {
        return handleListGoals(env);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+$/) && request.method === 'GET') {
        return handleGetGoal(path.split('/').pop()!, env);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+$/) && request.method === 'DELETE') {
        return handleCancelGoal(path.split('/').pop()!, env);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/stream$/)) {
        return handleGoalStream(path.split('/')[3], env);
      }

      // Human tasks
      if (path === '/api/human-tasks' && request.method === 'GET') {
        return handleListHumanTasks(env);
      }
      if (path.match(/^\/api\/human-tasks\/[\w-]+\/complete$/) && request.method === 'POST') {
        return handleCompleteHumanTask(path.split('/')[3], env);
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
        return handleListWorkspaceFiles(env);
      }

      return json({ error: 'Not found' }, 404);
    } catch (error) {
      console.error('Error:', error);
      return json({ error: 'Internal server error', message: error instanceof Error ? error.message : 'Unknown' }, 500);
    }
  }
};

// === GOAL HANDLERS ===

async function handleCreateGoal(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const body = await request.json() as { instruction: string; title?: string; templateSlug?: string; inputs?: Record<string, unknown> };

  if (!body.instruction || body.instruction.length < 10) {
    return json({ error: 'Instruction must be at least 10 characters' }, 400);
  }

  const taskId = `task_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  await env.DB.prepare(`
    INSERT INTO tasks (id, user_id, title, description, status, input_data, created_at, artifacts, execution_log)
    VALUES (?, ?, ?, ?, 'pending', ?, ?, '[]', '[]')
  `).bind(taskId, OWNER_ID, body.title || body.instruction.slice(0, 50), body.instruction, JSON.stringify(body.inputs || {}), now).run();

  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);

  ctx.waitUntil(
    orchestrator.fetch(new Request('https://internal/start', {
      method: 'POST',
      body: JSON.stringify({ taskId, userId: OWNER_ID, instruction: body.instruction, inputs: body.inputs || {}, files: [], templateSlug: body.templateSlug })
    }))
  );

  return json({ id: taskId, status: 'pending', message: 'Task created and queued' }, 201);
}

async function handleListGoals(env: Env): Promise<Response> {
  const result = await env.DB.prepare(
    'SELECT id, title, status, current_step, total_steps, artifacts, llm_tokens_used, created_at, completed_at FROM tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT 50'
  ).bind(OWNER_ID).all();

  const tasks = result.results.map(r => ({
    id: r.id, title: r.title, status: r.status,
    currentStep: r.current_step, totalSteps: r.total_steps,
    artifacts: JSON.parse(r.artifacts as string || '[]'),
    tokensUsed: r.llm_tokens_used,
    createdAt: r.created_at, completedAt: r.completed_at
  }));

  return json({ tasks });
}

async function handleGetGoal(taskId: string, env: Env): Promise<Response> {
  const r = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?').bind(taskId).first();
  if (!r) return json({ error: 'Goal not found' }, 404);

  return json({
    id: r.id, title: r.title, description: r.description, status: r.status,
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

async function handleCancelGoal(taskId: string, env: Env): Promise<Response> {
  await env.DB.prepare('UPDATE tasks SET status = ? WHERE id = ?').bind('cancelled', taskId).run();
  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
  await orchestrator.fetch(new Request('https://internal/cancel', { method: 'POST' }));
  return json({ success: true });
}

async function handleGoalStream(taskId: string, env: Env): Promise<Response> {
  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
  return orchestrator.fetch(new Request('https://internal/stream'));
}

// === HUMAN TASK HANDLERS ===

async function handleListHumanTasks(env: Env): Promise<Response> {
  const result = await env.DB.prepare(
    "SELECT * FROM human_tasks WHERE status = ? ORDER BY CASE priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 END, created_at DESC"
  ).bind('pending').all();

  const tasks = result.results.map(r => ({
    id: r.id,
    goalId: r.goal_id,
    goalTitle: r.goal_title,
    task: r.task,
    reason: r.reason,
    context: r.context,
    afterCompletion: r.after_completion,
    priority: r.priority,
    timeSensitive: !!r.time_sensitive,
    status: r.status,
    createdAt: r.created_at,
  }));

  return json({ tasks });
}

async function handleCompleteHumanTask(taskId: string, env: Env): Promise<Response> {
  await env.DB.prepare(
    'UPDATE human_tasks SET status = ?, completed_at = ? WHERE id = ?'
  ).bind('completed', new Date().toISOString(), taskId).run();
  return json({ success: true });
}

// === TEMPLATE HANDLERS ===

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

// === FILE HANDLERS ===

async function handleFileUpload(request: Request, env: Env): Promise<Response> {
  const formData = await request.formData();
  const files = formData.getAll('files') as File[];
  const uploaded = [];

  for (const file of files) {
    const fileId = `file_${crypto.randomUUID().slice(0, 12)}`;
    const r2Key = `uploads/${OWNER_ID}/${fileId}/${file.name}`;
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

async function handleListWorkspaceFiles(env: Env): Promise<Response> {
  const list = await env.WORKSPACES.list({ prefix: `workspaces/${OWNER_ID}/`, limit: 100 });
  const files = list.objects.map(o => {
    const parts = o.key.split('/');
    return { id: o.key, filename: parts[parts.length - 1], taskId: parts[2], size: o.size, uploadedAt: o.uploaded.toISOString() };
  });
  return json({ files });
}

// === UTILS ===

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
