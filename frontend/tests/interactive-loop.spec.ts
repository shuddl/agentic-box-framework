import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    type Listener = (event: MessageEvent) => void;

    class MockEventSource {
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSED = 2;
      readyState = MockEventSource.CONNECTING;
      url: string;
      withCredentials = false;
      private listeners: Record<string, Listener[]> = {};
      private closed = false;

      constructor(url: string) {
        this.url = url;
        this.readyState = MockEventSource.OPEN;
        setTimeout(
          () => this.emit('status', { status: 'executing', message: 'Running phase', activePhase: 'execute', checkpointState: 'running' }),
          60
        );
        setTimeout(
          () => this.emit('checkpoint_reached', { checkpointId: 'cp_1', phase: 'execute', status: 'awaiting_input', pendingCommentCount: 0 }),
          100
        );
        setTimeout(
          () => this.emit('comment_queued', { commentId: 'cmt_1', message: 'Improve CTA hierarchy', intent: 'note', queuedAt: new Date().toISOString(), applyAt: 'next_checkpoint' }),
          140
        );
        setTimeout(
          () => this.emit('replan_applied', { checkpointId: 'cp_1', phase: 'execute', appliedChangeCount: 1, summary: 'Applied founder delta', newTotalSteps: 5 }),
          520
        );
        setTimeout(
          () =>
            this.emit('secrets_missing', {
              requiredProviders: ['anthropic', 'github'],
              missingProviders: ['github'],
              message: 'Configure github key',
            }),
          220
        );
      }

      addEventListener(type: string, listener: Listener) {
        if (!this.listeners[type]) this.listeners[type] = [];
        this.listeners[type].push(listener);
      }

      removeEventListener(type: string, listener: Listener) {
        this.listeners[type] = (this.listeners[type] || []).filter((l) => l !== listener);
      }

      close() {
        this.closed = true;
        this.readyState = MockEventSource.CLOSED;
      }

      private emit(type: string, payload: unknown) {
        if (this.closed) return;
        const event = { data: JSON.stringify(payload) } as MessageEvent;
        for (const listener of this.listeners[type] || []) listener(event);
      }
    }

    (window as unknown as { EventSource: typeof MockEventSource }).EventSource = MockEventSource;
  });

  await page.route('**/api/tasks?limit=**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        tasks: [
          {
            id: 'task_live',
            userId: 'owner',
            goalType: 'build',
            title: 'Launch product page',
            description: 'Ship a live launch page',
            status: 'executing',
            currentStep: 2,
            totalSteps: 4,
            artifacts: [],
            tokensUsed: 100,
            checkpointMode: 'phase',
            requirements: { providerKeysRequired: ['anthropic', 'github'], deployTarget: 'cloudflare_managed' },
            activePhase: 'execute',
            checkpointState: 'running',
            pendingCommentCount: 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            completedAt: null,
          },
        ],
      }),
    });
  });

  await page.route('**/api/human-tasks**', async (route) => {
    if (route.request().method() === 'PATCH') {
      const taskId = route.request().url().split('/').pop() || 'unknown';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: taskId, status: 'completed' }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        humanTasks: [
          {
            id: 'htask_live',
            goalId: 'task_live',
            goalTitle: 'Launch product page',
            task: 'Approve launch checklist',
            reason: 'Manual release confirmation needed',
            context: '',
            afterCompletion: 'Rollout can continue',
            priority: 'high',
            timeSensitive: true,
            status: 'pending',
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/secrets/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        secrets: [{ provider: 'anthropic', configured: true, updatedAt: new Date().toISOString(), version: 1 }],
      }),
    });
  });

  await page.route('**/api/secrets', async (route, request) => {
    const payload = request.postDataJSON() as { provider: string; value: string };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ provider: payload.provider, updatedAt: new Date().toISOString(), version: 2 }),
    });
  });

  await page.route('**/api/tasks/task_live/comments', async (route, request) => {
    if (request.method() === 'POST') {
      const body = request.postDataJSON() as { message: string; intent: string };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: `cmt_${Date.now()}`,
          taskId: 'task_live',
          message: body.message,
          intent: body.intent,
          createdAt: new Date().toISOString(),
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        comments: [
          {
            id: 'cmt_seed',
            taskId: 'task_live',
            userId: 'owner',
            message: 'Initial comment',
            intent: 'note',
            appliedAtCheckpoint: null,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/task_live/replan', async (route) => {
    await route.fulfill({
      status: 202,
      contentType: 'application/json',
      body: JSON.stringify({ accepted: true, id: 'cmt_replan' }),
    });
  });

  await page.route('**/api/tasks/task_live/deliverables**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        deliverables: [
          {
            id: 'prev_1',
            taskId: 'task_live',
            type: 'preview',
            filename: 'Launch preview',
            mimeType: 'text/html',
            size: 0,
            r2Key: '',
            url: 'http://localhost:3000/preview/prev_1/',
            status: 'live',
            createdAt: new Date().toISOString(),
          },
          {
            id: 'art_1',
            taskId: 'task_live',
            type: 'artifact',
            filename: 'handoff.md',
            mimeType: 'text/markdown',
            size: 2000,
            r2Key: 'workspaces/owner/task_live/art_1/handoff.md',
            url: 'http://localhost:3000/api/tasks/task_live',
            status: 'ready',
            createdAt: new Date().toISOString(),
          },
        ],
        nextCursor: null,
      }),
    });
  });

  await page.route('**/api/tasks/task_live/agents', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        agents: [
          {
            id: 'agt_live_1',
            taskId: 'task_live',
            userId: 'owner',
            role: 'growth',
            assignedGoal: 'Run and iterate experiments to increase qualified signups.',
            status: 'ready',
            sandboxNamespace: 'production_owner_grow',
            latestOutput: 'First experiment plan drafted and instrumentation enabled.',
            metadata: { cycleAssigned: 1, actionsCompleted: 3 },
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          {
            id: 'agt_live_2',
            taskId: 'task_live',
            userId: 'owner',
            role: 'backend',
            assignedGoal: 'Build backend event ingestion and lifecycle automation.',
            status: 'ready',
            sandboxNamespace: 'production_owner_back',
            latestOutput: null,
            metadata: { cycleAssigned: 1, actionsCompleted: 1 },
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/task_live/objective', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        iterations: [
          {
            id: 'iter_live_2',
            taskId: 'task_live',
            cycleNumber: 2,
            targetValue: 2000,
            currentValue: 980,
            reached: false,
            summary: 'Cycle 2 improved activation from baseline.',
            createdAt: new Date().toISOString(),
          },
          {
            id: 'iter_live_1',
            taskId: 'task_live',
            cycleNumber: 1,
            targetValue: 2000,
            currentValue: 620,
            reached: false,
            summary: 'Cycle 1 baseline.',
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/sandboxes/owner/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        sandbox: {
          id: 'sbx_1',
          userId: 'owner',
          environment: 'production',
          namespace: 'production_owner',
          status: 'ready',
          metadata: { managed: true },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        monitoring: { orphanPreviewCount: 0 },
      }),
    });
  });

  await page.route('**/api/sandboxes/owner/reconcile', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sandboxId: 'sbx_1', namespace: 'production_owner', status: 'ready', created: false }),
    });
  });

  await page.route('**/api/sandboxes/sbx_1/teardown', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sandboxId: 'sbx_1', status: 'teardown_requested', message: 'ok' }),
    });
  });

  await page.route('**/api/analytics/events', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ accepted: 1 }),
    });
  });
});

