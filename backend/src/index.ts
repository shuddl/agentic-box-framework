import { TaskOrchestrator } from './orchestrator/TaskOrchestrator';
import type { AppEnv, GoalType } from './env';
import { parseAllowedOrigins } from './env';
import { createRemoteJWKSet, jwtVerify } from 'jose';

export type Env = AppEnv;

export { TaskOrchestrator };

const CORS_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const CORS_HEADERS =
  'Content-Type, Authorization, x-user-id, cf-access-authenticated-user-email, cf-access-jwt-assertion';

interface RequestContext {
  userId: string;
}

type CheckpointMode = 'phase' | 'milestone';
type CommentIntent = 'note' | 'change_request';

interface AuthResult {
  ok: boolean;
  userId?: string;
  status?: number;
  error?: string;
}

const GOAL_TYPES: GoalType[] = ['build', 'grow', 'operate', 'custom'];
const CHECKPOINT_MODES: CheckpointMode[] = ['phase', 'milestone'];
const SECRET_PROVIDERS = ['anthropic', 'openai', 'github', 'stripe', 'resend'] as const;
type SecretProvider = (typeof SECRET_PROVIDERS)[number];
const ACCESS_CERTS_PATH = '/cdn-cgi/access/certs';
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return withCors(request, env, new Response(null, { status: 204 }));
    }

    const auth = await requireAuth(request, env, path);
    if (!auth.ok) {
      return json(request, env, { error: auth.error || 'Unauthorized' }, auth.status || 401);
    }

    const requestContext: RequestContext = { userId: auth.userId! };

    try {
      if (path === '/api/health') {
        return json(request, env, { status: 'ok', timestamp: new Date().toISOString(), version: '1.1.0' });
      }

      if (path === '/api/tasks' && request.method === 'POST') {
        return handleCreateTask(request, env, ctx, requestContext);
      }
      if (path === '/api/tasks' && request.method === 'GET') {
        return handleListTasks(request, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+$/) && request.method === 'GET') {
        return handleGetTask(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+$/) && request.method === 'DELETE') {
        return handleCancelTask(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/stream$/)) {
        return handleTaskStream(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/comments$/) && request.method === 'GET') {
        return handleListTaskComments(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/comments$/) && request.method === 'POST') {
        return handleCreateTaskComment(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/replan$/) && request.method === 'POST') {
        return handleTaskReplan(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/deliverables$/) && request.method === 'GET') {
        return handleListTaskDeliverables(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/agents$/) && request.method === 'GET') {
        return handleListTaskAgents(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/objective$/) && request.method === 'GET') {
        return handleListTaskObjectiveIterations(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators$/) && request.method === 'GET') {
        return handleListTaskCollaborators(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators$/) && request.method === 'POST') {
        return handleAddTaskCollaborator(request, path.split('/')[3], env, requestContext);
      }

      if (path === '/api/human-tasks' && request.method === 'GET') {
        return handleListHumanTasks(request, env, requestContext);
      }
      if (path.match(/^\/api\/human-tasks\/[\w-]+$/) && request.method === 'PATCH') {
        return handleUpdateHumanTask(request, path.split('/').pop()!, env, requestContext);
      }

      if (path === '/api/templates' && request.method === 'GET') {
        return handleListTemplates(request, env);
      }
      if (path.match(/^\/api\/templates\/[\w-]+$/) && request.method === 'GET') {
        return handleGetTemplate(request, path.split('/').pop()!, env);
      }

      if (path === '/api/files/upload' && request.method === 'POST') {
        return handleFileUpload(request, env, requestContext);
      }
      if (path.match(/^\/api\/files\/[\w-]+$/) && request.method === 'GET') {
        return handleGetFile(request, path.split('/').pop()!, env, requestContext);
      }
      if (path === '/api/workspace/files' && request.method === 'GET') {
        return handleListWorkspaceFiles(request, env, requestContext);
      }

      if (path === '/api/previews' && request.method === 'GET') {
        return handleListPreviews(request, env, requestContext);
      }
      if (path.match(/^\/api\/previews\/[\w-]+$/) && request.method === 'GET') {
        return handleGetPreview(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/previews\/[\w-]+$/) && request.method === 'DELETE') {
        return handleDeletePreview(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/previews\/[\w-]+$/) && request.method === 'PATCH') {
        return handleUpdatePreview(request, path.split('/').pop()!, request, env, requestContext);
      }
      if (path === '/api/secrets/status' && request.method === 'GET') {
        return handleGetSecretStatus(request, env, requestContext);
      }
      if (path === '/api/secrets' && request.method === 'POST') {
        return handleUpsertSecret(request, env, requestContext);
      }
      if (path.match(/^\/api\/secrets\/[\w-]+$/) && request.method === 'DELETE') {
        return handleDeleteSecret(request, path.split('/').pop()!, env, requestContext);
      }
      if (path.match(/^\/api\/sandboxes\/[^/]+\/status$/) && request.method === 'GET') {
        return handleSandboxStatus(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/sandboxes\/[^/]+\/reconcile$/) && request.method === 'POST') {
        return handleSandboxReconcile(request, path.split('/')[3], env, requestContext);
      }
      if (path.match(/^\/api\/sandboxes\/[\w-]+\/teardown$/) && request.method === 'POST') {
        return handleSandboxTeardown(request, path.split('/')[3], env, requestContext);
      }
      if (path === '/api/ops/synthetic-failure' && request.method === 'POST') {
        return handleSyntheticFailure(request, env, requestContext);
      }
      if (path === '/api/analytics/events' && request.method === 'POST') {
        return handleAnalyticsEvents(request, env, requestContext);
      }

      if (path.match(/^\/preview\/[\w-]+/)) {
        return handleServePreview(path, env);
      }

      return json(request, env, { error: 'Not found' }, 404);
    } catch (error) {
      console.error('request_error', {
        path,
        method: request.method,
        userId: requestContext.userId,
        error: error instanceof Error ? error.message : String(error),
      });
      return json(
        request,
        env,
        { error: 'Internal server error', message: error instanceof Error ? error.message : 'Unknown' },
        500
      );
    }
  },
};

