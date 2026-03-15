import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/build-architecture.test.mjs', '../features/**/*.test.ts'],
  },
});
