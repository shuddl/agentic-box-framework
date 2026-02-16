import { DurableObject } from 'cloudflare:workers';
import type { AppEnv, GoalType } from '../env';
import { parseAllowedOrigins } from '../env';

type CheckpointMode = 'phase' | 'milestone';
type CheckpointState = 'idle' | 'running' | 'awaiting_input' | 'replanning' | 'resumed';
type Phase = 'define' | 'execute' | 'decide' | 'deliver';
type CommentIntent = 'note' | 'change_request';
type DeployTarget = 'cloudflare_managed';

interface TaskRequirements {
  providerKeysRequired: string[];
  deployTarget: DeployTarget;
}

interface TaskState {
  taskId: string;
  userId: string;
  goalType: GoalType;
  instruction: string;
  inputs: Record<string, unknown>;
  checkpointMode: CheckpointMode;
  requirements: TaskRequirements;
  canonicalPrd: string;
  activePhase: Phase;
  checkpointState: CheckpointState;
  status: 'pending' | 'planning' | 'executing' | 'completed' | 'failed' | 'cancelled';
  plan: { objective: string; approach: string; steps: Step[]; requiredTools: string[] } | null;
  currentStep: number;
  totalSteps: number;
  outputData: Record<string, unknown>;
  artifacts: Artifact[];
  executionLog: LogEntry[];
  tokensUsed: number;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
}

interface Step {
  stepNumber: number;
  action: string;
  description: string;
  dependencies: number[];
  estimatedTokens: number;
}

interface Artifact {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  r2Key: string;
  createdAt: string;
}

interface LogEntry {
  timestamp: string;
  stepNumber: number;
  action: string;
  status: string;
  message: string;
  tokensUsed?: number;
}

interface ClaudeResponse {
  content?: Array<{ type?: string; text?: string; [key: string]: unknown }>;
  usage?: { input_tokens?: number; output_tokens?: number };
  [key: string]: unknown;
}

interface QueuedComment {
  commentId: string;
  message: string;
  intent: CommentIntent;
  userId: string;
  createdAt: string;
}

export class TaskOrchestrator extends DurableObject {
  private state: TaskState | null = null;
  private aborted = false;
  private connections: Set<ReadableStreamDefaultController<Uint8Array>> = new Set();
  private appEnv: AppEnv;
  private queuedComments: QueuedComment[] = [];
  private cachedSecrets = new Map<string, string | null>();

