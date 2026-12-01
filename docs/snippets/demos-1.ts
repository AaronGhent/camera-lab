// Only the `snippet` region appears in the guide. The rest makes the block a typed module for
// `pnpm typecheck`.
import { defineConfig } from 'vite';

export default defineConfig({
// #region snippet
build: {
  rollupOptions: {
    input: {
      'index.html': 'index.html',
      'examples/three/index.html': 'examples/three/index.html',
      'examples/playcanvas/index.html': 'examples/playcanvas/index.html',
    },
  },
}
// #endregion snippet
});
