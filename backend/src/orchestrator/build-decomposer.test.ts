import { describe, it, expect } from 'vitest';
import { shouldDecompose, decomposeBuild } from './build-decomposer';
import type { ManifestFile } from './topo-sort';

describe('build-decomposer', () => {
  it('does not decompose small manifests (<=6 files)', () => {
    const manifest: ManifestFile[] = Array.from({ length: 4 }, (_, i) => ({
      path: `file${i}.js`,
      purpose: `File ${i}`,
      exports: [],
      dependencies: [],
      roughLineCount: 80,
    }));
    expect(shouldDecompose(manifest)).toBe(false);
  });

  it('decomposes large manifests (>6 files) into batches', () => {
    const manifest: ManifestFile[] = Array.from({ length: 12 }, (_, i) => ({
      path: `file${i}.js`,
      purpose: `File ${i}`,
      exports: i === 0 ? ['getData'] : [],
      dependencies: i > 0 ? ['file0.js'] : [],
      roughLineCount: 150,
    }));
    expect(shouldDecompose(manifest)).toBe(true);
    const batches = decomposeBuild(manifest);
    expect(batches.length).toBeGreaterThan(1);
    // Each batch should have <= 6 files
    for (const batch of batches) {
      expect(batch.length).toBeLessThanOrEqual(6);
    }
    // All files should be covered
    const allFiles = batches.flat().map(f => f.path);
    expect(allFiles).toHaveLength(12);
  });

  it('respects dependencies when decomposing', () => {
    const manifest: ManifestFile[] = [
      { path: 'data.js', purpose: 'Data layer', exports: ['getData'], dependencies: [], roughLineCount: 100 },
      { path: 'styles.css', purpose: 'Styles', exports: [], dependencies: [], roughLineCount: 80 },
      { path: 'index.html', purpose: 'Shell', exports: [], dependencies: ['styles.css', 'app.js'], roughLineCount: 50 },
      ...Array.from({ length: 8 }, (_, i) => ({
        path: `page${i}.js`,
        purpose: `Page ${i}`,
        exports: [],
        dependencies: ['data.js'],
        roughLineCount: 120,
      })),
    ];
    const batches = decomposeBuild(manifest);
    // data.js must be in first batch (dependency of pages)
    const firstBatchPaths = batches[0].map(f => f.path);
    expect(firstBatchPaths).toContain('data.js');
  });
});
