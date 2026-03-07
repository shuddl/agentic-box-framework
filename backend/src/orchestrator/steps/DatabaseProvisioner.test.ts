import { describe, it, expect, vi } from 'vitest';
import { DatabaseProvisioner } from './DatabaseProvisioner';

describe('DatabaseProvisioner', () => {
  it('calls the Cloudflare D1 REST API and persists db id', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => '',
      json: async () => ({ result: { uuid: 'test-db-id', name: 'agentbox-task-123' } }),
    });

    const mockDb = {
      prepare: vi.fn().mockReturnValue({
        bind: vi.fn().mockReturnValue({ run: vi.fn().mockResolvedValue({}) }),
      }),
    } as unknown as D1Database;

    const provisioner = new DatabaseProvisioner(
      { CF_ACCOUNT_ID: 'acct', CF_API_TOKEN: 'tok' },
      mockDb
    );

    const result = await provisioner.provision('task-123');
    expect(result.dbId).toBe('test-db-id');
    expect(result.dbName).toBe('agentbox-task-123');
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/d1/database'),
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('throws when the Cloudflare API returns an error', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      text: async () => 'Unauthorized',
    });

    const mockDb = { prepare: vi.fn() } as unknown as D1Database;
    const provisioner = new DatabaseProvisioner(
      { CF_ACCOUNT_ID: 'acct', CF_API_TOKEN: 'bad-token' },
      mockDb
    );

    await expect(provisioner.provision('task-fail')).rejects.toThrow('D1 provisioning failed');
  });
});
