# Contributing

Bug reports, fixes, docs and new engine adapters are welcome. Contributions are accepted under the MIT license in [LICENSE](LICENSE). Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

- Node: 22 (the version in `.nvmrc`).
- pnpm: 12.14.0 (the version in `packageManager` in `package.json`). pnpm only; do not use npm or yarn to install.

```bash
pnpm install
pnpm dev
```

`pnpm dev` serves the Babylon demo at the printed URL, the three.js example at `/examples/three/` and the PlayCanvas example at `/examples/playcanvas/`.

pnpm 11 and later refuse to install when a dependency has an unreviewed build script. `pnpm-workspace.yaml` records the decisions under `allowBuilds`. If you add a dependency that asks for approval, run `pnpm approve-builds` and commit the result.

## Commands

```bash
pnpm typecheck      # strict TypeScript, includes examples/
pnpm test           # Vitest and fast-check property tests
pnpm test:e2e       # Playwright: Chromium, Chrome and Firefox; Opera when OPERA_PATH is set
pnpm build:demo     # static demo into dist/
pnpm build:lib      # ESM package and declarations into lib/
pnpm check:package  # pack the library and check its entry points (run build:lib first)
pnpm docs:build     # API reference and the VitePress guide
```

Install the bundled browsers once with `pnpm exec playwright install chromium firefox`. The `chrome` project needs Google Chrome installed. A test skips when its browser cannot create a WebGL context, and a skip is not a pass. In CI it fails instead.

## Before you open a pull request

`pnpm typecheck` and `pnpm test` are the minimum for a code change. Beyond that:

- Camera math changes need property tests.
- Browser-facing changes need `pnpm test:e2e` and a visual check of front, right, back and low or close views. Look for console errors, avatar framing, occlusion pull-in and HUD overflow, and note the URL state and viewport. The demo writes `mode`, `az`, `el`, `px` and `pz` to the address.
- Update the README and `docs/guide/` when behaviour or API changes, and add a line to `CHANGELOG.md` for user-visible changes.
- Do not claim a test count, frame rate or browser pass you did not run.

## Rules for the code

- Keep `src/engine/camera/core` free of engine, DOM and game imports. Engine code belongs in `babylonjs/`, `three/` or `playcanvas/`.
- New engines implement `CameraRigBackend` and reuse `CameraRig`; do not fork the pipeline. The adapter owns pose application, follow visibility, occlusion and dithering. `CameraRig` owns modes, profiles and frame math. See [Adapters](docs/guide/adapters.md) for the steps.
- The orchestrator owns the camera. Never call `camera.attachControl()` in new code.
- A subsystem that throws is skipped for that frame. Keep the try/catch isolation.
- Public angles are degrees and internal math is radians. `deltaTime` is seconds and clamps at 100 ms. Boundary positions are `{ x, y, z }` plain objects in core.
- The frame pipeline runs in this order: profile stack, rotation follow, anticipation, framing, effects, focus, first person, spherical position, spline, occlusion, dithering, apply.
- Every mode and HUD action must work in the demo. Remove dead controls. Keep the HUD hint and the README controls in sync with the code.
- Do not add runtime dependencies without asking first.

## Writing rules

- No em dashes in prose or comments. Use commas, periods, colons or parentheses.
- No marketing words such as "seamless", "powerful", "next generation", "cutting edge", "revolutionary", "effortless" or "game-changing".
- Comments explain a non-obvious reason, invariant or tradeoff. They do not restate the next line.

## CI

`.github/workflows/camera-lab-ci.yml` runs on pushes to `master` and on pull requests: typecheck, unit tests, both builds, the docs build, the package check, and the Playwright suite on Chromium and Firefox. `.github/workflows/camera-lab-pages.yml` deploys the demos and the docs to GitHub Pages from `master`. `pnpm build:site` builds the same site locally; see [Demos and hosting](docs/guide/demos.md).
