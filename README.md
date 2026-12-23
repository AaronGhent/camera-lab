# Camera Lab

A composable camera system with an engine-agnostic TypeScript core and adapters for Babylon.js, three.js and PlayCanvas: third-person framing, first-person, isometric, cinematic shots, focus lock, occlusion, profile blending and transitions, with a playable Babylon demo world.

> [Live demo](https://aaronghent.github.io/camera-lab/) · [Docs](https://aaronghent.github.io/camera-lab/docs/). Run it locally with `pnpm install` and `pnpm dev` (see [Run the demo](#run-the-demo)).

![Third person](./docs/third-person.png)

| First person | Isometric |
| --- | --- |
| ![First person](./docs/first-person.png) | ![Isometric](./docs/isometric.png) |

![Cinematic](./docs/cinematic.png)

## Demo video

[![Camera Lab demo](docs/public/media/camera-lab-demo-poster.jpg)](docs/public/media/camera-lab-demo.mp4)

38 s, 1080p30, H.264, 3.8 MB. The recording covers third person presets, first person, isometric, cinematic, the squeeze tunnel, NPC dialogue, and focus lock with shake.

## Status

Version 0.x. The three.js and PlayCanvas adapters run on `CameraRig` and share the core pipeline: third person, first person, isometric, cinematic sequences, presets, focus, occlusion, splines, body motion, plugins, water and cinematic ground clearance, dialogue, events and profile blending.

`BabylonCameraSystem` predates `CameraRig`. It keeps its own orchestrator and shares the core controllers, profiles and contracts. Moving it onto `CameraRig` is the remaining consolidation, and `BabylonCameraSystem.parity.test.ts` guards drift between the two. Prop dithering relies on engine material alpha; PlayCanvas uses `StandardMaterial.opacity`.

## What it is

- **Pure core**: `src/engine/camera/core` has no engine, DOM or game imports. Controllers, profiles, transitions and `CameraRig` are plain TypeScript and math.
- **Engine adapters**: Babylon's orchestrator keeps its `ArcRotateCamera` handling; three.js and PlayCanvas backends drive `PerspectiveCamera` and PlayCanvas camera entities through the shared `CameraRig` runtime.
- **Predictable pipeline**: profile stack → rotation follow → anticipation → framing → effects → focus → first person → spherical position → spline → occlusion → dithering → apply.
- **Extensible**: shared plugin stages, typed events, versioned snapshots, collision confiners, lens models, accessibility controls, stereo/XR rig frames, a cinematic timeline editor and optional `camera-lab/input` and `camera-lab/xr` modules.
- **Fault-isolated**: a subsystem that throws is skipped for that frame and logged; the camera keeps rendering.
- **Tested**: Vitest unit and property tests, coverage thresholds, a frame benchmark, a soak test and Playwright browser tests across Chromium, Chrome, Firefox, WebKit and a mobile viewport. See [Testing](docs/guide/testing.md).

## Run the demo

```bash
pnpm install
pnpm dev
```

Open the printed local URL. Drag to look, `WASD` to move, `Shift` to sprint, `Space` to jump, `C` to crouch, and double-click any mesh to focus it. Crouch through the low tunnel or squeeze between the close pillars to trigger the squeeze camera, and use **Talk to NPC** for the conversation shot. **Body mount** toggles the handheld camera model, which lags acceleration, sways in turns and drifts. `pnpm dev` also serves the three.js and PlayCanvas examples at `/examples/three/` and `/examples/playcanvas/`, with the same cat.glb avatar, world layout, HUD, player controls, animations and camera modes as the Babylon demo.

The demo exercises every mode:

- **Third person**: close / medium / far presets, shoulder framing, aim state
- **First person**: eye-height view with the avatar hidden
- **Isometric**: high diagonal view
- **Cinematic**: autonomous shots that cut and drift
- **Squeeze**: crouch through the low tunnel or squeeze between the close pillars and the camera pulls into a close over-the-shoulder profile
- **Conversation**: Talk to NPC frames the cat over the player's shoulder
- **Focus**: lock onto the nearest target, release with one click
- **Cycle**: walks the full mode cycle

Mode, orbit angles and player position are written to the URL, so any view is shareable. `prefers-reduced-motion` disables auto-rotate, all camera shake and the body mount. The Shake and Body mount buttons are disabled in that case.

## Install

The package ships ESM with TypeScript declarations. Engine libraries are optional peer dependencies: install only the adapter you use.

```bash
pnpm add camera-lab @babylonjs/core      # Babylon.js
pnpm add camera-lab three @types/three   # three.js, TypeScript types come from @types/three
pnpm add camera-lab playcanvas           # PlayCanvas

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
  BabylonQueryOcclusionResolver,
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
    occlusionResolver: new BabylonQueryOcclusionResolver(query),
  },
);

scene.onBeforeRenderObservable.add(() => {
  system.update(engine.getDeltaTime() / 1000);
});
engine.runRenderLoop(() => scene.render());
```

`player` is the `AbstractMesh` root the camera follows. Do not call `camera.attachControl()`; the orchestrator owns the camera.

Pass character metrics in the options to match a project's committed character size. Defaults are unchanged:

- `firstPersonEyeHeight`: first-person eye height above the follow target, default `3.2`.
- `thirdPersonPivots`: `{ close, medium, far }` pivot heights, default `2.9 / 2.9 / 3.2`.
- `explorationPivotHeight`: base third-person pivot, default `2.9`. When `thirdPersonPivots.medium` is set, that value wins.
- `playerHeadHeight`: water-ceiling head height, default `3.2`.
- `crouchSmoothingTau`: crouch easing time constant in seconds, default `0.12`. Set to `0` to snap.

Non-finite values are ignored and fall back to the defaults. `system.firstPersonEyeHeight`, `system.thirdPersonPivots`, `system.explorationPivotHeight` and `system.playerHeadHeight` return the resolved values for diagnostics.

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

`player` is the `Object3D` the camera follows. `input` is a `CameraRigInput`: `getMouseDeltaX()` and `getMouseDeltaY()` return this frame's look delta in degrees, and `isAiming()` returns a boolean. The system sets `camera.position`, `camera.quaternion` (via `lookAt`), `fov` and `near`, then calls `updateProjectionMatrix()`.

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

`player` is the follow `Entity` and `input` is the same `CameraRigInput`. The system positions the camera entity, calls `lookAt` toward the pivot, and writes `camera.fov` / `nearClip`.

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
| Occlusion | `BabylonOcclusionResolver` or `BabylonQueryOcclusionResolver` | core `QueryOcclusionResolver` | core `QueryOcclusionResolver` |
| Dithering | `BabylonDitheringSystem` | core `QueryDitheringSystem` | core `QueryDitheringSystem` |

## Documentation

The guide lives in [`docs/guide/`](docs/guide/install.md) and ships as a static VitePress site. The API reference is generated from TSDoc. Hosting, the Pages workflow and base paths are in [Demos and hosting](docs/guide/demos.md).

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
pnpm test          # Vitest + fast-check
pnpm test:e2e      # Chromium, Chrome and Firefox; Opera when OPERA_PATH is set
pnpm build:demo    # static demo -> dist/
pnpm build:lib     # ESM package + declarations -> lib/
pnpm check:package # pack the library and check its entry points (after build:lib)
```

The integration suite runs several frames through the orchestrator with a stub scene query and asserts orbit convergence, blended transitions, and occlusion pulling the camera in front of geometry. The three.js and PlayCanvas suites run the real engine math headless with fake scene queries.

## Credits

The demo cat is "Rigged and animated Cat" by JonasDichelle ([Blend Swap](https://blendswap.com/blend/18519), blend #86110), licensed [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). `public/cat/cat.glb` is a modified version: `scripts/rebuild-cat-glb.py` converts the particle hair to skinned strand meshes, bakes the eye texture and exports the rig and the walk and run actions to glTF. The saved license page is at [`public/cat/86110 - LICENSE.html`](public/cat/86110%20-%20LICENSE.html). Fonts and the full list are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

MIT, see [LICENSE](LICENSE). The cat model (`public/cat/`, `assets-src/cat/`) and the fonts in `src/assets/fonts/` keep their own licenses and are not covered by the MIT license. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
