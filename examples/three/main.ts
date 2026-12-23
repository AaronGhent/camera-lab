import {
  AmbientLight,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  FogExp2,
  Group,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import {
  ThreeCameraSystem,
  ThreeFocusTarget,
  ThreeSceneQuery,
} from '../../src/engine/camera/three';
import { LabInputManager } from '../../src/lab-input';
import {
  DEMO_LAYOUT,
  groundHeightAt,
  playerGroundHeightAt,
} from '../../src/demo-collision';
import {
  createCatParts,
  createStaticPrimitives,
  type DemoPrimitive,
} from '../shared/demo-scene';
import {
  createDemoApp,
  motionFromState,
  type DemoApp,
  type DemoTransform,
} from '../shared/demo-app';

const canvas = document.createElement('canvas');
document.body.append(canvas);

const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);

const scene = new Scene();
scene.background = new Color(0x0b0d0f);
scene.fog = new FogExp2(0x0b0d0f, 0.009);
const camera = new PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 300);

scene.add(new AmbientLight(0xffffff, 1.3));
const sun = new DirectionalLight(0xffffff, 2.2);
sun.position.set(7, 12, 8);
scene.add(sun);

const materials = new Map<number, MeshStandardMaterial>();
function materialFor(color: number): MeshStandardMaterial {
  let material = materials.get(color);
  if (!material) {
    material = new MeshStandardMaterial({ color, roughness: 0.78 });
    materials.set(color, material);
  }
  return material;
}

function createMesh(desc: DemoPrimitive): Mesh {
  let mesh: Mesh;
  if (desc.kind === 'box') {
    mesh = new Mesh(new BoxGeometry(desc.scale.x, desc.scale.y, desc.scale.z));
    mesh.position.set(desc.position.x, desc.position.y, desc.position.z);
  } else if (desc.kind === 'sphere') {
    mesh = new Mesh(new SphereGeometry(desc.radius, 24, 16));
    mesh.position.set(desc.position.x, desc.position.y, desc.position.z);
  } else {
    mesh = new Mesh(new CylinderGeometry(desc.radius, desc.radius, desc.height, 32));
    mesh.position.set(desc.position.x, desc.position.y, desc.position.z);
  }
  if (desc.rotation) mesh.rotation.set(desc.rotation.x, desc.rotation.y, desc.rotation.z);
  if (desc.name) mesh.name = desc.name;
  mesh.material = materialFor(desc.color);
  return mesh;
}

const focusMeshes = new Map<string, Mesh>();
for (const descriptor of createStaticPrimitives()) {
  const mesh = createMesh(descriptor);
  scene.add(mesh);
  if (descriptor.name?.startsWith('focus-')) focusMeshes.set(descriptor.name, mesh);
}

const playerRoot = new Group();
playerRoot.name = 'player';
for (const part of createCatParts('player')) playerRoot.add(createMesh(part));
playerRoot.position.set(0, playerGroundHeightAt(0, 0, 0), 0);
scene.add(playerRoot);

const npcSpec = DEMO_LAYOUT.npc;
const npcRoot = new Group();
npcRoot.name = 'npc';
for (const part of createCatParts('npc')) npcRoot.add(createMesh(part));
npcRoot.position.set(npcSpec.x, npcSpec.y, npcSpec.z);
const npcStartRotation = Math.atan2(-npcSpec.x, -npcSpec.z);
npcRoot.rotation.y = npcStartRotation;
scene.add(npcRoot);

const orb = focusMeshes.get('focus-orb');
const cube = focusMeshes.get('focus-cube');
const crystal = focusMeshes.get('focus-crystal');
if (!orb || !cube || !crystal) throw new Error('Missing focus targets');
const focusTargets = [
  new ThreeFocusTarget(orb),
  new ThreeFocusTarget(cube),
  new ThreeFocusTarget(crystal),
];

const query = new ThreeSceneQuery(scene, { excludedObjects: [playerRoot] });
const input = new LabInputManager(canvas);
const motion = { velocity: { x: 0, y: 0, z: 0 }, yawRate: 0 };

const cameraSystem = new ThreeCameraSystem(camera, playerRoot, input, {
  sceneQuery: query,
  getGroundHeight: (x, z) => groundHeightAt(x, z),
  getMovementDirection: () => {
    const speed = Math.hypot(motion.velocity.x, motion.velocity.z);
    return speed > 0.05
      ? { x: motion.velocity.x / speed, y: 0, z: motion.velocity.z / speed }
      : null;
  },
  getMotion: () => motion,
});

const playerTransform: DemoTransform = {
  setPosition(x, y, z) {
    playerRoot.position.set(x, y, z);
  },
  setRotationY(radians) {
    playerRoot.rotation.y = radians;
  },
  setCrouch(amount) {
    playerRoot.scale.y = 1 - 0.28 * amount;
  },
};
const npcTransform: DemoTransform = {
  setPosition(x, y, z) {
    npcRoot.position.set(x, y, z);
  },
  setRotationY(radians) {
    npcRoot.rotation.y = radians;
  },
};

const forward = new Vector3();
const runtime: DemoApp = createDemoApp(canvas, {
  input,
  camera: cameraSystem,
  player: playerTransform,
  npc: npcTransform,
  npcStartRotation,
  getCameraForward: () => {
    camera.getWorldDirection(forward);
    return { x: forward.x, z: forward.z };
  },
  getFocusTargets: () => focusTargets,
  onPlayer: (state) => {
    const next = motionFromState(state);
    motion.velocity.x = next.velocity.x;
    motion.velocity.y = next.velocity.y;
    motion.velocity.z = next.velocity.z;
    motion.yawRate = next.yawRate;
  },
  engineLabel: 'three.js',
});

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
    mode: cameraSystem.activeMode,
    position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
    fov: camera.fov,
  }),
};

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const clock = { last: performance.now() };
let firstFrame = true;
renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min((now - clock.last) / 1000, 0.1);
  clock.last = now;
  runtime.update(dt);
  renderer.render(scene, camera);
  if (firstFrame) {
    firstFrame = false;
    runtime.hideLoading();
  }
});
