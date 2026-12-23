# Migration and versioning

camera-lab follows additive changes with deprecation shims. Existing 0.x entry points keep working while new behavior arrives as options, methods or subpath exports.

## 0.7.x to the compatibility release

- `camera-lab/input` is a new optional export. Core remains DOM free.
- `CameraRig`, `ThreeCameraSystem` and `PlayCanvasCameraSystem` now expose `addPlugin`, `removePlugin`, `plugins`, `events`, `setRoll`, `setFreePose`, `captureSnapshot` and `restoreSnapshot`.
- `CameraRigOptions` adds `getWaterLevel`, `playerHeadHeight`, `firstPersonEyeHeight`, `thirdPersonPivots`, `explorationPivotHeight`, `getMotion`, `confiner`, `occlusionUpdateHz`, `accessibility`, `lens`, `rollDeg` and `freePose`.
- `CameraFrame` adds optional `rollDeg`, `up` and `lens`. Existing backends that ignore them keep working.
- `CameraMode` adds `free`.
- `ICameraSceneQuery` adds optional `sweepSphere` and optional query options. Existing query implementations still satisfy the interface.
- `CameraEventEmitter`, `CameraPipelineRuntime`, `CameraConfiner`, `CinematicSequencePlayer`, `LensModel`, `CameraComposer` and `CameraAccessibility` are new core exports.

No existing option or method was removed. Profile data remains readable; `parseProfile` still fills defaults for older saved profiles.

## Deprecation policy

1. Add the new API next to the old one.
2. Mark the old API deprecated in JSDoc and document the replacement.
3. Keep it for at least one minor release.
4. Remove deprecated APIs only at a major version.

## Target 1.0

After Phase 0 parity and Phase 1 capabilities are accepted, `1.0.0` will freeze the core contracts: `CameraRigBackend`, `CameraFrame`, `CameraPipelineStage`, `CameraEventMap`, `ICameraSceneQuery`, `SettingsProfile` and the package export map. Breaking changes after 1.0 require a major version.