async function handleCreateTask(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{
    instruction?: string;
    title?: string;
    templateSlug?: string;
    goalType?: GoalType;
    inputs?: Record<string, unknown>;
    checkpointMode?: CheckpointMode;
    requirements?: {
      providerKeysRequired?: string[];
      deployTarget?: 'cloudflare_managed';
      objective?: {
        metric?: string;
        targetValue?: number;
        unit?: string;
        deadlineDays?: number;
        successCriteria?: string;
      };
      agentSquad?: { enabled?: boolean; desiredAgents?: number };
      autonomousIteration?: { enabled?: boolean; maxCycles?: number };
    };
  }>(request);

  if (!body.instruction || body.instruction.trim().length < 10) {
    return json(request, env, { error: 'Instruction must be at least 10 characters' }, 400);
  }
  if (body.instruction.length > 5000) {
    return json(request, env, { error: 'Instruction must be 5000 characters or fewer' }, 400);
  }

  const title = (body.title || body.instruction.slice(0, 80)).trim();
  if (!title || title.length > 120) {
    return json(request, env, { error: 'Title must be 1-120 characters' }, 400);
  }

  const goalType = GOAL_TYPES.includes(body.goalType as GoalType) ? (body.goalType as GoalType) : 'custom';
  const checkpointMode = CHECKPOINT_MODES.includes(body.checkpointMode as CheckpointMode)
    ? (body.checkpointMode as CheckpointMode)
    : 'phase';
  const providerKeysRequired = (body.requirements?.providerKeysRequired || [])
    .map((value) => String(value).toLowerCase())
    .filter((value, i, list) => value && list.indexOf(value) === i);
  const invalidProviders = providerKeysRequired.filter(
    (provider) => !SECRET_PROVIDERS.includes(provider as SecretProvider)
  );
  if (invalidProviders.length > 0) {
    return json(
      request,
      env,
      { error: `Unsupported provider in requirements: ${invalidProviders.join(', ')}` },
      400
    );
  }
  const objectiveInput = body.requirements?.objective;
  const hasObjective = Boolean(
    objectiveInput &&
      typeof objectiveInput.metric === 'string' &&
      objectiveInput.metric.trim() &&
      Number.isFinite(Number(objectiveInput.targetValue))
  );
  if (objectiveInput && !hasObjective) {
    return json(request, env, { error: 'Objective requires metric and numeric targetValue' }, 400);
  }

  const objective = hasObjective
    ? {
        metric: objectiveInput!.metric!.trim().slice(0, 120),
        targetValue: Number(objectiveInput!.targetValue),
        unit: (objectiveInput!.unit || '').trim().slice(0, 32) || undefined,
        deadlineDays: Number.isFinite(Number(objectiveInput!.deadlineDays))
          ? Math.min(Math.max(Math.round(Number(objectiveInput!.deadlineDays)), 1), 365)
          : undefined,
        successCriteria: (objectiveInput!.successCriteria || '').trim().slice(0, 400) || undefined,
      }
    : undefined;
  if (objective && objective.targetValue <= 0) {
    return json(request, env, { error: 'Objective targetValue must be greater than 0' }, 400);
  }

  const agentSquad = {
    enabled: body.requirements?.agentSquad?.enabled === true,
    desiredAgents: Math.min(Math.max(Math.round(Number(body.requirements?.agentSquad?.desiredAgents || 1)), 1), 8),
  };
  const autonomousIterationInput = body.requirements?.autonomousIteration;
  const autonomousIteration = {
    enabled:
      objective !== undefined &&
      (autonomousIterationInput?.enabled === true || (autonomousIterationInput?.enabled !== false && Boolean(objective))),
    maxCycles: Math.min(Math.max(Math.round(Number(autonomousIterationInput?.maxCycles || 3)), 1), 12),
  };

  const requirements = {
    providerKeysRequired,
    deployTarget: body.requirements?.deployTarget || 'cloudflare_managed',
    objective,
    agentSquad,
    autonomousIteration,
  };

  const minuteWindow = new Date(Date.now() - 60_000).toISOString();
  const dayWindow = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const perMinute = await env.DB.prepare('SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND created_at >= ?')
    .bind(requestContext.userId, minuteWindow)
    .first<{ count: number }>();
  if ((perMinute?.count || 0) >= 5) {
    return json(request, env, { error: 'Rate limit exceeded: max 5 goals/minute' }, 429);
  }

  const perDay = await env.DB.prepare('SELECT COUNT(*) as count FROM tasks WHERE user_id = ? AND created_at >= ?')
    .bind(requestContext.userId, dayWindow)
    .first<{ count: number }>();
  if ((perDay?.count || 0) >= 200) {
    return json(request, env, { error: 'Rate limit exceeded: max 200 goals/day' }, 429);
  }

  const taskId = `task_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO tasks (id, user_id, goal_type, title, description, status, input_data, output_data, plan, current_step, total_steps, artifacts, execution_log, llm_tokens_used, checkpoint_mode, requirements_json, canonical_prd, active_phase, checkpoint_state, pending_comment_count, created_at, started_at, completed_at, error_message)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, '{}', NULL, 0, 0, '[]', '[]', 0, ?, ?, ?, 'define', 'idle', 0, ?, NULL, NULL, NULL)`
  )
    .bind(
      taskId,
      requestContext.userId,
      goalType,
      title,
      body.instruction,
      JSON.stringify(body.inputs || {}),
      checkpointMode,
      JSON.stringify(requirements),
      body.instruction,
      now
    )
    .run();

  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);

  ctx.waitUntil(
    orchestrator.fetch(
      new Request('https://internal/start', {
        method: 'POST',
        body: JSON.stringify({
          taskId,
          userId: requestContext.userId,
          instruction: body.instruction,
          goalType,
          inputs: body.inputs || {},
          checkpointMode,
          requirements,
          canonicalPrd: body.instruction,
          templateSlug: body.templateSlug,
        }),
      })
    )
  );

  return json(
    request,
    env,
    { id: taskId, status: 'pending', goalType, checkpointMode, requirements, message: 'Goal created and queued' },
    201
  );
}

