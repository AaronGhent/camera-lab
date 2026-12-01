// Only the `snippet` region appears in the guide. `system` stands in for the camera system the
// page already has.
import type { CameraRig } from 'camera-lab/core';

declare const system: CameraRig;

// #region snippet
system.setDialogueShot({
  position: { x: 1.8, y: 2.6, z: 2.2 },
  target: { x: 0, y: 1.4, z: 0 },
  fovDeg: 35,
}, 0.6, { hidePlayer: true });

system.setDialogueShot(null, 0.6);
// #endregion snippet
