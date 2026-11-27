import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'lib',
    emptyOutDir: true,
    sourcemap: true,
    lib: {
      entry: {
        index: 'src/index.ts',
        core: 'src/engine/camera/core/index.ts',
        babylon: 'src/engine/camera/babylonjs/index.ts',
        three: 'src/engine/camera/three/index.ts',
        playcanvas: 'src/engine/camera/playcanvas/index.ts',
        player: 'src/engine/player/index.ts',
      },
      formats: ['es'],
      fileName: (_format, entryName) => `${entryName}.js`,
    },
    rollupOptions: {
      external: [/^@babylonjs\//, 'three', 'playcanvas', 'tweakpane'],
    },
  },
});