async function handleListTasks(request: Request, env: Env, requestContext: RequestContext): Promise<Response> {
  const url = new URL(request.url);
  const rawLimit = parseInt(url.searchParams.get('limit') || '20', 10);
  const limit = Number.isNaN(rawLimit) ? 20 : Math.min(Math.max(rawLimit, 1), 100);

  const result = await env.DB.prepare(
    'SELECT id, user_id, goal_type, title, description, status, current_step, total_steps, artifacts, llm_tokens_used, checkpoint_mode, requirements_json, active_phase, checkpoint_state, pending_comment_count, created_at, updated_at, completed_at FROM tasks WHERE user_id = ? ORDER BY created_at DESC LIMIT ?'
  )
    .bind(requestContext.userId, limit)
    .all();

  const tasks = result.results.map((r) => ({
    id: r.id,
    userId: r.user_id,
    goalType: (r.goal_type as GoalType) || 'custom',
    title: r.title,
    description: r.description,
    status: r.status,
    currentStep: r.current_step,
    totalSteps: r.total_steps,
    artifacts: parseJson((r.artifacts as string) || '[]', []),
    tokensUsed: r.llm_tokens_used,
    checkpointMode: (r.checkpoint_mode as string) || 'phase',
    requirements: parseJson((r.requirements_json as string) || '{}', {}),
    activePhase: r.active_phase || 'define',
    checkpointState: r.checkpoint_state || 'idle',
    pendingCommentCount: r.pending_comment_count || 0,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    completedAt: r.completed_at,
  }));

  return json(request, env, { tasks });
}

async function handleGetTask(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const r = await env.DB.prepare('SELECT * FROM tasks WHERE id = ?')
    .bind(taskId)
    .first();
  if (!r) return json(request, env, { error: 'Task not found' }, 404);

  return json(request, env, {
    id: r.id,
    userId: r.user_id,
    goalType: (r.goal_type as GoalType) || 'custom',
    title: r.title,
    description: r.description,
    status: r.status,
    plan: parseJson((r.plan as string) || 'null', null),
    currentStep: r.current_step,
    totalSteps: r.total_steps,
    inputData: parseJson((r.input_data as string) || '{}', {}),
    outputData: parseJson((r.output_data as string) || 'null', null),
    artifacts: parseJson((r.artifacts as string) || '[]', []),
    executionLog: parseJson((r.execution_log as string) || '[]', []),
    tokensUsed: r.llm_tokens_used,
    costCents: r.cost_cents,
    checkpointMode: (r.checkpoint_mode as string) || 'phase',
    requirements: parseJson((r.requirements_json as string) || '{}', {}),
    canonicalPrd: r.canonical_prd || r.description,
    activePhase: r.active_phase || 'define',
    checkpointState: r.checkpoint_state || 'idle',
    pendingCommentCount: r.pending_comment_count || 0,
    createdAt: r.created_at,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    errorMessage: r.error_message,
  });
}

async function handleCancelTask(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const existing = await env.DB.prepare('SELECT id, status, checkpoint_state FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first<{ id: string; status: string; checkpoint_state: string }>();
  if (!existing) return json(request, env, { error: 'Task not found' }, 404);
  if (existing.status === 'executing' && existing.checkpoint_state !== 'awaiting_input') {
    return json(
      request,
      env,
      { error: 'Task cannot be cancelled mid-phase; wait for the next checkpoint.' },
      409
    );
  }

  await env.DB.prepare('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?')
    .bind('cancelled', new Date().toISOString(), taskId, requestContext.userId)
    .run();

  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
  await orchestrator.fetch(new Request('https://internal/cancel', { method: 'POST' }));

  return json(request, env, { success: true });
}

async function handleTaskStream(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const orchestratorId = env.TASK_ORCHESTRATOR.idFromName(taskId);
  const orchestrator = env.TASK_ORCHESTRATOR.get(orchestratorId);
  const streamResponse = await orchestrator.fetch(new Request('https://internal/stream', { headers: request.headers }));

  return withCors(
    request,
    env,
    new Response(streamResponse.body, {
      status: streamResponse.status,
      headers: streamResponse.headers,
    })
  );
}

async function handleListTaskComments(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    'SELECT id, task_id, user_id, message, intent, applied_at_checkpoint, created_at, updated_at FROM task_comments WHERE task_id = ? AND user_id = ? ORDER BY created_at ASC LIMIT 500'
  )
    .bind(taskId, requestContext.userId)
    .all();

  return json(request, env, {
    comments: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      message: row.message,
      intent: row.intent,
      appliedAtCheckpoint: row.applied_at_checkpoint,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

async function handleCreateTaskComment(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ message?: string; intent?: CommentIntent }>(request);
  const message = (body.message || '').trim();
  const intent: CommentIntent =
    body.intent === 'change_request' || body.intent === 'note' ? body.intent : 'note';

  if (!message || message.length < 3) {
    return json(request, env, { error: 'Comment message must be at least 3 characters' }, 400);
  }
  if (message.length > 4000) {
    return json(request, env, { error: 'Comment message must be 4000 characters or fewer' }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!existing) {
    const access = await resolveTaskAccess(env, taskId, requestContext.userId);
    if (!access || access.role === 'viewer') return json(request, env, { error: 'Task not found' }, 404);
  }

  const id = `cmt_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO task_comments (id, task_id, user_id, message, intent, applied_at_checkpoint, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?, ?)`
  )
    .bind(id, taskId, requestContext.userId, message, intent, now, now)
    .run();

  await env.DB.prepare(
    `UPDATE tasks
     SET pending_comment_count = (
       SELECT COUNT(*) FROM task_comments WHERE task_id = ? AND user_id = ? AND applied_at_checkpoint IS NULL
     ),
     updated_at = ?
     WHERE id = ? AND user_id = ?`
  )
    .bind(taskId, requestContext.userId, now, taskId, requestContext.userId)
    .run();

  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  await orchestrator.fetch(
    new Request('https://internal/comment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commentId: id, message, intent, userId: requestContext.userId, createdAt: now }),
    })
  );
  await logMetric(env, 'comment_queue_count', 1, { taskId, userId: requestContext.userId, intent });

  return json(request, env, { id, taskId, message, intent, createdAt: now }, 201);
}

async function handleTaskReplan(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ prdDelta?: string; applyAtCheckpoint?: boolean }>(request);
  const prdDelta = (body.prdDelta || '').trim();
  if (!prdDelta || prdDelta.length < 5) {
    return json(request, env, { error: 'PRD delta must be at least 5 characters' }, 400);
  }
  if (body.applyAtCheckpoint !== true) {
    return json(request, env, { error: 'applyAtCheckpoint must be true' }, 400);
  }

  const owner = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!owner) {
    const access = await resolveTaskAccess(env, taskId, requestContext.userId);
    if (!access || access.role === 'viewer') return json(request, env, { error: 'Task not found' }, 404);
  }

  const id = `cmt_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO task_comments (id, task_id, user_id, message, intent, applied_at_checkpoint, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'change_request', NULL, ?, ?)`
  )
    .bind(id, taskId, requestContext.userId, prdDelta, now, now)
    .run();

  await env.DB.prepare(
    `UPDATE tasks
     SET pending_comment_count = (
       SELECT COUNT(*) FROM task_comments WHERE task_id = ? AND user_id = ? AND applied_at_checkpoint IS NULL
     ),
     updated_at = ?
     WHERE id = ? AND user_id = ?`
  )
    .bind(taskId, requestContext.userId, now, taskId, requestContext.userId)
    .run();

  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  await orchestrator.fetch(
    new Request('https://internal/replan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commentId: id, prdDelta, userId: requestContext.userId, createdAt: now }),
    })
  );
  await logMetric(env, 'replan_apply_requested', 1, { taskId, userId: requestContext.userId });

  return json(request, env, { accepted: true, id, applyAtCheckpoint: true, queuedAt: now }, 202);
}

