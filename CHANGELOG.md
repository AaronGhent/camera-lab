# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.9.6] - 2026-12-23

### Changed

- Updated JavaScript dependencies with pnpm: three and @types/three 0.188.0, PlayCanvas 2.25.0, Babylon.js 9.40.0, Playwright 1.66.1, TypeScript 7.1.2, Vite 8.4.5 and Vitest 5.1.2.
- Raised the three.js peer dependency ranges to the 0.188 line.

## [0.9.5] - 2026-12-23

### Added

- `ThreeXRRuntime`, `PlayCanvasXRRuntime` and `BabylonXRRuntime` session runtimes with start/end, support detection, head-pose sampling, snap turn, recenter, settings updates and session-end callbacks.
- Shared `XRRuntime` contract and `XRRuntimeBase` lifecycle in `camera-lab/xr`.
- Stereo runtime options for `sessionMode`, `optionalFeatures`, `framebufferScaleFactor`, `onFrame` and `onSessionEnd`.
- `SplinePathGizmo` DOM editor with draggable control points, numeric X/Y/Z fields, add/remove actions and a pluggable 3D `SplineGizmoProjection`.
- `sampleSplinePath` and `createPlanarSplineProjection` helpers for reactive spline editors and game/camera overlays.

### Changed

- XR guide documents engine session setup and the new runtime options.
- Editor guide documents the spline gizmo and its projection contract.

## [0.9.0] - 2026-12-23

### Added

- `camera-lab/xr` with `XRStereoRig`, stereo eye frames, configurable IPD, world scale, snap turn, recenter and comfort settings.
- Optional `XRStereoRenderer` hooks on `CameraRig`, three.js, PlayCanvas and Babylon, enabling engine XR layers to receive stereo frames.
- `CinematicSequenceEditor` in `camera-lab/debug`: play, pause, stop, scrub, timeline shot track, shot property editing, add/duplicate/delete, loop and JSON import/export.
- Pure cinematic timeline model helpers (`addCinematicShot`, `updateCinematicShot`, `removeCinematicShot`, `duplicateCinematicShot`, `moveCinematicShot`, `setSequenceLoop`, `normalizeCinematicSequence`).
- Pure `SplinePathEditor` control-point helpers for add/update/remove, segment duration and look-at mode.
- Guide pages for XR and the timeline editor.

### Changed

- Package now exposes `./xr` alongside `./game`, `./debug`, `./input`, `./core`, `./babylon`, `./three` and `./playcanvas`.

## [0.8.3] - 2026-12-23

### Added

- Adapter parity APIs: `getDebugState`, crouch/dialogue/strain/shake getters, cinematic sequence control, custom occlusion resolver options and controller accessors on three.js and PlayCanvas.
- Right-handed handedness option on `cameraRelativeDirection`, plus right-handed mouse look by default on `CameraRig` with a left-handed opt-out.
- Shared cat demo scene, HUD and URL state for the three.js and PlayCanvas examples.

### Fixed

- three.js and PlayCanvas examples now use the real `cat.glb` avatar, shadows, fog, grid, lighting and shared props.
- three.js cat rest pose no longer collapses after movement stops.
- PlayCanvas NPC cat stays in its rest pose instead of looping the walk animation.
- Strafe and mouse look directions match right-handed three.js and PlayCanvas cameras.
- Collision-only platforms are no longer rendered over the focus cube.
- Dithering uses per-mesh materials and does not bleed across accent props.
- PlayCanvas dithering updates material state and avoids deprecated guid calls.
- Updated dev dependencies and GitHub Actions through merged dependency PRs.

## [0.8.0] - 2026-12-23

### Added

