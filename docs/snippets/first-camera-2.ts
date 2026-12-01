// Only the `snippet` region appears in the guide. The declarations stand in for the scene,
// renderer, clock, avatar and input that the page provides.
import type { CameraRigInput } from 'camera-lab/core';
import type { Clock, Object3D, Scene, WebGLRenderer } from 'three';

declare const aspect: number;
declare const scene: Scene;
declare const player: Object3D;
declare const input: CameraRigInput;
declare const groundHeightAt: (x: number, z: number) => number;
declare const renderer: WebGLRenderer;
declare const clock: Clock;

// #region snippet
import { PerspectiveCamera } from 'three';
import { ThreeCameraSystem, ThreeSceneQuery } from 'camera-lab/three';

const camera = new PerspectiveCamera(55, aspect, 0.3, 300);
const query = new ThreeSceneQuery(scene, { excludedObjects: [player] });
const system = new ThreeCameraSystem(camera, player, input, {
  sceneQuery: query,
  getGroundHeight: (x, z) => groundHeightAt(x, z),
});

renderer.setAnimationLoop(() => {
  scene.updateMatrixWorld(true);
  system.update(clock.getDelta());
  renderer.render(scene, camera);
});
// #endregion snippet
