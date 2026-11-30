# Camera Lab

A composable camera system with an engine-agnostic TypeScript core and adapters for Babylon.js, three.js and PlayCanvas — third-person framing, first-person, isometric, cinematic shots, focus lock, occlusion, profile blending and transitions, with a playable Babylon demo world.

> The demo is not deployed. Build the full static site with `pnpm build:site`, then serve `dist/` or preview it with `pnpm preview:site`. Deployment is up to the host.

![Third person](./docs/third-person.png)

| First person | Isometric |
| --- | --- |
| ![First person](./docs/first-person.png) | ![Isometric](./docs/isometric.png) |

![Cinematic](./docs/cinematic.png)

## Demo video

[![Camera Lab demo](docs/public/media/camera-lab-demo-poster.jpg)](docs/public/media/camera-lab-demo.mp4)

35 s, 1080p30, H.264, 3.7 MB. The recording covers third person presets, first person, isometric, cinematic, the squeeze tunnel, NPC dialogue, and focus lock with shake.

## What it is

- **Pure core**: `src/engine/camera/core` has no engine, DOM or game imports. Controllers, profiles, transitions and `CameraRig` are plain TypeScript + math.
- **Engine adapters**: Babylon's orchestrator keeps its `ArcRotateCamera` handling; three.js and PlayCanvas backends drive `PerspectiveCamera` and PlayCanvas camera entities through the shared `CameraRig` runtime.
- **Predictable pipeline**: profile stack → rotation follow → anticipation → framing → effects → focus → first person → spherical position → spline → occlusion → dithering → apply.
- **Fault-isolated**: a subsystem that throws is skipped for that frame and logged; the camera keeps rendering.
- **Tested**: 265 Vitest tests (including fast-check property tests, adapter coverage and Babylon/CameraRig parity checks) plus Playwright browser tests for the demo and examples.

## Run the demo

```bash
pnpm install
pnpm dev
```

Open the printed local URL. Drag to look, `WASD` to move, `Shift` to sprint, `Space` to jump, `C` to crouch, and double-click any mesh to focus it. Crouch through the low tunnel or squeeze between the close pillars to trigger the squeeze camera, and use **Talk to NPC** for the conversation shot.

The demo exercises every mode:

- **Third person**: close / medium / far presets, shoulder framing, aim state
- **First person**: eye-height view with the avatar hidden
- **Isometric**: high diagonal view
- **Cinematic**: autonomous shots that cut and drift
- **Squeeze**: crouch through the low tunnel or squeeze between the close pillars and the camera pulls into a close over-the-shoulder profile
- **Conversation**: Talk to NPC frames the cat over the player's shoulder
- **Focus**: lock onto the nearest target, release with one click
- **Cycle**: walks the full mode cycle

Mode, orbit angles and player position are written to the URL, so any view is shareable. `prefers-reduced-motion` disables auto-rotate.

## Install

The package ships ESM with TypeScript declarations. Engine libraries are optional peer dependencies: install only the adapter you use.

```bash
# once published
pnpm add camera-lab @babylonjs/core   # Babylon.js
pnpm add camera-lab three             # three.js
pnpm add camera-lab playcanvas        # PlayCanvas

# or from a local checkout
pnpm build:lib
pnpm add /absolute/path/to/camera-lab
```

Subpath exports:

| Import | Contents |
| --- | --- |
| `camera-lab` | Core runtime, controllers, profiles and types (no engine) |
| `camera-lab/core` | Same core surface as an explicit subpath |
| `camera-lab/babylon` | `BabylonCameraSystem` and Babylon adapters |
| `camera-lab/three` | `ThreeCameraSystem` and three.js adapters |
| `camera-lab/playcanvas` | `PlayCanvasCameraSystem` and PlayCanvas adapters |
| `camera-lab/player` | Pure `CharacterController` and `LocomotionAnimator` |

### Babylon.js

