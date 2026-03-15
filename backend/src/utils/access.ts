/**
 * Task access-control utilities.
 *
 * Extracted from backend/src/index.ts so that route files (e.g. previews.ts)
 * can resolve access without circular imports.
 */

import type { AppEnv } from '../env';

export type TaskAccessRole = 'owner' | 'editor' | 'viewer';

export const TASK_ROLE_RANK: Record<TaskAccessRole, number> = {
  owner: 3,
  editor: 2,
  viewer: 1,
};

export async function resolveTaskAccess(
  env: AppEnv,
  taskId: string,
  userId: string
): Promise<{ role: TaskAccessRole } | null> {
  const owner = await env.DB.prepare('SELECT id FROM tasks WHERE id = ? AND user_id = ?')
    .bind(taskId, userId)
    .first();
  if (owner) return { role: 'owner' };

  const collaborator = await env.DB.prepare('SELECT role FROM task_collaborators WHERE task_id = ? AND user_id = ?')
    .bind(taskId, userId)
    .first<{ role: 'viewer' | 'editor' }>();
  if (!collaborator) return null;
  if (collaborator.role === 'editor') return { role: 'editor' };
  return { role: 'viewer' };
}

export function hasTaskRole(access: { role: TaskAccessRole }, minimumRole: TaskAccessRole): boolean {
  return TASK_ROLE_RANK[access.role] >= TASK_ROLE_RANK[minimumRole];
}

export async function requireTaskAccessRole(
  env: AppEnv,
  taskId: string,
  userId: string,
  minimumRole: TaskAccessRole
): Promise<{ role: TaskAccessRole } | null> {
  const access = await resolveTaskAccess(env, taskId, userId);
  if (!access) return null;
  if (!hasTaskRole(access, minimumRole)) return null;
  return access;
}
