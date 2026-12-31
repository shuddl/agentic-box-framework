import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { validateTablePrefix } from './index';

// Mock R2 bucket
function mockBucket(files: Record<string, string>) {
  return {
    get: vi.fn(async (key: string) => {
      const content = files[key];
      if (!content) return null;
      return {
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(content));
            controller.close();
          },
        }),
        text: async () => content,
        json: async () => JSON.parse(content),
      };
    }),
  };
}

// Mock D1 database — supports fire-and-forget analytics inserts
function mockDb() {
  const run = vi.fn(() => Promise.resolve({ success: true, results: [], meta: {} }));
  const bind = vi.fn(() => ({ run }));
  const prepare = vi.fn(() => ({ bind }));
  return { prepare, bind, run };
}

describe('preview-worker base tag injection', () => {
  it('injects <base href> into index.html for correct relative URL resolution', async () => {
    const indexHtml = '<!DOCTYPE html><html><head><title>Test</title></head><body>Hello</body></html>';
    const bucket = mockBucket({
      'previews/_index/prev_abc123.json': JSON.stringify({ prefix: 'previews/user1/prev_abc123' }),
      'previews/user1/prev_abc123/index.html': indexHtml,
    });

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/prev_abc123/');
    const response = await worker.fetch(request, { BUCKET: bucket, DB: mockDb() } as any);
    const html = await response.text();

    expect(html).toContain('<base href="/prev_abc123/">');
    expect(html).toContain('<head><base href="/prev_abc123/">');
  });

  it('does not inject <base> tag into non-HTML files', async () => {
    const css = 'body { color: red; }';
    const bucket = mockBucket({
      'previews/_index/prev_abc123.json': JSON.stringify({ prefix: 'previews/user1/prev_abc123' }),
      'previews/user1/prev_abc123/styles.css': css,
    });

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/prev_abc123/styles.css');
    const response = await worker.fetch(request, { BUCKET: bucket, DB: mockDb() } as any);
    const text = await response.text();

    expect(text).toBe(css);
    expect(text).not.toContain('<base');
  });
});

describe('table prefix enforcement', () => {
  it('accepts tables with correct appId prefix', () => {
    expect(validateTablePrefix('app123', 'app123_clients')).toBe(true);
    expect(validateTablePrefix('app123', 'app123_orders')).toBe(true);
  });

  it('rejects tables without correct appId prefix', () => {
    expect(validateTablePrefix('app123', 'app456_clients')).toBe(false);
    expect(validateTablePrefix('app123', 'tasks')).toBe(false);
    expect(validateTablePrefix('app123', 'users')).toBe(false);
  });
});

describe('query parameter support', () => {
  it('supports limit and offset params', () => {
    const url = new URL('https://test.com/api/items?limit=20&offset=40');
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.get('offset')).toBe('40');
  });

  it('supports sort and order params', () => {
    const url = new URL('https://test.com/api/items?sort=created_at&order=desc');
    expect(url.searchParams.get('sort')).toBe('created_at');
    expect(url.searchParams.get('order')).toBe('desc');
  });

  it('supports filter params', () => {
    const url = new URL('https://test.com/api/items?status=active');
    expect(url.searchParams.get('status')).toBe('active');
  });
});

// --- Payment endpoint tests ---

/**
 * Build a minimal mock Env for payment tests.
 * DB simulates the D1 interface; BUCKET serves the _index and _runtime.json needed
 * by handleApiRequest before it dispatches to handlePaymentsRequest.
 */
