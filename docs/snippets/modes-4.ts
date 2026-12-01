// Only the `snippet` region appears in the guide. `system` stands in for the camera system the
// page already has.
import type { CameraRig } from 'camera-lab/core';

declare const system: CameraRig;

// #region snippet
system.pushProfile('combat', 10, 0.3);
system.popProfile('combat', 0.3);
// #endregion snippet
