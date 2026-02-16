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
  const launchButton = page.getByRole('button', { name: 'Launch Goal' });
  await expect(launchButton).toBeEnabled();
  await launchButton.click();

  await expect(page.getByText('Live preview available')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Approval needed' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Preview' })).toBeVisible();

  await page.getByRole('button', { name: 'Complete Approval' }).click({ force: true });

  await expect(page.getByText('Goal delivered')).toBeVisible();
});
