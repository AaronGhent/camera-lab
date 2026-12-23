# Testing

```bash
pnpm typecheck
pnpm test
pnpm test:coverage
pnpm check:docs
pnpm test:e2e
pnpm test:e2e:webkit
pnpm test:e2e:mobile
pnpm build:lib
pnpm check:package
pnpm bench
pnpm docs:build
```

`pnpm bench` measures the `CameraRig` frame cost against a deterministic mock backend and fails above its budget. Coverage thresholds guard statements, branches, functions and lines.

## What the suite covers

- **Core math**: controller, profile, transition and spline tests, including `fast-check` property tests.
- **Camera runtime**: `CameraRig` tests with a fake backend cover modes, presets, dialogue, visibility, dithering restoration and frame output.
- **Adapters**: three.js and PlayCanvas tests use the real engine camera math headlessly with fake scene queries. They do not need WebGL.
- **Demo**: Playwright checks modes, focus, dialogue, URL state, docs, loading, stats, stress orbits and responsive layout. Projects cover Chromium, Chrome, Firefox, WebKit and a mobile viewport.

## Adding an adapter test

Keep the engine real and the scene small:

1. Build a real camera and follow transform.
2. Implement a fake `ICameraSceneQuery` with known hits.
3. Run enough frames for profile blends to settle.
4. Assert camera position, FOV, near plane, visibility and mode state.

## Browser checks

The Playwright Chromium projects force SwiftShader for deterministic CI captures. A low frame rate in CI is the software renderer, not a camera cap. Run the demo locally with a GPU for real frame-rate measurements.

## Docs

`pnpm docs:build` regenerates the API reference and the VitePress site. `pnpm docs:dev` serves the guide locally. The API reference is generated from TSDoc, so document public exports at the source instead of editing generated HTML.

The API build runs TypeDoc and TypeScript from a pinned `pnpm dlx` toolchain (TypeDoc 0.28.20, TypeScript 5.6.3), because the root TypeScript is 7 and TypeDoc 0.28 does not support it. The first run downloads that toolchain; the versions stay pinned, so nothing is resolved unpinned.
