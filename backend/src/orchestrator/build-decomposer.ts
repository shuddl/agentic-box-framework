import type { ManifestFile } from './topo-sort';

/**
 * Decomposes large build manifests into bounded batches.
 *
 * Assumptions:
 *   - 6 files per batch is the sweet spot (6 * 20K tokens = 120K, well within phase budget)
 *   - Dependencies must be in the same batch or an earlier batch
 *   - Files with no dependencies can go in any batch
 *   - Topological ordering is preserved within batches
 */

const MAX_FILES_PER_BATCH = 6;

export function shouldDecompose(manifest: ManifestFile[]): boolean {
  return manifest.length > MAX_FILES_PER_BATCH;
}

export function decomposeBuild(manifest: ManifestFile[]): ManifestFile[][] {
  if (!shouldDecompose(manifest)) return [manifest];

  // Build dependency graph
  const fileSet = new Set(manifest.map(f => f.path));
  const dependedOnBy = new Map<string, Set<string>>();

  for (const file of manifest) {
    for (const dep of file.dependencies) {
      if (fileSet.has(dep)) {
        if (!dependedOnBy.has(dep)) dependedOnBy.set(dep, new Set());
        dependedOnBy.get(dep)!.add(file.path);
      }
    }
  }

  // Score: files depended on by many others go first
  const scored = manifest.map(f => ({
    file: f,
    score: (dependedOnBy.get(f.path)?.size || 0) * 100 + (f.dependencies.length === 0 ? 50 : 0),
  }));
  scored.sort((a, b) => b.score - a.score);

  const batches: ManifestFile[][] = [];
  const assigned = new Set<string>();

  while (assigned.size < manifest.length) {
    const batch: ManifestFile[] = [];

    for (const { file } of scored) {
      if (assigned.has(file.path)) continue;
      if (batch.length >= MAX_FILES_PER_BATCH) break;

      // Check all dependencies are either already assigned or in this batch
      const depsReady = file.dependencies.every(
        dep => !fileSet.has(dep) || assigned.has(dep) || batch.some(b => b.path === dep)
      );

      if (depsReady) {
        batch.push(file);
      }
    }

    if (batch.length === 0) {
      // Deadlock — force-add remaining files
      for (const { file } of scored) {
        if (!assigned.has(file.path) && batch.length < MAX_FILES_PER_BATCH) {
          batch.push(file);
        }
      }
    }

    for (const file of batch) {
      assigned.add(file.path);
    }
    batches.push(batch);
  }

  return batches;
}
