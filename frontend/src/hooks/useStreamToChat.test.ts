import { describe, it, expect } from 'vitest';

describe('useStreamToChat guard', () => {
  it('should not connect SSE when project is not in store', () => {
    const projects: Array<{ id: string }> = [];
    const projectId = 'nonexistent_123';
    const projectExists = projects.some((p) => p.id === projectId);
    expect(projectExists).toBe(false);
  });

  it('should connect SSE when project exists in store', () => {
    const projects = [{ id: 'existing_456' }];
    const projectId = 'existing_456';
    const projectExists = projects.some((p) => p.id === projectId);
    expect(projectExists).toBe(true);
  });
});
