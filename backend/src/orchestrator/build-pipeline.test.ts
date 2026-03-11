import { describe, it, expect, vi } from 'vitest';
import { runBuildPipeline, BuildPipelineParams } from './build-pipeline';

function makeMockClaude(responses: string[]) {
  let call = 0;
  return vi.fn(async (_prompt: string, _maxTokens: number) => {
    const text = responses[call] ?? responses[responses.length - 1];
    call++;
    return { text };
  });
}

const BASE_MANIFEST = JSON.stringify([
  { path: 'index.html', purpose: 'shell', exports: [], dependencies: [], roughLineCount: 40 },
  { path: 'app.js', purpose: 'app', exports: [], dependencies: [], roughLineCount: 80 },
]);

describe('runBuildPipeline', () => {
  it('returns files for a two-file app', async () => {
    const callClaude = makeMockClaude([
      BASE_MANIFEST,          // Pass 1: architect returns manifest
      '<html></html>',        // Pass 2: index.html
      'function init() { console.log("ready"); }',   // Pass 2: app.js
    ]);
    const callGemini = vi.fn(async () => ({ text: '[]' }));
    const broadcast = vi.fn();

    const params: BuildPipelineParams = {
      prd: '{"productName":"Test"}',
      pagesSpec: '',
      runtimeConfig: null,
      designTokenBlock: '',
      brandKitBlock: '',
      instruction: 'build a test app',
      stepDescription: 'build frontend',
      callClaude,
      callGemini,
      broadcast,
    };

    const result = await runBuildPipeline(params);
    expect(Object.keys(result.files)).toContain('index.html');
    expect(Object.keys(result.files)).toContain('app.js');
    expect(result.manifest).toHaveLength(2);
  });

  it('runs repair when validator finds issues', async () => {
    const brokenHtml = '<html><script src="missing.js"></script></html>';
    const fixedHtml = '<html><body><h1>App</h1></body><script src="app.js"></script></html>';
    const callClaude = makeMockClaude([
      BASE_MANIFEST,     // architect
      brokenHtml,        // index.html (broken)
      'function init() { console.log("ready"); }', // app.js (fine)
      fixedHtml,         // repair of index.html
    ]);
    const callGemini = vi.fn(async () => ({ text: '[]' }));
    const broadcast = vi.fn();

    const result = await runBuildPipeline({
      prd: '{}', pagesSpec: '', runtimeConfig: null,
      designTokenBlock: '', brandKitBlock: '', instruction: 'test',
      stepDescription: 'build', callClaude, callGemini, broadcast,
    });

    // Repair should have been called (4th Claude call)
    expect(callClaude).toHaveBeenCalledTimes(4);
    expect(result.files['index.html']).toBe(fixedHtml);
  });

  it('does not fail if Gemini throws', async () => {
    const callClaude = makeMockClaude([BASE_MANIFEST, '<html/>', 'function a() { return 1; }']);
    const callGemini = vi.fn(async () => { throw new Error('network error'); });
    const broadcast = vi.fn();

    await expect(runBuildPipeline({
      prd: '{}', pagesSpec: '', runtimeConfig: null,
      designTokenBlock: '', brandKitBlock: '', instruction: 'test',
      stepDescription: 'build', callClaude, callGemini, broadcast,
    })).resolves.toBeDefined();
  });
});
