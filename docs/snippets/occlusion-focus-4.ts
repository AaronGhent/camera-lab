// Only the `snippet` region appears in the guide. The declarations stand in for the scene, the
// query and the prop that the page already has.
import type { ThreeSceneQuery } from 'camera-lab/three';
import type { Object3D, Scene } from 'three';

declare const scene: Scene;
declare const query: ThreeSceneQuery;
declare const newProp: Object3D;

// #region snippet
scene.add(newProp);
query.invalidate();
// #endregion snippet
