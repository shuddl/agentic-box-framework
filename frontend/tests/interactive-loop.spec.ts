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
        setTimeout(
          () =>
            this.emit('coordinator_status', {
              status: 'running',
              summary: 'Scheduling dependency-aware wave.',
              eventId: 'coe_1',
              at: new Date().toISOString(),
            }),
          300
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

  await page.route('**/api/secrets/audit**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        events: [
          {
            id: 'sau_1',
            provider: 'anthropic',
            action: 'upserted',
            metadata: { source: 'api' },
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/billing/credits', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        account: {
          userId: 'owner',
          planName: 'pilot',
          creditsBalance: 24,
          shadowMode: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        pendingChargePreview: 1,
        chargeUnitCredits: 3,
      }),
    });
  });

  await page.route('**/api/billing/ledger**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ledger: [
          {
            id: 'led_1',
            userId: 'owner',
            taskId: 'task_live',
            outcomeId: 'out_1',
            eventType: 'outcome_charged',
            creditsDelta: -3,
            idempotencyKey: 'outcome:out_1',
            status: 'applied',
            metadata: { source: 'test' },
            createdAt: new Date().toISOString(),
          },
        ],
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
    const url = new URL(route.request().url());
    const cursor = url.searchParams.get('cursor');
    if (cursor) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          deliverables: [
            {
              id: 'art_2',
              taskId: 'task_live',
              type: 'artifact',
              filename: 'analytics-summary.md',
              mimeType: 'text/markdown',
              size: 1500,
              r2Key: 'workspaces/owner/task_live/art_2/analytics-summary.md',
              url: 'http://localhost:3000/api/tasks/task_live',
              status: 'ready',
              createdAt: new Date(Date.now() - 2000).toISOString(),
            },
          ],
          nextCursor: null,
        }),
      });
      return;
    }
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
        nextCursor: new Date(Date.now() - 1000).toISOString(),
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

  await page.route('**/api/tasks/task_live/collaborators', async (route, request) => {
    if (request.method() === 'POST') {
      const payload = request.postDataJSON() as { userId: string; role: 'viewer' | 'editor' };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ taskId: 'task_live', userId: payload.userId, role: payload.role, added: true }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        collaborators: [
          {
            id: 'col_1',
            taskId: 'task_live',
            userId: 'teammate@example.com',
            role: 'editor',
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/task_live/collaborators/invites**', async (route, request) => {
    if (request.method() === 'POST') {
      const payload = request.postDataJSON() as { inviteeUserId: string; role: 'viewer' | 'editor'; note?: string };
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'tin_1',
          taskId: 'task_live',
          invitedByUserId: 'owner',
          inviteeUserId: payload.inviteeUserId,
          role: payload.role,
          status: 'pending',
          note: payload.note || null,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 86400000).toISOString(),
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        invites: [
          {
            id: 'tin_seed',
            taskId: 'task_live',
            invitedByUserId: 'owner',
            inviteeUserId: 'owner',
            role: 'editor',
            status: 'pending',
            note: 'Please help with launch QA',
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
            respondedAt: null,
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/task_live/collaborators/invites/*/accept', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ accepted: true }),
    });
  });

  await page.route('**/api/tasks/task_live/collaborators/invites/*/revoke', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ revoked: true }),
    });
  });

  await page.route('**/api/tasks/task_live/coordinator', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        status: 'running',
        coordinator: { status: 'running', summary: 'Coordinator healthy' },
        events: [
          {
            id: 'coe_seed',
            type: 'status',
            severity: 'info',
            summary: 'Coordinator healthy',
            payload: {},
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/task_live/costs', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        summary: {
          taskId: 'task_live',
          status: 'executing',
          totalTokens: 1200,
          totalCostCents: 96,
          totalCostUsd: 0.96,
          byAgentRole: { growth: { tokens: 700, costCents: 56 }, backend: { tokens: 500, costCents: 40 } },
        },
        events: [
          {
            id: 'tce_1',
            stepNumber: 1,
            action: 'growth_experiment',
            agentRole: 'growth',
            tokenCount: 700,
            costCents: 56,
            metadata: {},
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/task_live/graph', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        graph: {
          id: 'grf_live_1',
          taskId: 'task_live',
          userId: 'owner',
          version: 1,
          objective: { metric: 'Qualified signups', targetValue: 2000 },
          strategySummary: 'Dependency-valid decomposition ready.',
          status: 'ready',
          metadata: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        nodes: [
          {
            id: 'gn_1',
            nodeId: 'research_baseline',
            label: 'Research Baseline',
            assignedAgent: 'research',
            objective: 'Baseline',
            successCriteria: 'Complete',
            iterationBudget: 3,
            status: 'pending',
            dependencies: [],
            metadata: {},
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/task_live/graph/decompose', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        graph: {
          id: 'grf_live_2',
          taskId: 'task_live',
          userId: 'owner',
          version: 2,
          objective: { metric: 'Qualified signups', targetValue: 2000 },
          strategySummary: 'Decomposed live task.',
          status: 'ready',
          metadata: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        nodes: [],
      }),
    });
  });

  await page.route('**/api/tasks/task_live/memory**', async (route, request) => {
    if (request.method() === 'POST') {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ taskId: 'task_live', agentId: 'agt_live_1', key: 'founder_context', scope: 'task', updatedAt: new Date().toISOString() }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        entries: [
          {
            id: 'mem_1',
            taskId: 'task_live',
            userId: 'owner',
            agentId: 'agt_live_1',
            key: 'role_bootstrap',
            value: { role: 'growth' },
            scope: 'task',
            updatedAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/tasks/task_live/messages**', async (route, request) => {
    if (request.method() === 'POST') {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'msg_1',
          taskId: 'task_live',
          userId: 'owner',
          fromAgentId: 'agt_live_1',
          toAgentId: 'coordinator',
          type: 'progress_update',
          payload: { summary: 'UI ping' },
          status: 'queued',
          createdAt: new Date().toISOString(),
          deliveredAt: null,
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        messages: [
          {
            id: 'msg_seed',
            taskId: 'task_live',
            userId: 'owner',
            fromAgentId: 'agt_live_1',
            toAgentId: 'coordinator',
            type: 'progress_update',
            payload: { summary: 'Seed message' },
            status: 'delivered',
            createdAt: new Date().toISOString(),
            deliveredAt: new Date().toISOString(),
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

  await page.route('**/api/analytics/funnel**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        from: new Date(Date.now() - 86400000).toISOString(),
        to: new Date().toISOString(),
        steps: [
          { name: 'goal_created', count: 8 },
          { name: 'goal_stream_connected', count: 8 },
          { name: 'deliverable_preview_opened', count: 6 },
          { name: 'human_task_completed', count: 3 },
          { name: 'goal_completed', count: 2 },
        ],
      }),
    });
  });

  await page.route('**/api/analytics/retention**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        from: new Date(Date.now() - 86400000).toISOString(),
        to: new Date().toISOString(),
        windowDays: 7,
        firstSeenAt: new Date(Date.now() - 86400000 * 10).toISOString(),
        activeEventCount: 22,
        returnedEventCount: 11,
        retentionRatio: 0.5,
      }),
    });
  });

  await page.route('**/api/analytics/errors**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        from: new Date(Date.now() - 86400000).toISOString(),
        to: new Date().toISOString(),
        total: 2,
        byEvent: [{ name: 'request_error', count: 2 }],
      }),
    });
  });
});

