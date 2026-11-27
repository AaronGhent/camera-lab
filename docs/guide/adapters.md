# Adapters

The core is the product; adapters are thin.

```text
src/engine/camera/core/       CameraRig, controllers, profiles, query resolvers
src/engine/camera/babylonjs/  BabylonCameraSystem and Babylon adapters
src/engine/camera/three/      ThreeCameraSystem and three.js adapters
src/engine/camera/playcanvas/ PlayCanvasCameraSystem and PlayCanvas adapters
src/engine/camera/debug/      Optional photo mode and debug panel
```

## The backend contract

`CameraRig` owns modes, presets, profiles and the frame pipeline. An engine backend implements `CameraRigBackend`:

```ts
interface CameraRigBackend {
  getFollowPosition(): Vector3Like;
  getFollowHeadingDeg(): number;
  setFollowVisible(visible: boolean): void;
  applyFrame(frame: CameraFrame): void;
  resolveOcclusion?(desired, pivot, profile, dt): Vector3Like;
  updateDithering?(camera, pivot, profile, dt): void;
  restoreDithering?(): void;
}
```

`CameraFrame` carries `position`, `target`, vertical `fovDeg` and `nearPlane`. The backend applies it; it does not run its own camera pipeline.

## What each adapter supplies

| Contract | Babylon.js | three.js | PlayCanvas |
| --- | --- | --- | --- |
| Camera system | `BabylonCameraSystem` | `ThreeCameraSystem` | `PlayCanvasCameraSystem` |
| Scene query | `BabylonSceneQuery` | `ThreeSceneQuery` | `PlayCanvasSceneQuery` |
| Focus target | `BabylonFocusTarget` | `ThreeFocusTarget` | `PlayCanvasFocusTarget` |
| Mesh reference | `BabylonMeshReference` | `ThreeMeshReference` | `PlayCanvasMeshReference` |
| Occlusion | `BabylonOcclusionResolver` or core `QueryOcclusionResolver` | core `QueryOcclusionResolver` | core `QueryOcclusionResolver` |
| Dithering | `BabylonDitheringSystem` | core `QueryDitheringSystem` | core `QueryDitheringSystem` |

## Babylon is the exception

`BabylonCameraSystem` predates `CameraRig` and still runs its own orchestrator. It shares the core controllers, profiles and contracts, but it also owns Babylon-specific avatar visibility, dithering and dialogue handling. The three.js and PlayCanvas adapters run the shared `CameraRig` pipeline. Migrating Babylon onto `CameraRig` is the remaining consolidation; until then, compare behavior against `BabylonCameraSystem` when changing the pipeline.

## Adding an engine

1. Implement `CameraRigBackend` for the camera and follow transform.
2. Implement `ICameraSceneQuery`, `FocusTarget` and `MeshReference` for picking and fading.
3. Construct `CameraRig` with the backend, input and options, and delegate mode methods.
4. Add a headless contract test with the real engine math and a fake scene query.
5. Add a compile-checked example before committing to a full demo.

Do not import engine code from `src/engine/camera/core`. Do not fork the pipeline into a second runtime.
