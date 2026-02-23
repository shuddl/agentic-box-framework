import { TaskOrchestrator } from './orchestrator/TaskOrchestrator';
import type { AppEnv, GoalType } from './env';
import { parseAllowedOrigins, resolveAllowedOrigin } from './env';
import { handleStage2Route } from './stage2/routes';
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
type TaskAccessRole = 'owner' | 'editor' | 'viewer';
type CollaboratorInviteStatus = 'pending' | 'accepted' | 'revoked' | 'expired';

interface AuthResult {
  ok: boolean;
  userId?: string;
  status?: number;
  error?: string;
}

const GOAL_TYPES: GoalType[] = ['build', 'grow', 'operate', 'custom'];
const CHECKPOINT_MODES: CheckpointMode[] = ['phase', 'milestone'];
const FOUNDATION_STATUSES: FoundationPackStatus[] = ['drafting', 'needs_review', 'approved', 'superseded'];
const SECRET_PROVIDERS = ['anthropic', 'openai', 'github', 'stripe', 'resend'] as const;
const ANALYTICS_FUNNEL_STEPS = [
  'goal_created',
  'goal_stream_connected',
  'deliverable_preview_opened',
  'human_task_completed',
  'goal_completed',
] as const;
type SecretProvider = (typeof SECRET_PROVIDERS)[number];
const TASK_ROLE_RANK: Record<TaskAccessRole, number> = {
  owner: 3,
  editor: 2,
  viewer: 1,
};
const ACCESS_CERTS_PATH = '/cdn-cgi/access/certs';
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      const url = new URL(request.url);
      const path = url.pathname;
      let requestContext: RequestContext = { userId: 'unknown' };

      if (request.method === 'OPTIONS') {
        return withCors(request, env, new Response(null, { status: 204 }));
      }

      try {
        const auth = await requireAuth(request, env, path);
        if (!auth.ok) {
          return json(request, env, { error: auth.error || 'Unauthorized' }, auth.status || 401);
        }
        requestContext = { userId: auth.userId! };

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
        if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/invites$/) && request.method === 'GET') {
          return handleListTaskCollaboratorInvites(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/invites$/) && request.method === 'POST') {
          return handleCreateTaskCollaboratorInvite(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/invites\/[^/]+\/accept$/) && request.method === 'POST') {
          return handleAcceptTaskCollaboratorInvite(request, path.split('/')[3], decodeURIComponent(path.split('/')[6]), env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/invites\/[^/]+\/revoke$/) && request.method === 'POST') {
          return handleRevokeTaskCollaboratorInvite(request, path.split('/')[3], decodeURIComponent(path.split('/')[6]), env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/collaborators\/[^/]+$/) && request.method === 'DELETE') {
          return handleRemoveTaskCollaborator(request, path.split('/')[3], decodeURIComponent(path.split('/')[5]), env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/graph$/) && request.method === 'GET') {
          return handleGetTaskGraph(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/graph\/decompose$/) && request.method === 'POST') {
          return handleDecomposeTaskGraph(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/capability-graph$/) && request.method === 'GET') {
          return handleGetCapabilityGraph(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/capability-graph\/compile$/) && request.method === 'POST') {
          return handleCompileCapabilityGraph(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/capability-graph\/[^/]+\/retry$/) && request.method === 'POST') {
          return handleRetryCapabilityNode(
            request,
            path.split('/')[3],
            decodeURIComponent(path.split('/')[5]),
            env,
            requestContext
          );
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/artifacts\/[^/]+\/evaluations$/) && request.method === 'GET') {
          return handleGetArtifactEvaluations(
            request,
            path.split('/')[3],
            decodeURIComponent(path.split('/')[5]),
            env,
            requestContext
          );
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/agents\/[^/]+\/runtime$/) && request.method === 'GET') {
          return handleGetAgentRuntime(
            request,
            path.split('/')[3],
            decodeURIComponent(path.split('/')[5]),
            env,
            requestContext
          );
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/agents\/[^/]+\/runtime\/policy$/) && request.method === 'POST') {
          return handleUpsertAgentRuntimePolicy(
            request,
            path.split('/')[3],
            decodeURIComponent(path.split('/')[5]),
            env,
            requestContext
          );
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/memory$/) && request.method === 'GET') {
          return handleListTaskAgentMemory(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/memory$/) && request.method === 'POST') {
          return handleUpsertTaskAgentMemory(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/messages$/) && request.method === 'GET') {
          return handleListTaskMessages(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/messages$/) && request.method === 'POST') {
          return handleCreateTaskMessage(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/coordinator$/) && request.method === 'GET') {
          return handleGetTaskCoordinator(request, path.split('/')[3], env, requestContext);
        }
        if (path.match(/^\/api\/tasks\/[\w-]+\/costs$/) && request.method === 'GET') {
          return handleGetTaskCosts(request, path.split('/')[3], env, requestContext);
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
      if (path === '/api/secrets/audit' && request.method === 'GET') {
        return handleGetSecretAuditEvents(request, env, requestContext);
      }
      if (path === '/api/secrets/audit/export' && request.method === 'GET') {
        return handleExportSecretAuditEvents(request, env, requestContext);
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
      if (path === '/api/ops/metrics/runtime-parity' && request.method === 'GET') {
        return handleRuntimeParityMetrics(request, env);
      }
      if (path === '/api/ops/metrics/reliability' && request.method === 'GET') {
        return handleReliabilityMetrics(request, env);
      }
      if (path === '/api/analytics/events' && request.method === 'POST') {
        return handleAnalyticsEvents(request, env, requestContext);
      }
      if (path === '/api/analytics/funnel' && request.method === 'GET') {
        return handleAnalyticsFunnel(request, env, requestContext);
      }
      if (path === '/api/analytics/retention' && request.method === 'GET') {
        return handleAnalyticsRetention(request, env, requestContext);
      }
      if (path === '/api/analytics/errors' && request.method === 'GET') {
        return handleAnalyticsErrors(request, env, requestContext);
      }

      const stage2Response = await handleStage2Route(request, env, requestContext);
      if (stage2Response) {
        return withCors(request, env, stage2Response);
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
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error('fatal_request_error', {
        method: request.method,
        url: request.url,
        message,
      });

      const headers = new Headers({ 'Content-Type': 'application/json' });
      const origin = request.headers.get('Origin');
      const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
      const resolvedOrigin = resolveAllowedOrigin(origin, allowedOrigins) || '*';
      headers.set('Access-Control-Allow-Origin', resolvedOrigin);
      headers.set('Vary', 'Origin');
      headers.set('Access-Control-Allow-Methods', CORS_METHODS);
      headers.set('Access-Control-Allow-Headers', CORS_HEADERS);

      return new Response(
        JSON.stringify({ error: 'Internal server error', message: 'Fatal request failure' }),
        { status: 500, headers }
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

  const foundationDraft = buildFoundationDraft(body.instruction, title);
  const foundationPackId = `fp_${crypto.randomUUID().slice(0, 12)}`;
  await env.DB.prepare(
    `INSERT INTO foundation_packs (id, task_id, user_id, status, objective_statement, assumptions_json, constraints_json, scope_boundaries_json, acceptance_criteria_json, risk_register_json, execution_strategy_summary, revision_count, approved_at, created_at, updated_at)
     VALUES (?, ?, ?, 'needs_review', ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`
  )
    .bind(
      foundationPackId,
      taskId,
      requestContext.userId,
      foundationDraft.objectiveStatement,
      JSON.stringify(foundationDraft.assumptions),
      JSON.stringify(foundationDraft.constraints),
      JSON.stringify(foundationDraft.scopeBoundaries),
      JSON.stringify(foundationDraft.acceptanceCriteria),
      JSON.stringify(foundationDraft.riskRegister),
      foundationDraft.executionStrategySummary,
      now,
      now
    )
    .run()
    .catch(() => null);

  await env.DB.prepare(
    `INSERT INTO foundation_pack_events (id, foundation_pack_id, task_id, user_id, from_status, to_status, note, metadata_json, created_at)
     VALUES (?, ?, ?, ?, NULL, 'needs_review', ?, '{}', ?)`
  )
    .bind(
      `fpe_${crypto.randomUUID().slice(0, 12)}`,
      foundationPackId,
      taskId,
      requestContext.userId,
      'Foundation pack drafted from first instruction.',
      now
    )
    .run()
    .catch(() => null);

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
    `SELECT
       id,
       user_id,
       goal_type,
       title,
       description,
       status,
       current_step,
       total_steps,
       artifacts,
       llm_tokens_used,
       checkpoint_mode,
       requirements_json,
       active_phase,
       checkpoint_state,
       pending_comment_count,
       (
         SELECT status
         FROM foundation_packs fp
         WHERE fp.task_id = tasks.id AND fp.status <> 'superseded'
         ORDER BY fp.updated_at DESC
         LIMIT 1
       ) as foundation_status,
       (
         SELECT id
         FROM foundation_packs fp
         WHERE fp.task_id = tasks.id AND fp.status <> 'superseded'
         ORDER BY fp.updated_at DESC
         LIMIT 1
       ) as foundation_pack_id,
       (
         SELECT status
         FROM task_outcomes to2
         WHERE to2.task_id = tasks.id
         ORDER BY to2.updated_at DESC
         LIMIT 1
       ) as outcome_status,
       (
         SELECT id
         FROM task_outcomes to2
         WHERE to2.task_id = tasks.id
         ORDER BY to2.updated_at DESC
         LIMIT 1
       ) as outcome_id,
       created_at,
       updated_at,
       completed_at
     FROM tasks
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?`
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
    foundationStatus: (r.foundation_status as FoundationPackStatus) || 'needs_review',
    foundationPackId: r.foundation_pack_id || null,
    outcomeStatus: (r.outcome_status as string) || null,
    outcomeId: r.outcome_id || null,
    runtimeVersion: 'v1',
    source: 'legacy',
    eventSequence: null,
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

  const foundationRow = await getLatestFoundationPack(env, taskId);
  const outcomeRow = await env.DB
    .prepare('SELECT id, status, accepted_at, completed_at FROM task_outcomes WHERE task_id = ? ORDER BY updated_at DESC LIMIT 1')
    .bind(taskId)
    .first<{ id: string; status: string; accepted_at: string | null; completed_at: string | null }>()
    .catch(() => null);

  let runtimeVersion: 'v1' | 'v2' = 'v1';
  let source: 'legacy' | 'runtime_v2' = 'legacy';
  let eventSequence: number | null = null;
  let status = String(r.status || 'pending');
  let currentStep = Number(r.current_step || 0);
  let totalSteps = Number(r.total_steps || 0);
  let checkpointState = String(r.checkpoint_state || 'idle');

  const readMode = resolveRuntimeV2ReadMode(env.RUNTIME_V2_READ_MODE);
  if (readMode !== 'off') {
    const runtimeRow = await env.DB
      .prepare(
        'SELECT sequence, status, checkpoint_state, current_step, total_steps FROM runtime_task_state_v2 WHERE task_id = ?'
      )
      .bind(taskId)
      .first<{
        sequence: number;
        status: string;
        checkpoint_state: string;
        current_step: number;
        total_steps: number;
      }>()
      .catch(() => null);

    if (runtimeRow) {
      const shouldUseV2 =
        readMode === 'full' || (readMode === 'canary' && shouldUseRuntimeV2Canary(taskId));

      if (shouldUseV2) {
        runtimeVersion = 'v2';
        source = 'runtime_v2';
        eventSequence = Number(runtimeRow.sequence) || 0;
        status = String(runtimeRow.status || status);
        currentStep = Number(runtimeRow.current_step ?? currentStep);
        totalSteps = Number(runtimeRow.total_steps ?? totalSteps);
        checkpointState = String(runtimeRow.checkpoint_state || checkpointState);
      } else if (readMode === 'shadow') {
        const mismatch =
          String(runtimeRow.status || '') !== status ||
          Number(runtimeRow.current_step) !== currentStep ||
          Number(runtimeRow.total_steps) !== totalSteps ||
          String(runtimeRow.checkpoint_state || '') !== checkpointState;
        if (mismatch) {
          await logMetric(env, 'runtime_parity_shadow_mismatch_count', 1, {
            taskId,
            runtimeStatus: runtimeRow.status,
            legacyStatus: status,
            runtimeSequence: runtimeRow.sequence,
          });
        }
      }
    }
  }

  return json(request, env, {
    id: r.id,
    userId: r.user_id,
    goalType: (r.goal_type as GoalType) || 'custom',
    title: r.title,
    description: r.description,
    status,
    plan: parseJson((r.plan as string) || 'null', null),
    currentStep,
    totalSteps,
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
    checkpointState,
    pendingCommentCount: r.pending_comment_count || 0,
    foundationPackId: foundationRow?.id || null,
    foundationStatus: (foundationRow?.status as FoundationPackStatus) || 'needs_review',
    foundationApprovedAt: foundationRow?.approved_at || null,
    outcomeId: outcomeRow?.id || null,
    outcomeStatus: outcomeRow?.status || null,
    outcomeAcceptedAt: outcomeRow?.accepted_at || null,
    outcomeCompletedAt: outcomeRow?.completed_at || null,
    runtimeVersion,
    source,
    eventSequence,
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
    'SELECT id, task_id, user_id, message, intent, applied_at_checkpoint, created_at, updated_at FROM task_comments WHERE task_id = ? ORDER BY created_at ASC LIMIT 500'
  )
    .bind(taskId)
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
       SELECT COUNT(*) FROM task_comments WHERE task_id = ? AND applied_at_checkpoint IS NULL
     ),
     updated_at = ?
     WHERE id = ?`
  )
    .bind(taskId, now, taskId)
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
       SELECT COUNT(*) FROM task_comments WHERE task_id = ? AND applied_at_checkpoint IS NULL
     ),
     updated_at = ?
     WHERE id = ?`
  )
    .bind(taskId, now, taskId)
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

  const task = await env.DB.prepare('SELECT id, artifacts FROM tasks WHERE id = ?')
    .bind(taskId)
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
         FROM previews WHERE task_id = ? AND created_at < ?
         ORDER BY created_at DESC LIMIT ?`
      ).bind(taskId, cursor, limit)
    : env.DB.prepare(
        `SELECT id, task_id, name, status, framework, preview_url, updated_at, created_at
         FROM previews WHERE task_id = ?
         ORDER BY created_at DESC LIMIT ?`
      ).bind(taskId, limit);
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
    'SELECT ht.id, ht.goal_id, ht.goal_title, ht.task, ht.reason, ht.context, ht.after_completion, ht.priority, ht.time_sensitive, ht.status, ht.created_at, t.user_id FROM human_tasks ht LEFT JOIN tasks t ON t.id = ht.goal_id LEFT JOIN task_collaborators tc ON tc.task_id = ht.goal_id AND tc.user_id = ? WHERE t.user_id = ? OR tc.user_id = ?';

  const result = status
    ? await env.DB.prepare(`${baseSql} AND ht.status = ? ORDER BY ht.created_at DESC LIMIT 200`)
        .bind(requestContext.userId, requestContext.userId, requestContext.userId, status)
        .all()
    : await env.DB.prepare(`${baseSql} ORDER BY ht.created_at DESC LIMIT 200`)
        .bind(requestContext.userId, requestContext.userId, requestContext.userId)
        .all();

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
    'SELECT ht.id, ht.goal_id FROM human_tasks ht WHERE ht.id = ?'
  )
    .bind(taskId)
    .first<{ id: string; goal_id: string }>();

  if (!existing) return json(request, env, { error: 'Human task not found' }, 404);
  const access = await requireTaskAccessRole(env, existing.goal_id, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Human task not found' }, 404);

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

async function handleGetPreview(
  request: Request,
  previewId: string,
  env: Env,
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

async function handleDeletePreview(
  request: Request,
  previewId: string,
  env: Env,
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

async function handleUpdatePreview(
  request: Request,
  previewId: string,
  bodyRequest: Request,
  env: Env,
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
  await logSecretAuditEvent(env, requestContext.userId, provider, 'upserted', { source: 'api' });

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
  await logSecretAuditEvent(env, requestContext.userId, provider, 'deleted', { source: 'api' });

  return json(request, env, { provider, deleted: true });
}

async function handleGetSecretAuditEvents(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const rawLimit = Number(new URL(request.url).searchParams.get('limit') || '30');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 200) : 30;

  const rows = await env.DB.prepare(
    `SELECT id, provider, action, metadata_json, created_at
     FROM secret_audit_events
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?`
  )
    .bind(requestContext.userId, limit)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    events: rows.results.map((row) => ({
      id: row.id,
      provider: row.provider,
      action: row.action,
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
    })),
  });
}

async function handleExportSecretAuditEvents(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const rawLimit = Number(new URL(request.url).searchParams.get('limit') || '500');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 5000) : 500;
  const rows = await env.DB.prepare(
    `SELECT id, provider, action, metadata_json, created_at
     FROM secret_audit_events
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?`
  )
    .bind(requestContext.userId, limit)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  const header = 'id,provider,action,created_at,metadata_json';
  const lines = rows.results.map((row) =>
    [
      csvCell(String(row.id || '')),
      csvCell(String(row.provider || '')),
      csvCell(String(row.action || '')),
      csvCell(String(row.created_at || '')),
      csvCell(JSON.stringify(parseJson((row.metadata_json as string) || '{}', {}))),
    ].join(',')
  );
  const csv = [header, ...lines].join('\n');
  const filename = `secret-audit-export-${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
  return withCors(
    request,
    env,
    new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
      },
    })
  );
}

