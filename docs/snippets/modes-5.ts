// Only the `snippet` region appears in the guide. The declarations stand in for the camera
// system and the angles the page computes.
import type { CameraRig } from 'camera-lab/core';

declare const system: CameraRig;
declare const azimuthDeg: number;
declare const elevationDeg: number;
declare const headingRadians: number;

// #region snippet
system.setInvertX(true);
system.setInvertY(true);
system.setRotation(azimuthDeg, elevationDeg, 0.5);
system.resetBehindPlayer(0.5, headingRadians);
// #endregion snippet
