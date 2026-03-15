import { describe, it, expect, vi, beforeEach } from 'vitest';
import { listTemplates, getTemplateByIdOrSlug, incrementUsageCount } from './template-service';

// ---------------------------------------------------------------------------
// D1Database mock — stores rows keyed by id, supports basic WHERE clauses
// ---------------------------------------------------------------------------

interface TemplateRow {
  id: string;
  type: string;
  name: string;
  slug: string;
  tagline: string;
  category: string;
  description: string;
  goal_prompt: string;
  icon_emoji: string;
  difficulty: string;
  estimated_minutes: number;
  usage_count: number;
  is_featured: number;
  is_public: number;
}

function seedRow(overrides: Partial<TemplateRow> = {}): TemplateRow {
  return {
    id: 'tmpl-test',
    type: 'project',
    name: 'Test Template',
    slug: 'test',
    tagline: 'A test template',
    category: 'tool',
    description: 'Description here',
    goal_prompt: 'Build something',
    icon_emoji: '🧪',
    difficulty: 'beginner',
    estimated_minutes: 2,
    usage_count: 100,
    is_featured: 1,
    is_public: 1,
    ...overrides,
  };
}

function createMockDb(rows: TemplateRow[] = []) {
  const store = new Map<string, TemplateRow>();
  for (const row of rows) {
    store.set(row.id, { ...row });
  }

  const db = {
    prepare: vi.fn((sql: string) => ({
      bind: (...args: unknown[]) => ({
        all: async () => {
          // Parse simple WHERE conditions from the SQL
          let filtered = Array.from(store.values()).filter((r) => r.is_public === 1);

          // Apply category filter
          if (sql.includes('category = ?')) {
            const categoryIdx = (sql.match(/\?/g) || []).indexOf(
              (sql.match(/\?/g) || [])[sql.substring(0, sql.indexOf('category')).split('?').length - 1]
            );
            // Find which arg corresponds to category
            const conditions = sql.substring(sql.indexOf('WHERE'));
            const paramPositions: string[] = [];
            const condParts = conditions.split(' AND ');
            for (const part of condParts) {
              if (part.includes('= ?')) {
                if (part.includes('is_public')) paramPositions.push('is_public');
                else if (part.includes('category')) paramPositions.push('category');
                else if (part.includes('type')) paramPositions.push('type');
                else if (part.includes('is_featured')) paramPositions.push('is_featured');
              }
            }

            // Filter by each bound param
            let argIdx = 0;
            for (const pos of paramPositions) {
              if (pos === 'is_public') continue; // Already filtered above
              const val = args[argIdx++];
              if (pos === 'category') {
                filtered = filtered.filter((r) => r.category === val);
              } else if (pos === 'type') {
                filtered = filtered.filter((r) => r.type === val);
              } else if (pos === 'is_featured') {
                filtered = filtered.filter((r) => r.is_featured === val);
              }
            }
          } else {
            // No category in SQL — check type and featured
            const conditions = sql.includes('WHERE') ? sql.substring(sql.indexOf('WHERE')) : '';
            const paramPositions: string[] = [];
            const condParts = conditions.split(' AND ');
            for (const part of condParts) {
              if (part.includes('= ?')) {
                if (part.includes('is_public')) paramPositions.push('is_public');
                else if (part.includes('type')) paramPositions.push('type');
                else if (part.includes('is_featured')) paramPositions.push('is_featured');
              }
            }

            let argIdx = 0;
            for (const pos of paramPositions) {
              if (pos === 'is_public') continue;
              const val = args[argIdx++];
              if (pos === 'type') {
                filtered = filtered.filter((r) => r.type === val);
              } else if (pos === 'is_featured') {
                filtered = filtered.filter((r) => r.is_featured === val);
              }
            }
          }

          // Sort by usage_count DESC
          filtered.sort((a, b) => b.usage_count - a.usage_count);
          return { results: filtered };
        },
        first: async <T>(): Promise<T | null> => {
          const idOrSlug = args[0] as string;
          if (sql.includes('WHERE id = ?')) {
            const row = store.get(idOrSlug);
            return (row as T) ?? null;
          }
          if (sql.includes('WHERE slug = ?')) {
            const found = Array.from(store.values()).find((r) => r.slug === idOrSlug);
            return (found as T) ?? null;
          }
          return null;
        },
        run: async () => {
          if (sql.includes('UPDATE') && sql.includes('usage_count')) {
            const id = args[0] as string;
            const row = store.get(id);
            if (row) {
              row.usage_count += 1;
              store.set(id, row);
            }
          }
          return { success: true };
        },
      }),
    })),
    _store: store,
  };

  return db as unknown as D1Database & { _store: Map<string, TemplateRow> };
}

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------

