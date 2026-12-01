// Only the `snippet` region appears in the guide. The declarations stand in for the camera system
// and the prop the page already has.
import { ThreeCameraSystem, ThreeFocusTarget } from 'camera-lab/three';
import type { Object3D } from 'three';

declare const system: ThreeCameraSystem;
declare const prop: Object3D;

// #region snippet
system.tryLockOn([new ThreeFocusTarget(prop)]);
system.releaseLock();
// #endregion snippet
