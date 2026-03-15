import { describe, it, expect } from 'vitest';
import {
  detectFramework,
  getFrameworkConfig,
  getBoilerplateFiles,
  mergeFrameworkIntoManifest,
  type Framework,
  type FrameworkConfig,
} from './framework-detection';
import type { ManifestFile } from './topo-sort';

// ---------------------------------------------------------------------------
// detectFramework
// ---------------------------------------------------------------------------

describe('detectFramework', () => {
  it('returns react for "Build a React dashboard"', () => {
    const config = detectFramework('Build a React dashboard', '');
    expect(config.framework).toBe('react');
    expect(config.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('returns vue for "Create a Vue app with pinia"', () => {
    const config = detectFramework('Create a Vue app with pinia', '');
    expect(config.framework).toBe('vue');
    expect(config.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('returns svelte for "Build this in Svelte"', () => {
    const config = detectFramework('Build this in Svelte', '');
    expect(config.framework).toBe('svelte');
    expect(config.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('returns nextjs for "Create a Next.js app"', () => {
    const config = detectFramework('Create a Next.js app', '');
    expect(config.framework).toBe('nextjs');
    expect(config.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('returns nextjs for "nextjs" keyword', () => {
    const config = detectFramework('Build a nextjs website', '');
    expect(config.framework).toBe('nextjs');
  });

  it('returns vanilla for "Build a todo app" (no framework mentioned)', () => {
    const config = detectFramework('Build a todo app', '');
    expect(config.framework).toBe('vanilla');
    expect(config.confidence).toBe(1.0);
  });

  it('is case-insensitive', () => {
    const upper = detectFramework('Build a REACT app', '');
    expect(upper.framework).toBe('react');

    const mixed = detectFramework('Create a VuE dashboard', '');
    expect(mixed.framework).toBe('vue');

    const lower = detectFramework('use svelte', '');
    expect(lower.framework).toBe('svelte');
  });

  it('checks both instruction and PRD', () => {
    // Framework mentioned only in PRD
    const fromPrd = detectFramework('Build a dashboard', 'Tech stack: React with hooks');
    expect(fromPrd.framework).toBe('react');

    // Framework mentioned only in instruction
    const fromInstruction = detectFramework('Create a Vue app', 'A simple dashboard');
    expect(fromInstruction.framework).toBe('vue');
  });

  it('prefers nextjs over react when "next.js" is mentioned', () => {
    // A Next.js instruction also contains react-related context
    const config = detectFramework('Build a Next.js app with React components', '');
    expect(config.framework).toBe('nextjs');
  });

  it('returns react for implicit keywords like "component-based"', () => {
    const config = detectFramework('Build a component-based UI', '');
    expect(config.framework).toBe('react');
    expect(config.confidence).toBeLessThan(0.9); // lower confidence for implicit match
  });

  it('detects vue from v-model keyword', () => {
    const config = detectFramework('Use v-model for form binding', '');
    expect(config.framework).toBe('vue');
  });

  it('detects react from useState keyword', () => {
    const config = detectFramework('Use useState for local state', '');
    expect(config.framework).toBe('react');
  });

  it('detects nextjs from "server components" keyword', () => {
    const config = detectFramework('Use server components for data fetching', '');
    expect(config.framework).toBe('nextjs');
  });

  it('detects nextjs from "app router" keyword', () => {
    const config = detectFramework('Use the app router pattern', '');
    expect(config.framework).toBe('nextjs');
  });

  it('detects svelte from "sveltekit" keyword', () => {
    const config = detectFramework('Build with SvelteKit', '');
    expect(config.framework).toBe('svelte');
  });

  it('detects vue from "composition api" keyword', () => {
    const config = detectFramework('Use the composition api', '');
    expect(config.framework).toBe('vue');
  });

  it('detects vue from "vuex" keyword', () => {
    const config = detectFramework('Manage state with vuex', '');
    expect(config.framework).toBe('vue');
  });

  it('returns a complete FrameworkConfig structure', () => {
    const config = detectFramework('Build a React app', '');
    expect(config).toHaveProperty('framework');
    expect(config).toHaveProperty('confidence');
    expect(config).toHaveProperty('fileExtensions');
    expect(config).toHaveProperty('entryPoint');
    expect(config).toHaveProperty('architectPromptModifier');
    expect(config).toHaveProperty('builderPromptModifier');
    expect(config).toHaveProperty('boilerplateFiles');
    expect(Array.isArray(config.fileExtensions)).toBe(true);
    expect(Array.isArray(config.boilerplateFiles)).toBe(true);
    expect(typeof config.confidence).toBe('number');
  });
});

// ---------------------------------------------------------------------------
// getFrameworkConfig
// ---------------------------------------------------------------------------

describe('getFrameworkConfig', () => {
  const allFrameworks: Framework[] = ['vanilla', 'react', 'vue', 'svelte', 'nextjs'];

  it('returns valid config for each framework', () => {
    for (const fw of allFrameworks) {
      const config = getFrameworkConfig(fw);
      expect(config.framework).toBe(fw);
      expect(config.confidence).toBe(1.0);
      expect(config.fileExtensions.length).toBeGreaterThan(0);
      expect(config.entryPoint.length).toBeGreaterThan(0);
      expect(config.architectPromptModifier.length).toBeGreaterThan(0);
      expect(config.builderPromptModifier.length).toBeGreaterThan(0);
      expect(config.boilerplateFiles.length).toBeGreaterThan(0);
    }
  });

  it('vanilla config has correct extensions and entry point', () => {
    const config = getFrameworkConfig('vanilla');
    expect(config.fileExtensions).toContain('.html');
    expect(config.fileExtensions).toContain('.css');
    expect(config.fileExtensions).toContain('.js');
    expect(config.entryPoint).toBe('index.html');
  });

  it('react config has .jsx extension and App.jsx entry point', () => {
    const config = getFrameworkConfig('react');
    expect(config.fileExtensions).toContain('.jsx');
    expect(config.entryPoint).toBe('App.jsx');
  });

  it('vue config has index.html entry point', () => {
    const config = getFrameworkConfig('vue');
    expect(config.entryPoint).toBe('index.html');
  });

  it('svelte config has index.html entry point', () => {
    const config = getFrameworkConfig('svelte');
    expect(config.entryPoint).toBe('index.html');
  });

  it('nextjs config has App.jsx entry point', () => {
    const config = getFrameworkConfig('nextjs');
    expect(config.entryPoint).toBe('App.jsx');
  });
});

// ---------------------------------------------------------------------------
// getBoilerplateFiles
// ---------------------------------------------------------------------------

describe('getBoilerplateFiles', () => {
  const allFrameworks: Framework[] = ['vanilla', 'react', 'vue', 'svelte', 'nextjs'];

  it('returns non-empty array for each framework', () => {
    for (const fw of allFrameworks) {
      const files = getBoilerplateFiles(fw);
      expect(files.length).toBeGreaterThan(0);
    }
  });

  it('each boilerplate file has non-empty content', () => {
    for (const fw of allFrameworks) {
      const files = getBoilerplateFiles(fw);
      for (const file of files) {
        expect(file.path.length).toBeGreaterThan(0);
        expect(file.purpose.length).toBeGreaterThan(0);
        expect(file.content.length).toBeGreaterThan(0);
      }
    }
  });

  it('vanilla boilerplate includes index.html', () => {
    const files = getBoilerplateFiles('vanilla');
    expect(files.some(f => f.path === 'index.html')).toBe(true);
  });

  it('react boilerplate includes index.html and App.jsx', () => {
    const files = getBoilerplateFiles('react');
    expect(files.some(f => f.path === 'index.html')).toBe(true);
    expect(files.some(f => f.path === 'App.jsx')).toBe(true);
  });

  it('vue boilerplate includes index.html and app.js', () => {
    const files = getBoilerplateFiles('vue');
    expect(files.some(f => f.path === 'index.html')).toBe(true);
    expect(files.some(f => f.path === 'app.js')).toBe(true);
  });

  it('svelte boilerplate includes index.html and stores.js', () => {
    const files = getBoilerplateFiles('svelte');
    expect(files.some(f => f.path === 'index.html')).toBe(true);
    expect(files.some(f => f.path === 'stores.js')).toBe(true);
  });

  it('nextjs boilerplate includes index.html, App.jsx, and Layout.jsx', () => {
    const files = getBoilerplateFiles('nextjs');
    expect(files.some(f => f.path === 'index.html')).toBe(true);
    expect(files.some(f => f.path === 'App.jsx')).toBe(true);
    expect(files.some(f => f.path === 'Layout.jsx')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// mergeFrameworkIntoManifest
// ---------------------------------------------------------------------------

describe('mergeFrameworkIntoManifest', () => {
  const reactConfig = getFrameworkConfig('react');

  it('adds missing boilerplate files to the manifest', () => {
    const manifest: ManifestFile[] = [
      { path: 'styles.css', purpose: 'styles', exports: [], dependencies: [], roughLineCount: 50 },
    ];
    const merged = mergeFrameworkIntoManifest(manifest, reactConfig);

    // Should now include index.html and App.jsx from react boilerplate + original styles.css
    expect(merged.length).toBe(3);
    expect(merged.some(f => f.path === 'index.html')).toBe(true);
    expect(merged.some(f => f.path === 'App.jsx')).toBe(true);
    expect(merged.some(f => f.path === 'styles.css')).toBe(true);
  });

  it('skips existing files (does not duplicate)', () => {
    const manifest: ManifestFile[] = [
      { path: 'index.html', purpose: 'custom shell', exports: [], dependencies: [], roughLineCount: 30 },
      { path: 'styles.css', purpose: 'styles', exports: [], dependencies: [], roughLineCount: 50 },
    ];
    const merged = mergeFrameworkIntoManifest(manifest, reactConfig);

    // index.html already exists — only App.jsx should be added
    expect(merged.length).toBe(3);
    const indexEntries = merged.filter(f => f.path === 'index.html');
    expect(indexEntries.length).toBe(1);
    // The existing entry should be preserved (not the boilerplate one)
    expect(indexEntries[0].purpose).toBe('custom shell');
  });

  it('handles empty manifest', () => {
    const merged = mergeFrameworkIntoManifest([], reactConfig);
    // Should contain all react boilerplate files
    expect(merged.length).toBe(reactConfig.boilerplateFiles.length);
    expect(merged.some(f => f.path === 'index.html')).toBe(true);
    expect(merged.some(f => f.path === 'App.jsx')).toBe(true);
  });

  it('prepends boilerplate so they come before existing files', () => {
    const manifest: ManifestFile[] = [
      { path: 'Dashboard.jsx', purpose: 'dashboard page', exports: ['Dashboard'], dependencies: ['App.jsx'], roughLineCount: 100 },
    ];
    const merged = mergeFrameworkIntoManifest(manifest, reactConfig);

    // Boilerplate files should be at the front
    const boilerplatePaths = reactConfig.boilerplateFiles.map(f => f.path);
    for (const bp of boilerplatePaths) {
      const idx = merged.findIndex(f => f.path === bp);
      const dashIdx = merged.findIndex(f => f.path === 'Dashboard.jsx');
      expect(idx).toBeLessThan(dashIdx);
    }
  });

  it('sets roughLineCount based on boilerplate content line count', () => {
    const merged = mergeFrameworkIntoManifest([], reactConfig);
    for (const entry of merged) {
      expect(entry.roughLineCount).toBeGreaterThan(0);
      const bp = reactConfig.boilerplateFiles.find(f => f.path === entry.path);
      if (bp) {
        expect(entry.roughLineCount).toBe(bp.content.split('\n').length);
      }
    }
  });

  it('works with all frameworks', () => {
    const allFrameworks: Framework[] = ['vanilla', 'react', 'vue', 'svelte', 'nextjs'];
    for (const fw of allFrameworks) {
      const config = getFrameworkConfig(fw);
      const merged = mergeFrameworkIntoManifest([], config);
      expect(merged.length).toBe(config.boilerplateFiles.length);
    }
  });

  it('does not add anything when all boilerplate files already exist', () => {
    const manifest: ManifestFile[] = reactConfig.boilerplateFiles.map(bp => ({
      path: bp.path,
      purpose: bp.purpose,
      exports: [],
      dependencies: [],
      roughLineCount: 10,
    }));
    const merged = mergeFrameworkIntoManifest(manifest, reactConfig);
    expect(merged.length).toBe(manifest.length);
  });
});