```ts
import { ArcRotateCamera, Engine, Scene } from '@babylonjs/core';
import {
  BabylonCameraSystem,
  BabylonSceneQuery,
  QueryOcclusionResolver,
} from 'camera-lab/babylon';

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

### three.js

```ts
import { PerspectiveCamera } from 'three';
import { ThreeCameraSystem, ThreeSceneQuery } from 'camera-lab/three';

const camera = new PerspectiveCamera(55, aspect, 0.3, 300);
const query = new ThreeSceneQuery(scene, { excludedObjects: [player] });
const system = new ThreeCameraSystem(camera, player, input, {
  sceneQuery: query,
  getGroundHeight: (x, z) => groundHeightAt(x, z),
});

renderer.setAnimationLoop(() => {
  system.update(clock.getDelta());
  renderer.render(scene, camera);
});
```

`player` is the `Object3D` the camera follows. The system sets `camera.position`, `camera.quaternion` (via `lookAt`), `fov` and `near`, then calls `updateProjectionMatrix()`.

### PlayCanvas

```ts
import { Application, Entity } from 'playcanvas';
import { PlayCanvasCameraSystem, PlayCanvasSceneQuery } from 'camera-lab/playcanvas';

const app = new Application(canvas);
app.start();

const cameraEntity = new Entity('camera');
cameraEntity.addComponent('camera', { fov: 55, nearClip: 0.3, farClip: 500 });
app.root.addChild(cameraEntity);

const query = new PlayCanvasSceneQuery(app.root, { excludedEntities: [player] });
const system = new PlayCanvasCameraSystem(cameraEntity, player, input, {
  sceneQuery: query,
});

app.on('update', (dt) => system.update(dt));
```

`player` is the follow `Entity`. The system positions the camera entity, calls `lookAt` toward the pivot, and writes `camera.fov` / `nearClip`.

### Modes and controls

The mode API is identical on every adapter.

```ts
import { CameraMode } from 'camera-lab/core';

