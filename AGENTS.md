# Camera Lab: Agent Guidance

Guidance for AI coding agents and human contributors. Read it before changing code.

## Project

Camera Lab is a composable camera system: an engine-agnostic TypeScript core (`CameraRig`), adapters for Babylon.js, three.js and PlayCanvas, and a Vite Babylon demo that exercises the pipeline. The demo world is a harness, not the product.

## Layout

- `src/engine/camera/core/`: pure TypeScript. Controllers, profiles, transitions, focus, spline, effects, first person and `CameraRig`.
- `src/engine/camera/babylonjs/`, `src/engine/camera/three/` and `src/engine/camera/playcanvas/`: engine adapters. `BabylonCameraSystem` keeps its own orchestrator. The other two run on `CameraRig`.
- `src/engine/camera/debug/`: optional photo mode and Tweakpane panel.
- `src/engine/player/`: character controller, locomotion animator and the Babylon cat avatar.
- `src/`: the Vite demo (`src/main.ts`, `src/demo-world.ts`, `src/lab-input.ts`).
- `examples/three/`, `examples/playcanvas/`: runnable integrations, included in `pnpm typecheck`.
- `tests/e2e/`: Playwright. Unit and property tests sit next to the module as `*.test.ts`.

## Commands

```bash
pnpm install
pnpm dev
pnpm typecheck
pnpm test
pnpm test:e2e
pnpm build:demo
pnpm build:lib
pnpm build:all
pnpm check:package   # run after pnpm build:lib
pnpm docs:dev
pnpm docs:build
```

## Frame pipeline

profile stack -> rotation follow -> anticipation -> framing -> effects -> focus -> first person -> spherical position -> spline -> occlusion -> dithering -> apply.

Keep the order.

## Unit conventions

- Public angles (azimuth, elevation) are degrees. Internal math is radians.
- `deltaTime` is seconds and clamps at 100 ms.
- Boundary positions are `{ x, y, z }` plain objects in core. Engines use their own vector types at the adapter edge.
- Profile priorities: base 0, cycle 5, first person 6, combat 10, vehicle 20.

## Non-negotiables

- Keep `src/engine/camera/core` free of engine, DOM and game imports. Engine code belongs in the adapter folders under `src/engine/camera/`.
- New engines implement `CameraRigBackend` and reuse `CameraRig`; do not fork the pipeline. The adapter owns pose application, follow visibility, occlusion and dithering. `CameraRig` owns modes, profiles and frame math.
- The orchestrator owns the camera. Never call `camera.attachControl()` in new code.
- A subsystem that throws is skipped for that frame; keep the try/catch isolation.
- Every mode and HUD action must work in the demo. Remove dead controls.
- Use pnpm only. Do not add runtime dependencies without asking.

## Demo invariants

- Controls: W/A/S/D or arrows to move, Shift to sprint, Space to jump, C to crouch, drag the canvas to look, double-click a mesh to focus. Keep the HUD hint and the README in sync with the code.
- `LabInputManager` is the only DOM listener owner. Dispose listeners on teardown, clear held keys on window blur, and ignore keys while focus is in an input, textarea, select or contenteditable element.
- Third-person presets are sized for a ~3.4 unit avatar: close 5.0, medium 8.0, far 13.0. First-person eye height is 3.2 above the player root. The adapter hides the root and its descendant meshes in first person and restores the exact prior visibility.
- URL state (`mode`, `az`, `el`, `px`, `pz`) must round-trip. `window.__cameraLab` is the test surface.
- `prefers-reduced-motion` disables auto-rotate and transition motion.
- Player motion is camera-relative, planar and frame-rate independent. Tie gait phase to distance travelled so feet do not slide.

## Verification

`pnpm typecheck && pnpm test` is the minimum for a code change. Camera math changes need property tests.

Browser-facing changes need `pnpm test:e2e` and a visual check of front, right, back and low or close views. Look for console errors, avatar framing, occlusion pull-in and HUD overflow, and record the URL state and viewport with each capture. `pnpm test:e2e` runs the Chromium, Chrome and Firefox projects; Opera runs only when `OPERA_PATH` is set. Install the bundled browsers with `pnpm exec playwright install chromium firefox`. Outside CI a test skips when the browser cannot create a WebGL context, and a skip is not a pass. In CI it fails.

Do not claim a test count, frame rate or browser pass without running it.

## Writing rules

- No em dashes in prose or comments. Use commas, periods, colons or parentheses.
- No marketing words such as "seamless", "powerful", "next generation", "cutting edge", "revolutionary", "effortless" or "game-changing".
- Comments explain a non-obvious reason, invariant or tradeoff. They do not restate the next line.
- No dead HUD controls or labels for features that do not exist.