- Shared plugin pipeline parity across Babylon.js, three.js and PlayCanvas, with stage hooks, fault rollback, one-time error reporting and replacement disposal.
- Typed camera events for mode, transition, profile, focus, perspective, occlusion, underwater, dialogue, plugin faults, cinematic markers and lens changes.
- `camera-lab/input` with pointer lock, touch, gamepad, keyboard look, bindings, deadzones, sensitivity curves, inversion and config serialization.
- Collision query options, optional sphere sweeps and `CameraConfiner` implementations.
- Versioned camera documents, migrations, runtime snapshots, plugin state hooks, `CameraSnapshotRecorder` and `CameraDocumentStore`.
- Data-driven cinematic sequences and plugins, physical lens model and rack focus, roll and free-camera modes, camera composition and clear-shot selection, custom transition curves and runtime frame metrics.
- Accessibility settings for motion, shake, FOV speed, roll, inversion, sensitivity, deadzone and reduced motion.
- WebKit and mobile browser coverage, coverage thresholds, a frame benchmark and a soak test.

### Changed

- `CameraRig` and Babylon share the plugin runtime, character metrics, water clearance, cinematic ground clearance, proximity follow hiding and body-motion inputs.
- `CameraPerspectiveManager` waits for transition completion events when the host provides them and keeps the synchronous fallback otherwise.
- Added guide documentation for events, plugins, collision, cinematics, lens, accessibility, capabilities and migration.

## [0.7.3] - 2026-12-23

### Changed

- Removed internal requirement and specification references from source comments and test names so the public code and docs do not point at non-public documents.
- Added `pnpm check:docs` and `scripts/check-doc-references.mjs` to guard against those references returning. The check runs in CI and before docs builds.

## [0.7.2] - 2026-12-23

### Fixed

- Third-person occlusion now hides the avatar when the camera is pulled inside its silhouette (below 1.2 units), then reveals it after recovering past 1.4 units. Visibility restoration still preserves the exact previous mesh state, and dialogue shots reveal the avatar as before.
- Added `avatarHidden` to the camera debug state so diagnostics and tests can observe proximity hiding.

### Added

- Added the camera orbit stress suite covering the tall pillars, back wall, ramp, NPC and arch slot at elevations 8 and 25.

## [0.7.1] - 2026-12-08

### Added

- The demo shows a centered loading screen while the scene initializes.
- `DebugPanelStats` shows a boxed FPS readout with a full-width history chart, average, minimum and frame time. The old cramped Tweakpane FPS row is gone.

### Fixed

- Holding C crouches and keeps the crouch checkbox in sync after a pointer click on the toggle. HUD checkbox pointer focus no longer blocks keyboard input.
- The auto-rotate e2e test polls for the azimuth change instead of relying on a fixed delay.

## [0.7.0] - 2026-12-08

### Added

- `SettingsProfile.bodyMount`, an opt-in body-mounted camera model. The camera lags the body's acceleration, sways when the body turns, drifts like a handheld rig and takes a short jolt when speed changes sharply. Fields: `enabled` (`false`), `naturalFrequencyHz` (`2.5`), `dampingRatio` (`0.7`), `lagGain` (`0.008`), `swayGain` (`0.01`), `noiseAmplitude` (`0.012`), `reseatStrength` (`0.05`) and `speedChangeThreshold` (`8`, in units per second squared). `DEFAULT_BODY_MOUNT` and the `BodyMountSettings` type are exported.
- `EffectsController` accepts `{ seed }` in its constructor. The seed drives the handheld drift, so the same seed and inputs give the same offsets.
- `EffectsController.update()` takes an optional `motion` argument, `{ velocity, yawRate }`. `velocity` is in world units per second and `yawRate` in degrees per second. Callers that omit it see no change.
- `setStrain(value)` and a read-only `strain` on `EffectsController` and `BabylonCameraSystem`. Strain is clamped to 0 to 1 and eases toward its target with a 0.25 s time constant.
- `setMotionScale(value)` and a read-only `motionScale` on `EffectsController` and `BabylonCameraSystem`. Motion scale is clamped to 0 to 1 and scales all camera shake and the body mount.
- `setBodyMountOverride(enabled)` on `EffectsController` and `BabylonCameraSystem` forces the mount on or off for every profile. Pass `null` to follow the profile again. `bodyMountOverride` reads the forced state back.
- A Body mount button in the demo's camera actions. It toggles the forced override on and off, and it is disabled under reduced motion.
- `BabylonCameraSystem.lastShakeOffset`, a read-only copy of the last frame's shake offset.
- `EffectsMotion` type, and the `stepSpring` and `SpringState` damped spring helpers in `SpringDamper`.
- The demo's test surface, `window.__cameraLab`, gains `setStrain`, `setBodyMount`, and read-only `strain`, `motionScale` and `lastShakeOffset`.
- The debug panel's "Body Mount & Motion" folder: a force switch, strain, motion scale, stiffness, damping, noise amplitude and re-seat strength.

