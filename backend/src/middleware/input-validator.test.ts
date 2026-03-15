import { describe, it, expect } from 'vitest';
import {
  validateInput,
  VALIDATION_PRESETS,
  type ValidationRule,
} from './input-validator';

describe('validateInput', () => {
  it('returns empty array for valid input', () => {
    const rules: ValidationRule[] = [
      { field: 'name', type: 'string', required: true, minLength: 1, maxLength: 100 },
      { field: 'age', type: 'number', min: 0, max: 200 },
    ];
    const body = { name: 'Alice', age: 30 };
    const errors = validateInput(body, rules);
    expect(errors).toEqual([]);
  });

  it('validates required fields -- rejects missing', () => {
    const rules: ValidationRule[] = [
      { field: 'title', type: 'string', required: true },
    ];
    const errors = validateInput({}, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('title');
    expect(errors[0].message).toContain('required');
  });

  it('validates required fields -- rejects empty string', () => {
    const rules: ValidationRule[] = [
      { field: 'title', type: 'string', required: true },
    ];
    const errors = validateInput({ title: '' }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].field).toBe('title');
    expect(errors[0].message).toContain('required');
  });

  it('validates required fields -- rejects null', () => {
    const rules: ValidationRule[] = [
      { field: 'title', type: 'string', required: true },
    ];
    const errors = validateInput({ title: null }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('required');
  });

  it('skips non-required missing fields', () => {
    const rules: ValidationRule[] = [
      { field: 'nickname', type: 'string' },
    ];
    const errors = validateInput({}, rules);
    expect(errors).toEqual([]);
  });

  it('validates string type', () => {
    const rules: ValidationRule[] = [
      { field: 'name', type: 'string', required: true },
    ];
    const errors = validateInput({ name: 42 }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('string');
  });

  it('validates number type', () => {
    const rules: ValidationRule[] = [
      { field: 'count', type: 'number', required: true },
    ];
    const errors = validateInput({ count: 'not-a-number' }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('number');
  });

  it('validates boolean type', () => {
    const rules: ValidationRule[] = [
      { field: 'active', type: 'boolean', required: true },
    ];
    const errors = validateInput({ active: 'yes' }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('boolean');
  });

  it('validates string minLength', () => {
    const rules: ValidationRule[] = [
      { field: 'name', type: 'string', required: true, minLength: 3 },
    ];
    const errors = validateInput({ name: 'AB' }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('at least 3');
  });

  it('validates string maxLength', () => {
    const rules: ValidationRule[] = [
      { field: 'name', type: 'string', required: true, maxLength: 5 },
    ];
    const errors = validateInput({ name: 'ABCDEF' }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('at most 5');
  });

  it('validates number min', () => {
    const rules: ValidationRule[] = [
      { field: 'count', type: 'number', required: true, min: 1 },
    ];
    const errors = validateInput({ count: 0 }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('at least 1');
  });

  it('validates number max', () => {
    const rules: ValidationRule[] = [
      { field: 'count', type: 'number', required: true, max: 100 },
    ];
    const errors = validateInput({ count: 101 }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('at most 100');
  });

  it('validates email format -- valid', () => {
    const rules: ValidationRule[] = [
      { field: 'email', type: 'email', required: true },
    ];
    const errors = validateInput({ email: 'alice@example.com' }, rules);
    expect(errors).toEqual([]);
  });

  it('validates email format -- invalid', () => {
    const rules: ValidationRule[] = [
      { field: 'email', type: 'email', required: true },
    ];
    const errors = validateInput({ email: 'not-an-email' }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('email');
  });

  it('validates email format -- missing @', () => {
    const rules: ValidationRule[] = [
      { field: 'email', type: 'email', required: true },
    ];
    const errors = validateInput({ email: 'aliceexample.com' }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('email');
  });

  it('validates url format -- valid', () => {
    const rules: ValidationRule[] = [
      { field: 'website', type: 'url', required: true },
    ];
    const errors = validateInput({ website: 'https://example.com' }, rules);
    expect(errors).toEqual([]);
  });

  it('validates url format -- invalid', () => {
    const rules: ValidationRule[] = [
      { field: 'website', type: 'url', required: true },
    ];
    const errors = validateInput({ website: 'not-a-url' }, rules);
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain('URL');
  });

  it('validates custom pattern', () => {
    const rules: ValidationRule[] = [
      { field: 'code', type: 'string', required: true, pattern: /^[A-Z]{3}-\d{3}$/ },
    ];
    expect(validateInput({ code: 'ABC-123' }, rules)).toEqual([]);
    expect(validateInput({ code: 'abc-123' }, rules)).toHaveLength(1);
    expect(validateInput({ code: 'ABCD-1234' }, rules)).toHaveLength(1);
  });

  it('validates multiple rules at once', () => {
    const rules: ValidationRule[] = [
      { field: 'title', type: 'string', required: true },
      { field: 'count', type: 'number', required: true, min: 1 },
      { field: 'email', type: 'email', required: true },
    ];

    const errors = validateInput({}, rules);
    expect(errors).toHaveLength(3);
    expect(errors.map((e) => e.field).sort()).toEqual(['count', 'email', 'title']);
  });

  it('accumulates multiple errors on the same field', () => {
    const rules: ValidationRule[] = [
      { field: 'name', type: 'string', required: true, minLength: 5, maxLength: 3 },
    ];
    // "ABCD" is length 4: too short for minLength 5, too long for maxLength 3
    const errors = validateInput({ name: 'ABCD' }, rules);
    expect(errors).toHaveLength(2);
  });
});

describe('VALIDATION_PRESETS', () => {
  it('taskTitle has correct shape', () => {
    expect(VALIDATION_PRESETS.taskTitle.field).toBe('title');
    expect(VALIDATION_PRESETS.taskTitle.type).toBe('string');
    expect(VALIDATION_PRESETS.taskTitle.required).toBe(true);
    expect(VALIDATION_PRESETS.taskTitle.minLength).toBe(1);
    expect(VALIDATION_PRESETS.taskTitle.maxLength).toBe(500);
  });

  it('taskInstruction has correct shape', () => {
    expect(VALIDATION_PRESETS.taskInstruction.field).toBe('instruction');
    expect(VALIDATION_PRESETS.taskInstruction.type).toBe('string');
    expect(VALIDATION_PRESETS.taskInstruction.required).toBe(true);
    expect(VALIDATION_PRESETS.taskInstruction.maxLength).toBe(10_000);
  });

  it('secretValue enforces minLength of 8', () => {
    expect(VALIDATION_PRESETS.secretValue.minLength).toBe(8);
  });

  it('commentContent has correct constraints', () => {
    expect(VALIDATION_PRESETS.commentContent.field).toBe('content');
    expect(VALIDATION_PRESETS.commentContent.maxLength).toBe(5_000);
  });

  it('email preset uses email type', () => {
    expect(VALIDATION_PRESETS.email.type).toBe('email');
    expect(VALIDATION_PRESETS.email.required).toBe(true);
  });

  it('url preset uses url type', () => {
    expect(VALIDATION_PRESETS.url.type).toBe('url');
  });

  it('all presets are valid ValidationRule shapes', () => {
    for (const [key, preset] of Object.entries(VALIDATION_PRESETS)) {
      expect(preset).toHaveProperty('field');
      expect(preset).toHaveProperty('type');
      expect(typeof preset.field).toBe('string');
      expect(['string', 'number', 'boolean', 'email', 'url']).toContain(preset.type);
    }
  });
});
