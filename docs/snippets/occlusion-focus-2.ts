// Only the `snippet` region appears in the guide. The declarations stand in for the scene, the
// avatar, the camera and the input that the page provides. The export after the region counts as
// a use of `system` for noUnusedLocals.
import type { CameraRigInput } from 'camera-lab/core';
import { ThreeCameraSystem, ThreeSceneQuery } from 'camera-lab/three';
import type { Object3D, PerspectiveCamera, Scene } from 'three';

declare const scene: Scene;
declare const player: Object3D;
declare const camera: PerspectiveCamera;
declare const input: CameraRigInput;

// #region snippet
const query = new ThreeSceneQuery(scene, { excludedObjects: [player] });
const system = new ThreeCameraSystem(camera, player, input, { sceneQuery: query });
// #endregion snippet

export { system };