async function handleGetTaskGraph(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const graph = await env.DB.prepare(
    `SELECT id, task_id, user_id, version, objective_json, strategy_summary, status, metadata_json, created_at, updated_at
     FROM task_graphs
     WHERE task_id = ?
     ORDER BY version DESC
     LIMIT 1`
  )
    .bind(taskId)
    .first<{
      id: string;
      task_id: string;
      user_id: string;
      version: number;
      objective_json: string;
      strategy_summary: string;
      status: string;
      metadata_json: string;
      created_at: string;
      updated_at: string;
    }>()
    .catch(() => null);

  if (!graph) {
    return json(request, env, { graph: null, nodes: [] });
  }

  const nodes = await env.DB.prepare(
    `SELECT id, node_id, label, assigned_agent, objective, success_criteria, iteration_budget, status, dependencies_json, metadata_json, created_at, updated_at
     FROM task_graph_nodes
     WHERE graph_id = ?
     ORDER BY created_at ASC`
  )
    .bind(graph.id)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    graph: {
      id: graph.id,
      taskId: graph.task_id,
      userId: graph.user_id,
      version: graph.version,
      objective: parseJson(graph.objective_json || '{}', {}),
      strategySummary: graph.strategy_summary,
      status: graph.status,
      metadata: parseJson(graph.metadata_json || '{}', {}),
      createdAt: graph.created_at,
      updatedAt: graph.updated_at,
    },
    nodes: nodes.results.map((row) => ({
      id: row.id,
      nodeId: row.node_id,
      label: row.label,
      assignedAgent: row.assigned_agent,
      objective: row.objective,
      successCriteria: row.success_criteria,
      iterationBudget: row.iteration_budget,
      status: row.status,
      dependencies: parseJson((row.dependencies_json as string) || '[]', []),
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

async function handleDecomposeTaskGraph(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    strategySummary?: string;
    objective?: Record<string, unknown>;
    nodes?: Array<{
      nodeId?: string;
      label?: string;
      assignedAgent?: string;
      objective?: string;
      successCriteria?: string;
      iterationBudget?: number;
      dependencies?: string[];
      metadata?: Record<string, unknown>;
    }>;
  }>(request);

  const task = await env.DB.prepare(
    'SELECT id, user_id, title, description, requirements_json FROM tasks WHERE id = ? LIMIT 1'
  )
    .bind(taskId)
    .first<{
      id: string;
      user_id: string;
      title: string;
      description: string;
      requirements_json: string;
    }>();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const requirementPayload = parseJson<{
    objective?: Record<string, unknown>;
    agentSquad?: { enabled?: boolean; desiredAgents?: number };
  }>(task.requirements_json || '{}', {});
  const objectivePayload = body.objective || requirementPayload.objective || {};

  const draftNodes = Array.isArray(body.nodes) && body.nodes.length > 0
    ? body.nodes
    : buildDefaultTaskGraphNodes(task.description, task.title, objectivePayload);

  const normalizedNodes = draftNodes
    .map((node, index) => normalizeTaskGraphNode(node, index))
    .filter((node) => node !== null);

  const validation = validateTaskGraph(normalizedNodes);
  if (!validation.valid) {
    return json(request, env, { error: validation.error || 'Invalid task graph' }, 400);
  }

  const versionRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(version), 0) as maxVersion FROM task_graphs WHERE task_id = ?'
  )
    .bind(taskId)
    .first<{ maxVersion: number }>();
  const version = Number(versionRow?.maxVersion || 0) + 1;
  const graphId = `grf_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const strategySummary =
    (body.strategySummary || `Decomposed ${task.title} into ${normalizedNodes.length} dependency-aware work nodes.`)
      .trim()
      .slice(0, 600);

  await env.DB.prepare(
    `INSERT INTO task_graphs (id, task_id, user_id, version, objective_json, strategy_summary, status, metadata_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'ready', ?, ?, ?)`
  )
    .bind(
      graphId,
      taskId,
      task.user_id,
      version,
      JSON.stringify(objectivePayload),
      strategySummary,
      JSON.stringify({
        generatedBy: requestContext.userId,
        agentSquadEnabled: requirementPayload.agentSquad?.enabled === true,
      }),
      now,
      now
    )
    .run();

  for (const node of normalizedNodes) {
    await env.DB.prepare(
      `INSERT INTO task_graph_nodes (id, graph_id, task_id, node_id, label, assigned_agent, objective, success_criteria, iteration_budget, status, dependencies_json, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?)`
    )
      .bind(
        `gn_${crypto.randomUUID().slice(0, 12)}`,
        graphId,
        taskId,
        node.nodeId,
        node.label,
        node.assignedAgent,
        node.objective,
        node.successCriteria,
        node.iterationBudget,
        JSON.stringify(node.dependencies),
        JSON.stringify(node.metadata || {}),
        now,
        now
      )
      .run();
  }

  await env.DB.prepare(
    'INSERT INTO coordinator_events (id, task_id, user_id, event_type, severity, summary, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  )
    .bind(
      `coe_${crypto.randomUUID().slice(0, 12)}`,
      taskId,
      task.user_id,
      'graph_decomposed',
      'info',
      strategySummary,
      JSON.stringify({ graphId, version, nodeCount: normalizedNodes.length, requestedBy: requestContext.userId }),
      now
    )
    .run()
    .catch(() => null);

  return json(request, env, {
    graph: {
      id: graphId,
      taskId,
      userId: task.user_id,
      version,
      objective: objectivePayload,
      strategySummary,
      status: 'ready',
      createdAt: now,
      updatedAt: now,
    },
    nodes: normalizedNodes,
  });
}

async function handleGetCapabilityGraph(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const graphRun = await env.DB.prepare(
    `SELECT id, task_id, user_id, version, status, source_plan_hash, objective_json, metadata_json, created_at, updated_at
     FROM capability_graph_runs
     WHERE task_id = ?
     ORDER BY version DESC, created_at DESC
     LIMIT 1`
  )
    .bind(taskId)
    .first<{
      id: string;
      task_id: string;
      user_id: string;
      version: number;
      status: string;
      source_plan_hash: string | null;
      objective_json: string;
      metadata_json: string;
      created_at: string;
      updated_at: string;
    }>()
    .catch(() => null);

  if (!graphRun) {
    return json(request, env, { graph: null, nodes: [] });
  }

  const nodeRows = await env.DB.prepare(
    `SELECT id, node_order, node_key, action, description, dependencies_json, evaluator_policy_json, runtime_policy_ref, status, retry_count, last_error, output_summary, metadata_json, created_at, updated_at
     FROM capability_graph_nodes
     WHERE graph_run_id = ?
     ORDER BY node_order ASC`
  )
    .bind(graphRun.id)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    graph: {
      id: graphRun.id,
      taskId: graphRun.task_id,
      userId: graphRun.user_id,
      version: Number(graphRun.version || 1),
      status: graphRun.status || 'compiled',
      sourcePlanHash: graphRun.source_plan_hash,
      objective: parseJson(graphRun.objective_json || '{}', {}),
      metadata: parseJson(graphRun.metadata_json || '{}', {}),
      createdAt: graphRun.created_at,
      updatedAt: graphRun.updated_at,
    },
    nodes: nodeRows.results.map((row) => ({
      id: row.id,
      nodeOrder: Number(row.node_order || 0),
      nodeKey: String(row.node_key || ''),
      action: String(row.action || 'generate'),
      description: String(row.description || ''),
      dependencies: parseJson((row.dependencies_json as string) || '[]', []),
      evaluatorPolicy: parseJson((row.evaluator_policy_json as string) || '{}', {}),
      runtimePolicyRef: row.runtime_policy_ref || null,
      status: row.status || 'pending',
      retryCount: Number(row.retry_count || 0),
      lastError: row.last_error || null,
      outputSummary: row.output_summary || null,
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

async function handleCompileCapabilityGraph(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    objective?: Record<string, unknown>;
    metadata?: Record<string, unknown>;
    nodes?: Array<{
      nodeKey?: string;
      action?: string;
      description?: string;
      dependencies?: string[];
      evaluatorPolicy?: Record<string, unknown>;
      runtimePolicyRef?: string;
      metadata?: Record<string, unknown>;
    }>;
  }>(request);

  const task = await env.DB.prepare(
    'SELECT id, user_id, title, description, requirements_json FROM tasks WHERE id = ? LIMIT 1'
  )
    .bind(taskId)
    .first<{ id: string; user_id: string; title: string; description: string; requirements_json: string }>();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const requirements = parseJson<{ objective?: Record<string, unknown> }>(task.requirements_json || '{}', {});
  const objective = body.objective || requirements.objective || {};

  let source = 'request_payload';
  let normalizedNodes: CapabilityGraphNodeRecord[] = [];

  if (Array.isArray(body.nodes) && body.nodes.length > 0) {
    normalizedNodes = body.nodes
      .map((node, index) => normalizeCapabilityGraphNode(node, index))
      .filter((node): node is CapabilityGraphNodeRecord => node !== null);
  } else {
    const latestTaskGraph = await env.DB.prepare(
      `SELECT id
       FROM task_graphs
       WHERE task_id = ?
       ORDER BY version DESC, created_at DESC
       LIMIT 1`
    )
      .bind(taskId)
      .first<{ id: string }>()
      .catch(() => null);

    if (latestTaskGraph?.id) {
      const graphNodeRows = await env.DB.prepare(
        `SELECT node_id, assigned_agent, objective, dependencies_json, metadata_json
         FROM task_graph_nodes
         WHERE graph_id = ?
         ORDER BY created_at ASC`
      )
        .bind(latestTaskGraph.id)
        .all()
        .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

      normalizedNodes = graphNodeRows.results
        .map((row, index) =>
          normalizeCapabilityGraphNode(
            {
              nodeKey: String(row.node_id || `node_${index + 1}`),
              action: inferCapabilityActionFromTaskAgent(String(row.assigned_agent || 'builder')),
              description: String(row.objective || `Execute node ${index + 1}`),
              dependencies: parseJson((row.dependencies_json as string) || '[]', []),
              runtimePolicyRef: String(row.assigned_agent || 'builder'),
              metadata: parseJson((row.metadata_json as string) || '{}', {}),
            },
            index
          )
        )
        .filter((node): node is CapabilityGraphNodeRecord => node !== null);

      source = normalizedNodes.length > 0 ? 'task_graph_nodes' : source;
    }

    if (normalizedNodes.length === 0) {
      const fallbackNodes = buildDefaultTaskGraphNodes(task.description, task.title, objective);
      normalizedNodes = fallbackNodes
        .map((node, index) =>
          normalizeCapabilityGraphNode(
            {
              nodeKey: node.nodeId,
              action: inferCapabilityActionFromTaskAgent(node.assignedAgent),
              description: node.objective,
              dependencies: node.dependencies,
              runtimePolicyRef: node.assignedAgent,
              metadata: node.metadata,
            },
            index
          )
        )
        .filter((node): node is CapabilityGraphNodeRecord => node !== null);
      source = 'default_graph_fallback';
    }
  }

  const validation = validateCapabilityGraphNodes(normalizedNodes);
  if (!validation.valid) {
    return json(request, env, { error: validation.error || 'Invalid capability graph' }, 400);
  }

  const maxVersionRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(version), 0) as maxVersion FROM capability_graph_runs WHERE task_id = ?'
  )
    .bind(taskId)
    .first<{ maxVersion: number }>();
  const nextVersion = Number(maxVersionRow?.maxVersion || 0) + 1;
  const now = new Date().toISOString();
  const graphRunId = `cgr_${crypto.randomUUID().slice(0, 12)}`;
  const sourcePlanHash = deterministicHash(JSON.stringify({ objective, nodes: normalizedNodes }));

  await env.DB.prepare(
    `INSERT INTO capability_graph_runs (id, task_id, user_id, version, status, source_plan_hash, objective_json, metadata_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'compiled', ?, ?, ?, ?, ?)`
  )
    .bind(
      graphRunId,
      taskId,
      task.user_id,
      nextVersion,
      sourcePlanHash,
      JSON.stringify(objective),
      JSON.stringify({
        source,
        compiledBy: requestContext.userId,
        ...((body.metadata as Record<string, unknown>) || {}),
      }),
      now,
      now
    )
    .run();

  for (let i = 0; i < normalizedNodes.length; i += 1) {
    const node = normalizedNodes[i];
    await env.DB.prepare(
      `INSERT INTO capability_graph_nodes (id, graph_run_id, task_id, node_order, node_key, action, description, dependencies_json, evaluator_policy_json, runtime_policy_ref, status, retry_count, last_error, output_summary, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 0, NULL, NULL, ?, ?, ?)`
    )
      .bind(
        `cgn_${crypto.randomUUID().slice(0, 12)}`,
        graphRunId,
        taskId,
        i + 1,
        node.nodeKey,
        node.action,
        node.description,
        JSON.stringify(node.dependencies),
        JSON.stringify(node.evaluatorPolicy),
        node.runtimePolicyRef || null,
        JSON.stringify(node.metadata || {}),
        now,
        now
      )
      .run();
  }

  await env.DB.prepare(
    `INSERT INTO coordinator_events (id, task_id, user_id, event_type, severity, summary, payload_json, created_at)
     VALUES (?, ?, ?, 'capability_graph_compiled', 'info', ?, ?, ?)`
  )
    .bind(
      `coe_${crypto.randomUUID().slice(0, 12)}`,
      taskId,
      task.user_id,
      `Capability graph compiled with ${normalizedNodes.length} nodes.`,
      JSON.stringify({ graphRunId, version: nextVersion, source }),
      now
    )
    .run()
    .catch(() => null);

  return json(
    request,
    env,
    {
      graph: {
        id: graphRunId,
        taskId,
        userId: task.user_id,
        version: nextVersion,
        status: 'compiled',
        sourcePlanHash,
        objective,
        metadata: {
          source,
          compiledBy: requestContext.userId,
          ...((body.metadata as Record<string, unknown>) || {}),
        },
        createdAt: now,
        updatedAt: now,
      },
      nodes: normalizedNodes.map((node, index) => ({
        nodeOrder: index + 1,
        ...node,
      })),
    },
    201
  );
}

async function handleRetryCapabilityNode(
  request: Request,
  taskId: string,
  nodeId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const latestRun = await env.DB.prepare(
    `SELECT id
     FROM capability_graph_runs
     WHERE task_id = ?
     ORDER BY version DESC, created_at DESC
     LIMIT 1`
  )
    .bind(taskId)
    .first<{ id: string }>();
  if (!latestRun) return json(request, env, { error: 'Capability graph not found' }, 404);

  const node = await env.DB.prepare(
    `SELECT id, node_key, retry_count, status
     FROM capability_graph_nodes
     WHERE graph_run_id = ?
       AND (id = ? OR node_key = ?)
     LIMIT 1`
  )
    .bind(latestRun.id, nodeId, nodeId)
    .first<{ id: string; node_key: string; retry_count: number; status: string }>();
  if (!node) return json(request, env, { error: 'Capability node not found' }, 404);

  const nextRetryCount = Number(node.retry_count || 0) + 1;
  if (nextRetryCount > 12) {
    return json(request, env, { error: 'Retry budget exhausted for this node' }, 409);
  }

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE capability_graph_nodes
     SET status = 'pending',
         retry_count = ?,
         last_error = NULL,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(nextRetryCount, now, node.id)
    .run();

  await env.DB.prepare(
    `INSERT INTO coordinator_events (id, task_id, user_id, event_type, severity, summary, payload_json, created_at)
     VALUES (?, ?, ?, 'capability_node_retry', 'info', ?, ?, ?)`
  )
    .bind(
      `coe_${crypto.randomUUID().slice(0, 12)}`,
      taskId,
      requestContext.userId,
      `Capability node retry queued for ${node.node_key}.`,
      JSON.stringify({ nodeId: node.id, nodeKey: node.node_key, retryCount: nextRetryCount }),
      now
    )
    .run()
    .catch(() => null);

  return json(request, env, {
    id: node.id,
    nodeKey: node.node_key,
    status: 'pending',
    retryCount: nextRetryCount,
    updatedAt: now,
  });
}

async function handleGetArtifactEvaluations(
  request: Request,
  taskId: string,
  artifactId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, graph_node_id, evaluator_name, score, passed, summary, details_json, created_at
     FROM artifact_evaluations
     WHERE task_id = ? AND artifact_id = ?
     ORDER BY created_at DESC
     LIMIT 200`
  )
    .bind(taskId, artifactId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  const evaluations = rows.results.map((row) => ({
    id: row.id,
    taskId,
    artifactId,
    graphNodeId: row.graph_node_id || null,
    evaluatorName: row.evaluator_name,
    score: Number(row.score || 0),
    passed: Number(row.passed || 0) === 1,
    summary: row.summary || null,
    details: parseJson((row.details_json as string) || '{}', {}),
    createdAt: row.created_at,
  }));
  const passedCount = evaluations.filter((evaluation) => evaluation.passed).length;
  const status =
    evaluations.length === 0 ? 'pending' : passedCount === evaluations.length ? 'pass' : passedCount > 0 ? 'partial' : 'fail';

  return json(request, env, {
    taskId,
    artifactId,
    qualityGateStatus: status,
    evaluations,
    totals: {
      count: evaluations.length,
      passed: passedCount,
      failed: Math.max(0, evaluations.length - passedCount),
    },
  });
}

async function handleGetAgentRuntime(
  request: Request,
  taskId: string,
  agentId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const agent = await env.DB.prepare(
    `SELECT id, user_id, status, sandbox_namespace, metadata_json, created_at, updated_at
     FROM task_agents
     WHERE task_id = ? AND id = ?
     LIMIT 1`
  )
    .bind(taskId, agentId)
    .first<{
      id: string;
      user_id: string;
      status: string;
      sandbox_namespace: string;
      metadata_json: string;
      created_at: string;
      updated_at: string;
    }>();
  if (!agent) return json(request, env, { error: 'Task agent not found' }, 404);

  const runtime = await env.DB.prepare(
    `SELECT id, task_id, user_id, agent_id, sandbox_namespace, filesystem_root, status, resource_budget_json, egress_policy_json, secret_scope_json, last_heartbeat_at, created_at, updated_at
     FROM agent_runtime_instances
     WHERE task_id = ? AND agent_id = ?
     ORDER BY updated_at DESC
     LIMIT 1`
  )
    .bind(taskId, agentId)
    .first<{
      id: string;
      task_id: string;
      user_id: string;
      agent_id: string;
      sandbox_namespace: string;
      filesystem_root: string;
      status: string;
      resource_budget_json: string;
      egress_policy_json: string;
      secret_scope_json: string;
      last_heartbeat_at: string | null;
      created_at: string;
      updated_at: string;
    }>()
    .catch(() => null);

  if (!runtime) {
    return json(request, env, {
      runtime: {
        id: null,
        taskId,
        userId: agent.user_id,
        agentId: agent.id,
        sandboxNamespace: agent.sandbox_namespace,
        filesystemRoot: null,
        status: agent.status || 'unknown',
        resourceBudget: {},
        egressPolicy: {},
        secretScopePolicy: {},
        metadata: parseJson(agent.metadata_json || '{}', {}),
        createdAt: agent.created_at,
        updatedAt: agent.updated_at,
        lastHeartbeatAt: null,
      },
      policies: [],
      auditEvents: [],
    });
  }

  const policyRows = await env.DB.prepare(
    `SELECT id, policy_version, policy_json, enforced_at, created_at
     FROM agent_runtime_policies
     WHERE runtime_instance_id = ?
     ORDER BY policy_version DESC
     LIMIT 20`
  )
    .bind(runtime.id)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  const auditRows = await env.DB.prepare(
    `SELECT id, event_type, payload_json, created_at
     FROM runtime_policy_audit_events
     WHERE runtime_instance_id = ?
     ORDER BY created_at DESC
     LIMIT 40`
  )
    .bind(runtime.id)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    runtime: {
      id: runtime.id,
      taskId: runtime.task_id,
      userId: runtime.user_id,
      agentId: runtime.agent_id,
      sandboxNamespace: runtime.sandbox_namespace,
      filesystemRoot: runtime.filesystem_root,
      status: runtime.status,
      resourceBudget: parseJson(runtime.resource_budget_json || '{}', {}),
      egressPolicy: parseJson(runtime.egress_policy_json || '{}', {}),
      secretScopePolicy: parseJson(runtime.secret_scope_json || '{}', {}),
      createdAt: runtime.created_at,
      updatedAt: runtime.updated_at,
      lastHeartbeatAt: runtime.last_heartbeat_at,
    },
    policies: policyRows.results.map((row) => ({
      id: row.id,
      policyVersion: Number(row.policy_version || 1),
      policy: parseJson((row.policy_json as string) || '{}', {}),
      enforcedAt: row.enforced_at || null,
      createdAt: row.created_at,
    })),
    auditEvents: auditRows.results.map((row) => ({
      id: row.id,
      eventType: row.event_type,
      payload: parseJson((row.payload_json as string) || '{}', {}),
      createdAt: row.created_at,
    })),
  });
}

