/**
 * Onboarding tracking service.
 *
 * Assumptions:
 * - D1Database interface is used via the env.DB binding.
 * - completeOnboarding is idempotent: if the user already has a row,
 *   it updates intent/templateId/projectName via INSERT OR REPLACE.
 * - Intent values are validated against a known set before insert.
 */

import type { OnboardingCompletion, OnboardingStatus, OnboardingIntent } from '../shared/types';

const VALID_INTENTS: OnboardingIntent[] = ['build', 'grow', 'operate'];

/**
 * Check if a user has completed onboarding.
 */
export async function getOnboardingStatus(
  db: D1Database,
  userId: string
): Promise<OnboardingStatus> {
  const row = await db
    .prepare('SELECT intent, created_at FROM onboarding_completions WHERE user_id = ?')
    .bind(userId)
    .first<{ intent: string; created_at: string }>();

  if (!row) {
    return { completed: false, completedAt: null, intent: null };
  }

  return {
    completed: true,
    completedAt: row.created_at,
    intent: row.intent as OnboardingIntent,
  };
}

/**
 * Record onboarding completion. Idempotent (upsert).
 * Validates that intent is one of the known values.
 */
export async function completeOnboarding(
  db: D1Database,
  userId: string,
  data: { intent: string; templateId: string | null; projectName: string }
): Promise<OnboardingCompletion> {
  if (!VALID_INTENTS.includes(data.intent as OnboardingIntent)) {
    throw new Error(`Invalid onboarding intent: ${data.intent}. Must be one of: ${VALID_INTENTS.join(', ')}`);
  }

  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO onboarding_completions (user_id, intent, template_id, project_name, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         intent = excluded.intent,
         template_id = excluded.template_id,
         project_name = excluded.project_name,
         created_at = excluded.created_at`
    )
    .bind(userId, data.intent, data.templateId, data.projectName, now)
    .run();

  console.log('onboarding_service_complete', {
    userId,
    intent: data.intent,
    templateId: data.templateId,
  });

  return {
    userId,
    intent: data.intent as OnboardingIntent,
    templateId: data.templateId,
    projectName: data.projectName,
    completedAt: now,
  };
}
