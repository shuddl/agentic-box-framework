import { describe, it, expect } from 'vitest';
import { runBuilderPass } from './build-pipeline';
import type { ManifestFile } from './topo-sort';
import type { BuildPipelineParams } from './build-pipeline';

describe('build pipeline batching', () => {
  it('generates files in batches when manifest exceeds maxFilesPerBatch', async () => {
    const callCount = { value: 0 };
    const batchCheckpoints: number[] = [];
    const manifest: ManifestFile[] = Array.from({ length: 12 }, (_, i) => ({
      path: `file${i}.js`,
      purpose: `File ${i}`,
      exports: [],
      dependencies: [],
      roughLineCount: 50,
    }));

    const mockParams: BuildPipelineParams = {
      prd: 'Test PRD',
      pagesSpec: 'Page 1',
      runtimeConfig: null,
      designTokenBlock: '',
      brandKitBlock: '',
      instruction: 'Test',
      stepDescription: 'Test',
      callClaude: async (prompt: string, maxTokens: number) => {
        callCount.value++;
        return { text: `// file content for call ${callCount.value}` };
      },
      callGemini: async () => ({ text: '[]' }),
      broadcast: () => {},
      maxFilesPerBatch: 5,
      onBatchComplete: async (_files, batchIndex) => {
        batchCheckpoints.push(batchIndex);
      },
    };

    const files = await runBuilderPass(manifest, mockParams);
    expect(Object.keys(files)).toHaveLength(12);
    // Should have been called 12 times (one per file)
    expect(callCount.value).toBe(12);
    // Should have created checkpoints
    expect(batchCheckpoints.length).toBeGreaterThan(0);
  });

  it('does not checkpoint when no onBatchComplete provided', async () => {
    const manifest: ManifestFile[] = Array.from({ length: 3 }, (_, i) => ({
      path: `file${i}.js`,
      purpose: `File ${i}`,
      exports: [],
      dependencies: [],
      roughLineCount: 50,
    }));

    const mockParams: BuildPipelineParams = {
      prd: 'Test PRD',
      pagesSpec: 'Page 1',
      runtimeConfig: null,
      designTokenBlock: '',
      brandKitBlock: '',
      instruction: 'Test',
      stepDescription: 'Test',
      callClaude: async () => ({ text: '// content' }),
      callGemini: async () => ({ text: '[]' }),
      broadcast: () => {},
    };

    const files = await runBuilderPass(manifest, mockParams);
    expect(Object.keys(files)).toHaveLength(3);
  });
});