async function handleUpsertAgentRuntimePolicy(
  request: Request,
  taskId: string,
  agentId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    status?: string;
    reason?: string;
    policy?: Record<string, unknown>;
    resourceBudget?: Record<string, unknown>;
    egressPolicy?: Record<string, unknown>;
    secretScopePolicy?: Record<string, unknown>;
  }>(request);

  const agent = await env.DB.prepare(
    `SELECT id, user_id, role, sandbox_namespace
     FROM task_agents
     WHERE task_id = ? AND id = ?
     LIMIT 1`
  )
    .bind(taskId, agentId)
    .first<{ id: string; user_id: string; role: string; sandbox_namespace: string }>();
  if (!agent) return json(request, env, { error: 'Task agent not found' }, 404);

  const now = new Date().toISOString();
  const resourceBudget = sanitizePolicyObject(body.resourceBudget, {
    cpuSeconds: 180,
    memoryMb: 512,
    maxWallClockSeconds: 300,
    maxTokens: 12000,
  });
  const egressPolicy = sanitizePolicyObject(body.egressPolicy, {
    mode: 'allowlist',
    hosts: [],
  });
  const secretScopePolicy = sanitizePolicyObject(body.secretScopePolicy, {
    providers: [],
    mintTtlSeconds: 600,
  });

  let runtime = await env.DB.prepare(
    `SELECT id
     FROM agent_runtime_instances
     WHERE task_id = ? AND agent_id = ?
     ORDER BY updated_at DESC
     LIMIT 1`
  )
    .bind(taskId, agentId)
    .first<{ id: string }>()
    .catch(() => null);

  if (!runtime) {
    runtime = { id: `rti_${crypto.randomUUID().slice(0, 12)}` };
    await env.DB.prepare(
      `INSERT INTO agent_runtime_instances (id, task_id, user_id, agent_id, sandbox_namespace, filesystem_root, status, resource_budget_json, egress_policy_json, secret_scope_json, last_heartbeat_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        runtime.id,
        taskId,
        agent.user_id,
        agent.id,
        agent.sandbox_namespace,
        `/sandboxes/${taskId}/${agentId}`,
        (body.status || 'ready').slice(0, 32),
        JSON.stringify(resourceBudget),
        JSON.stringify(egressPolicy),
        JSON.stringify(secretScopePolicy),
        now,
        now,
        now
      )
      .run();
  } else {
    await env.DB.prepare(
      `UPDATE agent_runtime_instances
       SET status = ?,
           resource_budget_json = ?,
           egress_policy_json = ?,
           secret_scope_json = ?,
           last_heartbeat_at = ?,
           updated_at = ?
       WHERE id = ?`
    )
      .bind(
        (body.status || 'ready').slice(0, 32),
        JSON.stringify(resourceBudget),
        JSON.stringify(egressPolicy),
        JSON.stringify(secretScopePolicy),
        now,
        now,
        runtime.id
      )
      .run();
  }

  const maxVersionRow = await env.DB.prepare(
    'SELECT COALESCE(MAX(policy_version), 0) as maxVersion FROM agent_runtime_policies WHERE runtime_instance_id = ?'
  )
    .bind(runtime.id)
    .first<{ maxVersion: number }>();
  const policyVersion = Number(maxVersionRow?.maxVersion || 0) + 1;
  const policyId = `rtp_${crypto.randomUUID().slice(0, 12)}`;
  const policy = sanitizePolicyObject(body.policy, {
    role: agent.role,
    resourceBudget,
    egressPolicy,
    secretScopePolicy,
    reason: (body.reason || 'Policy updated via API').slice(0, 300),
    updatedBy: requestContext.userId,
  });

  await env.DB.prepare(
    `INSERT INTO agent_runtime_policies (id, runtime_instance_id, task_id, user_id, agent_id, policy_version, policy_json, enforced_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(policyId, runtime.id, taskId, agent.user_id, agent.id, policyVersion, JSON.stringify(policy), now, now)
    .run();

  await env.DB.prepare(
    `INSERT INTO runtime_policy_audit_events (id, runtime_instance_id, task_id, user_id, event_type, payload_json, created_at)
     VALUES (?, ?, ?, ?, 'policy_upserted', ?, ?)`
  )
    .bind(
      `rpa_${crypto.randomUUID().slice(0, 12)}`,
      runtime.id,
      taskId,
      requestContext.userId,
      JSON.stringify({
        policyId,
        policyVersion,
        status: (body.status || 'ready').slice(0, 32),
        reason: (body.reason || 'Policy updated via API').slice(0, 300),
      }),
      now
    )
    .run();

  await logMetric(env, 'runtime_policy_upsert_count', 1, {
    taskId,
    agentId,
    policyVersion,
  });

  return json(
    request,
    env,
    {
      runtimeInstanceId: runtime.id,
      policyId,
      policyVersion,
      status: (body.status || 'ready').slice(0, 32),
      enforcedAt: now,
    },
    201
  );
}

async function handleListTaskAgentMemory(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const url = new URL(request.url);
  const agentId = (url.searchParams.get('agentId') || '').trim();
  const memoryKey = (url.searchParams.get('key') || '').trim();
  const rawLimit = Number(url.searchParams.get('limit') || '100');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 500) : 100;

  let sql = `SELECT id, task_id, user_id, agent_id, memory_key, value_json, scope, updated_at, created_at
             FROM agent_memory_entries
             WHERE task_id = ?`;
  const bindValues: Array<string | number> = [taskId];
  if (agentId) {
    sql += ' AND agent_id = ?';
    bindValues.push(agentId);
  }
  if (memoryKey) {
    sql += ' AND memory_key = ?';
    bindValues.push(memoryKey);
  }
  sql += ' ORDER BY updated_at DESC LIMIT ?';
  bindValues.push(limit);

  const rows = await env.DB.prepare(sql)
    .bind(...bindValues)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    entries: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      agentId: row.agent_id,
      key: row.memory_key,
      value: parseJson((row.value_json as string) || '{}', {}),
      scope: row.scope,
      updatedAt: row.updated_at,
      createdAt: row.created_at,
    })),
  });
}

async function handleUpsertTaskAgentMemory(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    agentId?: string;
    key?: string;
    value?: Record<string, unknown>;
    scope?: 'task' | 'goal' | 'global';
  }>(request);

  const agentId = (body.agentId || '').trim();
  const key = (body.key || '').trim();
  const scope = body.scope === 'goal' || body.scope === 'global' ? body.scope : 'task';
  if (!agentId) return json(request, env, { error: 'agentId is required' }, 400);
  if (!key || key.length > 120) return json(request, env, { error: 'key is required (max 120 chars)' }, 400);

  const agentExists = await isTaskAgentIdentity(env, taskId, agentId);
  if (!agentExists) return json(request, env, { error: 'agentId is not part of this task' }, 400);

  const now = new Date().toISOString();
  const id = `mem_${crypto.randomUUID().slice(0, 12)}`;
  await env.DB.prepare(
    `INSERT INTO agent_memory_entries (id, task_id, user_id, agent_id, memory_key, value_json, scope, updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(task_id, agent_id, memory_key) DO UPDATE SET
       value_json = excluded.value_json,
       scope = excluded.scope,
       updated_at = excluded.updated_at`
  )
    .bind(id, taskId, requestContext.userId, agentId, key, JSON.stringify(body.value || {}), scope, now, now)
    .run();

  await logMetric(env, 'agent_memory_upsert_count', 1, { taskId, agentId, key, scope });
  return json(request, env, { taskId, agentId, key, scope, updatedAt: now }, 201);
}

