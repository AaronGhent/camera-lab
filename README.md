# Babylon Camera Lab

A composable, engine-agnostic camera system for Babylon.js — third-person framing, first-person, isometric, cinematic shots, focus lock, occlusion, profile blending and transitions, with a playable demo world.

[![CI](https://github.com/chiral/aaron/actions/workflows/camera-lab-ci.yml/badge.svg)](https://github.com/chiral/aaron/actions/workflows/camera-lab-ci.yml)
[![Demo](https://img.shields.io/badge/demo-live-2ee6a8)](https://chiral.github.io/aaron/)

> Live demo: **https://chiral.github.io/aaron/**  
> If you fork or rename the repo, update the badge/link above and the Pages workflow still deploys automatically.

![Third person](./docs/third-person.png)

| First person | Isometric |
| --- | --- |
| ![First person](./docs/first-person.png) | ![Isometric](./docs/isometric.png) |

![Cinematic](./docs/cinematic.png)

## What it is

- **Pure core**: `src/engine/camera/core` has no Babylon, DOM or game imports. Controllers, profiles, transitions and tests are plain TypeScript + math.
- **Babylon adapter**: one orchestrator owns an `ArcRotateCamera` and composes the controllers behind a small scene-query interface.
- **Predictable pipeline**: profile stack → rotation follow → anticipation → framing → effects → focus → first person → spherical position → spline → occlusion → dithering → apply.
- **Fault-isolated**: a subsystem that throws is skipped for that frame and logged; the camera keeps rendering.
- **Tested**: 183 Vitest tests (including fast-check property tests) plus Playwright browser tests for the demo.

## Run the demo

```bash
cd camera-lab
pnpm install
pnpm dev
```

Open the printed local URL. Drag to look, `WASD` to move, `Shift` to sprint, and double-click any mesh to focus it.

The HUD exercises every mode:

- **Third person** — close / medium / far presets, shoulder framing, aim state
- **First person** — eye-height view with the avatar hidden
- **Isometric** — high diagonal view
- **Cinematic** — autonomous shots that cut and drift
- **Focus** — lock onto the nearest target, release with one click
- **Cycle** — walks the full mode cycle

Mode, orbit angles and player position are written to the URL, so any view is shareable. `prefers-reduced-motion` disables auto-rotate.

## Install into an existing Babylon.js project

The package exposes an ESM bundle with TypeScript declarations. Babylon is a peer dependency.

```bash
# once published
pnpm add babylon-camera-lab @babylonjs/core

# or from a local checkout
pnpm --dir camera-lab build:lib
pnpm add /absolute/path/to/camera-lab
```

```ts
import { ArcRotateCamera, Engine, Scene } from '@babylonjs/core';
import {
  BabylonCameraSystem,
  BabylonSceneQuery,
  QueryOcclusionResolver,
} from 'babylon-camera-lab';

const engine = new Engine(canvas);
const scene = new Scene(engine);
const camera = new ArcRotateCamera('camera', 0, Math.PI / 3, 8, player.position, scene);

const query = new BabylonSceneQuery(scene, { excludedMeshes: [player] });
const system = new BabylonCameraSystem(
  scene,
  camera,
  player,
  {
    // Degrees for this frame; reset your accumulators after reading.
    getMouseDeltaX: () => lookX,
    getMouseDeltaY: () => lookY,
    isAiming: () => aiming,
  },
  {
    sceneQuery: query,
    occlusionResolver: new QueryOcclusionResolver(query),
  },
);

scene.onBeforeRenderObservable.add(() => {
  system.update(engine.getDeltaTime() / 1000);
});
engine.runRenderLoop(() => scene.render());
```

`player` is the `AbstractMesh` root the camera follows. Do not call `camera.attachControl()` — the orchestrator owns the camera.

### Modes and controls

```ts
import { CameraMode } from 'babylon-camera-lab';

system.setMode(CameraMode.FirstPerson);
system.cycleThirdPerson();
system.setThirdPersonPreset('far');
system.toggleCinematic();
system.tryLockOn([new BabylonFocusTarget(mesh)]);
system.releaseLock();
system.addShake({ amplitude: 0.4, frequency: 20, decayRate: 4, duration: 0.6 });
```

### Adapters

| Interface | Babylon implementation |
| --- | --- |
| `ICameraSceneQuery` | `BabylonSceneQuery` (raycast, cone, meshes on ray, line of sight, ceiling) |
| `FocusTarget` | `BabylonFocusTarget` |
| `MeshReference` | `BabylonMeshReference` |
| `IOcclusionResolver` | `BabylonOcclusionResolver` or engine-agnostic `QueryOcclusionResolver` |
| `ICameraInputManager` | your input layer, or `LabInputManager` for the demo |

## Architecture

```
core/        profiles, profile stack, pure controllers, contracts
babylonjs/   BabylonCameraSystem + scene query, occlusion, dithering adapters
debug/       optional photo mode and Tweakpane panel (not required)
```

Radians are used internally where math expects them; azimuth/elevation exposed to callers are degrees. `deltaTime` is seconds and is clamped to 100 ms per frame. Boundary positions are `{ x, y, z }`.

Profile priorities: base `0`, cycle `5`, first person `6`, combat `10`, vehicle `20`.

## Test

```bash
pnpm typecheck     # tsc
pnpm test          # Vitest + fast-check, 183 tests
pnpm test:e2e      # Playwright against the demo
pnpm build:demo    # static demo -> dist/
pnpm build:lib     # ESM package + declarations -> lib/
```

The integration suite runs several frames through the orchestrator with a stub scene query and asserts orbit convergence, blended transitions, and occlusion pulling the camera in front of geometry.

## Deploy

`.github/workflows/camera-lab-ci.yml` runs typecheck, Vitest, the static build, the library build and Playwright on every push/PR touching `camera-lab/`.

`.github/workflows/camera-lab-pages.yml` publishes `camera-lab/dist` to GitHub Pages from `master`. The Vite base is relative (`./`), so project pages work without a repo-name rewrite.

## Scope

The core stays renderer- and game-agnostic. Optional vehicle and dialogue APIs exist as extension points but are not wired into the demo.

## License

MIT