- `KickPlugin` (`id: 'kick'`) for flinches and landing dips. `kick({ strengthDeg, durationSeconds, source? })` turns the view away from a source, or dips it when there is no source. Strength is clamped to 0 to 30 degrees and duration to 0.1 to 1.5 seconds. The lens moves at most `KICK_MAX_LENS_OFFSET` (0.25 world units). The plugin takes a `getMotionScale` option and uses the same spring helper as the body mount.
- `RhythmPlugin` (`id: 'rhythm'`) for breathing and heartbeat motion. `setRhythm('breath' | 'heartbeat', { rateHz, amplitude })` clamps the rate to 0.1 to 3 Hz and the amplitude to 0 to 0.15 world units. An amplitude of 0 turns the channel off. `getRhythm(channel)` reads a channel back. The plugin takes a `getMotionScale` option.
- `KICK_MAX_STRENGTH_DEG`, `KICK_MAX_LENS_OFFSET`, `RHYTHM_MIN_RATE_HZ`, `RHYTHM_MAX_RATE_HZ` and `RHYTHM_MAX_AMPLITUDE` are exported with the plugins.
- The debug panel gains kick and rhythm controls: a strength slider with a fire button, breath and heartbeat amplitude and rate sliders (both channels start at amplitude 0), and a low stamina and low health preset. The demo mounts the camera debug panel beside the stats overlay.

Neither plugin changes anything until the host calls `kick()` or `setRhythm()`.

### Changed

- Every shake term (ambient idle and movement shake, `addShake` and the body mount) is multiplied by motion scale times `1 + strain`. Strain defaults to 0 and motion scale to 1, so the factor is 1 and output does not change.
- The demo sets motion scale to 0 under `prefers-reduced-motion`, using the same page-load check as auto-rotate. Reduced motion turns off all camera shake, idle shake included, and disables the Shake and Body mount buttons.
- `parseProfile` fills the `bodyMount` group with defaults for JSON saved before this release. `validateProfile` requires the group.

Defaults are unchanged: `bodyMount.enabled` is `false` in every built-in profile, strain is 0 and motion scale is 1 unless the host sets them.

## [0.6.1] - 2026-12-03

### Fixed

- `setCrouchAmount()` now eases toward the requested amount instead of snapping, matching its documented behaviour. The default time constant is 0.12 s and is configurable through `crouchSmoothingTau`; set it to `0` to snap.
- The Babylon orchestrator and the shared `CameraRig` use the same easing helper, so three.js and PlayCanvas get the same behaviour.

## [0.6.0] - 2026-12-03

### Added

- `BabylonCameraSystem` accepts `thirdPersonPivots`, `explorationPivotHeight` and `playerHeadHeight` for game-side character tuning. Defaults remain `2.9 / 2.9 / 3.2`, `2.9` and `3.2`.
- Resolved metrics are exposed read-only through `thirdPersonPivots`, `explorationPivotHeight` and `playerHeadHeight`.
- `setThirdPersonPreset`, `cycleThirdPerson` and the base third-person mode use the configured pivots. Water clearance uses `playerHeadHeight`.

### Changed

- `explorationPivotHeight` provides the base third-person pivot. Setting `thirdPersonPivots.medium` overrides it for the base profile as well as the medium preset.

## [0.5.1] - 2026-12-03

### Added

- `BabylonCameraSystem` accepts `firstPersonEyeHeight` in its options, defaulting to `3.2`. Use it to match a project's committed first-person eye height without forking. Non-finite values are ignored, and `firstPersonEyeHeight` exposes the resolved value read-only.
- `PLAYER_HEAD_HEIGHT` remains fixed at `3.2` for the water ceiling and is independent of the first-person eye height.