async function handleListTaskMessages(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const url = new URL(request.url);
  const fromAgentId = (url.searchParams.get('fromAgentId') || '').trim();
  const toAgentId = (url.searchParams.get('toAgentId') || '').trim();
  const status = (url.searchParams.get('status') || '').trim();
  const rawLimit = Number(url.searchParams.get('limit') || '100');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 500) : 100;

  let sql = `SELECT id, task_id, user_id, from_agent_id, to_agent_id, message_type, payload_json, status, created_at, delivered_at
             FROM agent_messages
             WHERE task_id = ?`;
  const bindValues: Array<string | number> = [taskId];
  if (fromAgentId) {
    sql += ' AND from_agent_id = ?';
    bindValues.push(fromAgentId);
  }
  if (toAgentId) {
    sql += ' AND to_agent_id = ?';
    bindValues.push(toAgentId);
  }
  if (status) {
    sql += ' AND status = ?';
    bindValues.push(status);
  }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  bindValues.push(limit);

  const rows = await env.DB.prepare(sql)
    .bind(...bindValues)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    messages: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      fromAgentId: row.from_agent_id,
      toAgentId: row.to_agent_id,
      type: row.message_type,
      payload: parseJson((row.payload_json as string) || '{}', {}),
      status: row.status,
      createdAt: row.created_at,
      deliveredAt: row.delivered_at,
    })),
  });
}

async function handleCreateTaskMessage(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    fromAgentId?: string;
    toAgentId?: string;
    type?: string;
    payload?: Record<string, unknown>;
  }>(request);

  const fromAgentId = (body.fromAgentId || '').trim();
  const toAgentId = (body.toAgentId || '').trim();
  const type = (body.type || '').trim().slice(0, 80) || 'progress_update';
  if (!fromAgentId || !toAgentId) return json(request, env, { error: 'fromAgentId and toAgentId are required' }, 400);

  const fromExists = await isTaskAgentIdentity(env, taskId, fromAgentId);
  const toExists = await isTaskAgentIdentity(env, taskId, toAgentId);
  if (!fromExists || !toExists) {
    return json(request, env, { error: 'Message participants must belong to this task or be coordinator/system' }, 400);
  }

  const id = `msg_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO agent_messages (id, task_id, user_id, from_agent_id, to_agent_id, message_type, payload_json, status, created_at, delivered_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, NULL)`
  )
    .bind(id, taskId, requestContext.userId, fromAgentId, toAgentId, type, JSON.stringify(body.payload || {}), now)
    .run();

  await logMetric(env, 'agent_message_created_count', 1, { taskId, fromAgentId, toAgentId, type });
  return json(request, env, {
    id,
    taskId,
    fromAgentId,
    toAgentId,
    type,
    payload: body.payload || {},
    status: 'queued',
    createdAt: now,
  }, 201);
}

async function handleReplayTaskMessages(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{ limit?: number }>(request);
  const replayLimit = Number.isFinite(Number(body.limit))
    ? Math.min(Math.max(Math.round(Number(body.limit)), 1), 100)
    : 25;
  const rows = await env.DB.prepare(
    `SELECT id, from_agent_id, to_agent_id, message_type, payload_json
     FROM agent_messages
     WHERE task_id = ? AND status IN ('queued', 'failed')
     ORDER BY created_at DESC
     LIMIT ?`
  )
    .bind(taskId, replayLimit)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  let replayed = 0;
  const now = new Date().toISOString();
  for (const row of rows.results) {
    await env.DB.prepare(
      `INSERT INTO agent_messages (id, task_id, user_id, from_agent_id, to_agent_id, message_type, payload_json, status, created_at, delivered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, NULL)`
    )
      .bind(
        `msg_${crypto.randomUUID().slice(0, 12)}`,
        taskId,
        requestContext.userId,
        String(row.from_agent_id || 'coordinator'),
        String(row.to_agent_id || 'coordinator'),
        String(row.message_type || 'progress_update'),
        String(row.payload_json || '{}'),
        now
      )
      .run();
    replayed += 1;
  }

  await env.DB.prepare(
    `INSERT INTO task_message_replays (id, task_id, user_id, replay_count, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(
      `rpl_${crypto.randomUUID().slice(0, 12)}`,
      taskId,
      requestContext.userId,
      replayed,
      JSON.stringify({ requestedLimit: replayLimit }),
      now
    )
    .run()
    .catch(() => null);
  await logMetric(env, 'message_replay_count', replayed, { taskId });
  return json(request, env, { taskId, replayed, replayLimit, replayedAt: now });
}

async function handleGetTaskCoordinator(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const task = await env.DB.prepare('SELECT status, output_data FROM tasks WHERE id = ? LIMIT 1')
    .bind(taskId)
    .first<{ status: string; output_data: string }>();

  const outputData = parseJson<Record<string, unknown>>(task?.output_data || '{}', {});
  const coordinatorState = parseJson<Record<string, unknown>>(JSON.stringify(outputData.coordinator || {}), {});

  const rows = await env.DB.prepare(
    `SELECT id, event_type, severity, summary, payload_json, created_at
     FROM coordinator_events
     WHERE task_id = ?
     ORDER BY created_at DESC
     LIMIT 40`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    status: task?.status || 'unknown',
    coordinator: coordinatorState,
    events: rows.results.map((row) => ({
      id: row.id,
      type: row.event_type,
      severity: row.severity,
      summary: row.summary,
      payload: parseJson((row.payload_json as string) || '{}', {}),
      createdAt: row.created_at,
    })),
  });
}

async function handleGetTaskCosts(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const task = await env.DB.prepare('SELECT id, llm_tokens_used, cost_cents, status FROM tasks WHERE id = ? LIMIT 1')
    .bind(taskId)
    .first<{ id: string; llm_tokens_used: number; cost_cents: number; status: string }>();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, step_number, action, agent_role, token_count, cost_cents, metadata_json, created_at
     FROM task_cost_events
     WHERE task_id = ?
     ORDER BY created_at DESC
     LIMIT 200`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  const byAgentRole: Record<string, { tokens: number; costCents: number }> = {};
  for (const row of rows.results) {
    const role = String(row.agent_role || 'unknown');
    if (!byAgentRole[role]) byAgentRole[role] = { tokens: 0, costCents: 0 };
    byAgentRole[role].tokens += Number(row.token_count || 0);
    byAgentRole[role].costCents += Number(row.cost_cents || 0);
  }

  return json(request, env, {
    summary: {
      taskId,
      status: task.status,
      totalTokens: Number(task.llm_tokens_used || 0),
      totalCostCents: Number(task.cost_cents || 0),
      totalCostUsd: Number(task.cost_cents || 0) / 100,
      byAgentRole,
    },
    events: rows.results.map((row) => ({
      id: row.id,
      stepNumber: row.step_number,
      action: row.action,
      agentRole: row.agent_role,
      tokenCount: Number(row.token_count || 0),
      costCents: Number(row.cost_cents || 0),
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
    })),
  });
}

async function handleCreateFoundationPack(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{
    taskId?: string;
    objectiveStatement?: string;
    assumptions?: string[];
    constraints?: string[];
    scopeBoundaries?: string[];
    acceptanceCriteria?: string[];
    riskRegister?: string[];
    executionStrategySummary?: string;
    status?: FoundationPackStatus;
  }>(request);

  const taskId = String(body.taskId || '').trim();
  if (!taskId) return json(request, env, { error: 'taskId is required' }, 400);
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const task = await env.DB.prepare('SELECT id, title, description FROM tasks WHERE id = ? LIMIT 1')
    .bind(taskId)
    .first<{ id: string; title: string; description: string }>();
  if (!task) return json(request, env, { error: 'Task not found' }, 404);

  const defaults = buildFoundationDraft(task.description, task.title);
  const status: FoundationPackStatus =
    FOUNDATION_STATUSES.includes(body.status as FoundationPackStatus) && body.status !== 'superseded'
      ? (body.status as FoundationPackStatus)
      : 'needs_review';
  const now = new Date().toISOString();
  const id = `fp_${crypto.randomUUID().slice(0, 12)}`;
  await env.DB.prepare(
    `INSERT INTO foundation_packs (id, task_id, user_id, status, objective_statement, assumptions_json, constraints_json, scope_boundaries_json, acceptance_criteria_json, risk_register_json, execution_strategy_summary, revision_count, approved_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, ?, ?)`
  )
    .bind(
      id,
      taskId,
      requestContext.userId,
      status,
      (body.objectiveStatement || defaults.objectiveStatement).slice(0, 800),
      JSON.stringify(normalizeStringList(body.assumptions ?? defaults.assumptions, 12)),
      JSON.stringify(normalizeStringList(body.constraints ?? defaults.constraints, 12)),
      JSON.stringify(normalizeStringList(body.scopeBoundaries ?? defaults.scopeBoundaries, 12)),
      JSON.stringify(normalizeStringList(body.acceptanceCriteria ?? defaults.acceptanceCriteria, 12)),
      JSON.stringify(normalizeStringList(body.riskRegister ?? defaults.riskRegister, 12)),
      (body.executionStrategySummary || defaults.executionStrategySummary).slice(0, 1200),
      now,
      now
    )
    .run();

  await env.DB.prepare(
    `INSERT INTO foundation_pack_events (id, foundation_pack_id, task_id, user_id, from_status, to_status, note, metadata_json, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, 'Created foundation pack.', '{}', ?)`
  )
    .bind(`fpe_${crypto.randomUUID().slice(0, 12)}`, id, taskId, requestContext.userId, status, now)
    .run()
    .catch(() => null);

  await emitTaskRuntimeEvent(env, taskId, 'foundation_state', {
    taskId,
    foundationPackId: id,
    foundationStatus: status,
    message: status === 'approved' ? 'Foundation pack approved.' : 'Foundation pack ready for review.',
  });
  if (status === 'approved') {
    await notifyFoundationApproved(env, taskId);
  }

  const created = await env.DB.prepare('SELECT * FROM foundation_packs WHERE id = ? LIMIT 1')
    .bind(id)
    .first<Record<string, unknown>>();
  return json(request, env, { foundationPack: serializeFoundationPack(created || {}) }, 201);
}

async function handleGetFoundationPack(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);
  const row = await getLatestFoundationPack(env, taskId);
  if (!row) return json(request, env, { foundationPack: null }, 200);
  return json(request, env, { foundationPack: serializeFoundationPack(row) });
}

async function handleReviseFoundationPack(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{
    objectiveStatement?: string;
    assumptions?: string[];
    constraints?: string[];
    scopeBoundaries?: string[];
    acceptanceCriteria?: string[];
    riskRegister?: string[];
    executionStrategySummary?: string;
    status?: FoundationPackStatus;
    note?: string;
  }>(request);

  const existing = await getLatestFoundationPack(env, taskId);
  if (!existing) {
    return handleCreateFoundationPack(
      new Request(request.url, {
        method: 'POST',
        headers: request.headers,
        body: JSON.stringify({ ...body, taskId }),
      }),
      env,
      requestContext
    );
  }

  const now = new Date().toISOString();
  const nextStatus: FoundationPackStatus =
    FOUNDATION_STATUSES.includes(body.status as FoundationPackStatus) && body.status !== 'superseded'
      ? (body.status as FoundationPackStatus)
      : 'needs_review';

  const objectiveStatement = String(body.objectiveStatement || existing.objective_statement || '').trim();
  const assumptions = normalizeStringList(
    body.assumptions ?? parseJson((existing.assumptions_json as string) || '[]', []),
    12
  );
  const constraints = normalizeStringList(
    body.constraints ?? parseJson((existing.constraints_json as string) || '[]', []),
    12
  );
  const scopeBoundaries = normalizeStringList(
    body.scopeBoundaries ?? parseJson((existing.scope_boundaries_json as string) || '[]', []),
    12
  );
  const acceptanceCriteria = normalizeStringList(
    body.acceptanceCriteria ?? parseJson((existing.acceptance_criteria_json as string) || '[]', []),
    12
  );
  const riskRegister = normalizeStringList(
    body.riskRegister ?? parseJson((existing.risk_register_json as string) || '[]', []),
    12
  );
  const executionStrategySummary = String(
    body.executionStrategySummary || existing.execution_strategy_summary || ''
  ).trim();

  let activePackId = String(existing.id || '');
  if (String(existing.status || '') === 'approved') {
    await env.DB.prepare('UPDATE foundation_packs SET status = ?, updated_at = ? WHERE id = ?')
      .bind('superseded', now, activePackId)
      .run();
    activePackId = `fp_${crypto.randomUUID().slice(0, 12)}`;
    await env.DB.prepare(
      `INSERT INTO foundation_packs (id, task_id, user_id, status, objective_statement, assumptions_json, constraints_json, scope_boundaries_json, acceptance_criteria_json, risk_register_json, execution_strategy_summary, revision_count, approved_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    )
      .bind(
        activePackId,
        taskId,
        requestContext.userId,
        nextStatus,
        objectiveStatement.slice(0, 800),
        JSON.stringify(assumptions),
        JSON.stringify(constraints),
        JSON.stringify(scopeBoundaries),
        JSON.stringify(acceptanceCriteria),
        JSON.stringify(riskRegister),
        executionStrategySummary.slice(0, 1200),
        Number(existing.revision_count || 0) + 1,
        now,
        now
      )
      .run();
  } else {
    await env.DB.prepare(
      `UPDATE foundation_packs
       SET status = ?, objective_statement = ?, assumptions_json = ?, constraints_json = ?, scope_boundaries_json = ?, acceptance_criteria_json = ?, risk_register_json = ?, execution_strategy_summary = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        nextStatus,
        objectiveStatement.slice(0, 800),
        JSON.stringify(assumptions),
        JSON.stringify(constraints),
        JSON.stringify(scopeBoundaries),
        JSON.stringify(acceptanceCriteria),
        JSON.stringify(riskRegister),
        executionStrategySummary.slice(0, 1200),
        now,
        activePackId
      )
      .run();
  }

  await env.DB.prepare(
    `INSERT INTO foundation_pack_events (id, foundation_pack_id, task_id, user_id, from_status, to_status, note, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '{}', ?)`
  )
    .bind(
      `fpe_${crypto.randomUUID().slice(0, 12)}`,
      activePackId,
      taskId,
      requestContext.userId,
      String(existing.status || null),
      nextStatus,
      (body.note || 'Foundation pack revised.').slice(0, 1000),
      now
    )
    .run()
    .catch(() => null);

  await emitTaskRuntimeEvent(env, taskId, 'foundation_state', {
    taskId,
    foundationPackId: activePackId,
    foundationStatus: nextStatus,
    message: nextStatus === 'approved' ? 'Foundation pack approved.' : 'Foundation pack revised.',
  });
  if (nextStatus === 'approved') {
    await notifyFoundationApproved(env, taskId);
  }

  const row = await env.DB.prepare('SELECT * FROM foundation_packs WHERE id = ? LIMIT 1')
    .bind(activePackId)
    .first<Record<string, unknown>>();
  return json(request, env, { foundationPack: serializeFoundationPack(row || {}) });
}

async function handleApproveFoundationPack(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const approved = await approveFoundationPackForTask(env, taskId, requestContext.userId, 'Foundation pack approved.');
  if (!approved) return json(request, env, { error: 'Foundation pack not found' }, 404);

  await emitTaskRuntimeEvent(env, taskId, 'foundation_state', {
    taskId,
    foundationPackId: approved.id,
    foundationStatus: 'approved',
    message: 'Foundation pack approved. Execution is unlocked.',
  });
  await emitTaskRuntimeEvent(env, taskId, 'coach_recommendation', {
    taskId,
    message: 'Foundation approved. Recommended next step: continue execution.',
    recommendationType: 'continue_execution',
    expectedImpact: 'Development can start safely.',
  });
  await notifyFoundationApproved(env, taskId);
  return json(request, env, { foundationPack: serializeFoundationPack(approved) });
}

