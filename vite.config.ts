import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        'index.html': 'index.html',
        'examples/three/index.html': 'examples/three/index.html',
        'examples/playcanvas/index.html': 'examples/playcanvas/index.html',
      },
    },
  },
});