function makePaymentEnv({
  stripeKey = 'sk_test_abc',
  transactions = [] as Record<string, unknown>[],
  fetchMock,
}: {
  stripeKey?: string;
  transactions?: Record<string, unknown>[];
  fetchMock?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
}) {
  const db = {
    prepare: vi.fn((sql: string) => ({
      bind: vi.fn((..._args: unknown[]) => ({
        first: vi.fn(async () => {
          // Return the Stripe secret key from the secrets table lookup
          if (sql.includes('user_secrets')) return { value: stripeKey };
          // Return total count for the transactions query (bound variant)
          if (sql.includes('COUNT(*)')) return { total: transactions.length };
          return null;
        }),
        all: vi.fn(async () => ({ results: transactions })),
        run: vi.fn(async () => ({})),
      })),
      // Direct .first() (no .bind()) — used by the COUNT query in handlePaymentsRequest
      first: vi.fn(async () => {
        if (sql.includes('COUNT(*)')) return { total: transactions.length };
        if (sql.includes('user_secrets')) return { value: stripeKey };
        return null;
      }),
      all: vi.fn(async () => ({ results: [] })),
    })),
  };

  const runtimeConfig = {
    version: 1,
    appId: 'app_test',
    tables: [],
    endpoints: [],
    payments: {
      enabled: true,
      secretRef: 'stripe_secret',
      products: [
        { id: 'prod_basic', name: 'Basic Plan', priceCents: 999, mode: 'payment' as const },
        { id: 'prod_sub', name: 'Pro Monthly', priceCents: 2999, mode: 'subscription' as const },
      ],
    },
  };

  const bucket = {
    get: vi.fn(async (key: string) => {
      if (key === 'previews/_index/app_test.json') {
        return {
          json: async () => ({ prefix: 'previews/user1/app_test' }),
          text: async () => JSON.stringify({ prefix: 'previews/user1/app_test' }),
        };
      }
      if (key === 'previews/user1/app_test/_runtime.json') {
        const s = JSON.stringify(runtimeConfig);
        return { json: async () => runtimeConfig, text: async () => s };
      }
      return null;
    }),
  };

  return { db, bucket, fetchMock };
}

