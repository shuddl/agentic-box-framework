import { describe, it, expect, vi } from 'vitest';
import {
  handleGetSecretStatus,
  handleUpsertSecret,
  handleDeleteSecret,
  handleGetSecretAuditEvents,
  SECRET_PROVIDERS,
} from './secrets';

// Mock crypto/secrets — avoid real Web Crypto calls in tests
vi.mock('../crypto/secrets', () => ({
  encryptSecret: vi.fn().mockResolvedValue({ ciphertext: 'enc_cipher', iv: 'enc_iv' }),
}));

// Mock observability — we don't want real DB writes for metrics
vi.mock('../observability/metrics', () => ({
  logMetric: vi.fn().mockResolvedValue(undefined),
  logSecretAuditEvent: vi.fn().mockResolvedValue(undefined),
}));

function makeRequest(body?: unknown) {
  return new Request('http://localhost/api/secrets', {
    method: 'POST',
    body: body ? JSON.stringify(body) : undefined,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeEnv(overrides: Record<string, unknown> = {}) {
  return {
    DB: {
      prepare: vi.fn().mockReturnValue({
        bind: vi.fn().mockReturnValue({
          all: vi.fn().mockResolvedValue({ results: [] }),
          run: vi.fn().mockResolvedValue({ success: true }),
          first: vi.fn().mockResolvedValue(null),
        }),
      }),
    },
    ALLOWED_ORIGINS: '',
    ...overrides,
  } as unknown as import('../env').AppEnv;
}

const ctx = { userId: 'user-1' };

describe('handleGetSecretStatus', () => {
  it('returns an empty list when user has no secrets', async () => {
    const env = makeEnv();
    const res = await handleGetSecretStatus(new Request('http://localhost'), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { secrets: unknown[] };
    expect(body.secrets).toEqual([]);
  });

  it('returns configured secrets for the user', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        all: vi.fn().mockResolvedValue({
          results: [
            { provider: 'anthropic', updated_at: '2024-01-01T00:00:00Z', version: 2 },
            { provider: 'openai', updated_at: '2024-02-01T00:00:00Z', version: 1 },
          ],
        }),
      }),
    });

    const res = await handleGetSecretStatus(new Request('http://localhost'), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { secrets: Array<{ provider: string; configured: boolean; version: number }> };
    expect(body.secrets).toHaveLength(2);
    expect(body.secrets[0]).toMatchObject({ provider: 'anthropic', configured: true, version: 2 });
    expect(body.secrets[1]).toMatchObject({ provider: 'openai', configured: true, version: 1 });
  });

  it('defaults version to 1 when missing', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        all: vi.fn().mockResolvedValue({
          results: [{ provider: 'github', updated_at: '2024-03-01T00:00:00Z', version: null }],
        }),
      }),
    });

    const res = await handleGetSecretStatus(new Request('http://localhost'), env, ctx);
    const body = (await res.json()) as { secrets: Array<{ version: number }> };
    expect(body.secrets[0].version).toBe(1);
  });
});

describe('handleUpsertSecret', () => {
  it('rejects an invalid provider', async () => {
    const env = makeEnv();
    const res = await handleUpsertSecret(makeRequest({ provider: 'invalid', value: 'sk-12345678' }), env, ctx);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('provider must be one of');
  });

  it('rejects a secret value shorter than 8 characters', async () => {
    const env = makeEnv();
    const res = await handleUpsertSecret(makeRequest({ provider: 'anthropic', value: 'short' }), env, ctx);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('invalid');
  });

  it('succeeds for a valid provider and value', async () => {
    const env = makeEnv();
    const res = await handleUpsertSecret(makeRequest({ provider: 'anthropic', value: 'sk-valid-key-12345' }), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { provider: string; configured: boolean };
    expect(body.provider).toBe('anthropic');
    expect(body.configured).toBe(true);
  });
});

describe('handleDeleteSecret', () => {
  it('rejects an invalid provider', async () => {
    const env = makeEnv();
    const res = await handleDeleteSecret(new Request('http://localhost'), 'notreal', env, ctx);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('provider must be one of');
  });

  it('deletes a valid provider and returns success', async () => {
    const env = makeEnv();
    const res = await handleDeleteSecret(new Request('http://localhost'), 'anthropic', env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { provider: string; deleted: boolean };
    expect(body.provider).toBe('anthropic');
    expect(body.deleted).toBe(true);
  });
});

describe('handleGetSecretAuditEvents', () => {
  it('returns an empty list when there are no events', async () => {
    const env = makeEnv();
    const res = await handleGetSecretAuditEvents(
      new Request('http://localhost/api/secrets/audit?limit=10'),
      env,
      ctx
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { events: unknown[] };
    expect(body.events).toEqual([]);
  });

  it('returns audit events with parsed metadata', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        all: vi.fn().mockResolvedValue({
          results: [
            {
              id: 'sau_abc',
              provider: 'openai',
              action: 'upserted',
              metadata_json: '{"source":"api"}',
              created_at: '2024-01-01T00:00:00Z',
            },
          ],
        }),
      }),
    });

    const res = await handleGetSecretAuditEvents(
      new Request('http://localhost/api/secrets/audit'),
      env,
      ctx
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { events: Array<{ id: string; metadata: Record<string, string> }> };
    expect(body.events).toHaveLength(1);
    expect(body.events[0].metadata).toEqual({ source: 'api' });
  });
});

describe('SECRET_PROVIDERS', () => {
  it('exports the expected provider list', () => {
    expect(SECRET_PROVIDERS).toContain('anthropic');
    expect(SECRET_PROVIDERS).toContain('openai');
    expect(SECRET_PROVIDERS).toContain('stripe');
    expect(SECRET_PROVIDERS.length).toBeGreaterThanOrEqual(4);
  });
});
