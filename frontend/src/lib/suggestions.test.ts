import { describe, it, expect } from 'vitest';
import { getSuggestions, getGhostText, getTemplates } from './suggestions';

describe('getSuggestions', () => {
  it('returns 5 default suggestion chips', () => {
    const suggestions = getSuggestions();
    expect(suggestions.length).toBe(5);
  });

  it('each suggestion has id, label, and prompt', () => {
    const suggestions = getSuggestions();
    for (const s of suggestions) {
      expect(s.id).toBeTruthy();
      expect(s.label).toBeTruthy();
      expect(s.prompt).toBeTruthy();
    }
  });

  it('all suggestion ids are unique', () => {
    const suggestions = getSuggestions();
    const ids = suggestions.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('labels are short (< 30 chars) for chip display', () => {
    const suggestions = getSuggestions();
    for (const s of suggestions) {
      expect(s.label.length).toBeLessThan(30);
    }
  });
});

describe('getGhostText', () => {
  it('returns empty for very short input', () => {
    expect(getGhostText('')).toBe('');
    expect(getGhostText('ab')).toBe('');
  });

  it('returns empty for long input (> 40 chars)', () => {
    expect(getGhostText('a'.repeat(41))).toBe('');
  });

  it('returns completion for "I want to"', () => {
    const ghost = getGhostText('I want to ');
    expect(ghost).toBeTruthy();
    expect(ghost).toContain('build');
  });

  it('returns completion for "automate"', () => {
    const ghost = getGhostText('automate ');
    expect(ghost).toBeTruthy();
  });

  it('returns completion for "build"', () => {
    const ghost = getGhostText('build ');
    expect(ghost).toBeTruthy();
  });

  it('returns empty for unmatched input', () => {
    expect(getGhostText('xyzzy blarg')).toBe('');
  });

  it('is case insensitive', () => {
    const lower = getGhostText('i want to ');
    const upper = getGhostText('I WANT TO ');
    expect(lower).toBe(upper);
  });
});

describe('getTemplates', () => {
  it('returns at least 6 templates', () => {
    const templates = getTemplates();
    expect(templates.length).toBeGreaterThanOrEqual(6);
  });

  it('each template has id, label, description, and prompt', () => {
    const templates = getTemplates();
    for (const t of templates) {
      expect(t.id).toBeTruthy();
      expect(t.label).toBeTruthy();
      expect(t.description).toBeTruthy();
      expect(t.prompt).toBeTruthy();
    }
  });

  it('all template ids are unique', () => {
    const templates = getTemplates();
    const ids = templates.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('prompts are detailed (> 50 chars)', () => {
    const templates = getTemplates();
    for (const t of templates) {
      expect(t.prompt.length).toBeGreaterThan(50);
    }
  });

  it('includes both project and design system templates', () => {
    const templates = getTemplates();
    const hasProject = templates.some((t) => t.id === 'capacity_sourcing');
    const hasDesignSystem = templates.some((t) => t.id.startsWith('ds_'));
    expect(hasProject).toBe(true);
    expect(hasDesignSystem).toBe(true);
  });
});