const SEED_ROWS: TemplateRow[] = [
  seedRow({ id: 'tmpl-waitlist', slug: 'waitlist', category: 'landing', name: 'Waitlist', usage_count: 3421, is_featured: 1 }),
  seedRow({ id: 'tmpl-saas-dashboard', slug: 'saas-dashboard', category: 'saas', name: 'SaaS Dashboard', usage_count: 1892, is_featured: 1 }),
  seedRow({ id: 'tmpl-link-shortener', slug: 'link-shortener', category: 'tool', name: 'Link Shortener', usage_count: 2104, is_featured: 1 }),
  seedRow({ id: 'tmpl-api-docs', slug: 'api-docs', category: 'api', name: 'API Docs', usage_count: 432, is_featured: 0 }),
  seedRow({ id: 'tmpl-private', slug: 'private', category: 'tool', name: 'Private', usage_count: 10, is_featured: 0, is_public: 0 }),
];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('template-service', () => {
  let db: D1Database & { _store: Map<string, TemplateRow> };

  beforeEach(() => {
    db = createMockDb(SEED_ROWS);
  });

  describe('listTemplates', () => {
    it('returns all public templates sorted by usage_count DESC', async () => {
      const templates = await listTemplates(db);
      expect(templates).toHaveLength(4); // excludes the private one
      expect(templates[0].id).toBe('tmpl-waitlist'); // highest usage_count
      expect(templates[1].id).toBe('tmpl-link-shortener');
      expect(templates[2].id).toBe('tmpl-saas-dashboard');
      expect(templates[3].id).toBe('tmpl-api-docs');
    });

    it('filters by category', async () => {
      const templates = await listTemplates(db, { category: 'tool' });
      expect(templates).toHaveLength(1);
      expect(templates[0].id).toBe('tmpl-link-shortener');
    });

    it('filters by featured', async () => {
      const templates = await listTemplates(db, { featured: true });
      expect(templates).toHaveLength(3); // 3 featured public templates
      for (const t of templates) {
        expect(t.isFeatured).toBe(true);
      }
    });

    it('returns empty array when no templates match', async () => {
      const templates = await listTemplates(db, { category: 'nonexistent' });
      expect(templates).toEqual([]);
    });
  });

  describe('getTemplateByIdOrSlug', () => {
    it('returns template by ID', async () => {
      const t = await getTemplateByIdOrSlug(db, 'tmpl-waitlist');
      expect(t).not.toBeNull();
      expect(t!.id).toBe('tmpl-waitlist');
      expect(t!.name).toBe('Waitlist');
      expect(t!.type).toBe('project');
      expect(t!.isPublic).toBe(true);
    });

    it('returns template by slug when ID does not match', async () => {
      const t = await getTemplateByIdOrSlug(db, 'saas-dashboard');
      expect(t).not.toBeNull();
      expect(t!.id).toBe('tmpl-saas-dashboard');
    });

    it('returns null for unknown id/slug', async () => {
      const t = await getTemplateByIdOrSlug(db, 'does-not-exist');
      expect(t).toBeNull();
    });
  });

  describe('incrementUsageCount', () => {
    it('increments usage count for a known template', async () => {
      const before = db._store.get('tmpl-waitlist')!.usage_count;
      await incrementUsageCount(db, 'tmpl-waitlist');
      const after = db._store.get('tmpl-waitlist')!.usage_count;
      expect(after).toBe(before + 1);
    });

    it('does not throw for an unknown template id', async () => {
      await expect(incrementUsageCount(db, 'unknown-id')).resolves.toBeUndefined();
    });

    it('does not throw when DB errors', async () => {
      const errorDb = {
        prepare: vi.fn(() => ({
          bind: () => ({
            run: async () => { throw new Error('DB down'); },
          }),
        })),
      } as unknown as D1Database;

      // Should log but not throw
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      await expect(incrementUsageCount(errorDb, 'any-id')).resolves.toBeUndefined();
      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining('incrementUsageCount failed'),
        'any-id',
        expect.any(Error),
      );
      consoleSpy.mockRestore();
    });
  });
});
