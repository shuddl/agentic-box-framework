import { test, expect } from '@playwright/test';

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

        setTimeout(() => this.emit('status', { status: 'planning', message: 'Analyzing goal...' }), 80);
        setTimeout(
          () => this.emit('plan', { totalSteps: 3, plan: { steps: [{ description: 'Plan' }, { description: 'Build' }, { description: 'Deliver' }] } }),
          150
        );
        setTimeout(
          () => this.emit('step', { stepNumber: 1, totalSteps: 3, action: 'analyze', status: 'completed', description: 'Gather requirements' }),
          230
        );
        setTimeout(
          () => this.emit('preview', { previewId: 'prev_demo', previewUrl: '/preview/prev_demo/', status: 'live', files: ['index.html'] }),
          300
        );
        setTimeout(
          () => this.emit('human_task', {
            id: 'htask_demo',
            goalId: 'task_demo',
            goalTitle: 'Launch product page',
            task: 'Approve hero copy and CTA',
            reason: 'Final brand signoff required.',
            context: 'Draft copy attached in timeline.',
            afterCompletion: 'Publishing can continue.',
            priority: 'high',
            timeSensitive: true,
            status: 'pending',
            createdAt: new Date().toISOString(),
          }),
          370
        );
        setTimeout(
          () => this.emit('complete', { status: 'completed', totalTokens: 1284, duration: 14, stepNumber: 3, totalSteps: 3 }),
          520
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
        for (const listener of this.listeners[type] || []) {
          listener(event);
        }
      }
    }

    (window as unknown as { EventSource: typeof MockEventSource }).EventSource =
      MockEventSource;
  });

  await page.route('**/api/tasks?limit=**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tasks: [] }),
    });
  });

  await page.route('**/api/human-tasks**', async (route, request) => {
    if (request.method() === 'PATCH') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ humanTasks: [] }),
    });
  });

  await page.route('**/api/secrets/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ secrets: [] }),
    });
  });

  await page.route('**/api/secrets/audit**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ events: [] }),
    });
  });

  await page.route('**/api/sandboxes/owner/status', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ sandbox: null, monitoring: { orphanPreviewCount: 0 } }),
    });
  });

  await page.route('**/api/analytics/events', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ accepted: 1 }),
    });
  });

  await page.route('**/api/tasks/*/agents', async (route) => {
    const taskId = route.request().url().split('/')[5];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        agents: [
          {
            id: `agt_${taskId}_1`,
            taskId,
            userId: 'owner',
            role: 'research',
            assignedGoal: 'Run deep + wide research for launch conversion improvements.',
            status: 'ready',
            sandboxNamespace: `production_owner_${taskId}_r`,
            latestOutput: 'Research baseline established and opportunities prioritized.',
            metadata: { cycleAssigned: 1, actionsCompleted: 2 },
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/*/objective', async (route) => {
    const taskId = route.request().url().split('/')[5];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        iterations: [
          {
            id: `iter_${taskId}_1`,
            taskId,
            cycleNumber: 1,
            targetValue: 2000,
            currentValue: 350,
            reached: false,
            summary: 'Initial baseline cycle completed.',
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/*/collaborators', async (route) => {
    if (route.request().method() === 'POST') {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ taskId: 'task_demo', userId: 'ally@example.com', role: 'editor', added: true }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ collaborators: [] }),
    });
  });

  await page.route('**/api/tasks/*/coordinator', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'running',
        coordinator: { status: 'running', summary: 'Coordinator initialized' },
        events: [],
      }),
    });
  });

  await page.route('**/api/tasks/*/costs', async (route) => {
    const taskId = route.request().url().split('/')[5];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        summary: {
          taskId,
          status: 'executing',
          totalTokens: 0,
          totalCostCents: 0,
          totalCostUsd: 0,
          byAgentRole: {},
        },
        events: [],
      }),
    });
  });

  await page.route('**/api/tasks/*/graph', async (route, request) => {
    if (request.method() === 'POST') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          graph: {
            id: 'grf_demo',
            taskId: 'task_demo',
            userId: 'owner',
            version: 1,
            objective: {},
            strategySummary: 'Default decomposition.',
            status: 'ready',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
          nodes: [],
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ graph: null, nodes: [] }),
    });
  });

  await page.route('**/api/tasks/*/graph/decompose', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        graph: {
          id: 'grf_demo',
          taskId: 'task_demo',
          userId: 'owner',
          version: 1,
          objective: {},
          strategySummary: 'Decomposed into nodes.',
          status: 'ready',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        nodes: [],
      }),
    });
  });

  await page.route('**/api/tasks/*/memory**', async (route, request) => {
    if (request.method() === 'POST') {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ taskId: 'task_demo', agentId: 'agt_task_demo_1', key: 'founder_context', scope: 'task', updatedAt: new Date().toISOString() }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ entries: [] }),
    });
  });

  await page.route('**/api/tasks/*/messages**', async (route, request) => {
    if (request.method() === 'POST') {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'msg_1',
          taskId: 'task_demo',
          userId: 'owner',
          fromAgentId: 'agt_task_demo_1',
          toAgentId: 'coordinator',
          type: 'progress_update',
          payload: {},
          status: 'queued',
          createdAt: new Date().toISOString(),
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ messages: [] }),
    });
  });

  await page.route('**/api/tasks', async (route, request) => {
    if (request.method() !== 'POST') {
      await route.fallback();
      return;
    }

    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'task_demo',
        status: 'pending',
        goalType: 'build',
        message: 'Goal created and queued',
      }),
    });
  });
});

test('founder loop: define -> execute -> decide -> deliver', async ({ page }) => {
  await page.goto('/');

  const goalInput = page.getByPlaceholder(/Describe the outcome you need/i).first();
  await goalInput.fill(
    'Build a launch page and deliver a live preview for investor outreach.'
  );
  const previewButton = page.getByRole('button', { name: 'Show Build Blueprint' });
  await expect(previewButton).toBeEnabled();
  await previewButton.click();
  await expect(page.getByText('Visual timeline', { exact: true })).toBeVisible();
  await expect(page.getByText('Production plan', { exact: true })).toBeVisible();

  const launchButton = page.getByRole('button', { name: 'Begin Development' });
  await expect(launchButton).toBeEnabled();
  await launchButton.click();

  await expect(page.getByText('Live preview available')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Approval needed' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Preview' })).toBeVisible();
  await expect(page.getByText('Agent Force Productivity')).toBeVisible();
  await expect(page.getByText('Objective Progress')).toBeVisible();

  await page.getByRole('button', { name: 'Complete Approval' }).click({ force: true });

  await expect(page.getByText('Goal delivered')).toBeVisible();
});

test('shows empty-state guidance before first goal is launched', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByText('Nothing shipping yet')).toBeVisible();
  await expect(page.getByText('Chat your first goal, preview the blueprint, then begin development.')).toBeVisible();
  await expect(page.getByText('No blockers')).toBeVisible();
});
