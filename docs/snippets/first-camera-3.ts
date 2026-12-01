// Only the `snippet` region appears in the guide. The declarations stand in for the canvas, the
// avatar entity and the input that the page provides.
import type { CameraRigInput } from 'camera-lab/core';

declare const canvas: HTMLCanvasElement;
declare const player: Entity;
declare const input: CameraRigInput;

// #region snippet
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
// #endregion snippet
