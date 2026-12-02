import { Application, Color, Entity, StandardMaterial } from 'playcanvas';
import { PlayCanvasCameraSystem, PlayCanvasSceneQuery } from '../../src/engine/camera/playcanvas';
import { CameraMode } from '../../src/engine/camera/core';

const canvas = document.querySelector('canvas') ?? document.createElement('canvas');
document.body.append(canvas);

// 2.0.0 typings lack the `devtools` option, and the peer range starts there. Intersecting the
// parameter type adds the key at 2.0.0 and agrees with the real type on newer versions, where
// the value is still checked. Older runtimes ignore the unknown key.
const appOptions: NonNullable<ConstructorParameters<typeof Application>[1]> & { devtools?: boolean } = {
  devtools: true,
};
const app = new Application(canvas, appOptions);
app.setCanvasFillMode('FILL_WINDOW');
app.setCanvasResolution('AUTO');
app.resizeCanvas();
addEventListener('resize', () => app.resizeCanvas());
app.scene.ambientLight = new Color(0.24, 0.27, 0.3);
app.start();

const cameraEntity = new Entity('camera');
cameraEntity.addComponent('camera', {
  clearColor: new Color(0.043, 0.051, 0.059),
  fov: 55,
  nearClip: 0.3,
  farClip: 500,
});
app.root.addChild(cameraEntity);

const sun = new Entity('sun');
sun.addComponent('light', {
  type: 'directional',
  color: new Color(1, 1, 1),
  intensity: 1.2,
  castShadows: false,
});
sun.setEulerAngles(45, 30, 0);
app.root.addChild(sun);

const ground = new Entity('ground');
ground.addComponent('render', { type: 'box' });
ground.setPosition(0, -0.05, 0);
ground.setLocalScale(80, 0.1, 80);
const groundMaterial = new StandardMaterial();
groundMaterial.diffuse = new Color(0.1, 0.16, 0.13);
ground.render!.material = groundMaterial;
app.root.addChild(ground);

const player = new Entity('player');
app.root.addChild(player);

const body = new Entity('player-body');
body.addComponent('render', { type: 'box' });
body.setLocalPosition(0, 1, 0);
body.setLocalScale(1, 2, 1);
const bodyMaterial = new StandardMaterial();
bodyMaterial.diffuse = new Color(0.18, 0.9, 0.66);
body.render!.material = bodyMaterial;
player.addChild(body);

const prop = new Entity('prop');
prop.addComponent('render', { type: 'box' });
prop.setPosition(3, 0.6, -4);
prop.setLocalScale(1.2, 1.2, 1.2);
const propMaterial = new StandardMaterial();
propMaterial.diffuse = new Color(0.9, 0.66, 0.18);
prop.render!.material = propMaterial;
app.root.addChild(prop);

const query = new PlayCanvasSceneQuery(app.root, {
  excludedEntities: [player],
});

let lookX = 0;
let lookY = 0;
let dragging = false;
let aiming = false;
let moveX = 0;
let moveZ = 0;
const keys = new Set<string>();

canvas.addEventListener('pointerdown', (event) => {
  dragging = true;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointerup', () => {
  dragging = false;
});
canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  lookX += event.movementX * 0.18;
  lookY += event.movementY * 0.18;
});
addEventListener('keydown', (event) => {
  keys.add(event.key.toLowerCase());
  aiming = event.key === 'Shift';
  if (event.key === '1') system.setThirdPersonPreset('close');
  if (event.key === '2') system.setThirdPersonPreset('medium');
  if (event.key === '3') system.setThirdPersonPreset('far');
  if (event.key === '4') system.toggleFirstPerson();
  if (event.key.toLowerCase() === 'c') system.cycleThirdPerson();
});
addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
  aiming = false;
});

const system = new PlayCanvasCameraSystem(
  cameraEntity,
  player,
  {
    getMouseDeltaX: () => {
      const value = lookX;
      lookX = 0;
      return value;
    },
    getMouseDeltaY: () => {
      const value = lookY;
      lookY = 0;
      return value;
    },
    isAiming: () => aiming,
  },
  {
    sceneQuery: query,
    getGroundHeight: () => 0,
    getMovementDirection: () => (moveX || moveZ ? { x: moveX, y: 0, z: moveZ } : null),
  },
);

system.setMode(CameraMode.ThirdPerson);

declare global {
  interface Window {
    __cameraLabExample?: {
      getState: () => {
        mode: string;
        position: { x: number; y: number; z: number };
        fov: number;
      };
    };
  }
}

window.__cameraLabExample = {
  getState: () => {
    const position = cameraEntity.getPosition();
    return {
      mode: system.activeMode,
      position: { x: position.x, y: position.y, z: position.z },
      fov: cameraEntity.camera?.fov ?? 0,
    };
  },
};

const speed = 6;
app.on('update', (dt: number) => {
  const forward = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
  const strafe = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
  moveX = 0;
  moveZ = 0;
  if (forward || strafe) {
    const yaw = player.getEulerAngles().y * (Math.PI / 180);
    const dx = Math.sin(yaw) * forward + Math.cos(yaw) * strafe;
    const dz = Math.cos(yaw) * forward - Math.sin(yaw) * strafe;
    const length = Math.hypot(dx, dz) || 1;
    moveX = dx / length;
    moveZ = dz / length;
    const position = player.getPosition();
    player.setPosition(
      position.x + moveX * speed * dt,
      position.y,
      position.z + moveZ * speed * dt,
    );
    player.setEulerAngles(0, Math.atan2(moveX, moveZ) * (180 / Math.PI), 0);
  }

  system.update(dt);
});