async function handleListTaskDeliverables(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const url = new URL(request.url);
  const type = (url.searchParams.get('type') || '').toLowerCase();
  const rawLimit = parseInt(url.searchParams.get('limit') || '30', 10);
  const limit = Number.isNaN(rawLimit) ? 30 : Math.min(Math.max(rawLimit, 1), 200);
  const cursor = url.searchParams.get('cursor');

  const task = await env.DB.prepare('SELECT id, artifacts FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first<{ id: string; artifacts: string }>();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const artifactRows = parseJson<Array<Record<string, unknown>>>(task.artifacts || '[]', [])
    .map((artifact) => ({
      id: String(artifact.id || ''),
      taskId,
      type: 'artifact' as const,
      filename: String(artifact.filename || 'artifact'),
      mimeType: String(artifact.mimeType || 'application/octet-stream'),
      size: Number(artifact.size || 0),
      r2Key: String(artifact.r2Key || ''),
      url: `${API_BASE_FROM_REQUEST(request)}/api/tasks/${taskId}`,
      status: 'ready',
      createdAt: String(artifact.createdAt || new Date().toISOString()),
    }))
    .filter((artifact) => artifact.id);

  const previewQuery = cursor
    ? env.DB.prepare(
        `SELECT id, task_id, name, status, framework, preview_url, updated_at, created_at
         FROM previews WHERE task_id = ? AND user_id = ? AND created_at < ?
         ORDER BY created_at DESC LIMIT ?`
      ).bind(taskId, requestContext.userId, cursor, limit)
    : env.DB.prepare(
        `SELECT id, task_id, name, status, framework, preview_url, updated_at, created_at
         FROM previews WHERE task_id = ? AND user_id = ?
         ORDER BY created_at DESC LIMIT ?`
      ).bind(taskId, requestContext.userId, limit);
  const previews = await previewQuery.all();
  const previewRows = previews.results.map((row) => ({
    id: row.id as string,
    taskId: row.task_id as string,
    type: 'preview' as const,
    filename: (row.name as string) || 'live-preview',
    mimeType: 'text/html',
    size: 0,
    r2Key: '',
    url: `${API_BASE_FROM_REQUEST(request)}${row.preview_url as string}`,
    status: row.status as string,
    framework: row.framework as string,
    createdAt: (row.created_at as string) || new Date().toISOString(),
    updatedAt: row.updated_at as string,
  }));

  let items = [...artifactRows, ...previewRows].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  if (type === 'preview' || type === 'artifact') {
    items = items.filter((item) => item.type === type);
  }
  items = items.slice(0, limit);

  const nextCursor = items.length === limit ? items[items.length - 1].createdAt : null;
  return json(request, env, { deliverables: items, nextCursor });
}

async function handleListHumanTasks(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const url = new URL(request.url);
  const status = url.searchParams.get('status');

  const baseSql =
    'SELECT ht.id, ht.goal_id, ht.goal_title, ht.task, ht.reason, ht.context, ht.after_completion, ht.priority, ht.time_sensitive, ht.status, ht.created_at, t.user_id FROM human_tasks ht LEFT JOIN tasks t ON t.id = ht.goal_id WHERE t.user_id = ?';

  const result = status
    ? await env.DB.prepare(`${baseSql} AND ht.status = ? ORDER BY ht.created_at DESC LIMIT 200`)
        .bind(requestContext.userId, status)
        .all()
    : await env.DB.prepare(`${baseSql} ORDER BY ht.created_at DESC LIMIT 200`).bind(requestContext.userId).all();

  const humanTasks = result.results.map((r) => ({
    id: r.id,
    goalId: r.goal_id,
    goalTitle: r.goal_title,
    task: r.task,
    reason: r.reason,
    context: r.context,
    afterCompletion: r.after_completion,
    priority: r.priority,
    timeSensitive: Boolean(r.time_sensitive),
    status: r.status,
    createdAt: r.created_at,
  }));

  return json(request, env, { humanTasks });
}

async function handleUpdateHumanTask(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ status?: 'pending' | 'completed' }>(request);
  if (!body.status || !['pending', 'completed'].includes(body.status)) {
    return json(request, env, { error: 'status must be pending or completed' }, 400);
  }

  const existing = await env.DB.prepare(
    'SELECT ht.id FROM human_tasks ht LEFT JOIN tasks t ON t.id = ht.goal_id WHERE ht.id = ? AND t.user_id = ?'
  )
    .bind(taskId, requestContext.userId)
    .first();

  if (!existing) return json(request, env, { error: 'Human task not found' }, 404);

  await env.DB.prepare('UPDATE human_tasks SET status = ?, completed_at = ? WHERE id = ?')
    .bind(body.status, body.status === 'completed' ? new Date().toISOString() : null, taskId)
    .run();

  return json(request, env, { success: true });
}