async function handleListRecommendations(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  await ensureTaskRecommendations(env, taskId, requestContext.userId);
  const rows = await env.DB.prepare(
    `SELECT id, task_id, user_id, title, rationale, expected_impact, action_type, payload_json, status, applied_at, created_at, updated_at
     FROM coach_recommendations
     WHERE task_id = ? AND status IN ('active', 'applied')
     ORDER BY created_at DESC
     LIMIT 20`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    recommendations: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      userId: row.user_id,
      title: row.title,
      rationale: row.rationale,
      expectedImpact: row.expected_impact,
      actionType: row.action_type,
      payload: parseJson((row.payload_json as string) || '{}', {}),
      status: row.status,
      appliedAt: row.applied_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    })),
  });
}

async function handleApplyRecommendation(
  request: Request,
  recommendationId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT id, task_id, user_id, title, rationale, expected_impact, action_type, payload_json, status
     FROM coach_recommendations
     WHERE id = ?
     LIMIT 1`
  )
    .bind(recommendationId)
    .first<{
      id: string;
      task_id: string;
      user_id: string;
      title: string;
      rationale: string;
      expected_impact: string;
      action_type: RecommendationActionType;
      payload_json: string;
      status: string;
    }>();
  if (!row) return json(request, env, { error: 'Recommendation not found' }, 404);

  const access = await requireTaskAccessRole(env, row.task_id, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);
  if (row.status === 'applied') {
    return json(request, env, { applied: true, recommendationId: row.id, taskId: row.task_id, idempotent: true });
  }

  const payload = parseJson<Record<string, unknown>>(row.payload_json || '{}', {});
  const now = new Date().toISOString();
  let appliedEffect = false;

  if (row.action_type === 'approve_foundation') {
    const approved = await approveFoundationPackForTask(
      env,
      row.task_id,
      requestContext.userId,
      'Applied recommendation: approve foundation.'
    );
    if (!approved) {
      return json(request, env, { error: 'Foundation pack not found for approval.' }, 409);
    }
    await notifyFoundationApproved(env, row.task_id);
    await emitTaskRuntimeEvent(env, row.task_id, 'foundation_state', {
      taskId: row.task_id,
      foundationStatus: 'approved',
      message: 'Foundation approved via recommendation.',
    });
    appliedEffect = true;
  } else if (row.action_type === 'queue_replan_note') {
    const note = String(payload.note || 'Refine scope and execution strategy before next cycle.').slice(0, 1200);
    const commentId = `cmt_${crypto.randomUUID().slice(0, 12)}`;
    await env.DB.prepare(
      `INSERT INTO task_comments (id, task_id, user_id, message, intent, applied_at_checkpoint, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'change_request', NULL, ?, ?)`
    )
      .bind(commentId, row.task_id, requestContext.userId, note, now, now)
      .run();
    await env.DB.prepare(
      `UPDATE tasks
       SET pending_comment_count = (
         SELECT COUNT(*) FROM task_comments WHERE task_id = ? AND applied_at_checkpoint IS NULL
       ),
       updated_at = ?
       WHERE id = ?`
    )
      .bind(row.task_id, now, row.task_id)
      .run();
    const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(row.task_id));
    await orchestrator.fetch(
      new Request('https://internal/comment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commentId,
          message: note,
          intent: 'change_request',
          userId: requestContext.userId,
          createdAt: now,
        }),
      })
    );
    appliedEffect = true;
  } else if (row.action_type === 'accept_outcome') {
    const outcomeId = String(payload.outcomeId || '');
    if (!outcomeId) {
      return json(request, env, { error: 'Recommendation is missing an outcome id.' }, 409);
    }
    const accepted = await acceptOutcomeById(env, outcomeId, requestContext.userId, row.task_id);
    if (!accepted) {
      return json(request, env, { error: 'Outcome not found for acceptance.' }, 409);
    }
    await emitTaskRuntimeEvent(env, row.task_id, 'outcome_charge_preview', {
      taskId: accepted.taskId,
      outcomeId: accepted.outcomeId,
      creditsDelta: accepted.chargeCreditsDelta,
      message: 'Charging outcome credit on acceptance.',
    });
    await emitTaskRuntimeEvent(env, row.task_id, 'outcome_charged', {
      taskId: accepted.taskId,
      outcomeId: accepted.outcomeId,
      creditsDelta: accepted.chargeCreditsDelta,
      eventType: accepted.chargeEventType,
      message: accepted.idempotent ? 'Outcome already charged (idempotent).' : 'Outcome charged successfully.',
    });
    appliedEffect = true;
  } else {
    return json(request, env, { error: 'Unsupported recommendation action type.' }, 400);
  }

  if (!appliedEffect) return json(request, env, { error: 'Recommendation produced no side effects.' }, 409);

  await env.DB.prepare('UPDATE coach_recommendations SET status = ?, applied_at = ?, updated_at = ? WHERE id = ?')
    .bind('applied', now, now, row.id)
    .run();

  await emitTaskRuntimeEvent(env, row.task_id, 'coach_recommendation', {
    recommendationId: row.id,
    taskId: row.task_id,
    status: 'applied',
    actionType: row.action_type,
    message: `Applied recommendation: ${row.title}`,
  });

  return json(request, env, { applied: true, recommendationId: row.id, taskId: row.task_id });
}

async function handleCreateMobileProject(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const body = await readJsonBody<{
    taskId?: string;
    name?: string;
    templateSlug?: string;
    config?: Record<string, unknown>;
  }>(request);
  const taskId = String(body.taskId || '').trim();
  if (!taskId) return json(request, env, { error: 'taskId is required' }, 400);
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const approved = await isFoundationApproved(env, taskId);
  if (!approved) {
    return json(request, env, { error: 'Foundation pack must be approved before mobile project creation.' }, 409);
  }

  const now = new Date().toISOString();
  const id = `mob_${crypto.randomUUID().slice(0, 12)}`;
  const templateSlug = String(body.templateSlug || 'starter').trim().slice(0, 80) || 'starter';
  const name = String(body.name || 'Mobile Project').trim().slice(0, 140) || 'Mobile Project';
  await env.DB.prepare(
    `INSERT INTO mobile_projects (id, task_id, user_id, name, template_slug, status, config_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?)`
  )
    .bind(id, taskId, requestContext.userId, name, templateSlug, JSON.stringify(body.config || {}), now, now)
    .run();

  return json(request, env, {
    project: {
      id,
      taskId,
      userId: requestContext.userId,
      name,
      templateSlug,
      status: 'draft',
      config: body.config || {},
      createdAt: now,
      updatedAt: now,
    },
  }, 201);
}

async function handleBuildMobileProject(
  request: Request,
  projectId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const project = await env.DB.prepare(
    `SELECT id, task_id, user_id, name, template_slug, status, config_json
     FROM mobile_projects
     WHERE id = ?
     LIMIT 1`
  )
    .bind(projectId)
    .first<{
      id: string;
      task_id: string;
      user_id: string;
      name: string;
      template_slug: string;
      status: string;
      config_json: string;
    }>();
  if (!project) return json(request, env, { error: 'Project not found' }, 404);

  const access = await requireTaskAccessRole(env, project.task_id, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);
  if (!(await isFoundationApproved(env, project.task_id))) {
    return json(request, env, { error: 'Foundation pack must be approved before mobile build.' }, 409);
  }

  const now = new Date().toISOString();
  const buildId = `mb_${crypto.randomUUID().slice(0, 12)}`;
  const buildLog = [
    { at: now, status: 'queued', message: 'Build queued from command center.' },
    { at: now, status: 'building', message: 'Template scaffold generated and build pipeline started.' },
    { at: now, status: 'ready', message: 'Build completed with downloadable package summary.' },
  ];
  const filename = `mobile-build-${project.id}.json`;
  const r2Key = `workspaces/${requestContext.userId}/${project.task_id}/${project.id}/${buildId}/${filename}`;
  const artifactBody = JSON.stringify(
    {
      projectId: project.id,
      taskId: project.task_id,
      templateSlug: project.template_slug,
      generatedAt: now,
      checklist: [
        'Project scaffold generated',
        'Build state machine transitioned to ready',
        'Submission remains behind human approval',
      ],
      config: parseJson(project.config_json || '{}', {}),
    },
    null,
    2
  );
  await env.WORKSPACES.put(r2Key, artifactBody, { httpMetadata: { contentType: 'application/json' } });

  await env.DB.prepare(
    `INSERT INTO mobile_project_builds (id, project_id, task_id, user_id, status, build_log, artifact_json, error_message, created_at, started_at, completed_at, updated_at)
     VALUES (?, ?, ?, ?, 'ready', ?, ?, NULL, ?, ?, ?, ?)`
  )
    .bind(
      buildId,
      project.id,
      project.task_id,
      requestContext.userId,
      JSON.stringify(buildLog),
      JSON.stringify({
        filename,
        mimeType: 'application/json',
        r2Key,
        size: artifactBody.length,
      }),
      now,
      now,
      now,
      now
    )
    .run();

  await env.DB.prepare('UPDATE mobile_projects SET status = ?, updated_at = ? WHERE id = ?')
    .bind('ready', now, project.id)
    .run();

  return json(request, env, {
    build: {
      id: buildId,
      projectId: project.id,
      taskId: project.task_id,
      status: 'ready',
      buildLog,
      artifact: {
        filename,
        mimeType: 'application/json',
        r2Key,
      },
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    },
  }, 201);
}

async function handleGetMobileProjectStatus(
  request: Request,
  projectId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const project = await env.DB.prepare(
    `SELECT id, task_id, user_id, name, template_slug, status, config_json, created_at, updated_at
     FROM mobile_projects
     WHERE id = ?
     LIMIT 1`
  )
    .bind(projectId)
    .first<Record<string, unknown>>();
  if (!project) return json(request, env, { error: 'Project not found' }, 404);

  const access = await requireTaskAccessRole(env, String(project.task_id || ''), requestContext.userId, 'viewer');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const build = await env.DB.prepare(
    `SELECT id, project_id, task_id, status, build_log, artifact_json, error_message, created_at, started_at, completed_at, updated_at
     FROM mobile_project_builds
     WHERE project_id = ?
     ORDER BY created_at DESC
     LIMIT 1`
  )
    .bind(projectId)
    .first<Record<string, unknown>>();

  return json(request, env, {
    project: {
      id: project.id,
      taskId: project.task_id,
      userId: project.user_id,
      name: project.name,
      templateSlug: project.template_slug,
      status: project.status,
      config: parseJson((project.config_json as string) || '{}', {}),
      createdAt: project.created_at,
      updatedAt: project.updated_at,
    },
    latestBuild: build
      ? {
          id: build.id,
          projectId: build.project_id,
          taskId: build.task_id,
          status: build.status,
          buildLog: parseJson((build.build_log as string) || '[]', []),
          artifact: parseJson((build.artifact_json as string) || '{}', {}),
          errorMessage: build.error_message,
          createdAt: build.created_at,
          startedAt: build.started_at,
          completedAt: build.completed_at,
          updatedAt: build.updated_at,
        }
      : null,
  });
}

async function handleGetBillingCredits(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  await ensureOutcomeCreditAccount(env, requestContext.userId);
  const account = await env.DB.prepare(
    'SELECT user_id, plan_name, credits_balance, shadow_mode, created_at, updated_at FROM outcome_credit_accounts WHERE user_id = ? LIMIT 1'
  )
    .bind(requestContext.userId)
    .first<{
      user_id: string;
      plan_name: string;
      credits_balance: number;
      shadow_mode: number;
      created_at: string;
      updated_at: string;
    }>();

  const pendingOutcomePreview = await env.DB.prepare(
    `SELECT COUNT(*) as count
     FROM task_outcomes o
     WHERE o.user_id = ?
       AND o.status IN ('pending_review', 'completed')
       AND NOT EXISTS (
         SELECT 1 FROM outcome_credit_ledger l
         WHERE l.outcome_id = o.id
           AND l.event_type = 'charge_applied'
       )`
  )
    .bind(requestContext.userId)
    .first<{ count: number }>();

  return json(request, env, {
    account: {
      userId: account?.user_id || requestContext.userId,
      planName: account?.plan_name || 'individual',
      creditsBalance: Number(account?.credits_balance || 0),
      shadowMode: Number(account?.shadow_mode || 1) === 1,
      createdAt: account?.created_at || null,
      updatedAt: account?.updated_at || null,
    },
    pendingChargePreview: Number(pendingOutcomePreview?.count || 0),
    chargeUnitCredits: 1,
  });
}

async function handleGetBillingLedger(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get('limit') || '80');
  const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.round(rawLimit), 1), 250) : 80;
  const rows = await env.DB.prepare(
    `SELECT id, user_id, outcome_id, task_id, event_type, credits_delta, idempotency_key, status, metadata_json, created_at
     FROM outcome_credit_ledger
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT ?`
  )
    .bind(requestContext.userId, limit)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    ledger: rows.results.map((row) => ({
      id: row.id,
      userId: row.user_id,
      outcomeId: row.outcome_id,
      taskId: row.task_id,
      eventType: row.event_type,
      creditsDelta: Number(row.credits_delta || 0),
      idempotencyKey: row.idempotency_key,
      status: row.status,
      metadata: parseJson((row.metadata_json as string) || '{}', {}),
      createdAt: row.created_at,
    })),
  });
}

async function handleAcceptOutcome(
  request: Request,
  outcomeId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const accepted = await acceptOutcomeById(env, outcomeId, requestContext.userId);
  if (!accepted) return json(request, env, { error: 'Outcome not found' }, 404);

  await emitTaskRuntimeEvent(env, accepted.taskId, 'outcome_charge_preview', {
    taskId: accepted.taskId,
    outcomeId: accepted.outcomeId,
    creditsDelta: accepted.chargeCreditsDelta,
    message: 'Charging outcome credit on acceptance.',
  });
  await emitTaskRuntimeEvent(env, accepted.taskId, 'outcome_charged', {
    taskId: accepted.taskId,
    outcomeId: accepted.outcomeId,
    creditsDelta: accepted.chargeCreditsDelta,
    eventType: accepted.chargeEventType,
    message: accepted.idempotent ? 'Outcome already charged (idempotent).' : 'Outcome charged successfully.',
  });

  return json(request, env, {
    accepted: true,
    outcomeId: accepted.outcomeId,
    taskId: accepted.taskId,
    chargeCreditsDelta: accepted.chargeCreditsDelta,
    chargeEventType: accepted.chargeEventType,
    idempotent: accepted.idempotent,
  });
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

async function handleRuntimeParityMetrics(request: Request, env: Env): Promise<Response> {
  const windowHours = Number(new URL(request.url).searchParams.get('windowHours') || '24');
  const boundedWindowHours = Number.isFinite(windowHours) ? Math.min(Math.max(Math.round(windowHours), 1), 168) : 24;
  const start = new Date(Date.now() - boundedWindowHours * 60 * 60 * 1000).toISOString();

  const mismatchRow = await env.DB.prepare(
    `SELECT COUNT(*) as count
     FROM runtime_parity_checks
     WHERE parity_state = 'mismatch' AND checked_at >= ?`
  )
    .bind(start)
    .first<{ count: number }>()
    .catch(() => ({ count: 0 }));
  const totalRow = await env.DB.prepare(
    `SELECT COUNT(*) as count
     FROM runtime_parity_checks
     WHERE checked_at >= ?`
  )
    .bind(start)
    .first<{ count: number }>()
    .catch(() => ({ count: 0 }));

  const mismatchCount = Number(mismatchRow?.count || 0);
  const totalChecks = Number(totalRow?.count || 0);
  return json(request, env, {
    windowHours: boundedWindowHours,
    mismatchCount,
    totalChecks,
    mismatchRate: totalChecks > 0 ? mismatchCount / totalChecks : 0,
    healthy: mismatchCount === 0,
  });
}

async function handleReliabilityMetrics(request: Request, env: Env): Promise<Response> {
  const windowHours = Number(new URL(request.url).searchParams.get('windowHours') || '24');
  const boundedWindowHours = Number.isFinite(windowHours) ? Math.min(Math.max(Math.round(windowHours), 1), 168) : 24;
  const start = new Date(Date.now() - boundedWindowHours * 60 * 60 * 1000).toISOString();

  const rows = await env.DB.prepare(
    `SELECT metric_name, COALESCE(SUM(metric_value), 0) as total
     FROM operational_metrics
     WHERE created_at >= ?
     GROUP BY metric_name`
  )
    .bind(start)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  const metrics: Record<string, number> = {};
  for (const row of rows.results) {
    metrics[String(row.metric_name || 'unknown')] = Number(row.total || 0);
  }

  return json(request, env, {
    windowHours: boundedWindowHours,
    metrics,
    summary: {
      syntheticFailureTriggered: metrics.synthetic_failure_triggered || 0,
      parityMismatchShadow: metrics.runtime_parity_shadow_mismatch_count || 0,
      parityMismatch: metrics.runtime_parity_mismatch_count || 0,
      secretUpserts: metrics.secret_upsert_count || 0,
      messageReplays: metrics.message_replay_count || 0,
    },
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

async function handleAnalyticsFunnel(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const window = resolveAnalyticsWindow(request);
  if (!window.ok) return json(request, env, { error: window.error }, 400);

  const steps: Array<{ name: string; count: number }> = [];
  for (const step of ANALYTICS_FUNNEL_STEPS) {
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS count
       FROM analytics_events
       WHERE user_id = ? AND event_name = ? AND created_at >= ? AND created_at <= ?`
    )
      .bind(requestContext.userId, step, window.from, window.to)
      .first<{ count: number }>();
    steps.push({ name: step, count: Number(row?.count || 0) });
  }

  return json(request, env, {
    from: window.from,
    to: window.to,
    steps,
  });
}

