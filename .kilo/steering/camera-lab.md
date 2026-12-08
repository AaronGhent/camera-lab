# Camera Lab Steering

> Applies when: changing camera behaviour, an engine adapter, the demo world, the player controller or the creature.

## Architecture

- `src/engine/camera/core/`: pure TypeScript. Controllers, profiles, transitions, focus, spline, effects, first person and `CameraRig`. No engine or DOM imports.
- `src/engine/camera/babylonjs/`: `BabylonCameraSystem` orchestrates one `ArcRotateCamera`; scene query, occlusion and dithering adapters.
- `src/engine/camera/three/`: `ThreeCameraSystem` backend and `ThreeSceneQuery`.
- `src/engine/camera/playcanvas/`: `PlayCanvasCameraSystem` backend and `PlayCanvasSceneQuery`.
- `examples/three/`, `examples/playcanvas/`: runnable integrations, included in `pnpm typecheck`.
- `src/engine/camera/debug/`: optional photo mode and Tweakpane panel.
- `src/`: Vite demo (`main.ts`, `demo-world.ts`, `lab-input.ts`) player, creature and input modules.
- `tests/e2e/`: Playwright. Unit and property tests sit next to the module as `*.test.ts`.

## Frame pipeline

profile stack -> rotation follow -> anticipation -> framing -> effects -> focus -> first person -> spherical position -> spline -> occlusion -> dithering -> apply.

Keep the order. Subsystem failures are isolated with try/catch and logged; a failure must not stop the render loop.

## Unit conventions

- Public API and debug state use degrees for azimuth and elevation. Core math uses radians.
- `deltaTime` is seconds, clamped to 100 ms.
- Boundary positions are `{x, y, z}` plain objects in core; engines use their own vector types at the adapter edge.
- Profile priorities: base 0, cycle 5, first person 6, combat 10, vehicle 20.

## Demo invariants

- Third-person presets are sized for a ~3.4 unit avatar: close 5.0, medium 8.0, far 13.0; pivot 2.9 to 3.2; shoulder 0.7 to 1.0.
- First-person eye height is 3.2 above the player root. The adapter hides the root and its descendant meshes in first person and restores the exact prior visibility.
- Do not attach controls to the camera; `LabInputManager` and the orchestrator own input.
- URL state (`mode`, `az`, `el`, `px`, `pz`) must round-trip; `window.__cameraLab` is the test surface.
- `prefers-reduced-motion` disables auto-rotate and transition motion. Keep it working.

## Player and creature

- Player motion is camera-relative, planar and frame-rate independent. Accelerate and decelerate; do not snap heading.
- The controller lives in `src/engine/player/CharacterController.ts`; the creature model is loaded from `public/cat/cat.glb` via `src/engine/player/babylonjs/CatModel.ts`.
- Tie gait phase to distance travelled so feet do not slide. Blend idle, walk and run weights; avoid pose pops.
- Keep the rig hierarchy explicit (pelvis, spine, chest, neck, head, shoulders, elbows, hips, knees, ankles) and animate joints rather than reparenting meshes each frame.
- The player root sits on the ground at rest. Vertical jump motion is owned by the controller and applied to the root, not by moving individual meshes.
- Match the ~3.4 unit scale the camera presets expect. A human-scale model needs the presets updated with tests.
- Verify rest, articulated and in-motion poses. Reject detached limbs, joint collapse, foot drift and clipping.
- Contextual demos: the arch slot calls `setTightSpace`; the NPC Talk button calls `setDialogueShot` with an over-the-shoulder pose. Keep the HUD labels and debug state in sync.

## Adapter rules

- New engines implement `CameraRigBackend` and reuse `CameraRig`; do not fork the pipeline.
- The adapter owns pose application, follow visibility, occlusion and dithering. `CameraRig` owns modes, profiles and frame math.
- Test each adapter with real engine math and a fake scene query; a browser is only needed for rendering.

## Babylon rules

- Use `MeshBuilder` for procedural demo geometry; dispose materials and meshes you create.
- Coalesce repeated material creation per scene and keep shadows limited to the casters that matter.
- Keep `scene.onBeforeRenderObservable` work O(1) per frame; no allocations in hot paths.
- The core is the product. Demo-only shortcuts stay in `src/`, never in `src/engine/camera/core`.