async function handleListTemplates(request: Request, env: Env): Promise<Response> {
  const result = await env.DB.prepare('SELECT * FROM task_templates WHERE is_public = 1 ORDER BY usage_count DESC').all();
  const templates = result.results.map((r) => ({
    id: r.id,
    name: r.name,
    slug: r.slug,
    category: r.category,
    description: r.description,
    inputSchema: parseJson(r.input_schema as string, {}),
    estimatedSteps: r.estimated_steps,
    estimatedSeconds: r.estimated_seconds,
    usageCount: r.usage_count,
  }));
  return json(request, env, { templates });
}

async function handleGetTemplate(request: Request, slug: string, env: Env): Promise<Response> {
  const r = await env.DB.prepare('SELECT * FROM task_templates WHERE slug = ?').bind(slug).first();
  if (!r) return json(request, env, { error: 'Template not found' }, 404);

  return json(request, env, {
    id: r.id,
    name: r.name,
    slug: r.slug,
    category: r.category,
    description: r.description,
    promptTemplate: r.prompt_template,
    inputSchema: parseJson(r.input_schema as string, {}),
    estimatedSteps: r.estimated_steps,
    estimatedSeconds: r.estimated_seconds,
  });
}

async function handleFileUpload(request: Request, env: Env, requestContext: RequestContext): Promise<Response> {
  const formData = await request.formData();
  const entries = formData.getAll('files') as unknown[];
  const files = entries.filter((entry) => typeof entry !== 'string') as Array<{
    name: string;
    type: string;
    size: number;
    stream: () => ReadableStream;
  }>;
  const uploaded: Array<Record<string, unknown>> = [];

  for (const file of files) {
    const fileId = `file_${crypto.randomUUID().slice(0, 12)}`;
    const r2Key = `uploads/${requestContext.userId}/${fileId}/${file.name}`;
    await env.WORKSPACES.put(r2Key, file.stream(), { httpMetadata: { contentType: file.type } });
    uploaded.push({ id: fileId, filename: file.name, mimeType: file.type, size: file.size, r2Key });
  }

  return json(request, env, { files: uploaded });
}

async function handleGetFile(
  request: Request,
  fileId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const list = await env.WORKSPACES.list({ prefix: `uploads/${requestContext.userId}/` });
  const file = list.objects.find((o) => o.key.includes(fileId));
  if (!file) return json(request, env, { error: 'File not found' }, 404);

  const object = await env.WORKSPACES.get(file.key);
  if (!object) return json(request, env, { error: 'File not found' }, 404);

  return withCors(
    request,
    env,
    new Response(object.body, {
      headers: { 'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream' },
    })
  );
}

async function handleListWorkspaceFiles(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const list = await env.WORKSPACES.list({ prefix: `workspaces/${requestContext.userId}/`, limit: 100 });
  const files = list.objects.map((o) => {
    const parts = o.key.split('/');
    return {
      id: o.key,
      filename: parts[parts.length - 1],
      taskId: parts[2],
      size: o.size,
      uploadedAt: o.uploaded.toISOString(),
    };
  });
  return json(request, env, { files });
}

