import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getOnboardingStatus, completeOnboarding } from './onboarding-service';

// ---------------------------------------------------------------------------
// D1Database mock
// ---------------------------------------------------------------------------

function createMockDb() {
  const store = new Map<string, { intent: string; template_id: string | null; project_name: string; created_at: string }>();

  const db = {
    prepare: vi.fn((sql: string) => {
      return {
        bind: (...args: unknown[]) => {
          return {
            first: async <T>(): Promise<T | null> => {
              if (sql.includes('SELECT')) {
                const userId = args[0] as string;
                const row = store.get(userId);
                if (!row) return null;
                return row as unknown as T;
              }
              return null;
            },
            run: async () => {
              if (sql.includes('INSERT')) {
                const userId = args[0] as string;
                const intent = args[1] as string;
                const templateId = args[2] as string | null;
                const projectName = args[3] as string;
                const createdAt = args[4] as string;
                store.set(userId, {
                  intent,
                  template_id: templateId,
                  project_name: projectName,
                  created_at: createdAt,
                });
              }
              return { success: true };
            },
          };
        },
      };
    }),
    _store: store,
  };

  return db as unknown as D1Database & { _store: typeof store };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('onboarding-service', () => {
  let db: D1Database & { _store: Map<string, unknown> };

  beforeEach(() => {
    db = createMockDb();
  });

  describe('getOnboardingStatus', () => {
    it('returns completed: false for a new user', async () => {
      const status = await getOnboardingStatus(db, 'user-new');
      expect(status).toEqual({
        completed: false,
        completedAt: null,
        intent: null,
      });
    });

    it('returns completed: true after completion', async () => {
      await completeOnboarding(db, 'user-done', {
        intent: 'build',
        templateId: 'tpl-1',
        projectName: 'My App',
      });

      const status = await getOnboardingStatus(db, 'user-done');
      expect(status.completed).toBe(true);
      expect(status.intent).toBe('build');
      expect(status.completedAt).toBeTruthy();
    });
  });

  describe('completeOnboarding', () => {
    it('records onboarding data correctly', async () => {
      const result = await completeOnboarding(db, 'user-1', {
        intent: 'grow',
        templateId: null,
        projectName: 'Growth Project',
      });

      expect(result.userId).toBe('user-1');
      expect(result.intent).toBe('grow');
      expect(result.templateId).toBeNull();
      expect(result.projectName).toBe('Growth Project');
      expect(result.completedAt).toBeTruthy();
    });

    it('is idempotent — second call updates without error', async () => {
      await completeOnboarding(db, 'user-2', {
        intent: 'build',
        templateId: 'tpl-a',
        projectName: 'First',
      });

      const second = await completeOnboarding(db, 'user-2', {
        intent: 'operate',
        templateId: null,
        projectName: 'Second',
      });

      expect(second.intent).toBe('operate');
      expect(second.projectName).toBe('Second');

      // Verify the stored data was updated
      const status = await getOnboardingStatus(db, 'user-2');
      expect(status.intent).toBe('operate');
    });

    it('rejects invalid intent values', async () => {
      await expect(
        completeOnboarding(db, 'user-3', {
          intent: 'invalid_intent',
          templateId: null,
          projectName: 'Bad',
        })
      ).rejects.toThrow('Invalid onboarding intent');
    });

    it('accepts all valid intent values', async () => {
      for (const intent of ['build', 'grow', 'operate']) {
        const result = await completeOnboarding(db, `user-${intent}`, {
          intent,
          templateId: null,
          projectName: `${intent} project`,
        });
        expect(result.intent).toBe(intent);
      }
    });
  });
});
