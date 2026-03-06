import { describe, it, expect } from 'vitest';
import { topoSort, ManifestFile } from './topo-sort';

describe('topoSort', () => {
  it('returns a single file with no deps in one wave', () => {
    const files: ManifestFile[] = [
      { path: 'index.html', purpose: 'shell', exports: [], dependencies: [], roughLineCount: 40 },
    ];
    expect(topoSort(files)).toEqual([['index.html']]);
  });

  it('returns leaf files first, then dependents', () => {
    const files: ManifestFile[] = [
      { path: 'app.js', purpose: 'router', exports: ['init'], dependencies: ['data.js', 'styles.css'], roughLineCount: 100 },
      { path: 'data.js', purpose: 'data layer', exports: ['getAll', 'create'], dependencies: [], roughLineCount: 60 },
      { path: 'styles.css', purpose: 'styles', exports: [], dependencies: [], roughLineCount: 80 },
    ];
    const waves = topoSort(files);
    // Wave 0: leaves (data.js and styles.css), Wave 1: app.js
    expect(waves[0]).toContain('data.js');
    expect(waves[0]).toContain('styles.css');
    expect(waves[1]).toEqual(['app.js']);
  });

  it('handles a 3-level chain', () => {
    const files: ManifestFile[] = [
      { path: 'a.js', purpose: 'a', exports: [], dependencies: [], roughLineCount: 10 },
      { path: 'b.js', purpose: 'b', exports: [], dependencies: ['a.js'], roughLineCount: 10 },
      { path: 'c.js', purpose: 'c', exports: [], dependencies: ['b.js'], roughLineCount: 10 },
    ];
    const waves = topoSort(files);
    expect(waves).toHaveLength(3);
    expect(waves[0]).toEqual(['a.js']);
    expect(waves[1]).toEqual(['b.js']);
    expect(waves[2]).toEqual(['c.js']);
  });

  it('ignores dependencies on files not in the manifest', () => {
    // Claude may list a dep that is external (e.g. a CDN). Don't crash.
    const files: ManifestFile[] = [
      { path: 'app.js', purpose: 'app', exports: [], dependencies: ['missing.js'], roughLineCount: 20 },
    ];
    expect(() => topoSort(files)).not.toThrow();
    expect(topoSort(files)).toEqual([['app.js']]);
  });
});