async function handleListPreviews(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const result = await env.DB.prepare(
    'SELECT id, task_id, name, status, framework, preview_url, file_manifest, created_at, updated_at FROM previews WHERE user_id = ? ORDER BY created_at DESC LIMIT 50'
  )
    .bind(requestContext.userId)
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

async function handleGetPreview(
  request: Request,
  previewId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const r = await env.DB.prepare('SELECT * FROM previews WHERE id = ? AND user_id = ?')
    .bind(previewId, requestContext.userId)
    .first();
  if (!r) return json(request, env, { error: 'Preview not found' }, 404);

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

async function handleDeletePreview(
  request: Request,
  previewId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const r = await env.DB.prepare('SELECT r2_prefix, file_manifest FROM previews WHERE id = ? AND user_id = ?')
    .bind(previewId, requestContext.userId)
    .first();
  if (!r) return json(request, env, { error: 'Preview not found' }, 404);

  const files = parseJson<string[]>((r.file_manifest as string) || '[]', []);
  for (const file of files) {
    await env.WORKSPACES.delete(`${r.r2_prefix}/${file}`);
  }

  await env.DB.prepare('UPDATE previews SET status = ?, updated_at = ? WHERE id = ?')
    .bind('stopped', new Date().toISOString(), previewId)
    .run();

  return json(request, env, { success: true });
}

async function handleUpdatePreview(
  request: Request,
  previewId: string,
  bodyRequest: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ name?: string; status?: string }>(bodyRequest);
  const r = await env.DB.prepare('SELECT id FROM previews WHERE id = ? AND user_id = ?')
    .bind(previewId, requestContext.userId)
    .first();
  if (!r) return json(request, env, { error: 'Preview not found' }, 404);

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

async function handleGetSecretStatus(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const rows = await env.DB.prepare(
    'SELECT provider, updated_at, version FROM user_secret_profiles WHERE user_id = ? ORDER BY provider ASC'
  )
    .bind(requestContext.userId)
    .all();

  return json(request, env, {
    secrets: rows.results.map((row) => ({
      provider: row.provider,
      configured: true,
      updatedAt: row.updated_at,
      version: row.version || 1,
    })),
  });
}

async function handleUpsertSecret(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ provider?: string; value?: string }>(request);
  const provider = (body.provider || '').trim().toLowerCase();
  const value = body.value || '';

  if (!SECRET_PROVIDERS.includes(provider as SecretProvider)) {
    return json(request, env, { error: `provider must be one of: ${SECRET_PROVIDERS.join(', ')}` }, 400);
  }
  if (value.trim().length < 8) {
    return json(request, env, { error: 'Secret value appears invalid' }, 400);
  }

  const encrypted = await encryptSecret(value, env);
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO user_secret_profiles (user_id, provider, ciphertext, iv, version, updated_at)
     VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT(user_id, provider) DO UPDATE SET
       ciphertext = excluded.ciphertext,
       iv = excluded.iv,
       version = user_secret_profiles.version + 1,
       updated_at = excluded.updated_at`
  )
    .bind(requestContext.userId, provider, encrypted.ciphertext, encrypted.iv, now)
    .run();
  await logMetric(env, 'secret_upsert_count', 1, { provider, userId: requestContext.userId });

  return json(request, env, { provider, configured: true, updatedAt: now });
}

async function handleDeleteSecret(
  request: Request,
  providerPath: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const provider = providerPath.toLowerCase();
  if (!SECRET_PROVIDERS.includes(provider as SecretProvider)) {
    return json(request, env, { error: `provider must be one of: ${SECRET_PROVIDERS.join(', ')}` }, 400);
  }

  await env.DB.prepare('DELETE FROM user_secret_profiles WHERE user_id = ? AND provider = ?')
    .bind(requestContext.userId, provider)
    .run();
  await logMetric(env, 'secret_delete_count', 1, { provider, userId: requestContext.userId });

  return json(request, env, { provider, deleted: true });
}

async function handleSandboxStatus(
  request: Request,
  userIdPath: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const decodedUserId = decodeURIComponent(userIdPath);
  if (decodedUserId !== requestContext.userId) {
    return json(request, env, { error: 'Forbidden' }, 403);
  }

  const sandbox = await env.DB.prepare(
    'SELECT id, user_id, environment, namespace, status, metadata_json, created_at, updated_at FROM user_sandboxes WHERE user_id = ? AND environment = ? LIMIT 1'
  )
    .bind(requestContext.userId, env.ENVIRONMENT || 'production')
    .first();

  const orphanCountRow = await env.DB.prepare(
    `SELECT COUNT(*) as count
     FROM previews
     WHERE user_id = ? AND status = 'live' AND created_at < datetime('now', '-7 day')`
  )
    .bind(requestContext.userId)
    .first<{ count: number }>();

  return json(request, env, {
    sandbox: sandbox
      ? {
          id: sandbox.id,
          userId: sandbox.user_id,
          environment: sandbox.environment,
          namespace: sandbox.namespace,
          status: sandbox.status,
          metadata: parseJson((sandbox.metadata_json as string) || '{}', {}),
          createdAt: sandbox.created_at,
          updatedAt: sandbox.updated_at,
        }
      : null,
    monitoring: {
      orphanPreviewCount: orphanCountRow?.count || 0,
    },
  });
}

async function handleSandboxReconcile(
  request: Request,
  userIdPath: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const decodedUserId = decodeURIComponent(userIdPath);
  if (decodedUserId !== requestContext.userId) {
    return json(request, env, { error: 'Forbidden' }, 403);
  }

  const environment = env.ENVIRONMENT || 'production';
  const existing = await env.DB.prepare(
    'SELECT id, namespace, status FROM user_sandboxes WHERE user_id = ? AND environment = ? LIMIT 1'
  )
    .bind(requestContext.userId, environment)
    .first<{ id: string; namespace: string; status: string }>();

  if (existing) {
    await logSandboxEvent(env, requestContext.userId, existing.id, 'reconcile', 'ready', {
      namespace: existing.namespace,
      reason: 'already_exists',
    });
    return json(request, env, {
      sandboxId: existing.id,
      namespace: existing.namespace,
      status: existing.status,
      created: false,
    });
  }

  const sandboxId = `sbx_${crypto.randomUUID().slice(0, 12)}`;
  const namespace = `${environment}_${requestContext.userId.replace(/[^a-z0-9_-]/gi, '_').slice(0, 28)}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO user_sandboxes (id, user_id, environment, namespace, status, metadata_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'ready', ?, ?, ?)`
  )
    .bind(sandboxId, requestContext.userId, environment, namespace, JSON.stringify({ managed: true }), now, now)
    .run();
  await logSandboxEvent(env, requestContext.userId, sandboxId, 'reconcile', 'created', {
    namespace,
    environment,
  });

  return json(request, env, { sandboxId, namespace, status: 'ready', created: true });
}

async function handleSandboxTeardown(
  request: Request,
  sandboxId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const sandbox = await env.DB.prepare(
    'SELECT id, user_id, environment, namespace, status FROM user_sandboxes WHERE id = ? LIMIT 1'
  )
    .bind(sandboxId)
    .first<{ id: string; user_id: string; environment: string; namespace: string; status: string }>();
  if (!sandbox || sandbox.user_id !== requestContext.userId) {
    return json(request, env, { error: 'Sandbox not found' }, 404);
  }

  await env.DB.prepare('UPDATE user_sandboxes SET status = ?, updated_at = ? WHERE id = ?')
    .bind('teardown_requested', new Date().toISOString(), sandbox.id)
    .run();
  await logSandboxEvent(env, requestContext.userId, sandbox.id, 'teardown', 'requested', {
    namespace: sandbox.namespace,
  });

  return json(request, env, {
    sandboxId: sandbox.id,
    status: 'teardown_requested',
    message: 'Sandbox teardown recorded. Execute platform cleanup in operator workflow.',
  });
}

async function handleSyntheticFailure(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const token = request.headers.get('x-ops-token');
  if (!env.OPS_TRIGGER_TOKEN || token !== env.OPS_TRIGGER_TOKEN) {
    return json(request, env, { error: 'Not found' }, 404);
  }

  const body = await readJsonBody<{ mode?: 'log_only' | 'runtime_error'; detail?: string }>(request);
  const mode = body.mode || 'runtime_error';
  const detail = body.detail || 'Synthetic incident validation trigger';
  const eventId = `alert_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO alert_validation_events (id, environment, status, channel, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(
      eventId,
      env.ENVIRONMENT || 'production',
      mode === 'runtime_error' ? 'triggered' : 'logged',
      'cloudflare',
      JSON.stringify({ detail, requestedBy: requestContext.userId, mode }),
      now
    )
    .run();

  if (env.SLACK_ALERT_WEBHOOK) {
    await fetch(env.SLACK_ALERT_WEBHOOK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: `[agentbox synthetic alert] env=${env.ENVIRONMENT || 'production'} mode=${mode} id=${eventId} detail=${detail}`,
      }),
    }).catch(() => {
      // Slack integration is best-effort in synthetic mode.
    });
    await env.DB.prepare(
      'UPDATE alert_validation_events SET channel = ?, payload_json = ? WHERE id = ?'
    )
      .bind(
        'cloudflare+slack',
        JSON.stringify({ detail, requestedBy: requestContext.userId, mode, slackAttempted: true }),
        eventId
      )
      .run();
  }

  await logMetric(env, mode === 'runtime_error' ? 'synthetic_failure_triggered' : 'synthetic_failure_logged', 1, {
    environment: env.ENVIRONMENT || 'production',
  });

  if (mode === 'runtime_error') {
    console.error('synthetic_failure_triggered', { eventId, detail, requestedBy: requestContext.userId });
    return json(
      request,
      env,
      {
        eventId,
        status: 'triggered',
        detail,
        message: 'Synthetic runtime failure triggered for alert-path validation.',
      },
      500
    );
  }

  return json(request, env, {
    eventId,
    status: 'logged',
    detail,
    message: 'Synthetic alert event recorded without runtime failure.',
  });
}