async function handleAnalyticsRetention(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const window = resolveAnalyticsWindow(request);
  if (!window.ok) return json(request, env, { error: window.error }, 400);

  const params = new URL(request.url).searchParams;
  const rawDays = parseInt(params.get('windowDays') || '7', 10);
  const windowDays = Number.isNaN(rawDays) ? 7 : Math.min(Math.max(rawDays, 1), 60);
  const returnedAfter = new Date(new Date(window.from).getTime() + windowDays * 24 * 60 * 60 * 1000).toISOString();

  const firstSeen = await env.DB.prepare(
    `SELECT MIN(created_at) AS first_seen
     FROM analytics_events
     WHERE user_id = ?`
  )
    .bind(requestContext.userId)
    .first<{ first_seen: string | null }>();

  const activityInRange = await env.DB.prepare(
    `SELECT COUNT(*) AS count
     FROM analytics_events
     WHERE user_id = ? AND created_at >= ? AND created_at <= ?`
  )
    .bind(requestContext.userId, window.from, window.to)
    .first<{ count: number }>();

  const returned = await env.DB.prepare(
    `SELECT COUNT(*) AS count
     FROM analytics_events
     WHERE user_id = ? AND created_at >= ? AND created_at <= ?`
  )
    .bind(requestContext.userId, returnedAfter, window.to)
    .first<{ count: number }>();

  const activeCount = Number(activityInRange?.count || 0);
  const returnedCount = Number(returned?.count || 0);
  const retentionRatio = activeCount > 0 ? Number((returnedCount / activeCount).toFixed(4)) : 0;

  return json(request, env, {
    from: window.from,
    to: window.to,
    windowDays,
    firstSeenAt: firstSeen?.first_seen || null,
    activeEventCount: activeCount,
    returnedEventCount: returnedCount,
    retentionRatio,
  });
}

async function handleAnalyticsErrors(
  request: Request,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const window = resolveAnalyticsWindow(request);
  if (!window.ok) return json(request, env, { error: window.error }, 400);

  const rows = await env.DB.prepare(
    `SELECT event_name, COUNT(*) AS count
     FROM analytics_events
     WHERE user_id = ?
       AND created_at >= ?
       AND created_at <= ?
       AND (event_name LIKE 'error_%' OR event_name LIKE '%_error' OR event_name = 'request_error')
     GROUP BY event_name
     ORDER BY count DESC
     LIMIT 30`
  )
    .bind(requestContext.userId, window.from, window.to)
    .all<{ event_name: string; count: number }>();

  const totals = await env.DB.prepare(
    `SELECT COUNT(*) AS count
     FROM analytics_events
     WHERE user_id = ?
       AND created_at >= ?
       AND created_at <= ?
       AND (event_name LIKE 'error_%' OR event_name LIKE '%_error' OR event_name = 'request_error')`
  )
    .bind(requestContext.userId, window.from, window.to)
    .first<{ count: number }>();

  return json(request, env, {
    from: window.from,
    to: window.to,
    total: Number(totals?.count || 0),
    byEvent: rows.results.map((row) => ({
      name: row.event_name,
      count: Number(row.count || 0),
    })),
  });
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
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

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
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'owner');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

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

async function handleRemoveTaskCollaborator(
  request: Request,
  taskId: string,
  collaboratorIdPath: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'owner');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const collaboratorId = collaboratorIdPath.trim().toLowerCase();
  if (!collaboratorId) return json(request, env, { error: 'userId is required' }, 400);
  if (collaboratorId === requestContext.userId.toLowerCase()) {
    return json(request, env, { error: 'Owner cannot remove themself' }, 400);
  }

  await env.DB.prepare('DELETE FROM task_collaborators WHERE task_id = ? AND user_id = ?')
    .bind(taskId, collaboratorId)
    .run();

  return json(request, env, { taskId, userId: collaboratorId, removed: true });
}

async function handleListTaskCollaboratorInvites(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'editor');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const rows = await env.DB.prepare(
    `SELECT id, task_id, invited_by_user_id, invitee_user_id, role, status, note, created_at, expires_at, responded_at
     FROM task_collaborator_invites
     WHERE task_id = ?
     ORDER BY created_at DESC
     LIMIT 200`
  )
    .bind(taskId)
    .all()
    .catch(() => ({ results: [] as Array<Record<string, unknown>> }));

  return json(request, env, {
    invites: rows.results.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      invitedByUserId: row.invited_by_user_id,
      inviteeUserId: row.invitee_user_id,
      role: row.role,
      status: row.status,
      note: row.note,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      respondedAt: row.responded_at,
    })),
  });
}

async function handleCreateTaskCollaboratorInvite(
  request: Request,
  taskId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'owner');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const body = await readJsonBody<{ inviteeUserId?: string; role?: 'viewer' | 'editor'; note?: string; expiresInHours?: number }>(
    request
  );
  const inviteeUserId = (body.inviteeUserId || '').trim().toLowerCase();
  const role = body.role === 'editor' ? 'editor' : 'viewer';
  const note = (body.note || '').trim().slice(0, 300);
  if (!inviteeUserId) return json(request, env, { error: 'inviteeUserId is required' }, 400);
  if (inviteeUserId === requestContext.userId.toLowerCase()) {
    return json(request, env, { error: 'Cannot invite yourself' }, 400);
  }

  const existingAccess = await resolveTaskAccess(env, taskId, inviteeUserId);
  if (existingAccess) {
    return json(request, env, { error: 'User already has collaborator access' }, 409);
  }

  const inviteId = `tin_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date();
  const expiresHours = Math.min(Math.max(Math.floor(Number(body.expiresInHours || 168)), 1), 24 * 30);
  const expiresAt = new Date(now.getTime() + expiresHours * 60 * 60 * 1000).toISOString();

  await env.DB.prepare(
    `INSERT INTO task_collaborator_invites
      (id, task_id, invited_by_user_id, invitee_user_id, role, status, note, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, 'pending', ?, ?, ?)
     ON CONFLICT(task_id, invitee_user_id) WHERE status = 'pending'
     DO UPDATE SET role = excluded.role, note = excluded.note, expires_at = excluded.expires_at, created_at = excluded.created_at, invited_by_user_id = excluded.invited_by_user_id`
  )
    .bind(inviteId, taskId, requestContext.userId, inviteeUserId, role, note || null, now.toISOString(), expiresAt)
    .run();

  return json(
    request,
    env,
    {
      id: inviteId,
      taskId,
      invitedByUserId: requestContext.userId,
      inviteeUserId,
      role,
      status: 'pending',
      note: note || null,
      createdAt: now.toISOString(),
      expiresAt,
    },
    201
  );
}

async function handleAcceptTaskCollaboratorInvite(
  request: Request,
  taskId: string,
  inviteId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const invite = await env.DB.prepare(
    `SELECT id, task_id, invitee_user_id, role, status, expires_at
     FROM task_collaborator_invites
     WHERE id = ? AND task_id = ?
     LIMIT 1`
  )
    .bind(inviteId, taskId)
    .first<{
      id: string;
      task_id: string;
      invitee_user_id: string;
      role: 'viewer' | 'editor';
      status: CollaboratorInviteStatus;
      expires_at: string | null;
    }>();

  if (!invite) return json(request, env, { error: 'Invite not found' }, 404);
  if (invite.invitee_user_id !== requestContext.userId.toLowerCase()) {
    return json(request, env, { error: 'Only the invited user can accept this invite' }, 403);
  }
  if (invite.status !== 'pending') return json(request, env, { error: `Invite is already ${invite.status}` }, 409);
  if (invite.expires_at && new Date(invite.expires_at).getTime() < Date.now()) {
    await env.DB.prepare(
      'UPDATE task_collaborator_invites SET status = ?, responded_at = ? WHERE id = ?'
    )
      .bind('expired', new Date().toISOString(), inviteId)
      .run();
    return json(request, env, { error: 'Invite has expired' }, 410);
  }

  const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO task_collaborators (id, task_id, user_id, role, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(task_id, user_id) DO UPDATE SET role = excluded.role`
    ).bind(`col_${crypto.randomUUID().slice(0, 12)}`, taskId, invite.invitee_user_id, invite.role, now),
    env.DB.prepare(
      'UPDATE task_collaborator_invites SET status = ?, responded_at = ? WHERE id = ?'
    ).bind('accepted', now, inviteId),
  ]);

  return json(request, env, {
    inviteId,
    taskId,
    userId: invite.invitee_user_id,
    role: invite.role,
    accepted: true,
    acceptedAt: now,
  });
}

