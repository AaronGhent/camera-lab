# XR and stereo rigs

`camera-lab/xr` exposes `XRStereoRig`, an engine-agnostic helper that converts a head pose into left and right eye frames.

```ts
import { XRStereoRig } from 'camera-lab/xr';

const rig = new XRStereoRig({ ipdMeters: 0.064, worldScale: 1 });
const frame = rig.frameFromHeadPose({ position, orientation });

rig.snapTurn(1);      // right snap turn
rig.snapTurn(-1);     // left snap turn
rig.recenter();       // realign tracking space with the world origin
```

Settings include `ipdMeters`, `worldScale`, `originMode` (`local` or `local-floor`), `snapTurnDegrees`, `vignetteStrength`, `tunneling`, `reducedMotion`, `fovDeg` and `nearPlane`. Non-finite values fall back to defaults and values are clamped to safe ranges.

The resulting `XRStereoFrame` contains left and right `StereoEyeFrame` positions, targets, up vectors, FOV and near plane, plus the resolved IPD and comfort settings. Apply it through an adapter by providing an `xrRenderer` with `applyStereoFrame(frame)`; `CameraRig.applyStereoFrame(frame)` and Babylon's `applyStereoFrame(frame)` return whether a renderer was available.

## Engine sessions

Each adapter exports a runtime that owns the engine WebXR session and emits stereo frames from the engine XR camera:

```ts
import { ThreeXRRuntime } from 'camera-lab/three';
import { PlayCanvasXRRuntime } from 'camera-lab/playcanvas';
import { BabylonXRRuntime } from 'camera-lab/babylon';

const runtime = new ThreeXRRuntime(renderer, {
  framebufferScaleFactor: 1.25,
  onFrame: (frame) => cameraSystem.applyStereoFrame(frame),
});

if (await runtime.isSupported()) await runtime.start();
runtime.update();
runtime.snapTurn(1);
await runtime.end();
```

- `ThreeXRRuntime` configures the renderer's `WebXRManager` reference space and framebuffer scale, then uses the renderer XR camera for head poses.
- `PlayCanvasXRRuntime` starts `app.xr` on the supplied camera component and samples the active XR camera entity.
- `BabylonXRRuntime` creates a `WebXRDefaultExperience`, enters the session through `enterXRAsync` and samples the WebXR camera.

`XRRuntimeBase` and the `XRRuntime` interface live in `camera-lab/xr`. All runtimes support `start`, `end`, `isSupported`, `update`, `snapTurn`, `recenter`, `setSettings` and `dispose`.

The stereo phase also accepts `onFrame`, `onSessionEnd`, `sessionMode`, `optionalFeatures` and `framebufferScaleFactor` for engine swapchain scaling. Controller input and real headset validation still belong to the host application.
