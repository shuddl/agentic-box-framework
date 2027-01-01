import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
  },
  test: {
    environment: 'jsdom',
    globals: false,
    include: [
      '**/*.{test,spec}.?(c|m)[jt]s?(x)',
      '../features/concierge/frontend/**/*.{test,spec}.?(c|m)[jt]s?(x)',
    ],
    exclude: ['tests/**/*.spec.ts', 'node_modules/**'],
  },
  server: {
    fs: {
      allow: [path.resolve(__dirname, '..')],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@features': path.resolve(__dirname, '../features'),
    },
  },
});
