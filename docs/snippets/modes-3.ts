// Not type-checked: tsconfig.json excludes this file. playAnimation takes a CameraAnimation. The
// region passes positionOffset and fovOffset, which that type does not have, and omits its
// required name, keyframes, blendInDuration, blendOutDuration and loop fields. Fix the sample,
// then remove this file from the exclude list. `system` and `spline` stand in for the camera
// system and the path the page already has.
import type { CameraRig, SplinePath } from 'camera-lab/core';

declare const system: CameraRig;
declare const spline: SplinePath;

// #region snippet
system.enterTetheredSpline(spline); // follows the player when it leaves the path
system.enterTimedSpline(spline);    // plays once, then restores gameplay
system.exitSpline();

system.addShake({ amplitude: 0.4, frequency: 20, decayRate: 4, duration: 0.6 });

const id = system.playAnimation({
  duration: 0.8,
  positionOffset: [{ at: 0, value: { x: 0, y: 0, z: 0 } }],
  fovOffset: [],
});
system.stopAnimation(id);
// #endregion snippet
