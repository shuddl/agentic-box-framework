import { describe, it, expect, vi } from 'vitest';
import {
  hasTaskRole,
  resolveTaskAccess,
  requireTaskAccessRole,
  TASK_ROLE_RANK,
  type TaskAccessRole,
} from './access';

function makeEnv(overrides: Record<string, unknown> = {}) {
  return {
    DB: {
      prepare: vi.fn().mockReturnValue({
        bind: vi.fn().mockReturnValue({
          first: vi.fn().mockResolvedValue(null),
        }),
      }),
    },
    ...overrides,
  } as unknown as import('../env').AppEnv;
}

describe('TASK_ROLE_RANK', () => {
  it('ranks owner > editor > viewer', () => {
    expect(TASK_ROLE_RANK.owner).toBeGreaterThan(TASK_ROLE_RANK.editor);
    expect(TASK_ROLE_RANK.editor).toBeGreaterThan(TASK_ROLE_RANK.viewer);
  });
});

describe('hasTaskRole', () => {
  it('returns true when access role equals minimum', () => {
    expect(hasTaskRole({ role: 'editor' }, 'editor')).toBe(true);
  });

  it('returns true when access role exceeds minimum', () => {
    expect(hasTaskRole({ role: 'owner' }, 'viewer')).toBe(true);
    expect(hasTaskRole({ role: 'owner' }, 'editor')).toBe(true);
  });

  it('returns false when access role is below minimum', () => {
    expect(hasTaskRole({ role: 'viewer' }, 'editor')).toBe(false);
    expect(hasTaskRole({ role: 'viewer' }, 'owner')).toBe(false);
    expect(hasTaskRole({ role: 'editor' }, 'owner')).toBe(false);
  });

  it('handles all combinations correctly', () => {
    const roles: TaskAccessRole[] = ['viewer', 'editor', 'owner'];
    for (const access of roles) {
      for (const minimum of roles) {
        const expected = TASK_ROLE_RANK[access] >= TASK_ROLE_RANK[minimum];
        expect(hasTaskRole({ role: access }, minimum)).toBe(expected);
      }
    }
  });
});

describe('resolveTaskAccess', () => {
  it('returns owner when the user owns the task', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({ id: 'task-1' }),
      }),
    });

    const result = await resolveTaskAccess(env, 'task-1', 'user-1');
    expect(result).toEqual({ role: 'owner' });
  });

  it('returns editor when the user is an editor collaborator', async () => {
    const env = makeEnv();
    const prepMock = vi.fn();

    // First call: task owner check — no match
    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(null),
      }),
    });

    // Second call: collaborator check — editor
    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({ role: 'editor' }),
      }),
    });

    env.DB.prepare = prepMock;

    const result = await resolveTaskAccess(env, 'task-1', 'user-2');
    expect(result).toEqual({ role: 'editor' });
  });

  it('returns viewer when the user is a viewer collaborator', async () => {
    const env = makeEnv();
    const prepMock = vi.fn();

    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(null),
      }),
    });

    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({ role: 'viewer' }),
      }),
    });

    env.DB.prepare = prepMock;

    const result = await resolveTaskAccess(env, 'task-1', 'user-3');
    expect(result).toEqual({ role: 'viewer' });
  });

  it('returns null when the user has no access', async () => {
    const env = makeEnv();
    const prepMock = vi.fn();

    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(null),
      }),
    });

    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(null),
      }),
    });

    env.DB.prepare = prepMock;

    const result = await resolveTaskAccess(env, 'task-1', 'unknown-user');
    expect(result).toBeNull();
  });
});

describe('requireTaskAccessRole', () => {
  it('returns access when role meets minimum', async () => {
    const env = makeEnv();
    (env.DB.prepare as ReturnType<typeof vi.fn>).mockReturnValue({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({ id: 'task-1' }),
      }),
    });

    const result = await requireTaskAccessRole(env, 'task-1', 'user-1', 'viewer');
    expect(result).toEqual({ role: 'owner' });
  });

  it('returns null when access exists but role is below minimum', async () => {
    const env = makeEnv();
    const prepMock = vi.fn();

    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(null),
      }),
    });

    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue({ role: 'viewer' }),
      }),
    });

    env.DB.prepare = prepMock;

    const result = await requireTaskAccessRole(env, 'task-1', 'user-2', 'editor');
    expect(result).toBeNull();
  });

  it('returns null when user has no access at all', async () => {
    const env = makeEnv();
    const prepMock = vi.fn();

    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(null),
      }),
    });

    prepMock.mockReturnValueOnce({
      bind: vi.fn().mockReturnValue({
        first: vi.fn().mockResolvedValue(null),
      }),
    });

    env.DB.prepare = prepMock;

    const result = await requireTaskAccessRole(env, 'task-1', 'no-user', 'viewer');
    expect(result).toBeNull();
  });
});
