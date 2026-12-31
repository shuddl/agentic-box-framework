import { describe, expect, it } from 'vitest';
import { evaluateAcceptance, softwareDeliverableText, usesBrowserOnlyStorage } from './acceptance';

describe('acceptance checks', () => {
  it('passes when the deliverable contains the check', () => {
    const report = evaluateAcceptance('The menu lists prices for bread and cake.', ['The menu lists prices']);
    expect(report.passed).toBe(true);
    expect(report.results[0]?.status).toBe('pass');
  });

  it('fails an empty deliverable', () => {
    const report = evaluateAcceptance('   ', ['The menu lists prices']);
    expect(report.passed).toBe(false);
  });

  it('fails when the check is absent', () => {
    const report = evaluateAcceptance('A short note about hours.', ['The menu lists prices']);
    expect(report.passed).toBe(false);
  });

  it('detects browser-only storage in a software deliverable', () => {
    const files = [{ path: 'data.js', content: "localStorage.setItem('items', '[]')" }];
    expect(usesBrowserOnlyStorage(files)).toBe(true);
    expect(softwareDeliverableText(files)).toContain('data.js');
  });

  it('does not flag a fetch-backed data layer as browser-only', () => {
    const files = [{ path: 'data.js', content: "localStorage.setItem('cache', '1'); fetch('/api/items')" }];
    expect(usesBrowserOnlyStorage(files)).toBe(false);
  });
});
