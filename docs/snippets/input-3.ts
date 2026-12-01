// Only the `snippet` region appears in the guide. The declarations stand in for the camera,
// the avatar and the input that the page already has.
import type { CameraRigInput, Vector3Like } from 'camera-lab/core';
import { ThreeCameraSystem } from 'camera-lab/three';
import type { Object3D, PerspectiveCamera } from 'three';

declare const camera: PerspectiveCamera;
declare const player: Object3D;
declare const input: CameraRigInput;
declare const movementDirection: Vector3Like | null;
declare const verticalVelocity: number;

// #region snippet
new ThreeCameraSystem(camera, player, input, {
  getMovementDirection: () => movementDirection, // unit {x,y,z} or null
  getVerticalVelocity: () => verticalVelocity,
});
// #endregion snippet
