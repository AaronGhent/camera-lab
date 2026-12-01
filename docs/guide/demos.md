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

## Demo capture

`pnpm capture:demo` records the demo segments and encodes CRF 18/21/23/25 candidates into `capture/`, which is gitignored. It needs Chrome and a display with a GPU. The committed encode is CRF 23 for quality headroom: copy `capture/camera-lab-crf23.mp4` to `docs/public/media/camera-lab-demo.mp4` and extract a poster frame. CRF 25 came out at 2.78 MB but was slightly softer.

The README screenshots (`docs/third-person.png`, `first-person.png`, `isometric.png` and `cinematic.png`) were captured on 2026-11-30 in Google Chrome 158 on an NVIDIA GeForce RTX 2070 SUPER, at 1280x800 with the Stats overlay hidden. The status line read 60 fps in each. Use hardware rendering when you retake them. The software renderer behind the Playwright projects (the SwiftShader flags in `playwright.config.ts`) runs slowly, and the status line shows the rate in the picture. The views and their URL state:

| File | URL state |
| --- | --- |
| `third-person.png` | `?mode=third&az=0&el=12&px=0&pz=0`, medium preset |
| `first-person.png` | `?mode=first&px=2&pz=-4&az=-130&el=5` |
| `isometric.png` | `?mode=iso&az=225&el=55&px=0&pz=0` |
| `cinematic.png` | `?mode=cinematic`, the shot after about 3.5 s (`az` 210, `el` -5) |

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

`base: './'` keeps the demos portable under any mount path.

## Full site

```bash
pnpm build:site
```

`scripts/build-site.mjs` runs `pnpm build:demo`, then `pnpm docs:build` with `VITEPRESS_BASE` defaulting to `/docs/`, then copies `docs/.vitepress/dist` to `dist/docs`. Any failing subprocess stops the build with a non-zero exit code.

The result is a single directory:

```text
dist/index.html
dist/examples/three/index.html
dist/examples/playcanvas/index.html
dist/docs/index.html
```

Serve `dist/` as the web root:

```bash
pnpm preview:site
```

| Page | URL |
| --- | --- |
| Babylon.js | `http://localhost:4173/` |
| three.js | `http://localhost:4173/examples/three/` |
| PlayCanvas | `http://localhost:4173/examples/playcanvas/` |
| Guide and API | `http://localhost:4173/docs/` |

## Base path

VitePress writes absolute asset URLs, so `VITEPRESS_BASE` must match the path where the docs are served. The demo build stays portable because Vite uses a relative base.

| Deployment | `VITEPRESS_BASE` |
| --- | --- |
| `dist/` at a domain root (default `build:site`) | `/docs/` |
| GitHub project Pages at `https://<user>.github.io/camera-lab/` | `/camera-lab/docs/` |
| Docs served at their own domain root | `/` |
| Docs mounted at another subpath | that subpath, with a trailing slash |

`pnpm docs:build` reads the same variable, so a docs-only build needs it too:

```bash
VITEPRESS_BASE=/camera-lab/docs/ pnpm docs:build
```

## GitHub Pages

The optional workflow `.github/workflows/camera-lab-pages.yml` builds the site, sets `VITEPRESS_BASE=/camera-lab/docs/`, and uploads `dist` as a Pages artifact. Configure Pages to deploy from GitHub Actions. Once deployed, a project site serves:

```text
https://<user>.github.io/camera-lab/
https://<user>.github.io/camera-lab/examples/three/
https://<user>.github.io/camera-lab/examples/playcanvas/
https://<user>.github.io/camera-lab/docs/
```

Those paths exist only after the workflow has deployed. For a user site, a custom domain, or a renamed repository, change `VITEPRESS_BASE` in the workflow to match.

## Other static hosts

To host elsewhere, run `pnpm build:site` and copy `dist/` to the host: nginx, Caddy, object storage, or any static file server. Keep the four paths above at the same relative locations and set `VITEPRESS_BASE` to the public docs path before building. If the site sits under a subpath such as `/camera-lab/`, use `VITEPRESS_BASE=/camera-lab/docs/`; if it sits at the domain root, keep the default `/docs/`.