async function handleAnalyticsEvents(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{ events?: Array<{ name?: string; properties?: Record<string, unknown> }> }>(request);
  const events = Array.isArray(body.events) ? body.events.slice(0, 50) : [];
  if (events.length === 0) return json(request, env, { error: 'events array is required' }, 400);

  const now = new Date().toISOString();
  for (const event of events) {
    const name = (event.name || '').trim();
    if (!name) continue;
    await env.DB.prepare(
      'INSERT INTO analytics_events (id, user_id, event_name, properties_json, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(
        `aev_${crypto.randomUUID().slice(0, 12)}`,
        requestContext.userId,
        name.slice(0, 120),
        JSON.stringify(event.properties || {}),
        now
      )
      .run();
  }

  return json(request, env, { accepted: events.length });
}

async function handleListTaskAgents(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, task_id, user_id, role, assigned_goal, status, sandbox_namespace, latest_output, metadata_json, created_at, updated_at
     FROM task_agents
     WHERE task_id = ?
     ORDER BY created_at ASC`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    agents: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      role: row.role,
      assignedGoal: row.assigned_goal,
      status: row.status,
      sandboxNamespace: row.sandbox_namespace,
      latestOutput: row.latest_output,
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

async function handleListTaskObjectiveIterations(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await resolveTaskAccess(env, taskId, requestContext.userId);
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, task_id, cycle_number, target_value, current_value, reached, summary, created_at
     FROM task_objective_iterations
     WHERE task_id = ?
     ORDER BY cycle_number DESC
     LIMIT 50`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    iterations: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      cycleNumber: row.cycle_number,
      targetValue: row.target_value,
      currentValue: row.current_value,
      reached: Boolean(row.reached),
      summary: row.summary,
      createdAt: row.created_at,
    })),
  });
}

async function handleListTaskCollaborators(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const owner = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!owner) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    'SELECT id, task_id, user_id, role, created_at FROM task_collaborators WHERE task_id = ? ORDER BY created_at ASC'
  )
    .bind(taskId)
    .all();

  return json(request, env, {
    collaborators: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      role: row.role,
      createdAt: row.created_at,
    })),
  });
}

async function handleAddTaskCollaborator(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const owner = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, requestContext.userId)
    .first();
  if (!owner) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{ userId?: string; role?: 'viewer' | 'editor' }>(request);
  const collaboratorId = (body.userId || '').trim().toLowerCase();
  const role = body.role === 'editor' ? 'editor' : 'viewer';
  if (!collaboratorId) return json(request, env, { error: 'userId is required' }, 400);

  await env.DB.prepare(
    `INSERT INTO task_collaborators (id, task_id, user_id, role, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(task_id, user_id) DO UPDATE SET role = excluded.role`
  )
    .bind(`col_${crypto.randomUUID().slice(0, 12)}`, taskId, collaboratorId, role, new Date().toISOString())
    .run();

  return json(request, env, { taskId, userId: collaboratorId, role, added: true }, 201);
}

