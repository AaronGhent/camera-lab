# Demos and hosting

## Local

```bash
pnpm dev
```

| Demo | URL |
| --- | --- |
| Babylon.js | `http://localhost:5173/` |
| three.js | `http://localhost:5173/examples/three/` |
| PlayCanvas | `http://localhost:5173/examples/playcanvas/` |

The examples import the source directly, so HMR works on the adapters and the shared runtime.

## Production build

`vite.config.ts` declares three HTML inputs:

```ts
build: {
  rollupOptions: {
    input: {
      'index.html': 'index.html',
      'examples/three/index.html': 'examples/three/index.html',
      'examples/playcanvas/index.html': 'examples/playcanvas/index.html',
    },
  },
}
```

`pnpm build:demo` therefore produces:

```text
dist/index.html
dist/examples/three/index.html
dist/examples/playcanvas/index.html
```

`base: './'` keeps the demos portable under a project Pages path.

## Documentation site

```bash
pnpm docs:api    # TypeDoc from TSDoc
pnpm docs:dev    # VitePress dev server
pnpm docs:build  # TypeDoc + static VitePress site
```

The API reference is generated into `docs/public/api` and copied to the site as `/api/`. The guide is Markdown in `docs/guide/`.

## GitHub Pages

The included workflow builds the demos and docs, copies the docs under `dist/docs`, and uploads `dist`:

```text
https://<user>.github.io/camera-lab/           Babylon demo
https://<user>.github.io/camera-lab/examples/three/
https://<user>.github.io/camera-lab/examples/playcanvas/
https://<user>.github.io/camera-lab/docs/      guide + API
```

Set `VITEPRESS_BASE=/camera-lab/docs/` while building the docs so the VitePress assets resolve under the project path. If your Pages site is a user site or a custom domain, set the base to the matching path (often `/docs/`).

For a separate docs deployment, publish `docs/.vitepress/dist` to its own Pages site and keep the demo workflow publishing `dist`.
