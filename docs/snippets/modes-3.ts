// Type-checked: `system` and `spline` stand in for the camera system and the path the page
// already has.
import type { CameraRig, SplinePath } from 'camera-lab/core';

declare const system: CameraRig;
declare const spline: SplinePath;

// #region snippet
system.enterTetheredSpline(spline); // follows the player when it leaves the path
system.enterTimedSpline(spline);    // plays once, then restores gameplay
system.exitSpline();

system.addShake({ amplitude: 0.4, frequency: 20, decayRate: 4, duration: 0.6 });

const id = system.playAnimation({
  name: 'impact-push',
  duration: 0.8,
  blendInDuration: 0.1,
  blendOutDuration: 0.2,
  loop: false,
  keyframes: [
    { time: 0, positionOffset: { x: 0, y: 0, z: 0 }, rotationOffset: { x: 0, y: 0, z: 0 }, fovOffset: 0 },
    { time: 0.8, positionOffset: { x: 0, y: 0.2, z: -0.3 }, rotationOffset: { x: 0, y: 0, z: 0 }, fovOffset: -4 },
  ],
});
system.stopAnimation(id);
// #endregion snippet
