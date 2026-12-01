// Only the `snippet` region appears in the guide. `system` stands in for the camera system the
// page already has. CameraRig declares every method the sample calls.
import type { CameraRig } from 'camera-lab/core';

declare const system: CameraRig;

// #region snippet
import { CameraMode } from 'camera-lab/core';

system.setMode(CameraMode.FirstPerson);
system.cycleThirdPerson();
system.setThirdPersonPreset('far');
system.toggleCinematic();
system.setTightSpace(true);
// #endregion snippet