test('interactive loop supports comment queue, replan, missing-secrets state, deliverables history, and sandbox controls', async ({
  page,
}) => {
  await page.goto('/');

  await expect(page.getByText(/Launch product page/i).first()).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.getByText(/Missing secrets: github/i)).toBeVisible();

  await page.getByPlaceholder(/Add a note while build runs/i).fill('Tune hero messaging');
  await page.getByRole('button', { name: 'Queue Comment' }).click();

  await page.getByPlaceholder(/Describe required PRD changes/i).fill('Shift CTA from waitlist to instant demo access');
  await page.getByRole('button', { name: 'Queue Replan' }).click();

  await expect(page.getByText(/Deliverables history/i)).toBeVisible();
  await expect(page.getByText('Launch preview')).toBeVisible();
  await expect(page.getByText('handoff.md')).toBeVisible();
  await expect(page.getByText('Agent Force Productivity')).toBeVisible();
  await expect(page.getByText('Objective Progress')).toBeVisible();
  await expect(page.getByText('Latest cycle #2')).toBeVisible();
  await expect(page.getByText('Growth')).toBeVisible();

  await page.getByRole('button', { name: 'Reconcile' }).click();
  await page.getByRole('button', { name: 'Teardown' }).click();
  await expect(page.getByText(/teardown_requested/i)).toBeVisible();
});

test('checkpoint state transitions from awaiting input to resumed', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByText('Awaiting Founder Input')).toBeVisible();
  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();
});

test('renders pending approval details for decision workflow', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Approval needed' })).toBeVisible();
  await expect(page.getByText('Manual release confirmation needed')).toBeVisible();
  await expect(page.getByText('Rollout can continue')).toBeVisible();
});
