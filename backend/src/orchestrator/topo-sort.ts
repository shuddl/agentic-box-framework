/**
 * topo-sort.ts — Topological sort for file dependency graphs.
 *
 * Produces an ordered array of "waves" — each wave is a set of file paths
 * that can be generated concurrently because none depend on each other.
 * Files in wave N may depend on files in waves 0..N-1.
 *
 * Files whose declared dependencies are not in the manifest are treated as
 * having no in-manifest dependencies (external CDN refs, etc.).
 */

export interface ManifestFile {
  path: string;
  purpose: string;
  exports: string[];
  dependencies: string[];
  roughLineCount: number;
}

export function topoSort(files: ManifestFile[]): string[][] {
  const paths = new Set(files.map(f => f.path));

  // Filter deps to only those that exist in the manifest
  const inDegree = new Map<string, number>();
  const adjList = new Map<string, string[]>(); // path → files that depend on it

  for (const f of files) {
    if (!inDegree.has(f.path)) inDegree.set(f.path, 0);
    if (!adjList.has(f.path)) adjList.set(f.path, []);
  }

  for (const f of files) {
    for (const dep of f.dependencies) {
      if (!paths.has(dep)) continue; // ignore external deps
      inDegree.set(f.path, (inDegree.get(f.path) ?? 0) + 1);
      adjList.get(dep)!.push(f.path);
    }
  }

  const waves: string[][] = [];
  let remaining = new Set(files.map(f => f.path));

  while (remaining.size > 0) {
    const wave = [...remaining].filter(p => (inDegree.get(p) ?? 0) === 0);
    if (wave.length === 0) {
      // Cycle detected — break it by including all remaining files in one wave
      waves.push([...remaining]);
      break;
    }
    waves.push(wave);
    for (const p of wave) {
      remaining.delete(p);
      for (const dependent of (adjList.get(p) ?? [])) {
        inDegree.set(dependent, (inDegree.get(dependent) ?? 1) - 1);
      }
    }
  }

  return waves;
}