describe('payment endpoints — /api/_payments/*', () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('GET /transactions returns data and total with pagination', async () => {
    const rows = [
      { id: 'pay_1', event_type: 'checkout.session.completed', amount: 999, currency: 'usd', status: 'paid', stripe_id: 'cs_1', customer_email: 'a@b.com', created_at: '2024-01-01' },
    ];
    const { db, bucket } = makePaymentEnv({ transactions: rows });

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/app_test/api/_payments/transactions', {
      method: 'GET',
    });

    const response = await worker.fetch(request, { BUCKET: bucket, DB: db, APP_RUNTIME: {} } as any);
    expect(response.status).toBe(200);
    const json = await response.json() as { data: unknown[]; total: number };
    expect(json.total).toBe(1);
    expect(Array.isArray(json.data)).toBe(true);
  });

  it('GET /transactions returns empty list when table is empty', async () => {
    const { db, bucket } = makePaymentEnv({ transactions: [] });

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/app_test/api/_payments/transactions', {
      method: 'GET',
    });

    const response = await worker.fetch(request, { BUCKET: bucket, DB: db, APP_RUNTIME: {} } as any);
    expect(response.status).toBe(200);
    const json = await response.json() as { data: unknown[]; total: number };
    expect(json.data).toEqual([]);
  });

  it('POST /create-checkout returns Stripe checkout URL on success', async () => {
    const stripeSession = { id: 'cs_test_123', url: 'https://checkout.stripe.com/pay/cs_test_123' };
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify(stripeSession), { status: 200, headers: { 'Content-Type': 'application/json' } })
    ) as typeof globalThis.fetch;

    const { db, bucket } = makePaymentEnv({});

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/app_test/api/_payments/create-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 'prod_basic',
        successUrl: 'https://myapp.com/success',
        cancelUrl: 'https://myapp.com/cancel',
      }),
    });

    const response = await worker.fetch(request, { BUCKET: bucket, DB: db, APP_RUNTIME: {} } as any);
    expect(response.status).toBe(200);
    const json = await response.json() as { url: string; sessionId: string };
    expect(json.url).toBe('https://checkout.stripe.com/pay/cs_test_123');
    expect(json.sessionId).toBe('cs_test_123');
  });

  it('POST /create-checkout forwards customerEmail to Stripe', async () => {
    let capturedBody = '';
    globalThis.fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = init?.body as string ?? '';
      const session = { id: 'cs_test_456', url: 'https://checkout.stripe.com/pay/cs_test_456' };
      return new Response(JSON.stringify(session), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }) as typeof globalThis.fetch;

    const { db, bucket } = makePaymentEnv({});

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/app_test/api/_payments/create-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 'prod_basic',
        successUrl: 'https://myapp.com/success',
        cancelUrl: 'https://myapp.com/cancel',
        customerEmail: 'user@example.com',
      }),
    });

    const response = await worker.fetch(request, { BUCKET: bucket, DB: db, APP_RUNTIME: {} } as any);
    expect(response.status).toBe(200);
    expect(capturedBody).toContain('customer_email=user%40example.com');
  });

  it('POST /create-checkout returns 404 for unknown productId', async () => {
    const { db, bucket } = makePaymentEnv({});

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/app_test/api/_payments/create-checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        productId: 'prod_nonexistent',
        successUrl: 'https://myapp.com/success',
        cancelUrl: 'https://myapp.com/cancel',
      }),
    });

    const response = await worker.fetch(request, { BUCKET: bucket, DB: db, APP_RUNTIME: {} } as any);
    expect(response.status).toBe(404);
    const json = await response.json() as { error: string };
    expect(json.error).toContain('Product not found');
  });

  it('POST /webhook persists checkout.session.completed event to D1', async () => {
    const { db, bucket } = makePaymentEnv({});
    const runSpy = vi.fn(async () => ({}));
    // Override the run mock for the INSERT statement
    (db.prepare as ReturnType<typeof vi.fn>).mockImplementation((sql: string) => ({
      bind: vi.fn(() => ({
        first: vi.fn(async () => {
          if (sql.includes('user_secrets')) return { value: 'sk_test_abc' };
          if (sql.includes('COUNT(*)')) return { total: 0 };
          return null;
        }),
        all: vi.fn(async () => ({ results: [] })),
        run: runSpy,
      })),
      first: vi.fn(async () => null),
      all: vi.fn(async () => ({ results: [] })),
    }));

    const event = {
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_live_abc',
          amount_total: 999,
          currency: 'usd',
          payment_status: 'paid',
          customer_email: 'buyer@example.com',
        },
      },
    };

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/app_test/api/_payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    });

    const response = await worker.fetch(request, { BUCKET: bucket, DB: db, APP_RUNTIME: {} } as any);
    expect(response.status).toBe(200);
    const json = await response.json() as { received: boolean };
    expect(json.received).toBe(true);
    // Verify INSERT was called (at least once for the payment record)
    expect(runSpy).toHaveBeenCalled();
  });

  it('POST /webhook returns 200 for non-actionable event types (no DB insert)', async () => {
    const { db, bucket } = makePaymentEnv({});
    const runSpy = vi.fn(async () => ({}));
    (db.prepare as ReturnType<typeof vi.fn>).mockImplementation((sql: string) => ({
      bind: vi.fn(() => ({
        first: vi.fn(async () => {
          if (sql.includes('user_secrets')) return { value: 'sk_test_abc' };
          return null;
        }),
        all: vi.fn(async () => ({ results: [] })),
        run: runSpy,
      })),
      first: vi.fn(async () => null),
      all: vi.fn(async () => ({ results: [] })),
    }));

    const event = { type: 'customer.created', data: { object: { id: 'cus_abc' } } };

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/app_test/api/_payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event),
    });

    const response = await worker.fetch(request, { BUCKET: bucket, DB: db, APP_RUNTIME: {} } as any);
    expect(response.status).toBe(200);
    const json = await response.json() as { received: boolean };
    expect(json.received).toBe(true);
    // No INSERT should have been called for non-actionable events
    expect(runSpy).not.toHaveBeenCalled();
  });

  it('POST /webhook returns 503 when Stripe key is not configured', async () => {
    const { db, bucket } = makePaymentEnv({ stripeKey: '' });

    const { default: worker } = await import('./index');
    const request = new Request('https://preview.box.spencers.app/app_test/api/_payments/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'checkout.session.completed', data: { object: {} } }),
    });

    const response = await worker.fetch(request, { BUCKET: bucket, DB: db, APP_RUNTIME: {} } as any);
    expect(response.status).toBe(503);
  });
});
