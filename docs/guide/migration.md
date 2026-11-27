# Migration

## From `babylon-camera-lab`

The package is now `camera-lab` (0.2.0) and the root export is core-only. Move Babylon imports to the Babylon subpath:

```diff
- import { BabylonCameraSystem } from 'babylon-camera-lab';
+ import { BabylonCameraSystem } from 'camera-lab/babylon';
```

`camera-lab` no longer exports the demo `LabInputManager` or the Babylon cat player. Copy the input or player code you need, or import it from the repository.

Engine libraries are optional peers. Install the one you use:

```bash
pnpm add camera-lab @babylonjs/core
pnpm add camera-lab three
pnpm add camera-lab playcanvas
```

## New subpaths

| Import | Use |
| --- | --- |
| `camera-lab/core` | Core contracts, `CameraRig`, controllers, profiles |
| `camera-lab/babylon` | Babylon system and adapters |
| `camera-lab/three` | three.js system and adapters |
| `camera-lab/playcanvas` | PlayCanvas system and adapters |
| `camera-lab/player` | Pure character controller and locomotion animator |

## API changes

- `CameraMode` remains the mode enum; import it from `camera-lab/core`.
- Angles stay in degrees at the public boundary.
- `deltaTime` stays in seconds and is clamped at 100 ms.
- The camera system owns the engine camera; do not call `attachControl()`.

## Babylon versus the shared runtime

`BabylonCameraSystem` keeps its existing orchestrator. The three.js and PlayCanvas systems use `CameraRig`. Both paths share the core controllers and profile definitions, but Babylon-specific avatar visibility and dithering remain in the Babylon adapter.

If you migrate code from Babylon to another engine, expect to replace:

- `AbstractMesh` with the engine’s scene object.
- `ArcRotateCamera` pose writes with the backend’s `applyFrame`.
- Babylon picking with an `ICameraSceneQuery` implementation.
- Babylon material visibility with a `MeshReference` implementation.