  constructor(ctx: DurableObjectState, env: AppEnv) {
    super(ctx, env);
    this.appEnv = env;
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path === '/start') return this.start(request);
    if (path === '/stream') return this.stream(request);
    if (path === '/comment') return this.enqueueComment(request, 'note');
    if (path === '/replan') return this.enqueueComment(request, 'change_request');
    if (path === '/cancel') {
      if (this.state?.checkpointState !== 'awaiting_input') {
        return new Response(JSON.stringify({ error: 'Task can only be cancelled at checkpoint.' }), { status: 409 });
      }
      this.aborted = true;
      return new Response('OK');
    }
    if (path === '/status') return new Response(JSON.stringify(this.state || {}));
    return new Response('Not found', { status: 404 });
  }

  private async start(request: Request): Promise<Response> {
    const body = (await request.json()) as {
      taskId: string;
      userId: string;
      instruction: string;
      goalType?: GoalType;
      inputs?: Record<string, unknown>;
      checkpointMode?: CheckpointMode;
      requirements?: TaskRequirements;
      canonicalPrd?: string;
    };

    this.state = {
      taskId: body.taskId,
      userId: body.userId,
      goalType: body.goalType || 'custom',
      instruction: body.instruction,
      inputs: body.inputs || {},
      checkpointMode: body.checkpointMode || 'phase',
      requirements: body.requirements || { providerKeysRequired: [], deployTarget: 'cloudflare_managed' },
      canonicalPrd: body.canonicalPrd || body.instruction,
      activePhase: 'define',
      checkpointState: 'idle',
      status: 'pending',
      plan: null,
      currentStep: 0,
      totalSteps: 0,
      outputData: {},
      artifacts: [],
      executionLog: [],
      tokensUsed: 0,
      startedAt: null,
      completedAt: null,
      errorMessage: null,
    };

    this.ctx.waitUntil(this.execute());
    return new Response(JSON.stringify({ taskId: body.taskId, status: 'pending' }));
  }

  private async enqueueComment(request: Request, defaultIntent: CommentIntent): Promise<Response> {
    const body = (await request.json()) as {
      commentId: string;
      message?: string;
      intent?: CommentIntent;
      prdDelta?: string;
      userId: string;
      createdAt?: string;
    };

    if (!this.state || body.userId !== this.state.userId) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), { status: 403 });
    }

    const message = (body.message || body.prdDelta || '').trim();
    if (!message) return new Response(JSON.stringify({ error: 'Comment message required' }), { status: 400 });

    const queued: QueuedComment = {
      commentId: body.commentId,
      message,
      intent: body.intent || defaultIntent,
      userId: body.userId,
      createdAt: body.createdAt || new Date().toISOString(),
    };

    this.queuedComments.push(queued);
    this.broadcast('comment_queued', {
      commentId: queued.commentId,
      message: queued.message,
      intent: queued.intent,
      queuedAt: queued.createdAt,
      applyAt: 'next_checkpoint',
    });

    return new Response(JSON.stringify({ queued: true }));
  }

  private async execute(): Promise<void> {
    if (!this.state) return;

    this.state.startedAt = new Date().toISOString();
    this.state.status = 'planning';
    this.state.activePhase = 'define';
    this.state.checkpointState = 'running';
    this.broadcast('status', {
      status: 'planning',
      message: 'Analyzing goal...',
      stepNumber: this.state.currentStep,
      totalSteps: this.state.totalSteps,
      activePhase: this.state.activePhase,
      checkpointState: this.state.checkpointState,
    });

    try {
      await this.ensureManagedSandbox();
      await this.ensureRequiredSecrets();

      const plan = await this.plan();
      this.state.plan = plan;
      this.state.totalSteps = plan.steps.length;
      this.state.status = 'executing';
      this.broadcast('plan', { plan, totalSteps: this.state.totalSteps });
      await this.persist();

      await this.checkpoint('define');

      let index = 0;
      while (this.state.plan && index < this.state.plan.steps.length) {
        if (this.aborted) throw new Error('Task cancelled');

        const step = this.state.plan.steps[index];
        const phase = this.phaseForAction(step.action);
        this.state.activePhase = phase;
        this.state.checkpointState = 'running';

        this.state.currentStep = step.stepNumber;
        this.broadcast('step', {
          stepNumber: step.stepNumber,
          totalSteps: this.state.totalSteps,
          action: step.action,
          status: 'running',
          description: step.description,
          activePhase: this.state.activePhase,
          checkpointState: this.state.checkpointState,
        });

        const result = await this.executeStep(step);
        this.state.executionLog.push({
          timestamp: new Date().toISOString(),
          stepNumber: step.stepNumber,
          action: step.action,
          status: result.success ? 'completed' : 'failed',
          message: result.message,
          tokensUsed: result.tokensUsed,
        });
        this.state.tokensUsed += result.tokensUsed;

        this.broadcast('step', {
          stepNumber: step.stepNumber,
          totalSteps: this.state.totalSteps,
          action: step.action,
          status: result.success ? 'completed' : 'failed',
          description: step.description,
          tokensUsed: result.tokensUsed,
          activePhase: this.state.activePhase,
          checkpointState: this.state.checkpointState,
        });

        if (result.artifact) {
          this.state.artifacts.push(result.artifact);
          this.broadcast('artifact', result.artifact);
        }
        if (!result.success) throw new Error(result.error || 'Step failed');

        await this.persist();

        if (this.state.checkpointMode === 'milestone') {
          await this.checkpoint(phase);
        }

        index += 1;
      }

      if (this.state.checkpointMode === 'phase') {
        await this.checkpoint('deliver');
      }

      this.state.status = 'completed';
      this.state.completedAt = new Date().toISOString();
      this.state.checkpointState = 'idle';
      await this.persist();
      this.broadcast('complete', {
        status: 'completed',
        artifacts: this.state.artifacts,
        totalTokens: this.state.tokensUsed,
        duration: this.duration(),
        stepNumber: this.state.totalSteps,
        totalSteps: this.state.totalSteps,
      });
    } catch (error) {
      this.state.status = 'failed';
      this.state.errorMessage = error instanceof Error ? error.message : 'Unknown error';
      this.state.completedAt = new Date().toISOString();
      this.state.checkpointState = 'idle';
      await this.persist();
      this.broadcast('error', {
        status: 'failed',
        error: this.state.errorMessage,
        stepNumber: this.state.currentStep,
        totalSteps: this.state.totalSteps,
      });
    }
  }

  private async checkpoint(phase: Phase): Promise<void> {
    if (!this.state) return;

    this.state.activePhase = phase;
    this.state.checkpointState = 'awaiting_input';
    const now = new Date().toISOString();
    const checkpointId = `cp_${crypto.randomUUID().slice(0, 12)}`;

    await this.appEnv.DB.prepare(
      'INSERT INTO task_checkpoints (id, task_id, phase, status, opened_at, closed_at, replan_summary) VALUES (?, ?, ?, ?, ?, NULL, NULL)'
    )
      .bind(checkpointId, this.state.taskId, phase, 'open', now)
      .run();

    await this.persist();

    this.broadcast('checkpoint_reached', {
      checkpointId,
      phase,
      status: 'awaiting_input',
      canCancel: true,
      pendingCommentCount: await this.pendingCommentCount(),
      message: 'Checkpoint reached. Founder changes will be applied before execution resumes.',
    });

    this.state.checkpointState = 'replanning';
    await this.persist();

    const replanSummary = await this.applyQueuedChangesAtCheckpoint(phase, checkpointId);

    await this.appEnv.DB.prepare(
      'UPDATE task_checkpoints SET status = ?, closed_at = ?, replan_summary = ? WHERE id = ?'
    )
      .bind('closed', new Date().toISOString(), replanSummary || null, checkpointId)
      .run();

    this.state.checkpointState = 'resumed';
    this.broadcast('status', {
      status: this.state.status,
      message: replanSummary ? 'Replan applied. Resuming execution.' : 'No changes queued. Resuming execution.',
      stepNumber: this.state.currentStep,
      totalSteps: this.state.totalSteps,
      activePhase: this.state.activePhase,
      checkpointState: this.state.checkpointState,
    });

    await this.persist();
  }

  private async applyQueuedChangesAtCheckpoint(phase: Phase, checkpointId: string): Promise<string> {
    if (!this.state) return '';

    const dbRows = await this.appEnv.DB.prepare(
      `SELECT id, message, intent, created_at
       FROM task_comments
       WHERE task_id = ? AND user_id = ? AND applied_at_checkpoint IS NULL
       ORDER BY created_at ASC`
    )
      .bind(this.state.taskId, this.state.userId)
      .all<{
        id: string;
        message: string;
        intent: CommentIntent;
        created_at: string;
      }>();

    const pending = dbRows.results;
    if (pending.length === 0) {
      this.queuedComments = [];
      await this.syncPendingCommentCount();
      return '';
    }

    const changeRequests = pending.filter((comment) => comment.intent === 'change_request');
    const applyStamp = `${phase}:${new Date().toISOString()}`;

    if (changeRequests.length > 0) {
      const delta = changeRequests.map((comment, i) => `${i + 1}. ${comment.message}`).join('\n');
      this.state.canonicalPrd = `${this.state.canonicalPrd}\n\n[Checkpoint ${phase} updates]\n${delta}`;
      await this.replanRemainingSteps(changeRequests.map((c) => c.message));

      this.broadcast('replan_applied', {
        checkpointId,
        phase,
        appliedChangeCount: changeRequests.length,
        summary: `Applied ${changeRequests.length} change request(s) at ${phase} checkpoint.`,
        newTotalSteps: this.state.totalSteps,
      });
    }

    for (const comment of pending) {
      await this.appEnv.DB.prepare(
        'UPDATE task_comments SET applied_at_checkpoint = ?, updated_at = ? WHERE id = ? AND task_id = ?'
      )
        .bind(applyStamp, new Date().toISOString(), comment.id, this.state.taskId)
        .run();
    }

    await this.syncPendingCommentCount();
    this.queuedComments = [];

    return changeRequests.length > 0
      ? `Applied ${changeRequests.length} change request(s) and ${pending.length - changeRequests.length} note(s).`
      : `No plan changes. Stored ${pending.length} note(s).`;
  }

  private async replanRemainingSteps(changeRequests: string[]): Promise<void> {
    if (!this.state || !this.state.plan) return;

    const completed = this.state.plan.steps.filter((step) => step.stepNumber <= this.state!.currentStep);
    const nextStepNumber = completed.length > 0 ? completed[completed.length - 1].stepNumber + 1 : 1;

    const prompt = `You are replanning an active execution.

Goal: ${this.state.instruction}
Canonical PRD:\n${this.state.canonicalPrd}
Current context:\n${this.context()}
Applied founder changes:\n${changeRequests.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Return JSON only:
{"steps":[{"stepNumber":${nextStepNumber},"action":"generate","description":"...","dependencies":[],"estimatedTokens":1200}]}

Rules:
- Produce 1-6 concrete future steps.
- Keep action choices within: search, analyze, generate, write_file, build_frontend, human_task.
- Step numbers must start at ${nextStepNumber} and be sequential.`;

    const response = await this.claude(prompt, 2600);
    const parsed = this.parseJsonObject(response.text, 'checkpoint replan response') as {
      steps?: Array<Partial<Step>>;
    };

    if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
      return;
    }

    const replannedSteps: Step[] = parsed.steps.map((raw, idx) => ({
      stepNumber: nextStepNumber + idx,
      action: typeof raw.action === 'string' ? raw.action : 'generate',
      description: typeof raw.description === 'string' ? raw.description : 'Continue execution',
      dependencies: Array.isArray(raw.dependencies)
        ? raw.dependencies.map((d) => Number(d)).filter((d) => Number.isFinite(d))
        : [],
      estimatedTokens:
        typeof raw.estimatedTokens === 'number' && Number.isFinite(raw.estimatedTokens)
          ? Math.max(200, Math.round(raw.estimatedTokens))
          : 1200,
    }));

    this.state.plan.steps = [...completed, ...replannedSteps];
    this.state.totalSteps = this.state.plan.steps.length;
  }

  private async ensureManagedSandbox(): Promise<void> {
    if (!this.state || this.state.requirements.deployTarget !== 'cloudflare_managed') return;

    const environment = this.appEnv.ENVIRONMENT || 'production';
    const existing = await this.appEnv.DB.prepare(
      'SELECT id, namespace FROM user_sandboxes WHERE user_id = ? AND environment = ? LIMIT 1'
    )
      .bind(this.state.userId, environment)
      .first<{ id: string; namespace: string }>();

    if (existing) {
      await this.logMetric('sandbox_reconcile_count', 1, { mode: 'existing' });
      this.broadcast('demo_stage_ready', {
        stage: 'sandbox_ready',
        status: 'ready',
        sandboxId: existing.id,
        namespace: existing.namespace,
      });
      return;
    }

    const sandboxId = `sbx_${crypto.randomUUID().slice(0, 12)}`;
    const namespace = `${environment}_${this.state.userId.replace(/[^a-z0-9_-]/gi, '_').slice(0, 28)}`;
    const now = new Date().toISOString();

    await this.appEnv.DB.prepare(
      `INSERT INTO user_sandboxes (id, user_id, environment, namespace, status, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'ready', ?, ?, ?)`
    )
      .bind(sandboxId, this.state.userId, environment, namespace, JSON.stringify({ managed: true }), now, now)
      .run();
    await this.logMetric('sandbox_reconcile_count', 1, { mode: 'created' });
    await this.logSandboxEvent(sandboxId, 'reconcile', 'created', { namespace, environment });

    this.broadcast('demo_stage_ready', {
      stage: 'sandbox_ready',
      status: 'ready',
      sandboxId,
      namespace,
    });
  }

  private async ensureRequiredSecrets(): Promise<void> {
    if (!this.state) return;
    const required = this.state.requirements.providerKeysRequired || [];
    if (required.length === 0) return;

    const missing: string[] = [];
    for (const provider of required) {
      const key = await this.getProviderSecret(provider);
      if (!key) missing.push(provider);
    }

    if (missing.length > 0) {
      await this.logMetric('secrets_missing_block_count', 1, {
        missingProviders: missing.join(','),
        requiredProviders: required.join(','),
      });
      this.broadcast('secrets_missing', {
        requiredProviders: required,
        missingProviders: missing,
        message: 'Configure required provider keys before build can continue.',
      });
      throw new Error(`Missing required secret providers: ${missing.join(', ')}`);
    }
  }

  private async plan(): Promise<NonNullable<TaskState['plan']>> {
    const prompt = `You are a task planning agent. Create an execution plan for this goal.

GOAL TYPE: ${this.state!.goalType}
GOAL: ${this.state!.instruction}
CANONICAL PRD: ${this.state!.canonicalPrd}
INPUTS: ${JSON.stringify(this.state!.inputs)}

Create a plan with 4-8 concrete steps using these actions:
- search: Search web for information
- analyze: Synthesize/analyze gathered data
- generate: Generate text content
- write_file: Create output file (spreadsheet or document)
- build_frontend: Generate a complete frontend application (HTML/CSS/JS) with a live preview
- human_task: Create a human task when manual input or approval is needed

Respond ONLY with JSON:
{"objective":"goal","approach":"strategy","steps":[{"stepNumber":1,"action":"search","description":"what to do","dependencies":[],"estimatedTokens":1500}],"requiredTools":["search","write_file"]}`;

    const { text } = await this.claude(prompt, 2000);
    const parsed = this.parseJsonObject(text, 'plan response');

    if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
      throw new Error('Planning response did not include valid steps');
    }

    return parsed as NonNullable<TaskState['plan']>;
  }

  private async executeStep(
    step: Step
  ): Promise<{ success: boolean; tokensUsed: number; message: string; artifact?: Artifact; error?: string }> {
    try {
      if (step.action === 'search') {
        const r = await this.claudeWithSearch(
          `Research: ${step.description}\n\nContext:\n${this.context()}\n\nSearch thoroughly and summarize findings.`
        );
        const text = this.extractText(r);
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'search', results: text, raw: r };
        this.broadcast('output', { content: `Searching: ${step.description}\n${text.slice(0, 500)}...\n\n` });
        return {
          success: true,
          tokensUsed: this.resolveTokens(r, step.estimatedTokens),
          message: 'Search completed',
        };
      }

      if (step.action === 'analyze') {
        const r = await this.claude(
          `Analyze this data:\n\nOBJECTIVE: ${this.state!.plan?.objective}\nDATA: ${JSON.stringify(this.state!.outputData)}\nTASK: ${step.description}\n\nProvide comprehensive analysis.`,
          4000
        );
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'analyze', analysis: r.text };
        this.broadcast('output', { content: `Analysis:\n${r.text.slice(0, 500)}...\n\n` });
        return {
          success: true,
          tokensUsed: this.resolveTokens(r.raw, step.estimatedTokens),
          message: 'Analysis completed',
        };
      }

      if (step.action === 'generate') {
        const r = await this.claude(
          `Generate content:\n\nTASK: ${this.state!.canonicalPrd}\nCONTEXT: ${JSON.stringify(this.state!.outputData)}\nREQUIREMENT: ${step.description}\n\nGenerate high-quality content.`,
          6000
        );
        this.state!.outputData[`step_${step.stepNumber}`] = { action: 'generate', content: r.text };
        return {
          success: true,
          tokensUsed: this.resolveTokens(r.raw, step.estimatedTokens),
          message: 'Content generated',
        };
      }

      if (step.action === 'human_task') {
        const task = await this.createHumanTask(step.description);
        this.broadcast('human_task', task);
        return { success: true, tokensUsed: 0, message: 'Human task created' };
      }

      if (step.action === 'build_frontend') {
        const previewId = `prev_${crypto.randomUUID().slice(0, 12)}`;
        const r2Prefix = `previews/${this.state!.userId}/${previewId}`;
        this.broadcast('status', {
          status: 'building',
          message: 'Generating frontend application...',
          activePhase: this.state!.activePhase,
          checkpointState: this.state!.checkpointState,
        });

        const frontendPrompt = `Generate a complete, self-contained frontend application.

TASK: ${this.state!.canonicalPrd}
CONTEXT: ${JSON.stringify(this.state!.outputData)}
REQUIREMENT: ${step.description}

Create a polished, responsive web application. Use modern CSS and vanilla JavaScript.
All assets must be inlined or self-contained (no external CDN dependencies).

Respond ONLY with JSON in this exact format:
{"framework":"static","files":[{"path":"index.html","content":"<!DOCTYPE html>..."},{"path":"styles.css","content":"body {...}"},{"path":"script.js","content":"..."}]}`;

        const response = await this.claude(frontendPrompt, 8000);
        const parsed = this.parseJsonObject(response.text, 'frontend build response') as {
          framework?: string;
          files?: Array<{ path: string; content: string }>;
        };

        if (!Array.isArray(parsed.files) || parsed.files.length === 0) {
          throw new Error('Frontend build response did not include files');
        }

        const fileManifest: string[] = [];
        for (const file of parsed.files) {
          const safePath = file.path
            .split('/')
            .filter((s) => s !== '.' && s !== '..' && s !== '')
            .join('/');
          if (!safePath) continue;
          const r2Key = `${r2Prefix}/${safePath}`;
          await this.appEnv.WORKSPACES.put(r2Key, file.content, {
            httpMetadata: { contentType: this.mimeType(safePath) },
          });
          fileManifest.push(safePath);
          this.broadcast('output', { content: `Created: ${safePath}\n` });
        }

        const previewUrl = `/preview/${previewId}/`;
        const now = new Date().toISOString();
        await this.appEnv.DB.prepare(
          `INSERT INTO previews (id, task_id, user_id, name, status, framework, entry_file, r2_prefix, preview_url, build_log, file_manifest, created_at, updated_at) VALUES (?, ?, ?, ?, 'live', ?, 'index.html', ?, ?, '[]', ?, ?, ?)`
        )
          .bind(
            previewId,
            this.state!.taskId,
            this.state!.userId,
            step.description.slice(0, 100),
            parsed.framework || 'static',
            r2Prefix,
            previewUrl,
            JSON.stringify(fileManifest),
            now,
            now
          )
          .run();

        this.broadcast('preview', { previewId, previewUrl, status: 'live', files: fileManifest });
        this.broadcast('demo_stage_ready', {
          stage: 'deliver_preview',
          status: 'ready',
          previewId,
          previewUrl,
        });

        const totalSize = parsed.files.reduce((s, f) => s + new TextEncoder().encode(f.content).length, 0);
        const artifact: Artifact = {
          id: previewId,
          filename: 'index.html',
          mimeType: 'text/html',
          size: totalSize,
          r2Key: `${r2Prefix}/index.html`,
          createdAt: now,
        };
        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens),
          message: `Preview live at ${previewUrl}`,
          artifact,
        };
      }

      if (step.action === 'write_file') {
        const isSpreadsheet = /spreadsheet|xlsx|csv|table|matrix/i.test(step.description);
        const format = isSpreadsheet ? 'CSV with headers' : 'Markdown';
        const response = await this.claude(
          `Create a ${format} file:\n\nTASK: ${this.state!.canonicalPrd}\nDATA: ${JSON.stringify(this.state!.outputData)}\nREQUIREMENT: ${step.description}\n\nOutput ONLY the file content, ready for use.`,
          8000
        );

        const artifactId = `art_${crypto.randomUUID().slice(0, 12)}`;
        const ext = isSpreadsheet ? 'csv' : 'md';
        const mime = isSpreadsheet ? 'text/csv' : 'text/markdown';
        const filename = `output-${Date.now()}.${ext}`;
        const r2Key = `workspaces/${this.state!.userId}/${this.state!.taskId}/${artifactId}/${filename}`;

        await this.appEnv.WORKSPACES.put(r2Key, response.text, { httpMetadata: { contentType: mime } });

        const artifact: Artifact = {
          id: artifactId,
          filename,
          mimeType: mime,
          size: new TextEncoder().encode(response.text).length,
          r2Key,
          createdAt: new Date().toISOString(),
        };
        return {
          success: true,
          tokensUsed: this.resolveTokens(response.raw, step.estimatedTokens),
          message: `Created ${filename}`,
          artifact,
        };
      }

      return {
        success: false,
        tokensUsed: 0,
        message: 'Unknown action',
        error: `Unknown action: ${step.action}`,
      };
    } catch (e) {
      return {
        success: false,
        tokensUsed: 0,
        message: 'Step failed',
        error: e instanceof Error ? e.message : 'Unknown',
      };
    }
  }

  private async createHumanTask(taskDescription: string): Promise<Record<string, unknown>> {
    const now = new Date().toISOString();
    const id = `htask_${crypto.randomUUID().slice(0, 12)}`;
    const goalTitle = this.state!.instruction.slice(0, 80);
    const task = {
      id,
      goalId: this.state!.taskId,
      goalTitle,
      task: taskDescription,
      reason: 'Manual approval or missing external input required.',
      context: `Goal type: ${this.state!.goalType}`,
      afterCompletion: 'Agent execution can continue automatically.',
      priority: 'high',
      timeSensitive: true,
      status: 'pending',
      createdAt: now,
    };

    await this.appEnv.DB.prepare(
      `INSERT INTO human_tasks (id, goal_id, goal_title, task, reason, context, after_completion, priority, time_sensitive, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        task.goalId,
        task.goalTitle,
        task.task,
        task.reason,
        task.context,
        task.afterCompletion,
        task.priority,
        1,
        'pending',
        now
      )
      .run();

    return task;
  }

  private async claude(
    prompt: string,
    maxTokens: number
  ): Promise<{ text: string; raw: ClaudeResponse }> {
    const data = await this.callAnthropic({
      model: 'claude-sonnet-4-20250514',
      max_tokens: maxTokens,
      messages: [{ role: 'user', content: prompt }],
    });

    return { text: this.extractText(data), raw: data };
  }

  private async claudeWithSearch(prompt: string): Promise<ClaudeResponse> {
    return this.callAnthropic({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 4096,
      tools: [{ type: 'web_search_20250305', name: 'web_search' }],
      messages: [{ role: 'user', content: prompt }],
    });
  }

  private async callAnthropic(payload: Record<string, unknown>): Promise<ClaudeResponse> {
    const attempts = 3;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      try {
        const userSecret = await this.getProviderSecret('anthropic');
        const apiKey = userSecret || this.appEnv.ANTHROPIC_API_KEY;
        if (!apiKey) {
          throw new Error('Anthropic API key not configured. Set account secret or worker secret.');
        }

        const r = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify(payload),
        });

        if (!r.ok) {
          const message = await r.text();
          const retryable = r.status === 429 || r.status >= 500;
          if (retryable && attempt < attempts) {
            await this.sleep(250 * attempt);
            continue;
          }
          throw new Error(`Claude API error (${r.status}): ${message}`);
        }

        return (await r.json()) as ClaudeResponse;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Unknown Anthropic error');
        if (attempt < attempts) {
          await this.sleep(250 * attempt);
          continue;
        }
      }
    }

    throw lastError || new Error('Anthropic request failed');
  }

  private async getProviderSecret(provider: string): Promise<string | null> {
    if (!this.state) return null;
    if (this.cachedSecrets.has(provider)) return this.cachedSecrets.get(provider) || null;

    const row = await this.appEnv.DB.prepare(
      'SELECT ciphertext, iv FROM user_secret_profiles WHERE user_id = ? AND provider = ? LIMIT 1'
    )
      .bind(this.state.userId, provider)
      .first<{ ciphertext: string; iv: string }>();

    if (!row) {
      this.cachedSecrets.set(provider, null);
      return null;
    }

    try {
      const value = await this.decryptSecret(row.ciphertext, row.iv);
      this.cachedSecrets.set(provider, value);
      return value;
    } catch {
      this.cachedSecrets.set(provider, null);
      return null;
    }
  }

  private async decryptSecret(ciphertext: string, iv: string): Promise<string> {
    if (!this.appEnv.SECRETS_ENCRYPTION_KEY) {
      throw new Error('Missing SECRETS_ENCRYPTION_KEY');
    }

    const raw = new TextEncoder().encode(this.appEnv.SECRETS_ENCRYPTION_KEY);
    const digest = await crypto.subtle.digest('SHA-256', raw);
    const key = await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['decrypt']);

    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: this.base64ToBytes(iv) },
      key,
      this.base64ToBytes(ciphertext)
    );
    return new TextDecoder().decode(decrypted);
  }

  private base64ToBytes(input: string): Uint8Array {
    const binary = atob(input);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  private extractText(r: ClaudeResponse): string {
    if (!Array.isArray(r.content)) return JSON.stringify(r);

    const lines: string[] = [];
    for (const block of r.content) {
      if (block.type === 'text' && typeof block.text === 'string') {
        lines.push(block.text);
      }
      if (block.type?.includes('tool') && typeof block.text === 'string') {
        lines.push(block.text);
      }
    }

    return lines.join('\n').trim() || JSON.stringify(r);
  }

  private resolveTokens(r: ClaudeResponse, fallback: number): number {
    const usage = r.usage;
    if (!usage) return fallback || 0;
    const input = usage.input_tokens || 0;
    const output = usage.output_tokens || 0;
    const total = input + output;
    return total > 0 ? total : fallback || 0;
  }

  private parseJsonObject(text: string, source: string): Record<string, unknown> {
    const normalized = text.trim();
    const candidates: string[] = [];

    candidates.push(normalized);

    const fenced = normalized.match(/```(?:json)?\s*\n([\s\S]*?)\n```/i);
    if (fenced?.[1]) candidates.push(fenced[1].trim());

    const firstBrace = normalized.indexOf('{');
    const lastBrace = normalized.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      candidates.push(normalized.slice(firstBrace, lastBrace + 1));
    }

    for (const candidate of candidates) {
      if (!candidate) continue;
      try {
        const parsed = JSON.parse(candidate);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        // Try next candidate.
      }
    }

    throw new Error(`Unable to parse JSON from ${source}`);
  }

  private context(): string {
    if (!this.state || !Object.keys(this.state.outputData).length) return 'No previous context.';

    return Object.entries(this.state.outputData)
      .map(([k, v]) => `${k}: ${JSON.stringify(v).slice(0, 500)}`)
      .join('\n\n');
  }

  private phaseForAction(action: string): Phase {
    if (action === 'human_task') return 'decide';
    if (action === 'build_frontend' || action === 'write_file') return 'deliver';
    return 'execute';
  }

  private async pendingCommentCount(): Promise<number> {
    if (!this.state) return 0;
    const count = await this.appEnv.DB.prepare(
      'SELECT COUNT(*) as count FROM task_comments WHERE task_id = ? AND user_id = ? AND applied_at_checkpoint IS NULL'
    )
      .bind(this.state.taskId, this.state.userId)
      .first<{ count: number }>();
    return count?.count || 0;
  }

  private async syncPendingCommentCount(): Promise<void> {
    if (!this.state) return;
    const pending = await this.pendingCommentCount();
    await this.appEnv.DB.prepare('UPDATE tasks SET pending_comment_count = ?, updated_at = ? WHERE id = ?')
      .bind(pending, new Date().toISOString(), this.state.taskId)
      .run();
  }

  private stream(request: Request): Response {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        this.connections.add(controller);
        if (this.state) {
          controller.enqueue(
            encoder.encode(
              `event: status\ndata: ${JSON.stringify({
                status: this.state.status,
                stepNumber: this.state.currentStep,
                totalSteps: this.state.totalSteps,
                activePhase: this.state.activePhase,
                checkpointState: this.state.checkpointState,
              })}\n\n`
            )
          );
        }
      },
      cancel: () => {
        // Cloudflare closes stream.
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': this.resolveSseOrigin(request),
      },
    });
  }

  private resolveSseOrigin(request: Request): string {
    const origin = request.headers.get('Origin');
    const allowedOrigins = parseAllowedOrigins(this.appEnv.ALLOWED_ORIGINS);
    if (origin && allowedOrigins.includes(origin)) return origin;
    return allowedOrigins[0] || '*';
  }

  private broadcast(event: string, data: unknown): void {
    const msg = new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    for (const controller of this.connections) {
      try {
        controller.enqueue(msg);
      } catch {
        this.connections.delete(controller);
      }
    }
  }

  private async persist(): Promise<void> {
    if (!this.state) return;

    await this.appEnv.DB.prepare(
      `UPDATE tasks SET status=?, plan=?, current_step=?, total_steps=?, output_data=?, artifacts=?, execution_log=?, llm_tokens_used=?, checkpoint_mode=?, requirements_json=?, canonical_prd=?, active_phase=?, checkpoint_state=?, started_at=?, completed_at=?, error_message=?, updated_at=? WHERE id=?`
    )
      .bind(
        this.state.status,
        JSON.stringify(this.state.plan),
        this.state.currentStep,
        this.state.totalSteps,
        JSON.stringify(this.state.outputData),
        JSON.stringify(this.state.artifacts),
        JSON.stringify(this.state.executionLog),
        this.state.tokensUsed,
        this.state.checkpointMode,
        JSON.stringify(this.state.requirements),
        this.state.canonicalPrd,
        this.state.activePhase,
        this.state.checkpointState,
        this.state.startedAt,
        this.state.completedAt,
        this.state.errorMessage,
        new Date().toISOString(),
        this.state.taskId
      )
      .run();
  }

  private duration(): number {
    if (!this.state?.startedAt || !this.state?.completedAt) return 0;
    return Math.round(
      (new Date(this.state.completedAt).getTime() - new Date(this.state.startedAt).getTime()) / 1000
    );
  }

  private mimeType(path: string): string {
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
    return types[ext] || 'application/octet-stream';
  }

  private async sleep(ms: number): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  private async logMetric(
    metricName: string,
    metricValue: number,
    dimensions: Record<string, unknown>
  ): Promise<void> {
    if (!this.state) return;
    try {
      await this.appEnv.DB.prepare(
        'INSERT INTO operational_metrics (id, metric_name, metric_value, dimensions_json, created_at) VALUES (?, ?, ?, ?, ?)'
      )
        .bind(
          `met_${crypto.randomUUID().slice(0, 12)}`,
          metricName,
          metricValue,
          JSON.stringify({ taskId: this.state.taskId, userId: this.state.userId, ...dimensions }),
          new Date().toISOString()
        )
        .run();
    } catch {
      // Metrics are best effort and must not block task execution.
    }
  }

  private async logSandboxEvent(
    sandboxId: string | null,
    eventName: string,
    status: string,
    details: Record<string, unknown>
  ): Promise<void> {
    if (!this.state) return;
    try {
      await this.appEnv.DB.prepare(
        'INSERT INTO sandbox_lifecycle_events (id, sandbox_id, user_id, event_name, status, details_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
        .bind(
          `sbe_${crypto.randomUUID().slice(0, 12)}`,
          sandboxId,
          this.state.userId,
          eventName,
          status,
          JSON.stringify(details),
          new Date().toISOString()
        )
        .run();
    } catch {
      // Lifecycle event logging is best effort.
    }
  }
}
