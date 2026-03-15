/**
 * Shared template types used by both backend service and frontend consumers.
 *
 * Assumptions:
 * - Categories match the static template set. New categories can be added
 *   without a migration — the DB column is TEXT, not an enum.
 * - TemplateDifficulty is display-only; it does not gate any behavior.
 * - usageCount is social proof — incremented fire-and-forget, not strongly consistent.
 */

export type TemplateCategory = 'booking' | 'client' | 'business' | 'service' | 'marketing' | 'operations';
export type TemplateDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type TemplateType = 'project' | 'task';

export interface Template {
  id: string;
  type: TemplateType;
  name: string;
  slug: string;
  tagline: string;
  category: TemplateCategory;
  description: string;
  goalPrompt: string;
  iconEmoji: string;
  difficulty: TemplateDifficulty;
  estimatedMinutes: number;
  usageCount: number;
  isFeatured: boolean;
  isPublic: boolean;
}

/** Filters accepted by listTemplates. All fields are optional. */
export interface TemplateListOptions {
  category?: string;
  type?: string;
  featured?: boolean;
}