test('interactive loop supports phase-gated approvals, comment queue, and replan controls', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Approvals' }).click();

  await expect(page.getByRole('heading', { name: 'Approval needed' })).toBeVisible();
  await expect(page.getByText('Manual release confirmation needed')).toBeVisible();

  await page.getByPlaceholder(/Add a note while build runs/i).fill('Tune hero messaging');
  await page.getByRole('button', { name: 'Queue Comment' }).click({ force: true });

  await page.getByPlaceholder(/Describe required PRD changes/i).fill('Shift CTA from waitlist to instant demo access');
  await page.getByRole('button', { name: 'Queue Replan' }).click({ force: true });

  await expect(page.getByText('Tune hero messaging')).toBeVisible();
  await expect(page.getByText('Shift CTA from waitlist to instant demo access')).toBeVisible();

  await page.getByRole('button', { name: 'Complete Approval' }).click({ force: true });
});

test('checkpoint state transitions from awaiting input to resumed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Approvals' }).click();

  await expect(page.getByText(/Awaiting Founder Input|Resumed/)).toBeVisible();
  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();
});

test('renders pending approval details for decision workflow', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Approvals' }).click();

  await expect(page.getByRole('heading', { name: 'Approval needed' })).toBeVisible();
  await expect(page.getByText('Manual release confirmation needed')).toBeVisible();
  await expect(page.getByText('Rollout can continue')).toBeVisible();
});
