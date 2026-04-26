import { describe, it, expect, vi, afterEach } from 'vitest';

afterEach(() => vi.restoreAllMocks());

describe('getRunbook', () => {
  it('returns runbook markdown from backend', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ runbook: { runbook_markdown: '# Runbook\nStep 1: ...' } }),
    }));
    const { getRunbook } = await import('./api');
    const result = await getRunbook('task_abc');
    expect(result.runbookMd).toBe('# Runbook\nStep 1: ...');
  });

  it('returns null runbookMd when backend returns null runbook', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ runbook: null }),
    }));
    const { getRunbook } = await import('./api');
    const result = await getRunbook('task_abc');
    expect(result.runbookMd).toBeNull();
  });

  it('returns null runbookMd when runbook_markdown is null', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ runbook: { runbook_markdown: null } }),
    }));
    const { getRunbook } = await import('./api');
    const result = await getRunbook('task_abc');
    expect(result.runbookMd).toBeNull();
  });
});
