import { describe, it, expect, vi } from 'vitest';
import {
  handleListPreviews,
  handleGetPreview,
  handleDeletePreview,
  handleUpdatePreview,
  handleServePreview,
} from './previews';

// Mock access module — we control whether access is granted
vi.mock('../utils/access', () => ({
  requireTaskAccessRole: vi.fn().mockResolvedValue({ role: 'editor' }),
}));

function makeEnv() {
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
    WORKSPACES: {
      get: vi.fn().mockResolvedValue(null),
      delete: vi.fn().mockResolvedValue(undefined),
    },
    ALLOWED_ORIGINS: '',
  } as unknown as import('../env').AppEnv;
}

const ctx = { userId: 'user-1' };

describe('handleListPreviews', () => {
  it('returns an empty list when no previews exist', async () => {
    const env = makeEnv();
    const res = await handleListPreviews(new Request('http://localhost'), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { previews: unknown[] };
    expect(body.previews).toEqual([]);
  });

  it('returns mapped preview objects', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        all: vi.fn().mockResolvedValue({
          results: [
            {
              id: 'prev-1',
              task_id: 'task-1',
              name: 'My Preview',
              status: 'running',
              framework: 'react',
              preview_url: 'http://preview.test',
              file_manifest: '["index.html"]',
              created_at: '2024-01-01',
              updated_at: '2024-01-01',
            },
          ],
        }),
      }),
    });

    const res = await handleListPreviews(new Request('http://localhost'), env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { previews: Array<{ id: string; files: string[] }> };
    expect(body.previews).toHaveLength(1);
    expect(body.previews[0].id).toBe('prev-1');
    expect(body.previews[0].files).toEqual(['index.html']);
  });
});

describe('handleGetPreview', () => {
  it('returns 404 when preview does not exist', async () => {
    const env = makeEnv();
    const res = await handleGetPreview(new Request('http://localhost'), 'no-exist', env, ctx);
    expect(res.status).toBe(404);
  });

  it('returns preview details when the user is the owner', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({
          id: 'prev-1',
          task_id: null,
          user_id: 'user-1',
          name: 'Preview',
          status: 'running',
          framework: 'react',
          entry_file: 'index.html',
          r2_prefix: 'ws/prev-1',
          preview_url: 'http://preview.test',
          build_log: '[]',
          file_manifest: '["index.html","app.js"]',
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
          expires_at: null,
        }),
      }),
    });

    const res = await handleGetPreview(new Request('http://localhost'), 'prev-1', env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { id: string; files: string[] };
    expect(body.id).toBe('prev-1');
    expect(body.files).toEqual(['index.html', 'app.js']);
  });
});

describe('handleDeletePreview', () => {
  it('returns 404 when preview does not exist', async () => {
    const env = makeEnv();
    const res = await handleDeletePreview(new Request('http://localhost'), 'no-exist', env, ctx);
    expect(res.status).toBe(404);
  });

  it('deletes R2 objects and marks preview as stopped', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({
          id: 'prev-1',
          task_id: null,
          user_id: 'user-1',
          name: 'Preview',
          status: 'running',
          framework: 'react',
          entry_file: 'index.html',
          r2_prefix: 'ws/prev-1',
          preview_url: 'http://preview.test',
          build_log: '[]',
          file_manifest: '["index.html"]',
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
          expires_at: null,
        }),
        run: vi.fn().mockResolvedValue({ success: true }),
      }),
    });

    const res = await handleDeletePreview(new Request('http://localhost'), 'prev-1', env, ctx);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean };
    expect(body.success).toBe(true);
  });
});

describe('handleUpdatePreview', () => {
  it('returns 404 when preview does not exist', async () => {
    const env = makeEnv();
    const bodyReq = new Request('http://localhost', {
      method: 'PATCH',
      body: JSON.stringify({ name: 'Updated' }),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await handleUpdatePreview(new Request('http://localhost'), 'no-exist', bodyReq, env, ctx);
    expect(res.status).toBe(404);
  });

  it('rejects when no update fields are provided', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({
          id: 'prev-1',
          task_id: null,
          user_id: 'user-1',
          name: 'Preview',
          status: 'running',
          framework: 'react',
          entry_file: 'index.html',
          r2_prefix: 'ws/prev-1',
          preview_url: 'http://preview.test',
          build_log: '[]',
          file_manifest: '[]',
          created_at: '2024-01-01',
          updated_at: '2024-01-01',
          expires_at: null,
        }),
        run: vi.fn().mockResolvedValue({ success: true }),
      }),
    });

    const bodyReq = new Request('http://localhost', {
      method: 'PATCH',
      body: JSON.stringify({}),
      headers: { 'Content-Type': 'application/json' },
    });
    const res = await handleUpdatePreview(new Request('http://localhost'), 'prev-1', bodyReq, env, ctx);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/no update/i);
  });
});

describe('handleServePreview', () => {
  it('returns 404 when preview does not exist', async () => {
    const env = makeEnv();
    const res = await handleServePreview('/preview/no-exist/', env);
    expect(res.status).toBe(404);
  });

  it('returns 410 when preview is stopped', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({
          r2_prefix: 'ws/prev-1',
          status: 'stopped',
          entry_file: 'index.html',
        }),
      }),
    });

    const res = await handleServePreview('/preview/prev-1/index.html', env);
    expect(res.status).toBe(410);
  });

  it('serves a file from R2 with correct content type', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({
          r2_prefix: 'ws/prev-1',
          status: 'running',
          entry_file: 'index.html',
        }),
      }),
    });
    (env.WORKSPACES.get as ReturnType<typeof vi.fn>).mockResolvedValue({
      body: new ReadableStream(),
      httpMetadata: { contentType: 'text/html' },
    });

    const res = await handleServePreview('/preview/prev-1/index.html', env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/html');
  });

  it('rejects path traversal attempts', async () => {
    const env = makeEnv();
    const res = await handleServePreview('/preview/prev-1/../../../etc/passwd', env);
    expect(res.status).toBe(400);
  });
});
