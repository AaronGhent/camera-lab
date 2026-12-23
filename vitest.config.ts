import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      'camera-lab/core': path.resolve(root, 'src/engine/camera/core/index.ts'),
      'camera-lab/game': path.resolve(root, 'src/engine/camera/game/index.ts'),
      'camera-lab/debug': path.resolve(root, 'src/engine/camera/debug/index.ts'),
      'camera-lab/input': path.resolve(root, 'src/engine/camera/input/index.ts'),
      'camera-lab/xr': path.resolve(root, 'src/engine/camera/xr/index.ts'),
    },
  },
  test: {
    setupFiles: ['./src/test-setup.ts'],
    testTimeout: 30_000,
    exclude: ['node_modules/**', 'dist/**', 'tests/e2e/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/engine/camera/**/*.ts', 'src/engine/player/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.bench.ts', '**/*.contract.ts', '**/index.ts'],
      thresholds: {
        statements: 68,
        branches: 62,
        functions: 55,
        lines: 70,
      },
    },
  },
});
