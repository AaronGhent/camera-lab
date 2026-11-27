import {
  AmbientLight,
  BoxGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';
import {
  ThreeCameraSystem,
  ThreeFocusTarget,
  ThreeSceneQuery,
} from '../../src/engine/camera/three';
import { CameraMode } from '../../src/engine/camera/core';

const canvas = document.querySelector('canvas') ?? document.createElement('canvas');
document.body.append(canvas);

const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);

const scene = new Scene();
const camera = new PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 300);

scene.add(new AmbientLight(0xffffff, 1.2));
const sun = new DirectionalLight(0xffffff, 2);
sun.position.set(6, 12, 8);
scene.add(sun);

const ground = new Mesh(
  new PlaneGeometry(80, 80),
  new MeshStandardMaterial({ color: 0x1d2a24, roughness: 0.95 }),
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const player = new Group();
const body = new Mesh(
  new BoxGeometry(1, 2, 1),
  new MeshStandardMaterial({ color: 0x2ee6a8, roughness: 0.5 }),
);
body.position.y = 1;
player.add(body);
scene.add(player);

const prop = new Mesh(
  new BoxGeometry(1.2, 1.2, 1.2),
  new MeshStandardMaterial({ color: 0xe6a82e, roughness: 0.6 }),
);
prop.position.set(3, 0.6, -4);
scene.add(prop);

const query = new ThreeSceneQuery(scene, { excludedObjects: [player] });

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
canvas.addEventListener('contextmenu', (event) => event.preventDefault());
addEventListener('keydown', (event) => {
  keys.add(event.key.toLowerCase());
  aiming = event.key === 'Shift';
  if (event.key === '1') system.setThirdPersonPreset('close');
  if (event.key === '2') system.setThirdPersonPreset('medium');
  if (event.key === '3') system.setThirdPersonPreset('far');
  if (event.key === '4') system.toggleFirstPerson();
  if (event.key.toLowerCase() === 'c') system.cycleThirdPerson();
  if (event.key.toLowerCase() === 'f') {
    system.tryLockOn([new ThreeFocusTarget(prop)]);
  }
});
addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
  aiming = false;
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const system = new ThreeCameraSystem(
  camera,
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
  getState: () => ({
    mode: system.activeMode,
    position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
    fov: camera.fov,
  }),
};

const clock = { last: performance.now() };
const speed = 6;

renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - clock.last) / 1000, 0.1);
  clock.last = now;

  const forward = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0);
  const strafe = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
  moveX = 0;
  moveZ = 0;
  if (forward || strafe) {
    const yaw = Math.atan2(
      2 * player.quaternion.y * player.quaternion.w,
      1 - 2 * player.quaternion.y * player.quaternion.y,
    );
    const dx = Math.sin(yaw) * forward + Math.cos(yaw) * strafe;
    const dz = Math.cos(yaw) * forward - Math.sin(yaw) * strafe;
    const length = Math.hypot(dx, dz) || 1;
    moveX = dx / length;
    moveZ = dz / length;
    player.position.x += moveX * speed * dt;
    player.position.z += moveZ * speed * dt;
    player.rotation.y = Math.atan2(moveX, moveZ);
  }

  scene.updateMatrixWorld(true);
  system.update(dt);
  renderer.render(scene, camera);
});