system.setMode(CameraMode.FirstPerson);
system.cycleThirdPerson();
system.setThirdPersonPreset('far');
system.toggleCinematic();
system.setTightSpace(true);
system.addShake({ amplitude: 0.4, frequency: 20, decayRate: 4, duration: 0.6 });
system.setDialogueShot({
  position: { x: 1.8, y: 2.6, z: 2.2 },
  target: { x: 0, y: 1.4, z: 0 },
  fovDeg: 35,
});
```

Focus targets are adapter-specific:

```ts
system.tryLockOn([new ThreeFocusTarget(mesh)]);       // camera-lab/three
system.tryLockOn([new BabylonFocusTarget(mesh)]);     // camera-lab/babylon
system.tryLockOn([new PlayCanvasFocusTarget(entity)]); // camera-lab/playcanvas
```

### Adapters

| Contract | Babylon.js | three.js | PlayCanvas |
| --- | --- | --- | --- |
| Camera system | `BabylonCameraSystem` | `ThreeCameraSystem` | `PlayCanvasCameraSystem` |
| `ICameraSceneQuery` | `BabylonSceneQuery` | `ThreeSceneQuery` | `PlayCanvasSceneQuery` |
| `FocusTarget` | `BabylonFocusTarget` | `ThreeFocusTarget` | `PlayCanvasFocusTarget` |
| `MeshReference` | `BabylonMeshReference` | `ThreeMeshReference` | `PlayCanvasMeshReference` |
| Occlusion | `BabylonOcclusionResolver` or core `QueryOcclusionResolver` | core `QueryOcclusionResolver` | core `QueryOcclusionResolver` |
| Dithering | `BabylonDitheringSystem` | core `QueryDitheringSystem` | core `QueryDitheringSystem` |

## Documentation

The guide lives in [`docs/guide/`](docs/guide/install.md) and ships as a static VitePress site. The API reference is generated from TSDoc.

```bash
pnpm docs:api     # TypeDoc → docs/public/api
pnpm docs:dev     # guide at http://localhost:5173 (VitePress)
pnpm docs:build   # static guide + API in docs/.vitepress/dist
```

README stays the front door; the guide holds task walkthroughs and the generated API holds signatures.

## Architecture

```
core/        contracts, controllers, profiles, CameraRig runtime
babylonjs/   BabylonCameraSystem + scene query, occlusion, dithering adapters
three/       ThreeCameraSystem + scene query and focus adapters
playcanvas/  PlayCanvasCameraSystem + scene query and focus adapters
debug/       optional photo mode and Tweakpane panel (not required)
player/      pure character controller, locomotion pose, Babylon cat GLB avatar
examples/    runnable three.js and PlayCanvas scenes
```

Radians are used internally where math expects them; azimuth/elevation exposed to callers are degrees. `deltaTime` is seconds and is clamped to 100 ms per frame. Boundary positions are `{ x, y, z }`.

Profile priorities: base `0`, cycle `5`, first person `6`, combat `10`, vehicle `20`.

## Test

```bash
pnpm typecheck     # tsc
pnpm test          # Vitest + fast-check, 265 tests
pnpm test:e2e      # Chromium, Chrome and Firefox; Opera when OPERA_PATH is set
pnpm build:demo    # static demo -> dist/
pnpm build:lib     # ESM package + declarations -> lib/
```

The integration suite runs several frames through the orchestrator with a stub scene query and asserts orbit convergence, blended transitions, and occlusion pulling the camera in front of geometry. The three.js and PlayCanvas suites run the real engine math headless with fake scene queries.

## Deploy

`.github/workflows/camera-lab-ci.yml` runs typecheck, Vitest, the static build, the library build and Playwright on every push/PR. `.gitea/workflows/build-site.yml` builds the full site on Gitea.

`pnpm build:site` builds the demos, the guide and the API into `dist/`. `.github/workflows/camera-lab-pages.yml` is an optional GitHub Pages path: it runs `VITEPRESS_BASE=/camera-lab/docs/` so project pages resolve the docs, then uploads `dist`. Nothing deploys until you enable Pages or copy `dist/` to a host.

`.gitea/workflows/build-site.yml` installs dependencies and runs `pnpm build:site` on push and pull request. It has no deploy step.

## Examples and hosting

`pnpm dev` serves all three integrations:

- `http://localhost:5173/` for the Babylon.js demo
- `http://localhost:5173/examples/three/` for the three.js example
- `http://localhost:5173/examples/playcanvas/` for the PlayCanvas example

`pnpm build:site` emits the complete site:

```text
dist/index.html
dist/examples/three/index.html
dist/examples/playcanvas/index.html
dist/docs/index.html
```

`pnpm preview:site` serves `dist/` locally. The Vite base is relative (`./`), so the demos work under any mount path. VitePress needs an absolute base, so `build:site` defaults `VITEPRESS_BASE` to `/docs/` for serving `dist/` at a site root. The optional GitHub Pages workflow sets `VITEPRESS_BASE=/camera-lab/docs/` for `https://<user>.github.io/camera-lab/`. Set it to the actual docs subpath on other hosts.

## Scope

The core and `CameraRig` stay renderer- and game-agnostic. The three.js and PlayCanvas adapters cover the gameplay pipeline on `CameraRig`: third person, first person, isometric, cinematic, presets, focus, occlusion, splines, shake, dialogue and profile blending. `BabylonCameraSystem` predates `CameraRig` and keeps its own orchestrator plus Babylon-specific avatar and dithering handling; migrating it onto `CameraRig` is the remaining consolidation. Prop dithering relies on engine material alpha; PlayCanvas uses `StandardMaterial.opacity`.

## Credits

The demo cat is “Rigged and animated Cat” by JonasDichelle, licensed CC BY 3.0. Source: Blend Swap #86110. The bundled license is at [`public/cat/86110 - LICENSE.html`](public/cat/86110%20-%20LICENSE.html).

## License

MIT
