/**
 * Template service — query and mutate the unified templates table.
 *
 * Assumptions:
 * - D1Database is injected from the Worker env binding.
 * - getTemplateByIdOrSlug tries id first, then slug (both are indexed).
 * - incrementUsageCount is fire-and-forget; callers should not await failures.
 */

import type { Template, TemplateListOptions } from '../shared/types';

// ---------------------------------------------------------------------------
// Row → Domain mapping
// ---------------------------------------------------------------------------

function rowToTemplate(row: Record<string, unknown>): Template {
  return {
    id: String(row.id ?? ''),
    type: row.type === 'task' ? 'task' : 'project',
    name: String(row.name ?? ''),
    slug: String(row.slug ?? ''),
    tagline: String(row.tagline ?? ''),
    category: String(row.category ?? '') as Template['category'],
    description: String(row.description ?? ''),
    goalPrompt: String(row.goal_prompt ?? ''),
    iconEmoji: String(row.icon_emoji ?? ''),
    difficulty: String(row.difficulty ?? 'beginner') as Template['difficulty'],
    estimatedMinutes: Number(row.estimated_minutes ?? 0),
    usageCount: Number(row.usage_count ?? 0),
    isFeatured: row.is_featured === 1 || row.is_featured === true,
    isPublic: row.is_public !== 0 && row.is_public !== false,
  };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * List templates with optional filters.
 * Only returns public templates by default.
 */
export async function listTemplates(
  db: D1Database,
  options?: TemplateListOptions,
): Promise<Template[]> {
  const conditions: string[] = ['is_public = 1'];
  const params: unknown[] = [];

  if (options?.category) {
    conditions.push('category = ?');
    params.push(options.category);
  }

  if (options?.type) {
    conditions.push('type = ?');
    params.push(options.type);
  }

  if (options?.featured !== undefined) {
    conditions.push('is_featured = ?');
    params.push(options.featured ? 1 : 0);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const sql = `SELECT * FROM templates ${where} ORDER BY usage_count DESC`;

  const result = await db.prepare(sql).bind(...params).all();
  return (result.results as Record<string, unknown>[]).map(rowToTemplate);
}

/**
 * Get a single template by ID or slug.
 * Tries exact id match first, then falls back to slug lookup.
 */
export async function getTemplateByIdOrSlug(
  db: D1Database,
  idOrSlug: string,
): Promise<Template | null> {
  // Try by id first
  const byId = await db
    .prepare('SELECT * FROM templates WHERE id = ?')
    .bind(idOrSlug)
    .first<Record<string, unknown>>();

  if (byId) return rowToTemplate(byId);

  // Fallback: try by slug
  const bySlug = await db
    .prepare('SELECT * FROM templates WHERE slug = ?')
    .bind(idOrSlug)
    .first<Record<string, unknown>>();

  if (bySlug) return rowToTemplate(bySlug);

  return null;
}

/**
 * Increment template usage count. Fire-and-forget — errors are logged, not thrown.
 */
export async function incrementUsageCount(
  db: D1Database,
  templateId: string,
): Promise<void> {
  try {
    await db
      .prepare('UPDATE templates SET usage_count = usage_count + 1 WHERE id = ?')
      .bind(templateId)
      .run();
  } catch (err) {
    // Log but don't throw — usage counting is non-critical
    console.error('[template-service] incrementUsageCount failed:', templateId, err);
  }
}
