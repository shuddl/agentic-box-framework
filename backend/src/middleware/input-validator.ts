/**
 * Lightweight input validation for request bodies.
 *
 * This is intentionally simple -- not a replacement for Zod on complex schemas.
 * Use it for quick guardrails on route handlers where a full schema feels heavy.
 *
 * Assumptions:
 * - Validation runs synchronously (no async rules).
 * - Field paths are top-level only (no nested path support).
 * - Email validation uses a permissive regex (RFC 5322 lite). For strict
 *   verification, use a verification email flow.
 */

export interface ValidationRule {
  /** The top-level field name to validate. */
  field: string;
  /** Expected type. 'email' and 'url' imply 'string' + format check. */
  type: 'string' | 'number' | 'boolean' | 'email' | 'url';
  /** Whether the field must be present and non-empty. Defaults to false. */
  required?: boolean;
  /** Minimum string length (only for string/email/url types). */
  minLength?: number;
  /** Maximum string length (only for string/email/url types). */
  maxLength?: number;
  /** Minimum numeric value (only for number type). */
  min?: number;
  /** Maximum numeric value (only for number type). */
  max?: number;
  /** Custom regex the string value must match. */
  pattern?: RegExp;
}

export interface ValidationError {
  field: string;
  message: string;
}

// Permissive email regex -- catches obvious mistakes without rejecting valid edge cases.
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// URL validation delegated to the URL constructor for correctness.
function isValidUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate a request body against a set of rules.
 * Returns an array of errors. An empty array means the input is valid.
 */
export function validateInput(
  body: Record<string, unknown>,
  rules: ValidationRule[],
): ValidationError[] {
  const errors: ValidationError[] = [];

  for (const rule of rules) {
    const value = body[rule.field];

    // --- Required check ---
    if (rule.required) {
      if (value === undefined || value === null || value === '') {
        errors.push({ field: rule.field, message: `${rule.field} is required` });
        continue; // Skip further checks if missing
      }
    } else if (value === undefined || value === null) {
      // Not required and not present -- skip remaining checks
      continue;
    }

    // --- Type checks ---
    const baseType = rule.type === 'email' || rule.type === 'url' ? 'string' : rule.type;

    if (typeof value !== baseType) {
      errors.push({
        field: rule.field,
        message: `${rule.field} must be a ${baseType}`,
      });
      continue;
    }

    // --- String-specific checks (including email & url) ---
    if (baseType === 'string' && typeof value === 'string') {
      if (rule.minLength !== undefined && value.length < rule.minLength) {
        errors.push({
          field: rule.field,
          message: `${rule.field} must be at least ${rule.minLength} characters`,
        });
      }
      if (rule.maxLength !== undefined && value.length > rule.maxLength) {
        errors.push({
          field: rule.field,
          message: `${rule.field} must be at most ${rule.maxLength} characters`,
        });
      }
      if (rule.pattern && !rule.pattern.test(value)) {
        errors.push({
          field: rule.field,
          message: `${rule.field} does not match the required pattern`,
        });
      }
      if (rule.type === 'email' && !EMAIL_REGEX.test(value)) {
        errors.push({
          field: rule.field,
          message: `${rule.field} must be a valid email address`,
        });
      }
      if (rule.type === 'url' && !isValidUrl(value)) {
        errors.push({
          field: rule.field,
          message: `${rule.field} must be a valid URL`,
        });
      }
    }

    // --- Number-specific checks ---
    if (baseType === 'number' && typeof value === 'number') {
      if (rule.min !== undefined && value < rule.min) {
        errors.push({
          field: rule.field,
          message: `${rule.field} must be at least ${rule.min}`,
        });
      }
      if (rule.max !== undefined && value > rule.max) {
        errors.push({
          field: rule.field,
          message: `${rule.field} must be at most ${rule.max}`,
        });
      }
    }
  }

  return errors;
}

/**
 * Common validation rule presets for frequently validated fields.
 * Spread or reference these in route-specific rule arrays.
 */
export const VALIDATION_PRESETS = {
  taskTitle: {
    field: 'title',
    type: 'string' as const,
    required: true,
    minLength: 1,
    maxLength: 500,
  },
  taskInstruction: {
    field: 'instruction',
    type: 'string' as const,
    required: true,
    minLength: 1,
    maxLength: 10_000,
  },
  secretValue: {
    field: 'value',
    type: 'string' as const,
    required: true,
    minLength: 8,
    maxLength: 10_000,
  },
  commentContent: {
    field: 'content',
    type: 'string' as const,
    required: true,
    minLength: 1,
    maxLength: 5_000,
  },
  email: {
    field: 'email',
    type: 'email' as const,
    required: true,
  },
  url: {
    field: 'url',
    type: 'url' as const,
  },
} as const;
