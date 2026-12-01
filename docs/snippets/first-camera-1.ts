// Only the `snippet` region appears in the guide. The declarations stand in for the canvas, the
// avatar mesh and the input state that the page provides.
import type { AbstractMesh } from '@babylonjs/core';

declare const canvas: HTMLCanvasElement;
declare const player: AbstractMesh;
declare const lookX: number;
declare const lookY: number;
declare const aiming: boolean;

// #region snippet
import { ArcRotateCamera, Engine, Scene } from '@babylonjs/core';
import {
  BabylonCameraSystem,
  BabylonSceneQuery,
  BabylonQueryOcclusionResolver,
} from 'camera-lab/babylon';

const engine = new Engine(canvas);
const scene = new Scene(engine);
const camera = new ArcRotateCamera(
  'camera',
  0,
  Math.PI / 3,
  8,
  player.position,
  scene,
);

const query = new BabylonSceneQuery(scene, { excludedMeshes: [player] });
const system = new BabylonCameraSystem(
  scene,
  camera,
  player,
  {
    getMouseDeltaX: () => lookX,
    getMouseDeltaY: () => lookY,
    isAiming: () => aiming,
  },
  {
    sceneQuery: query,
    occlusionResolver: new BabylonQueryOcclusionResolver(query),
  },
);

scene.onBeforeRenderObservable.add(() => {
  system.update(engine.getDeltaTime() / 1000);
});
engine.runRenderLoop(() => scene.render());
// #endregion snippet
