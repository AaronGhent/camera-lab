import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      'camera-lab/game': path.resolve(root, 'src/engine/camera/game/index.ts'),
      'camera-lab/debug': path.resolve(root, 'src/engine/camera/debug/index.ts'),
    },
  },
  test: {
    setupFiles: ['./src/test-setup.ts'],
    testTimeout: 30_000,
    exclude: ['node_modules/**', 'dist/**', 'tests/e2e/**'],
  },
});
