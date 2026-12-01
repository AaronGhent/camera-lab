# Install

Camera Lab ships ESM with TypeScript declarations. Engine libraries are optional peer dependencies, so install only the adapter you use.

```bash
pnpm add camera-lab @babylonjs/core      # Babylon.js
pnpm add camera-lab three @types/three   # three.js, TypeScript types come from @types/three
pnpm add camera-lab playcanvas           # PlayCanvas
```

From a local checkout:

```bash
pnpm install
pnpm build:lib
pnpm add /absolute/path/to/camera-lab
```

Development requires Node 22 or newer; the package itself targets modern ESM browsers and bundlers.

## Subpaths

| Import | Contents |
| --- | --- |
| `camera-lab` | Core runtime, controllers, profiles and types. No engine import. |
| `camera-lab/core` | Explicit core subpath; same surface as the root. |
| `camera-lab/babylon` | `BabylonCameraSystem` and Babylon adapters. |
| `camera-lab/three` | `ThreeCameraSystem` and three.js adapters. |
| `camera-lab/playcanvas` | `PlayCanvasCameraSystem` and PlayCanvas adapters. |
| `camera-lab/player` | Pure `CharacterController` and `LocomotionAnimator`. |

## TypeScript

The package is ESM-only. Use `"moduleResolution": "bundler"` or `"node16"`/`"nodenext"` with a modern bundler. The published declarations use explicit `.js` specifiers, so Node16 resolution works without `skipLibCheck`.

## What owns the camera

The camera system owns the engine camera. Do not call `camera.attachControl()` or move the camera from another system in the same frame. Feed input through the input contract in [Input](/guide/input) and let the system apply the final pose.
