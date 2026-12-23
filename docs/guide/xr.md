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

This module supplies the rig math and integration hook. Engine XR sessions, stereo render targets, controller input and real headset validation belong to the adapter layer.
