/**
 * Onboarding tracking shared types.
 *
 * Assumptions:
 * - OnboardingIntent matches the wizard's 3 top-level choices.
 * - A user can only complete onboarding once (upsert semantics).
 * - completedAt is ISO-8601 string for JSON serialization.
 */

export type OnboardingIntent = 'build' | 'grow' | 'operate';

export interface OnboardingCompletion {
  userId: string;
  intent: OnboardingIntent;
  templateId: string | null;
  projectName: string;
  completedAt: string;
}

export interface OnboardingStatus {
  completed: boolean;
  completedAt: string | null;
  intent: OnboardingIntent | null;
}
