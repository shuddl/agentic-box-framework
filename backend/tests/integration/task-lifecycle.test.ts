/**
 * Integration test: Task lifecycle flows.
 *
 * Verifies the full create -> get -> list -> comment -> delete flow by calling
 * the Worker's fetch handler directly with a mocked AppEnv. No network calls.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class { constructor(ctx?: unknown, env?: unknown) { (this as any).ctx = ctx; (this as any).env = env; } },
  WorkerEntrypoint: class {},
  RpcTarget: class {},
}));

import { createMockAppEnv, createAuthenticatedRequest } from './test-helpers';
import type { AppEnv } from '../../src/env';

// Import the default export (Worker handler) from index.ts
import worker from '../../src/index';

const TEST_USER = 'test-user-lifecycle';

// Helper to call the worker fetch handler
async function callWorker(env: AppEnv, request: Request): Promise<Response> {
  const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
  return worker.fetch(request, env, ctx);
}

async function parseBody<T = Record<string, unknown>>(res: Response): Promise<T> {
  return res.json() as Promise<T>;
}

describe('Task lifecycle integration', () => {
  let env: AppEnv;
  let dbInternals: ReturnType<typeof createMockAppEnv>['dbInternals'];

  beforeEach(() => {
    const mock = createMockAppEnv();
    env = mock.env;
    dbInternals = mock.dbInternals;
  });

  // ── 1. Create task returns an ID ────────────────────────────────────────
  it('POST /api/tasks creates a task and returns an id', async () => {
    const req = createAuthenticatedRequest('POST', '/api/tasks', {
      instruction: 'Build a landing page for my SaaS product with signup form',
      title: 'Landing page build',
      goalType: 'build',
    }, TEST_USER);

    const res = await callWorker(env, req);
    const body = await parseBody(res);

    // 201 = created
    expect(res.status).toBe(201);
    expect(body).toHaveProperty('id');
    expect(typeof body.id).toBe('string');
    expect(body.id).toBeTruthy();
  });

  // ── 2. Create task validates minimum instruction length ─────────────────
  it('POST /api/tasks rejects instruction < 10 chars', async () => {
    const req = createAuthenticatedRequest('POST', '/api/tasks', {
      instruction: 'short',
    }, TEST_USER);

    const res = await callWorker(env, req);
    const body = await parseBody(res);

    expect(res.status).toBe(400);
    expect(body.error).toMatch(/at least 10 characters/i);
  });

  // ── 3. Create then get returns the same task ────────────────────────────
  it('GET /api/tasks/:id returns the created task', async () => {
    // Seed a task directly into the mock DB to avoid depending on DO round-trip
    const taskId = 'task-get-test-001';
    dbInternals.seed('tasks', [{
      id: taskId,
      user_id: TEST_USER,
      goal_type: 'build',
      title: 'Test task for get',
      description: 'A test task',
      status: 'created',
      current_step: 0,
      total_steps: 5,
      artifacts: '[]',
      llm_tokens_used: 0,
      checkpoint_mode: 'phase',
      requirements_json: '{}',
      active_phase: 'define',
      checkpoint_state: 'idle',
      pending_comment_count: 0,
      plan: 'null',
      input_data: '{}',
      output_data: 'null',
      execution_log: '[]',
      cost_cents: 0,
      canonical_prd: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      started_at: null,
      completed_at: null,
      error_message: null,
    }]);

    const req = createAuthenticatedRequest('GET', `/api/tasks/${taskId}`, undefined, TEST_USER);
    const res = await callWorker(env, req);
    const body = await parseBody(res);

    expect(res.status).toBe(200);
    expect(body.id).toBe(taskId);
    expect(body.title).toBe('Test task for get');
    expect(body.goalType).toBe('build');
    expect(body.status).toBe('created');
  });

  // ── 4. List tasks includes seeded task ──────────────────────────────────
  it('GET /api/tasks lists tasks for the authenticated user', async () => {
    const taskId = 'task-list-test-001';
    dbInternals.seed('tasks', [{
      id: taskId,
      user_id: TEST_USER,
      goal_type: 'custom',
      title: 'Listed task',
      description: null,
      status: 'completed',
      current_step: 3,
      total_steps: 3,
      artifacts: '[]',
      llm_tokens_used: 100,
      checkpoint_mode: 'phase',
      requirements_json: '{}',
      active_phase: 'build',
      checkpoint_state: 'idle',
      pending_comment_count: 0,
      preview_url: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      completed_at: new Date().toISOString(),
    }]);

    const req = createAuthenticatedRequest('GET', '/api/tasks?limit=10', undefined, TEST_USER);
    const res = await callWorker(env, req);
    const body = await parseBody<{ tasks: Array<{ id: string; title: string }> }>(res);

    expect(res.status).toBe(200);
    expect(body.tasks).toBeDefined();
    expect(Array.isArray(body.tasks)).toBe(true);
    const match = body.tasks.find((t) => t.id === taskId);
    expect(match).toBeDefined();
    expect(match!.title).toBe('Listed task');
  });

  // ── 5. Add comment to a task ────────────────────────────────────────────
  it('POST /api/tasks/:id/comments adds a comment', async () => {
    const taskId = 'task-comment-test-001';
    dbInternals.seed('tasks', [{
      id: taskId,
      user_id: TEST_USER,
      goal_type: 'build',
      title: 'Commentable task',
      status: 'completed',
      pending_comment_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }]);

    const req = createAuthenticatedRequest('POST', `/api/tasks/${taskId}/comments`, {
      message: 'Please change the hero section color to blue.',
      intent: 'change_request',
    }, TEST_USER);

    const res = await callWorker(env, req);
    const body = await parseBody(res);

    // 201 = created
    expect(res.status).toBe(201);
    expect(body).toHaveProperty('id');

    // Verify the comment was stored in the mock DB
    const comments = dbInternals.tables.get('task_comments') ?? [];
    expect(comments.length).toBeGreaterThanOrEqual(1);
    const stored = comments.find((c) => c.task_id === taskId);
    expect(stored).toBeDefined();
    expect(stored!.message).toBe('Please change the hero section color to blue.');
    expect(stored!.intent).toBe('change_request');
  });

  // ── 6. List comments for a task ─────────────────────────────────────────
  it('GET /api/tasks/:id/comments returns stored comments', async () => {
    const taskId = 'task-listcmt-001';
    dbInternals.seed('tasks', [{
      id: taskId,
      user_id: TEST_USER,
      status: 'completed',
    }]);
    dbInternals.seed('task_comments', [{
      id: 'cmt-1',
      task_id: taskId,
      user_id: TEST_USER,
      message: 'First comment',
      intent: 'note',
      applied_at_checkpoint: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }]);

    const req = createAuthenticatedRequest('GET', `/api/tasks/${taskId}/comments`, undefined, TEST_USER);
    const res = await callWorker(env, req);
    const body = await parseBody<{ comments: Array<{ id: string; message: string }> }>(res);

    expect(res.status).toBe(200);
    expect(body.comments).toBeDefined();
    expect(body.comments.length).toBe(1);
    expect(body.comments[0].message).toBe('First comment');
  });

  // ── 7. Delete (cancel) a task ───────────────────────────────────────────
  it('DELETE /api/tasks/:id cancels a task', async () => {
    const taskId = 'task-cancel-001';
    dbInternals.seed('tasks', [{
      id: taskId,
      user_id: TEST_USER,
      status: 'created',
      checkpoint_state: 'idle',
      updated_at: new Date().toISOString(),
    }]);

    const req = createAuthenticatedRequest('DELETE', `/api/tasks/${taskId}`, undefined, TEST_USER);
    const res = await callWorker(env, req);
    const body = await parseBody(res);

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);

    // Verify status updated in DB
    const tasks = dbInternals.tables.get('tasks') ?? [];
    const updated = tasks.find((t) => t.id === taskId);
    expect(updated).toBeDefined();
    expect(updated!.status).toBe('cancelled');
  });

  // ── 8. Get non-existent task returns 404 ────────────────────────────────
  it('GET /api/tasks/:id for missing task returns 404', async () => {
    const req = createAuthenticatedRequest('GET', '/api/tasks/nonexistent-id', undefined, TEST_USER);
    const res = await callWorker(env, req);
    const body = await parseBody(res);

    expect(res.status).toBe(404);
    expect(body.error).toBeDefined();
  });
});
