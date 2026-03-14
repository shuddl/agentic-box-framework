/**
 * Email feature — shared types.
 *
 * Single source of truth for notification preference shapes used by both
 * backend (email-service.ts) and frontend (EmailSettings.tsx).
 */

export interface NotificationPreferences {
  build_complete: boolean;
  build_failed: boolean;
  daily_summary: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  build_complete: true,
  build_failed: true,
  daily_summary: false,
};
