import { describe, it, expect } from 'vitest';
import {
  shouldUseProgressiveBuild,
  splitIntoPhases,
  getSkeletonPromptModifier,
  getFeaturePromptModifier,
} from './progressive-strategy';
import type { ManifestFile } from './topo-sort';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeFile(overrides: Partial<ManifestFile> & { path: string }): ManifestFile {
  return {
    purpose: '',
    exports: [],
    dependencies: [],
    roughLineCount: 80,
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// shouldUseProgressiveBuild
// ---------------------------------------------------------------------------

describe('shouldUseProgressiveBuild', () => {
  it('returns false for 3 or fewer files', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'index.html', purpose: 'App shell' }),
      makeFile({ path: 'styles.css', purpose: 'Global styles' }),
      makeFile({ path: 'app.js', purpose: 'Main logic' }),
    ];
    expect(shouldUseProgressiveBuild(manifest)).toBe(false);
  });

  it('returns true for more than 3 files', () => {
    const manifest: ManifestFile[] = Array.from({ length: 5 }, (_, i) =>
      makeFile({ path: `file${i}.js`, purpose: `File ${i}` })
    );
    expect(shouldUseProgressiveBuild(manifest)).toBe(true);
  });

  it('returns false for empty manifest', () => {
    expect(shouldUseProgressiveBuild([])).toBe(false);
  });

  it('returns true at exactly 4 files (boundary)', () => {
    const manifest: ManifestFile[] = Array.from({ length: 4 }, (_, i) =>
      makeFile({ path: `file${i}.js`, purpose: `File ${i}` })
    );
    expect(shouldUseProgressiveBuild(manifest)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// splitIntoPhases — file classification
// ---------------------------------------------------------------------------

describe('splitIntoPhases', () => {
  it('classifies index.html as skeleton by path', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'index.html', purpose: 'Main page' }),
      makeFile({ path: 'dashboard.js', purpose: 'Dashboard view' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases).toHaveLength(2);
    expect(phases[0].name).toBe('skeleton');
    expect(phases[0].files.map(f => f.path)).toContain('index.html');
    expect(phases[1].name).toBe('features');
    expect(phases[1].files.map(f => f.path)).toContain('dashboard.js');
  });

  it('classifies styles.css as skeleton by path', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'styles.css', purpose: 'Styling' }),
      makeFile({ path: 'settings.js', purpose: 'Settings page' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases[0].files.map(f => f.path)).toContain('styles.css');
  });

  it('classifies files with "shell" in purpose as skeleton', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'app.js', purpose: 'App shell — loads router and renders navigation' }),
      makeFile({ path: 'users.js', purpose: 'User management page' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases[0].files.map(f => f.path)).toContain('app.js');
    expect(phases[1].files.map(f => f.path)).toContain('users.js');
  });

  it('classifies files with "layout" in purpose as skeleton', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'layout.js', purpose: 'Main layout component with sidebar' }),
      makeFile({ path: 'chart.js', purpose: 'Chart rendering' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases[0].files.map(f => f.path)).toContain('layout.js');
  });

  it('classifies files with "navigation" in purpose as skeleton', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'nav.js', purpose: 'Navigation bar component' }),
      makeFile({ path: 'profile.js', purpose: 'User profile page' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases[0].files.map(f => f.path)).toContain('nav.js');
  });

  it('classifies files with "router" in purpose as skeleton', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'router.js', purpose: 'Client-side router setup' }),
      makeFile({ path: 'orders.js', purpose: 'Order management' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases[0].files.map(f => f.path)).toContain('router.js');
  });

  it('classifies files with "data layer" in purpose as skeleton', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'data.js', purpose: 'Data layer — localStorage CRUD for all entities' }),
      makeFile({ path: 'reports.js', purpose: 'Reporting dashboard' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases[0].files.map(f => f.path)).toContain('data.js');
  });

  it('classifies files with "config" in purpose as skeleton', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'config.js', purpose: 'App configuration and constants' }),
      makeFile({ path: 'invoices.js', purpose: 'Invoice management' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases[0].files.map(f => f.path)).toContain('config.js');
  });

  it('purpose matching is case-insensitive', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'main.js', purpose: 'App SHELL and Navigation Router' }),
      makeFile({ path: 'crud.js', purpose: 'CRUD operations page' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases[0].files.map(f => f.path)).toContain('main.js');
  });

  // ---------------------------------------------------------------------------
  // Edge cases
  // ---------------------------------------------------------------------------

  it('returns single skeleton phase when all files are skeleton', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'index.html', purpose: 'App shell' }),
      makeFile({ path: 'styles.css', purpose: 'Global styles and design tokens' }),
      makeFile({ path: 'data.js', purpose: 'Data layer stubs' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases).toHaveLength(1);
    expect(phases[0].name).toBe('skeleton');
    expect(phases[0].files).toHaveLength(3);
  });

  it('returns single features phase when no files match skeleton patterns', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'dashboard.js', purpose: 'Main dashboard view' }),
      makeFile({ path: 'analytics.js', purpose: 'Analytics charts' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases).toHaveLength(1);
    expect(phases[0].name).toBe('features');
    expect(phases[0].files).toHaveLength(2);
  });

  it('handles a realistic multi-file app manifest', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'index.html', purpose: 'App shell — loads router, renders navigation and page container' }),
      makeFile({ path: 'styles.css', purpose: 'Global styles and design tokens' }),
      makeFile({ path: 'data.js', purpose: 'Data layer — localStorage CRUD for all entities', exports: ['getAll', 'create', 'update', 'remove'] }),
      makeFile({ path: 'app.js', purpose: 'Router and page rendering', dependencies: ['data.js'] }),
      makeFile({ path: 'dashboard.js', purpose: 'Dashboard page with KPI cards', dependencies: ['data.js'] }),
      makeFile({ path: 'customers.js', purpose: 'Customer list and detail page', dependencies: ['data.js'] }),
      makeFile({ path: 'invoices.js', purpose: 'Invoice management page', dependencies: ['data.js'] }),
      makeFile({ path: 'settings.js', purpose: 'Settings and preferences page', dependencies: ['data.js'] }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases).toHaveLength(2);

    const skeletonPaths = phases[0].files.map(f => f.path);
    expect(skeletonPaths).toContain('index.html');
    expect(skeletonPaths).toContain('styles.css');
    expect(skeletonPaths).toContain('data.js');

    const featurePaths = phases[1].files.map(f => f.path);
    expect(featurePaths).toContain('dashboard.js');
    expect(featurePaths).toContain('customers.js');
    expect(featurePaths).toContain('invoices.js');
    expect(featurePaths).toContain('settings.js');
  });

  it('empty manifest returns single skeleton phase with no files', () => {
    const phases = splitIntoPhases([]);
    // All files are skeleton (vacuously true), so single skeleton phase
    expect(phases).toHaveLength(1);
    expect(phases[0].name).toBe('skeleton');
    expect(phases[0].files).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Prompt modifiers
// ---------------------------------------------------------------------------

describe('getSkeletonPromptModifier', () => {
  it('contains skeleton phase instructions', () => {
    const modifier = getSkeletonPromptModifier();
    expect(modifier).toContain('SKELETON');
    expect(modifier).toContain('MINIMAL');
    expect(modifier).toContain('WORKING');
  });

  it('instructs against complex interactions', () => {
    const modifier = getSkeletonPromptModifier();
    expect(modifier).toContain('No complex interactions');
  });

  it('mentions navigation and routing', () => {
    const modifier = getSkeletonPromptModifier();
    expect(modifier).toContain('navigation');
    expect(modifier).toContain('routing');
  });
});

describe('getFeaturePromptModifier', () => {
  it('contains feature phase instructions', () => {
    const modifier = getFeaturePromptModifier(['index.html', 'styles.css']);
    expect(modifier).toContain('FEATURES');
    expect(modifier).toContain('existing working skeleton');
  });

  it('lists skeleton files that were already generated', () => {
    const modifier = getFeaturePromptModifier(['index.html', 'styles.css', 'data.js']);
    expect(modifier).toContain('index.html');
    expect(modifier).toContain('styles.css');
    expect(modifier).toContain('data.js');
  });

  it('instructs not to rewrite skeleton files', () => {
    const modifier = getFeaturePromptModifier(['index.html']);
    expect(modifier).toContain('Do NOT rewrite');
  });

  it('mentions error and loading states', () => {
    const modifier = getFeaturePromptModifier([]);
    expect(modifier).toContain('loading');
    expect(modifier).toContain('error');
  });

  it('handles empty skeleton file list gracefully', () => {
    const modifier = getFeaturePromptModifier([]);
    expect(modifier).toContain('(none)');
  });
});

// ---------------------------------------------------------------------------
// Phase prompt modifiers are attached correctly
// ---------------------------------------------------------------------------

describe('splitIntoPhases — prompt modifiers', () => {
  it('attaches skeleton prompt modifier to skeleton phase', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'index.html', purpose: 'App shell' }),
      makeFile({ path: 'page.js', purpose: 'Feature page' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases[0].promptModifier).toContain('SKELETON');
  });

  it('attaches feature prompt modifier to feature phase with skeleton file list', () => {
    const manifest: ManifestFile[] = [
      makeFile({ path: 'index.html', purpose: 'App shell' }),
      makeFile({ path: 'styles.css', purpose: 'Global styles' }),
      makeFile({ path: 'page.js', purpose: 'Feature page' }),
    ];
    const phases = splitIntoPhases(manifest);
    expect(phases).toHaveLength(2);
    expect(phases[1].promptModifier).toContain('FEATURES');
    expect(phases[1].promptModifier).toContain('index.html');
    expect(phases[1].promptModifier).toContain('styles.css');
  });
});
