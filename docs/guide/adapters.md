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
| Occlusion | `BabylonOcclusionResolver` or `BabylonQueryOcclusionResolver` | core `QueryOcclusionResolver` | core `QueryOcclusionResolver` |
| Dithering | `BabylonDitheringSystem` | core `QueryDitheringSystem` | core `QueryDitheringSystem` |

## Babylon is the exception

`BabylonCameraSystem` predates `CameraRig` and still runs its own orchestrator. It shares the core controllers, profiles and contracts, but it also owns Babylon-specific avatar visibility, dithering and dialogue handling. The three.js and PlayCanvas adapters run the shared `CameraRig` pipeline. Migrating Babylon onto `CameraRig` is the remaining consolidation; until then, compare behavior against `BabylonCameraSystem` when changing the pipeline.

## Parity and migration

`BabylonCameraSystem.parity.test.ts` in `src/engine/camera/babylonjs/` runs both orchestrators against the same follow position and input and compares third-person settle distance, the medium → far distance step, first-person eye height and near plane, cinematic FOV, and the profile transition flag. It asserts broad bands, not exact floats, so it fails on contract drift rather than smoothing noise.

### What is shared

- Core controllers: `FramingController`, `RotationFollow`, `AnticipationController`, `FocusSystem`, `EffectsController`, `SplineController`, `FirstPersonController`, `CameraAnimationSystem`, `CameraRegistry`.
- Profiles and stack: `DEFAULT_PROFILES`, `SettingsProfile`, `ProfileStack` blending and registration.
- Contracts: `CameraRigBackend`, `CameraFrame`, `ICameraSceneQuery`, `FocusTarget`, `MeshReference`.
- Constants and intent: eye height 3.2, near planes 0.3 / 0.05, medium/far preset distances, cinematic shot table and FOVs.

### Known differences

- `BabylonCameraSystem` owns orchestration end to end: it reads input, runs subsystems, resolves occlusion and dithering against the live Babylon scene, and writes position, target, FOV and `minZ` straight onto the `ArcRotateCamera`, then calls `rebuildAnglesAndRadius()`.
- `CameraRig` produces a resolved `CameraFrame`; the backend applies it. Occlusion and dithering are optional backend callbacks, not part of the rig.
- Babylon owns avatar visibility (a per-mesh snapshot across the player hierarchy), `BabylonDitheringSystem`, and dialogue-shot visibility overrides. `CameraRig` only calls `setFollowVisible` and exposes `setDialogueShot`.
- Babylon's dialogue shot restores a visibility snapshot; the rig toggles one follow transform. Migration must keep the snapshot behaviour in the Babylon backend or demo layer.
- The parity test currently surfaces no behavioural divergence in the covered contracts: settle distance, far step, eye height, near plane, cinematic FOV and transition state match. It does not cover dialogue visibility, dithering or occlusion, which remain Babylon-owned.

### Migration path

1. Add `BabylonRigBackend` implementing `CameraRigBackend`: follow position and heading from the player root, `setFollowVisible` over the existing render-mesh snapshot, and `applyFrame` writing position/target/`fovDeg`/`nearPlane` to the `ArcRotateCamera` followed by `rebuildAnglesAndRadius()`. Wire `resolveOcclusion` to `BabylonOcclusionResolver`, and `updateDithering` / `restoreDithering` to `BabylonDitheringSystem`.
2. Replace `BabylonCameraSystem.update` with `CameraRig.update`, delegating mode methods (`setMode`, `cycleThirdPerson`, `toggleFirstPerson`, `toggleCinematic`, presets, profile push/pop) to the rig. Keep the existing public getters, including `getDebugState`, backed by rig state.
3. Keep Babylon-specific visibility, dithering and dialogue orchestration above the backend. The rig should not learn about Babylon meshes or the dialogue visibility snapshot.
4. Run `pnpm exec vitest --run src/engine/camera/babylonjs/BabylonCameraSystem.parity.test.ts`, then `pnpm test:e2e` and the visual check. Investigate any parity failure before deleting the old path.
5. Delete duplicated state and helpers (follow smoothing, preset/FOV application, first-person near-plane syncing) once the rig owns them. Remove `BabylonCameraSystem` only after both test layers pass; until then it remains the reference implementation.

## Adding an engine

1. Implement `CameraRigBackend` for the camera and follow transform.
2. Implement `ICameraSceneQuery`, `FocusTarget` and `MeshReference` for picking and fading.
3. Construct `CameraRig` with the backend, input and options, and delegate mode methods.
4. Add a headless contract test with the real engine math and a fake scene query.
5. Add a compile-checked example before committing to a full demo.

Do not import engine code from `src/engine/camera/core`. Do not fork the pipeline into a second runtime.
