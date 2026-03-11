import { describe, it, expect } from 'vitest';
import { validateStructure, ValidationIssue } from './structural-validator';

describe('validateStructure', () => {
  it('returns no issues for a clean single-file app', () => {
    const files = {
      'index.html': '<html><script src="app.js"></script></html>',
      'app.js': 'function init() { console.log("ready"); } init();',
    };
    const issues = validateStructure(files, []);
    expect(issues).toHaveLength(0);
  });

  it('flags a script src that references a missing file', () => {
    const files = {
      'index.html': '<html><script src="missing.js"></script></html>',
    };
    const issues = validateStructure(files, []);
    const filenames = issues.map(i => i.detail);
    expect(filenames.some(d => d.includes('missing.js'))).toBe(true);
  });

  it('flags a JS import of a missing file', () => {
    const files = {
      'app.js': "import { foo } from './data.js';",
    };
    const issues = validateStructure(files, []);
    expect(issues.some(i => i.detail.includes('data.js'))).toBe(true);
  });

  it('does not flag imports of files that exist', () => {
    const files = {
      'app.js': "import { foo } from './data.js'; foo();",
      'data.js': 'export function foo() { return 42; }',
    };
    const issues = validateStructure(files, []);
    expect(issues).toHaveLength(0);
  });

  it('flags a route in nav with no handler', () => {
    const files = {
      'app.js': `
        document.querySelector('nav').innerHTML = '<a href="#dashboard">Dashboard</a><a href="#settings">Settings</a>';
        function showDashboard() {}
        window.onhashchange = () => { if (location.hash === '#dashboard') showDashboard(); };
      `,
    };
    // #settings is in nav but has no handler
    const issues = validateStructure(files, []);
    expect(issues.some(i => i.type === 'missing_route_handler' && i.detail.includes('settings'))).toBe(true);
  });

  it('does not flag routes that have handlers', () => {
    const files = {
      'app.js': `
        document.querySelector('nav').innerHTML = '<a href="#home">Home</a>';
        function showHome() {}
        window.onhashchange = () => { if (location.hash === '#home') showHome(); };
      `,
    };
    const issues = validateStructure(files, []);
    const routeIssues = issues.filter(i => i.type === 'missing_route_handler');
    expect(routeIssues).toHaveLength(0);
  });
});