async function handleRevokeTaskCollaboratorInvite(
  request: Request,
  taskId: string,
  inviteId: string,
  env: Env,
  requestContext: RequestContext
): Promise<Response> {
  const access = await requireTaskAccessRole(env, taskId, requestContext.userId, 'owner');
  if (!access) return json(request, env, { error: 'Task not found' }, 404);

  const invite = await env.DB.prepare(
    'SELECT status FROM task_collaborator_invites WHERE id = ? AND task_id = ? LIMIT 1'
  )
    .bind(inviteId, taskId)
    .first<{ status: CollaboratorInviteStatus }>();
  if (!invite) return json(request, env, { error: 'Invite not found' }, 404);
  if (invite.status !== 'pending') return json(request, env, { error: `Invite is already ${invite.status}` }, 409);

  const now = new Date().toISOString();
  await env.DB.prepare(
    'UPDATE task_collaborator_invites SET status = ?, responded_at = ? WHERE id = ?'
  )
    .bind('revoked', now, inviteId)
    .run();

  return json(request, env, { inviteId, taskId, revoked: true, revokedAt: now });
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

type RuntimeV2ReadMode = 'off' | 'shadow' | 'canary' | 'full';

function resolveRuntimeV2ReadMode(raw: string | undefined): RuntimeV2ReadMode {
  const normalized = String(raw || 'off').trim().toLowerCase();
  if (normalized === 'shadow' || normalized === 'canary' || normalized === 'full') return normalized;
  return 'off';
}

function shouldUseRuntimeV2Canary(taskId: string): boolean {
  const seed = Array.from(taskId).reduce((sum, char) => sum + char.charCodeAt(0), 0);
  return seed % 5 === 0;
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
  const enableClerk = env.ENABLE_CLERK_AUTH === 'true';
  const isOpsPath = path.startsWith('/api/ops/');
  const bearerToken = readBearerToken(request);

  if (isOpsPath) {
    if (requireAccess) {
      return verifyCloudflareAccessJwt(request, env);
    }
    if (enableClerk) {
      return verifyClerkJwt(request, env);
    }

    const fallbackOpsUserId = request.headers.get('x-user-id');
    if (!fallbackOpsUserId) {
      return { ok: false, status: 401, error: 'Missing user identity' };
    }
    return { ok: true, userId: fallbackOpsUserId };
  }

  if (enableClerk && bearerToken) {
    const clerkAuth = await verifyClerkJwt(request, env);
    if (clerkAuth.ok) return clerkAuth;
    if (!requireAccess) return clerkAuth;
  }

  if (requireAccess) {
    return verifyCloudflareAccessJwt(request, env);
  }

  if (enableClerk) {
    return { ok: false, status: 401, error: 'Missing Authorization bearer token' };
  }

  const fallbackUserId = request.headers.get('x-user-id');
  if (!fallbackUserId) {
    return { ok: false, status: 401, error: 'Missing user identity' };
  }
  return { ok: true, userId: fallbackUserId };
}

function readBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer') return null;
  const normalized = (token || '').trim();
  return normalized || null;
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

async function verifyClerkJwt(request: Request, env: Env): Promise<AuthResult> {
  const token = readBearerToken(request);
  if (!token) {
    return { ok: false, status: 401, error: 'Missing Authorization bearer token' };
  }

  const configuredIssuer = env.CLERK_ISSUER?.trim() || '';
  const normalizedIssuer = configuredIssuer ? configuredIssuer.replace(/\/+$/, '') : '';
  const jwksUrl =
    env.CLERK_JWKS_URL ||
    (normalizedIssuer ? `${normalizedIssuer}/.well-known/jwks.json` : '');
  if (!jwksUrl) {
    return { ok: false, status: 500, error: 'Missing Clerk verification configuration' };
  }

  try {
    const jwks = getJwksResolver(jwksUrl);
    type JwtVerifyOptions = NonNullable<Parameters<typeof jwtVerify>[2]>;

    const issuerCandidates = Array.from(
      new Set(
        [configuredIssuer, normalizedIssuer, normalizedIssuer ? `${normalizedIssuer}/` : '']
          .map((value) => value.trim())
          .filter(Boolean)
      )
    );
    const audience = env.CLERK_AUDIENCE?.trim() || '';

    const strategies: Array<{ label: string; options: JwtVerifyOptions }> = [];
    const seenStrategies = new Set<string>();
    const pushStrategy = (label: string, options: JwtVerifyOptions) => {
      const key = `${options.issuer || ''}|${options.audience || ''}`;
      if (seenStrategies.has(key)) return;
      seenStrategies.add(key);
      strategies.push({ label, options });
    };

    if (audience && issuerCandidates.length > 0) {
      pushStrategy('issuer_and_audience', { issuer: issuerCandidates[0], audience });
      for (const issuer of issuerCandidates.slice(1)) {
        pushStrategy('issuer_and_audience_normalized', { issuer, audience });
      }
    }
    for (const issuer of issuerCandidates) {
      pushStrategy('issuer_only', { issuer });
    }
    if (audience) {
      pushStrategy('audience_only', { audience });
    }
    pushStrategy('signature_only', {});

    let payload: Awaited<ReturnType<typeof jwtVerify>>['payload'] | null = null;
    let strategyUsed: string | null = null;
    const strategyFailures: string[] = [];

    for (const strategy of strategies) {
      try {
        ({ payload } = await jwtVerify(token, jwks, strategy.options));
        strategyUsed = strategy.label;
        break;
      } catch (strategyError) {
        const reason = strategyError instanceof Error ? strategyError.message : String(strategyError);
        strategyFailures.push(`${strategy.label}: ${reason}`);
      }
    }

    if (!strategyUsed || !payload) {
      throw new Error(strategyFailures.join(' | '));
    }

    if (strategyUsed !== 'issuer_and_audience' && strategyUsed !== 'issuer_only') {
      console.warn('clerk_jwt_verified_with_relaxed_constraints', {
        strategy: strategyUsed,
        expectedIssuer: configuredIssuer || null,
        expectedAudience: audience || null,
      });
    } else if (strategyUsed === 'issuer_only' && audience) {
      console.warn('clerk_jwt_verified_without_audience', {
        issuer: configuredIssuer || null,
        expectedAudience: audience,
      });
    }

    const subject = typeof payload.sub === 'string' ? payload.sub.trim() : '';
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const userId = (email || subject).trim();
    if (!userId) {
      return { ok: false, status: 401, error: 'Unable to resolve Clerk identity' };
    }

    return { ok: true, userId: userId.toLowerCase() };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid Clerk token';
    console.error('clerk_jwt_verification_failed', { message });
    return { ok: false, status: 401, error: 'Invalid Clerk bearer token' };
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
  const resolvedOrigin = resolveAllowedOrigin(origin, allowedOrigins);

  headers.set('Access-Control-Allow-Origin', resolvedOrigin || '*');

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

function resolveAnalyticsWindow(
  request: Request
): { ok: true; from: string; to: string } | { ok: false; error: string } {
  const params = new URL(request.url).searchParams;
  const fromRaw = params.get('from');
  const toRaw = params.get('to');
  const to = toRaw ? new Date(toRaw) : new Date();
  const from = fromRaw ? new Date(fromRaw) : new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return { ok: false, error: 'from/to must be valid ISO timestamps' };
  }
  if (from.getTime() > to.getTime()) {
    return { ok: false, error: 'from must be less than or equal to to' };
  }
  return { ok: true, from: from.toISOString(), to: to.toISOString() };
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
): Promise<{ role: TaskAccessRole } | null> {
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

function hasTaskRole(access: { role: TaskAccessRole }, minimumRole: TaskAccessRole): boolean {
  return TASK_ROLE_RANK[access.role] >= TASK_ROLE_RANK[minimumRole];
}

async function requireTaskAccessRole(
  env: Env,
  taskId: string,
  userId: string,
  minimumRole: TaskAccessRole
): Promise<{ role: TaskAccessRole } | null> {
  const access = await resolveTaskAccess(env, taskId, userId);
  if (!access) return null;
  if (!hasTaskRole(access, minimumRole)) return null;
  return access;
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
  env: Env,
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

async function isTaskAgentIdentity(env: Env, taskId: string, agentId: string): Promise<boolean> {
  const normalized = agentId.trim();
  if (!normalized) return false;
  const builtins = new Set(['coordinator', 'founder', 'system', 'human']);
  if (builtins.has(normalized.toLowerCase())) return true;
  const row = await env.DB.prepare('SELECT id FROM task_agents WHERE task_id = ? AND id = ? LIMIT 1')
    .bind(taskId, normalized)
    .first()
    .catch(() => null);
  return Boolean(row);
}

type TaskGraphNodeRecord = {
  nodeId: string;
  label: string;
  assignedAgent: string;
  objective: string;
  successCriteria: string;
  iterationBudget: number;
  dependencies: string[];
  metadata: Record<string, unknown>;
};

type CapabilityGraphNodeRecord = {
  nodeKey: string;
  action: string;
  description: string;
  dependencies: string[];
  evaluatorPolicy: Record<string, unknown>;
  runtimePolicyRef?: string;
  metadata: Record<string, unknown>;
};

function inferCapabilityActionFromTaskAgent(assignedAgent: string): string {
  const normalized = assignedAgent.trim().toLowerCase();
  if (normalized.includes('research')) return 'deep_research';
  if (normalized.includes('strategy')) return 'analyze';
  if (normalized.includes('growth')) return 'growth_experiment';
  if (normalized.includes('design') || normalized.includes('frontend')) return 'build_frontend';
  if (normalized.includes('presentation')) return 'build_presentation';
  if (normalized.includes('mobile')) return 'mobile_release';
  if (normalized.includes('backend') || normalized.includes('builder')) return 'backend_implementation';
  if (normalized.includes('ops') || normalized.includes('operation')) return 'write_file';
  return 'generate';
}

function defaultEvaluatorPolicyForAction(action: string): Record<string, unknown> {
  const normalized = action.trim().toLowerCase();
  if (normalized === 'build_frontend') {
    return {
      evaluators: ['functional_preview_smoke', 'layout_integrity', 'readability'],
      minScore: 0.78,
      maxRetries: 2,
    };
  }
  if (normalized === 'build_presentation') {
    return {
      evaluators: ['readability', 'brand_consistency'],
      minScore: 0.76,
      maxRetries: 2,
    };
  }
  if (normalized === 'growth_experiment' || normalized === 'analyze') {
    return {
      evaluators: ['objective_alignment', 'evidence_quality'],
      minScore: 0.74,
      maxRetries: 3,
    };
  }
  if (normalized === 'backend_implementation') {
    return {
      evaluators: ['contract_completeness', 'reliability_risk'],
      minScore: 0.75,
      maxRetries: 2,
    };
  }
  return {
    evaluators: ['readability'],
    minScore: 0.72,
    maxRetries: 2,
  };
}

function normalizeCapabilityGraphNode(
  node: {
    nodeKey?: string;
    action?: string;
    description?: string;
    dependencies?: string[];
    evaluatorPolicy?: Record<string, unknown>;
    runtimePolicyRef?: string;
    metadata?: Record<string, unknown>;
  },
  index: number
): CapabilityGraphNodeRecord | null {
  const nodeKey = String(node.nodeKey || `node_${index + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (!nodeKey) return null;

  const action = String(node.action || 'generate')
    .trim()
    .toLowerCase()
    .slice(0, 80);
  const description = String(node.description || `Execute capability node ${index + 1}`)
    .trim()
    .slice(0, 500);

  const dependencies = Array.isArray(node.dependencies)
    ? node.dependencies
        .map((dependency) =>
          String(dependency)
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 64)
        )
        .filter(Boolean)
    : [];

  const evaluatorPolicy = sanitizePolicyObject(node.evaluatorPolicy, defaultEvaluatorPolicyForAction(action));
  const runtimePolicyRef = node.runtimePolicyRef ? String(node.runtimePolicyRef).slice(0, 120) : undefined;

  return {
    nodeKey,
    action: action || 'generate',
    description: description || nodeKey,
    dependencies: Array.from(new Set(dependencies)),
    evaluatorPolicy,
    runtimePolicyRef,
    metadata: (node.metadata || {}) as Record<string, unknown>,
  };
}

function validateCapabilityGraphNodes(nodes: CapabilityGraphNodeRecord[]): { valid: boolean; error?: string } {
  if (nodes.length === 0) return { valid: false, error: 'Capability graph requires at least one node.' };

  const idSet = new Set<string>();
  for (const node of nodes) {
    if (idSet.has(node.nodeKey)) return { valid: false, error: `Duplicate nodeKey: ${node.nodeKey}` };
    idSet.add(node.nodeKey);
  }

  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const node of nodes) {
    adjacency.set(node.nodeKey, []);
    inDegree.set(node.nodeKey, 0);
  }
  for (const node of nodes) {
    for (const dependency of node.dependencies) {
      if (!idSet.has(dependency)) {
        return { valid: false, error: `Unknown dependency "${dependency}" for node "${node.nodeKey}"` };
      }
      adjacency.get(dependency)?.push(node.nodeKey);
      inDegree.set(node.nodeKey, (inDegree.get(node.nodeKey) || 0) + 1);
    }
  }

  const queue = [...nodes.map((node) => node.nodeKey).filter((id) => (inDegree.get(id) || 0) === 0)];
  let visited = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visited += 1;
    for (const neighbor of adjacency.get(current) || []) {
      const nextInDegree = (inDegree.get(neighbor) || 0) - 1;
      inDegree.set(neighbor, nextInDegree);
      if (nextInDegree === 0) queue.push(neighbor);
    }
  }
  if (visited !== nodes.length) return { valid: false, error: 'Capability graph contains a dependency cycle.' };
  return { valid: true };
}

function sanitizePolicyObject(
  value: Record<string, unknown> | undefined,
  fallback: Record<string, unknown>
): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...fallback };
  return { ...fallback, ...value };
}

function deterministicHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function buildDefaultTaskGraphNodes(
  instruction: string,
  title: string,
  objective: Record<string, unknown>
): TaskGraphNodeRecord[] {
  const metric =
    typeof objective.metric === 'string' && objective.metric.trim()
      ? objective.metric.trim()
      : 'primary outcome metric';
  const target = Number(objective.targetValue);
  const targetLabel = Number.isFinite(target) ? `Reach >= ${target}` : 'Reach success criteria';

  return [
    {
      nodeId: 'research_baseline',
      label: 'Research Baseline',
      assignedAgent: 'research',
      objective: `Map constraints, competitor context, and current baseline for: ${title}.`,
      successCriteria: 'Evidence-backed baseline report with contradictions called out.',
      iterationBudget: 3,
      dependencies: [],
      metadata: { workstream: 'discovery', source: 'default_decomposition' },
    },
    {
      nodeId: 'strategy_plan',
      label: 'Strategy & Plan',
      assignedAgent: 'strategy',
      objective: `Convert instruction into measurable DAG execution plan. Instruction: ${instruction.slice(0, 260)}.`,
      successCriteria: 'Dependency-valid plan with machine-checkable success criteria.',
      iterationBudget: 3,
      dependencies: ['research_baseline'],
      metadata: { workstream: 'planning', source: 'default_decomposition' },
    },
    {
      nodeId: 'build_execution',
      label: 'Build Execution',
      assignedAgent: 'builder',
      objective: `Deliver implementation increments directly tied to ${metric}.`,
      successCriteria: 'Shippable increment passes automated checks and emits artifacts.',
      iterationBudget: 4,
      dependencies: ['strategy_plan'],
      metadata: { workstream: 'execution', source: 'default_decomposition' },
    },
    {
      nodeId: 'growth_optimization',
      label: 'Growth Optimization',
      assignedAgent: 'growth',
      objective: `Run optimization loops against ${metric}.`,
      successCriteria: `${targetLabel}; iteration summary recorded each cycle.`,
      iterationBudget: 4,
      dependencies: ['strategy_plan'],
      metadata: { workstream: 'optimization', source: 'default_decomposition' },
    },
    {
      nodeId: 'quality_delivery',
      label: 'Quality & Delivery',
      assignedAgent: 'operations',
      objective: 'Validate quality gate, compile deliverables, and prepare handoff.',
      successCriteria: 'Release checklist complete with evidence links and no blocker severity issues.',
      iterationBudget: 2,
      dependencies: ['build_execution', 'growth_optimization'],
      metadata: { workstream: 'delivery', source: 'default_decomposition' },
    },
  ];
}

function normalizeTaskGraphNode(
  node: {
    nodeId?: string;
    label?: string;
    assignedAgent?: string;
    objective?: string;
    successCriteria?: string;
    iterationBudget?: number;
    dependencies?: string[];
    metadata?: Record<string, unknown>;
  },
  index: number
): TaskGraphNodeRecord | null {
  const nodeId = String(node.nodeId || `node_${index + 1}`)
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (!nodeId) return null;

  const label = String(node.label || nodeId.replace(/_/g, ' '))
    .trim()
    .slice(0, 120);
  const assignedAgent = String(node.assignedAgent || 'builder')
    .trim()
    .toLowerCase()
    .slice(0, 60);
  const objective = String(node.objective || label).trim().slice(0, 400);
  const successCriteria = String(node.successCriteria || 'Complete task node successfully.').trim().slice(0, 320);
  const iterationBudget = Number.isFinite(Number(node.iterationBudget))
    ? Math.min(Math.max(Math.round(Number(node.iterationBudget)), 1), 12)
    : 3;
  const dependencies = Array.isArray(node.dependencies)
    ? node.dependencies
        .map((dependency) =>
          String(dependency)
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 64)
        )
        .filter(Boolean)
    : [];

  return {
    nodeId,
    label: label || nodeId,
    assignedAgent: assignedAgent || 'builder',
    objective: objective || label || nodeId,
    successCriteria: successCriteria || 'Complete task node successfully.',
    iterationBudget,
    dependencies: Array.from(new Set(dependencies)),
    metadata: node.metadata || {},
  };
}

function validateTaskGraph(nodes: TaskGraphNodeRecord[]): { valid: boolean; error?: string } {
  if (nodes.length === 0) return { valid: false, error: 'Task graph requires at least one node.' };
  const idSet = new Set<string>();
  for (const node of nodes) {
    if (idSet.has(node.nodeId)) return { valid: false, error: `Duplicate nodeId: ${node.nodeId}` };
    idSet.add(node.nodeId);
  }

  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const node of nodes) {
    adjacency.set(node.nodeId, []);
    inDegree.set(node.nodeId, 0);
  }
  for (const node of nodes) {
    for (const dependency of node.dependencies) {
      if (!idSet.has(dependency)) {
        return { valid: false, error: `Unknown dependency "${dependency}" for node "${node.nodeId}"` };
      }
      adjacency.get(dependency)?.push(node.nodeId);
      inDegree.set(node.nodeId, (inDegree.get(node.nodeId) || 0) + 1);
    }
  }

  const queue = [...nodes.map((node) => node.nodeId).filter((id) => (inDegree.get(id) || 0) === 0)];
  let visited = 0;
  while (queue.length > 0) {
    const current = queue.shift()!;
    visited += 1;
    for (const neighbor of adjacency.get(current) || []) {
      const nextInDegree = (inDegree.get(neighbor) || 0) - 1;
      inDegree.set(neighbor, nextInDegree);
      if (nextInDegree === 0) queue.push(neighbor);
    }
  }

  if (visited !== nodes.length) return { valid: false, error: 'Task graph contains a dependency cycle.' };
  return { valid: true };
}

function normalizeStringList(input: unknown, maxItems = 12): string[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((value) => String(value || '').trim())
    .filter(Boolean)
    .slice(0, maxItems)
    .map((value) => value.slice(0, 240));
}

function buildFoundationDraft(instruction: string, title: string) {
  const compact = instruction.replace(/\s+/g, ' ').trim();
  const objectiveStatement = compact.slice(0, 700) || `Deliver outcome for ${title}.`;
  return {
    objectiveStatement,
    assumptions: [
      'The user prefers conversation-first guidance over blank forms.',
      'Execution should wait until the foundation pack is explicitly approved.',
      'Deliverables must be concrete, downloadable, and reviewable.',
    ],
    constraints: [
      'Keep initial scope constrained to a high-confidence launch artifact path.',
      'Preserve existing API contract compatibility for current clients.',
      'Prioritize reliability evidence over feature breadth.',
    ],
    scopeBoundaries: [
      'Focus on define -> execute -> decide -> deliver for a single user account.',
      'Defer authentication refactors to a later phase.',
      'Avoid introducing unrelated redesign work.',
    ],
    acceptanceCriteria: [
      'Foundation pack is approved before build/deploy actions execute.',
      'Users can revise assumptions/constraints with deterministic updates.',
      'System emits clear state events for review, approval, and resume.',
    ],
    riskRegister: [
      'Risk: ambiguous scope before approval. Mitigation: explicit approval gate.',
      'Risk: stalled momentum. Mitigation: recommendation + nudge events.',
      'Risk: duplicate charging. Mitigation: idempotent outcome credit ledger.',
    ],
    executionStrategySummary:
      'Stage execution with deterministic checkpoints, explicit approval boundaries, and evidence-producing deliverables.',
  };
}

function serializeFoundationPack(row: Record<string, unknown>) {
  return {
    id: row.id,
    taskId: row.task_id,
    userId: row.user_id,
    status: (row.status as FoundationPackStatus) || 'drafting',
    objectiveStatement: row.objective_statement || '',
    assumptions: normalizeStringList(parseJson((row.assumptions_json as string) || '[]', []), 30),
    constraints: normalizeStringList(parseJson((row.constraints_json as string) || '[]', []), 30),
    scopeBoundaries: normalizeStringList(parseJson((row.scope_boundaries_json as string) || '[]', []), 30),
    acceptanceCriteria: normalizeStringList(parseJson((row.acceptance_criteria_json as string) || '[]', []), 30),
    riskRegister: normalizeStringList(parseJson((row.risk_register_json as string) || '[]', []), 30),
    executionStrategySummary: row.execution_strategy_summary || '',
    revisionCount: Number(row.revision_count || 0),
    approvedAt: row.approved_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function getLatestFoundationPack(env: Env, taskId: string): Promise<Record<string, unknown> | null> {
  return env.DB
    .prepare(
      `SELECT *
       FROM foundation_packs
       WHERE task_id = ? AND status <> 'superseded'
       ORDER BY updated_at DESC
       LIMIT 1`
    )
    .bind(taskId)
    .first<Record<string, unknown>>()
    .catch(() => null);
}

async function isFoundationApproved(env: Env, taskId: string): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT id
     FROM foundation_packs
     WHERE task_id = ? AND status = 'approved'
     ORDER BY updated_at DESC
     LIMIT 1`
  )
    .bind(taskId)
    .first()
    .catch(() => null);
  return Boolean(row);
}

async function approveFoundationPackForTask(
  env: Env,
  taskId: string,
  userId: string,
  note: string
): Promise<Record<string, unknown> | null> {
  const row = await getLatestFoundationPack(env, taskId);
  if (!row) return null;
  const now = new Date().toISOString();
  await env.DB.prepare('UPDATE foundation_packs SET status = ?, approved_at = ?, updated_at = ? WHERE id = ?')
    .bind('approved', now, now, row.id)
    .run();
  await env.DB.prepare(
    `INSERT INTO foundation_pack_events (id, foundation_pack_id, task_id, user_id, from_status, to_status, note, metadata_json, created_at)
     VALUES (?, ?, ?, ?, ?, 'approved', ?, '{}', ?)`
  )
    .bind(
      `fpe_${crypto.randomUUID().slice(0, 12)}`,
      row.id,
      taskId,
      userId,
      String(row.status || 'needs_review'),
      note.slice(0, 1000),
      now
    )
    .run()
    .catch(() => null);
  return env.DB.prepare('SELECT * FROM foundation_packs WHERE id = ? LIMIT 1')
    .bind(row.id)
    .first<Record<string, unknown>>();
}

async function ensureTaskRecommendations(env: Env, taskId: string, userId: string): Promise<void> {
  const active = await env.DB.prepare(
    `SELECT id
     FROM coach_recommendations
     WHERE task_id = ? AND status = 'active'
     ORDER BY created_at DESC
     LIMIT 1`
  )
    .bind(taskId)
    .first<{ id: string }>()
    .catch(() => null);
  if (active) return;

  const task = await env.DB.prepare('SELECT id, status, updated_at FROM tasks WHERE id = ? LIMIT 1')
    .bind(taskId)
    .first<{ id: string; status: string; updated_at: string }>()
    .catch(() => null);
  if (!task) return;

  const foundation = await getLatestFoundationPack(env, taskId);
  let actionType: RecommendationActionType = 'review_launch_artifacts';
  let title = 'Review launch artifact quality checklist';
  let rationale = 'A quality self-check keeps output trust high before acceptance.';
  let expectedImpact = 'Higher acceptance rates with fewer manual interventions.';
  let payload: Record<string, unknown> = {};

  if (!foundation || String(foundation.status) !== 'approved') {
    actionType = foundation ? 'approve_foundation' : 'revise_foundation';
    title = foundation ? 'Approve the foundation pack' : 'Draft and review foundation pack';
    rationale = 'Execution is intentionally blocked until foundation assumptions and scope are approved.';
    expectedImpact = 'Unlocks development with aligned scope and lower regression risk.';
    payload = { foundationPackId: foundation?.id || null };
  } else if (String(task.status) === 'completed') {
    const outcomeId = await ensureTaskOutcomeExists(env, taskId, userId);
    actionType = 'accept_outcome';
    title = 'Accept the completed outcome';
    rationale = 'Outcome-credit charging only happens after accepted completion.';
    expectedImpact = 'Finalizes the run and keeps billing aligned with accepted value.';
    payload = { outcomeId };
  } else if (String(task.status) === 'failed') {
    actionType = 'queue_replan_note';
    title = 'Queue a replan note';
    rationale = 'A targeted replan at checkpoint usually recovers failed execution cycles.';
    expectedImpact = 'Restores momentum without discarding current work.';
    payload = { note: 'Refocus the plan on narrower acceptance criteria and retry.' };
  }

  const now = new Date().toISOString();
  const recommendationId = `rec_${crypto.randomUUID().slice(0, 12)}`;
  await env.DB.prepare(
    `INSERT INTO coach_recommendations (id, task_id, user_id, title, rationale, expected_impact, action_type, payload_json, status, applied_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', NULL, ?, ?)`
  )
    .bind(
      recommendationId,
      taskId,
      userId,
      title,
      rationale,
      expectedImpact,
      actionType,
      JSON.stringify(payload),
      now,
      now
    )
    .run()
    .catch(() => null);

  const updatedAtMs = new Date(task.updated_at || now).getTime();
  const isStale = Date.now() - updatedAtMs > 15 * 60 * 1000;
  if (isStale && (String(task.status) === 'planning' || String(task.status) === 'executing')) {
    await emitTaskRuntimeEvent(env, taskId, 'momentum_nudge', {
      taskId,
      message: 'No recent movement detected. Apply the recommended next step to keep momentum.',
      recommendedActionType: actionType,
      recommendationId,
    });
  }

  await emitTaskRuntimeEvent(env, taskId, 'coach_recommendation', {
    recommendationId,
    taskId,
    title,
    rationale,
    expectedImpact,
    actionType,
  });
}

async function ensureTaskOutcomeExists(env: Env, taskId: string, userId: string): Promise<string> {
  const existing = await env.DB.prepare('SELECT id FROM task_outcomes WHERE task_id = ? LIMIT 1')
    .bind(taskId)
    .first<{ id: string }>()
    .catch(() => null);
  if (existing?.id) return existing.id;

  const task = await env.DB.prepare('SELECT title, status FROM tasks WHERE id = ? LIMIT 1')
    .bind(taskId)
    .first<{ title: string; status: string }>()
    .catch(() => null);
  const now = new Date().toISOString();
  const candidateOutcomeId = `out_${crypto.randomUUID().slice(0, 12)}`;
  await env.DB.prepare(
    `INSERT INTO task_outcomes (id, task_id, user_id, status, accepted_at, accepted_by, completed_at, summary, quality_check_status, metadata_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, 'pending', '{}', ?, ?)
     ON CONFLICT(task_id) DO NOTHING`
  )
    .bind(
      candidateOutcomeId,
      taskId,
      userId,
      task?.status === 'completed' ? 'completed' : 'pending_review',
      task?.status === 'completed' ? now : null,
      `Outcome generated for task: ${task?.title || taskId}`.slice(0, 500),
      now,
      now
    )
    .run();

  const ensured = await env.DB.prepare('SELECT id FROM task_outcomes WHERE task_id = ? LIMIT 1')
    .bind(taskId)
    .first<{ id: string }>();
  if (ensured?.id) return ensured.id;
  throw new Error(`Failed to ensure task outcome for task ${taskId}.`);
}

async function ensureOutcomeCreditAccount(env: Env, userId: string): Promise<void> {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO outcome_credit_accounts (user_id, plan_name, credits_balance, shadow_mode, created_at, updated_at)
     VALUES (?, 'individual', 0, 1, ?, ?)
     ON CONFLICT(user_id) DO NOTHING`
  )
    .bind(userId, now, now)
    .run()
    .catch(() => null);
}

async function acceptOutcomeById(
  env: Env,
  outcomeId: string,
  actorUserId: string,
  expectedTaskId?: string
): Promise<{
  outcomeId: string;
  taskId: string;
  chargeCreditsDelta: number;
  chargeEventType: string;
  idempotent: boolean;
} | null> {
  const outcome = await env.DB.prepare(
    `SELECT id, task_id, user_id, status
     FROM task_outcomes
     WHERE id = ?
     LIMIT 1`
  )
    .bind(outcomeId)
    .first<{ id: string; task_id: string; user_id: string; status: string }>()
    .catch(() => null);
  if (!outcome) return null;
  if (expectedTaskId && outcome.task_id !== expectedTaskId) return null;

  if (outcome.user_id !== actorUserId) {
    const access = await requireTaskAccessRole(env, outcome.task_id, actorUserId, 'editor');
    if (!access) return null;
  }

  const now = new Date().toISOString();
  await ensureOutcomeCreditAccount(env, outcome.user_id);

  const idempotencyKey = `outcome_accept:${outcome.id}`;
  const existingCharge = await env.DB.prepare(
    `SELECT id, event_type, credits_delta
     FROM outcome_credit_ledger
     WHERE idempotency_key = ?
     LIMIT 1`
  )
    .bind(idempotencyKey)
    .first<{ id: string; event_type: string; credits_delta: number }>()
    .catch(() => null);

  let idempotent = false;
  let chargeDelta = -1;
  let chargeEventType = 'charge_applied';
  if (existingCharge) {
    idempotent = true;
    chargeDelta = Number(existingCharge.credits_delta || -1);
    chargeEventType = String(existingCharge.event_type || 'charge_applied');
  } else {
    const ledgerId = `led_${crypto.randomUUID().slice(0, 12)}`;
    await env.DB.prepare(
      `INSERT INTO outcome_credit_ledger (id, user_id, outcome_id, task_id, event_type, credits_delta, idempotency_key, status, metadata_json, created_at)
       VALUES (?, ?, ?, ?, 'charge_applied', ?, ?, 'posted', ?, ?)`
    )
      .bind(
        ledgerId,
        outcome.user_id,
        outcome.id,
        outcome.task_id,
        chargeDelta,
        idempotencyKey,
        JSON.stringify({
          actorUserId,
          chargedOnAcceptance: true,
        }),
        now
      )
      .run();
    await env.DB.prepare(
      'UPDATE outcome_credit_accounts SET credits_balance = credits_balance + ?, updated_at = ? WHERE user_id = ?'
    )
      .bind(chargeDelta, now, outcome.user_id)
      .run();
  }

  await env.DB.prepare(
    `UPDATE task_outcomes
     SET status = 'accepted',
         accepted_at = COALESCE(accepted_at, ?),
         accepted_by = COALESCE(accepted_by, ?),
         completed_at = COALESCE(completed_at, ?),
         updated_at = ?
     WHERE id = ?`
  )
    .bind(now, actorUserId, now, now, outcome.id)
    .run();

  return {
    outcomeId: outcome.id,
    taskId: outcome.task_id,
    chargeCreditsDelta: chargeDelta,
    chargeEventType,
    idempotent,
  };
}

async function notifyFoundationApproved(env: Env, taskId: string): Promise<void> {
  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  const resumeResponse = await orchestrator
    .fetch(new Request('https://internal/foundation-approved', { method: 'POST' }))
    .catch(() => null);
  if (resumeResponse?.ok) return;

  const task = await env.DB.prepare(
    `SELECT id, user_id, goal_type, description, input_data, checkpoint_mode, requirements_json, canonical_prd, status, current_step, total_steps
     FROM tasks
     WHERE id = ?
     LIMIT 1`
  )
    .bind(taskId)
    .first<{
      id: string;
      user_id: string;
      goal_type: GoalType;
      description: string;
      input_data: string;
      checkpoint_mode: CheckpointMode;
      requirements_json: string;
      canonical_prd: string;
      status: string;
      current_step: number;
      total_steps: number;
    }>()
    .catch(() => null);
  if (!task) return;

  const safeToRestart =
    (task.status === 'planning' || task.status === 'pending') &&
    Number(task.current_step || 0) === 0 &&
    Number(task.total_steps || 0) === 0;
  if (!safeToRestart) return;

  await orchestrator.fetch(
    new Request('https://internal/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        taskId: task.id,
        userId: task.user_id,
        instruction: task.description,
        goalType: task.goal_type || 'custom',
        inputs: parseJson(task.input_data || '{}', {}),
        checkpointMode: task.checkpoint_mode || 'phase',
        requirements: parseJson(task.requirements_json || '{}', {}),
        canonicalPrd: task.canonical_prd || task.description,
      }),
    })
  ).catch(() => null);
}

async function emitTaskRuntimeEvent(
  env: Env,
  taskId: string,
  event: string,
  data: Record<string, unknown>
): Promise<void> {
  const orchestrator = env.TASK_ORCHESTRATOR.get(env.TASK_ORCHESTRATOR.idFromName(taskId));
  await orchestrator
    .fetch(
      new Request('https://internal/emit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event, data }),
      })
    )
    .catch(() => null);
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function csvCell(value: string): string {
  const normalized = value.replace(/\r?\n/g, ' ');
  return `"${normalized.replace(/"/g, '""')}"`;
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

async function logSecretAuditEvent(
  env: Env,
  userId: string,
  provider: string,
  action: 'upserted' | 'deleted',
  metadata: Record<string, unknown>
): Promise<void> {
  try {
    await env.DB.prepare(
      'INSERT INTO secret_audit_events (id, user_id, provider, action, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    )
      .bind(
        `sau_${crypto.randomUUID().slice(0, 12)}`,
        userId,
        provider,
        action,
        JSON.stringify(metadata),
        new Date().toISOString()
      )
      .run();
  } catch (error) {
    console.warn('secret_audit_log_failed', { provider, action, error: error instanceof Error ? error.message : String(error) });
  }
}