async function handleServePreview(path: string, env: Env): Promise<Response> {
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

async function requireAuth(request: Request, env: Env, path: string): Promise<AuthResult> {
  if (path === '/api/health' || path.startsWith('/preview/')) {
    return { ok: true, userId: 'public' };
  }

  const devBypass = env.DEV_BYPASS_AUTH === 'true';
  if (devBypass) {
    return { ok: true, userId: request.headers.get('x-user-id') || 'dev-user' };
  }

  const requireAccess = env.REQUIRE_CLOUDFLARE_ACCESS !== 'false';
  if (requireAccess) {
    return verifyCloudflareAccessJwt(request, env);
  }

  const fallbackUserId = request.headers.get('x-user-id');
  if (!fallbackUserId) {
    return { ok: false, status: 401, error: 'Missing user identity' };
  }
  return { ok: true, userId: fallbackUserId };
}

async function verifyCloudflareAccessJwt(request: Request, env: Env): Promise<AuthResult> {
  const token = request.headers.get('cf-access-jwt-assertion');
  const accessEmailHeader = request.headers.get('cf-access-authenticated-user-email');

  if (!token) {
    return { ok: false, status: 401, error: 'Missing Cloudflare Access JWT assertion' };
  }
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUDIENCE) {
    return { ok: false, status: 500, error: 'Missing Access verification configuration' };
  }

  try {
    const certsUrl = `https://${env.ACCESS_TEAM_DOMAIN}${ACCESS_CERTS_PATH}`;
    const jwks = getJwksResolver(certsUrl);
    const verifyOptions: Parameters<typeof jwtVerify>[2] = {
      audience: env.ACCESS_AUDIENCE,
    };
    if (env.ACCESS_ISSUER) verifyOptions.issuer = env.ACCESS_ISSUER;

    const { payload } = await jwtVerify(token, jwks, verifyOptions);

    const payloadEmail = typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
    const headerEmail = accessEmailHeader ? accessEmailHeader.toLowerCase() : null;

    if (headerEmail && payloadEmail && headerEmail !== payloadEmail) {
      return { ok: false, status: 401, error: 'Access identity mismatch' };
    }

    const userId =
      payloadEmail ||
      headerEmail ||
      (typeof payload.sub === 'string' ? payload.sub.toLowerCase() : null);

    if (!userId) {
      return { ok: false, status: 401, error: 'Unable to resolve Access identity' };
    }

    return { ok: true, userId };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid Access token';
    console.error('access_jwt_verification_failed', { message });
    return { ok: false, status: 401, error: 'Invalid Cloudflare Access token' };
  }
}

function getJwksResolver(certsUrl: string) {
  let resolver = jwksCache.get(certsUrl);
  if (!resolver) {
    resolver = createRemoteJWKSet(new URL(certsUrl));
    jwksCache.set(certsUrl, resolver);
  }
  return resolver;
}

function withCors(request: Request, env: Env, response: Response): Response {
  const headers = new Headers(response.headers);
  const origin = request.headers.get('Origin');
  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);

  if (origin && allowedOrigins.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  } else if (allowedOrigins.length > 0) {
    headers.set('Access-Control-Allow-Origin', allowedOrigins[0]);
  }

  headers.set('Vary', 'Origin');
  headers.set('Access-Control-Allow-Methods', CORS_METHODS);
  headers.set('Access-Control-Allow-Headers', CORS_HEADERS);

  return new Response(response.body, { status: response.status, headers });
}

function json(request: Request, env: Env, data: unknown, status = 200): Response {
  return withCors(
    request,
    env,
    new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  );
}

function API_BASE_FROM_REQUEST(request: Request): string {
  const url = new URL(request.url);
  return `${url.protocol}//${url.host}`;
}

async function readJsonBody<T>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new Error('Invalid JSON request body');
  }
}

async function encryptSecret(
  plaintext: string,
  env: Env
): Promise<{ ciphertext: string; iv: string }> {
  const key = await importSecretsKey(env);
  const ivBytes = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ivBytes }, key, encoded);
  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(ivBytes),
  };
}

export async function decryptSecret(
  ciphertext: string,
  iv: string,
  env: Env
): Promise<string> {
  const key = await importSecretsKey(env);
  const cipherBytes = base64ToBytes(ciphertext);
  const ivBytes = base64ToBytes(iv);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBytes }, key, cipherBytes);
  return new TextDecoder().decode(decrypted);
}

async function importSecretsKey(env: Env): Promise<CryptoKey> {
  if (!env.SECRETS_ENCRYPTION_KEY) {
    throw new Error('Missing SECRETS_ENCRYPTION_KEY');
  }
  const raw = new TextEncoder().encode(env.SECRETS_ENCRYPTION_KEY);
  const digest = await crypto.subtle.digest('SHA-256', raw);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function base64ToBytes(input: string): Uint8Array {
  const binary = atob(input);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function resolveTaskAccess(
  env: Env,
  taskId: string,
  userId: string
): Promise<{ role: 'owner' | 'editor' | 'viewer' } | null> {
  const owner = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, userId)
    .first();
  if (owner) return { role: 'owner' };

  const collaborator = await env.DB.prepare('SELECT role FROM task_collaborators WHERE task_id = ? AND user_id = ?')
    .bind(taskId, userId)
    .first<{ role: 'viewer' | 'editor' }>();
  if (!collaborator) return null;
  if (collaborator.role === 'editor') return { role: 'editor' };
  return { role: 'viewer' };
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function logMetric(
  env: Env,
  metricName: string,
  metricValue: number,
  dimensions: Record<string, unknown>
): Promise<void> {
  try {
    await env.DB.prepare(
      'INSERT INTO operational_metrics (id, metric_name, metric_value, dimensions_json, created_at) VALUES (?, ?, ?, ?, ?)'
    )
      .bind(
        `met_${crypto.randomUUID().slice(0, 12)}`,
        metricName,
        metricValue,
        JSON.stringify(dimensions),
        new Date().toISOString()
      )
      .run();
  } catch (error) {
    console.warn('metric_log_failed', { metricName, error: error instanceof Error ? error.message : String(error) });
  }
}

async function logSandboxEvent(
  env: Env,
  userId: string,
  sandboxId: string | null,
  eventName: string,
  status: string,
  details: Record<string, unknown>
): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO sandbox_lifecycle_events (id, sandbox_id, user_id, event_name, status, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        `sbe_${crypto.randomUUID().slice(0, 12)}`,
        sandboxId,
        userId,
        eventName,
        status,
        JSON.stringify(details),
        new Date().toISOString()
      )
      .run();
  } catch (error) {
    console.warn('sandbox_event_log_failed', { eventName, error: error instanceof Error ? error.message : String(error) });
  }
}
