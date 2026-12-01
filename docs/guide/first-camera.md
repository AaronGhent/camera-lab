# First camera

Every adapter follows the same shape: create a camera, create a follow transform, pass an input object, call `update(dt)` once per frame, then render.

## Babylon.js

```ts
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
```

## three.js

```ts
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
```

three.js raycasts read `matrixWorld`. Update the scene before `system.update()` when objects moved, because occlusion and dithering run during the update. Calling `query.invalidate()` after adding or removing scene objects drops the candidate cache; it otherwise refreshes within 100 ms.

## PlayCanvas

```ts
import { Application, Entity } from 'playcanvas';
import { PlayCanvasCameraSystem, PlayCanvasSceneQuery } from 'camera-lab/playcanvas';

const app = new Application(canvas);
app.start();

const cameraEntity = new Entity('camera');
cameraEntity.addComponent('camera', { fov: 55, nearClip: 0.3, farClip: 500 });
app.root.addChild(cameraEntity);

const query = new PlayCanvasSceneQuery(app.root, { excludedEntities: [player] });
const system = new PlayCanvasCameraSystem(cameraEntity, player, input, {
  sceneQuery: query,
});

app.on('update', (dt) => system.update(dt));
```

Keep the camera entity under the application root unless you also account for its parent transform. The system writes a local position and a world look-at rotation.

## Frame cost

The optional scene query adds occlusion and prop fading. Omit `sceneQuery` when you do not need them. The query caches its candidate list for 100 ms; call `invalidate()` when the scene hierarchy changes and the cache would be stale.