## [0.5.0] - 2026-12-03

### Added

- `camera-lab/game` export with `HudVisibility`, `stepIdleCinematic`, `CINEMATIC_IDLE_TIMEOUT_SECONDS` and `LetterboxOverlay`.
- `camera-lab/debug` export with `PhotoMode`, `DebugPanelCamera`, `DebugPanelStats`, `PHOTO_VIEWS` and their public types.
- `@babylonjs/gui` and `tweakpane` are optional peer dependencies for the new subpath exports.

### Fixed

- `GAMEPLAY_DOM_SELECTORS` again includes `#world-overlay-canvas`, so `HudVisibility` hides and restores both gameplay DOM overlays.

## [0.4.1] - 2026-12-03

### Fixed

- Babylon cinematic shots now use the eased ground lift and dolly-out from `CinematicGroundClearance`, replacing the raw per-frame lens lift. The lift and dolly reset on every shot cut and when leaving cinematic, and the water ceiling still runs last.
- Added `stepCinematicGroundClearance`, `cinematicGroundFloor`, `CINEMATIC_GROUND_REST` and the clearance constants to the engine-agnostic core. `cinematicLensLift` remains available for other callers.

## [0.4.0] - 2026-12-02

### Added

- `CameraPipelinePlugin` and `CameraFrameState` frame hooks on `BabylonCameraSystem`: `addPlugin`, `removePlugin` and a read-only `plugins` getter. Plugins run in registration order and are fault-isolated per frame. Stage hooks cover profile, rotation, framing, effects, focus, first person, spline, occlusion, animation, dithering, ground and final pose; `onStage` observes every location.
- `WaterClearancePlugin` and the pure `waterCameraCeiling` helper with `UNDERWATER_CAMERA_MARGIN = 0.3`. `BabylonCameraSystem` accepts `getWaterLevel(x, z)` and exposes `isUnderwater()` and `getUnderwaterDepth()`.
- `CameraPerspectiveManager` and `PerspectivePreferenceStore`, with an injectable storage backend and key. The default key is `camera-lab.perspective`, not a game-specific key.
- Optional `isUnderwater?()` and `getUnderwaterDepth?()` members on `ICameraSystem`, so thin adapters can wrap the interface instead of the concrete class.

### Changed

- The Babylon water ceiling runs after ground clearance, so water wins outside the heightfield. Cinematic shots cross the surface without clamping; gameplay, aim and vehicle modes keep the hard ceiling.

## [0.3.0] - 2026-12-02

### Changed

- Bumped Babylon.js to 9.38.0, Vite to 8.4.0 and Vitest to 5.1.2.
- Updated GitHub Actions: checkout 7, setup-node 6, pnpm/action-setup 6, upload-pages-artifact 5 and deploy-pages 5.

## [0.2.0] - 2026-12-02

### Added

- Engine-agnostic `CameraRig` core with no engine, DOM or game imports.
- Babylon.js, three.js and PlayCanvas adapters that implement `CameraRigBackend`.
- Subpath exports for the core, each adapter and the player: `camera-lab/core`, `camera-lab/babylon`, `camera-lab/three`, `camera-lab/playcanvas` and `camera-lab/player`.
- Docs guide in `docs/guide` and a TypeDoc API reference generated from TSDoc.
- Multi-page demo build for the Vite site.
- `@types/three` as an optional peer dependency, for the types the `camera-lab/three` declarations refer to.

### Changed

- Renamed the Babylon `QueryOcclusionResolver` to `BabylonQueryOcclusionResolver`, so no two entry points export different classes under one name. The core `QueryOcclusionResolver` keeps its name. The unused `EngineOcclusionResolver` alias is removed.
- `ShakeParams.axisMask` is optional. An omitted mask, or an omitted axis in it, moves that axis. Before, omitting the mask left every axis still.
- Peer ranges have upper bounds: `three` and `@types/three` below 0.188, `playcanvas` below 3.
- Removed the `engines` field. `packageManager` pins pnpm.
