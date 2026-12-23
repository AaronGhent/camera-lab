import {
  AnimationMixer,
  AmbientLight,
  Box3,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  FogExp2,
  GridHelper,
  Group,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type AnimationAction,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type { CharacterState } from '../../src/engine/player/CharacterController';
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
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;

const scene = new Scene();
scene.background = new Color(0x0b0d0f);
scene.fog = new FogExp2(0x0b0d0f, 0.009);
const camera = new PerspectiveCamera(55, innerWidth / innerHeight, 0.3, 300);

scene.add(new AmbientLight(0xffffff, 1.3));
const sun = new DirectionalLight(0xffffff, 2.4);
sun.position.set(24, 42, -24);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -40;
sun.shadow.camera.right = 40;
sun.shadow.camera.top = 40;
sun.shadow.camera.bottom = -40;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 150;
sun.shadow.bias = -0.0005;
sun.shadow.normalBias = 0.02;
scene.add(sun);
scene.add(sun.target);

function materialFor(color: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness: 0.78 });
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
  if (desc.nonDitherable) mesh.userData.nonDitherable = true;
  mesh.material = materialFor(desc.color);
  const isGround = desc.name === 'ground';
  const isFocus = desc.name?.startsWith('focus-') === true;
  mesh.castShadow = !isGround && !isFocus;
  mesh.receiveShadow = !isFocus;
  return mesh;
}

interface RestBone {
  bone: Mesh;
  position: Vector3;
  quaternion: Quaternion;
  scale: Vector3;
}

interface CatAnim {
  mixer: AnimationMixer;
  walk: AnimationAction | null;
  run: AnimationAction | null;
  idle: boolean;
  model: Group;
  restBones: RestBone[];
}

const catLoader = new GLTFLoader();
catLoader.setMeshoptDecoder(MeshoptDecoder);

async function createCatRig(
  name: string,
  position: { x: number; y: number; z: number },
  rotationY: number,
  variant: 'player' | 'npc',
): Promise<Group> {
  const root = new Group();
  root.name = name;
  root.position.set(position.x, position.y, position.z);
  root.rotation.y = rotationY;

  try {
    const gltf = await catLoader.loadAsync(
      new URL('../../cat/cat.glb', document.baseURI).href,
    );
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(model);
    const height = Math.max(bounds.max.y - bounds.min.y, 0.001);
    const scale = 3.4 / height;
    const modelRoot = new Group();
    modelRoot.name = `${name}-model`;
    modelRoot.add(model);
    modelRoot.scale.setScalar(scale);
    modelRoot.position.y = -bounds.min.y * scale;
    model.traverse((object) => {
      const mesh = object as Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = false;
      }
    });
    root.add(modelRoot);

    const restBones: RestBone[] = [];
    model.traverse((object) => {
      if (object.type === 'Bone') {
        restBones.push({
          bone: object as Mesh,
          position: object.position.clone(),
          quaternion: object.quaternion.clone(),
          scale: object.scale.clone(),
        });
      }
    });
    const mixer = new AnimationMixer(model);
    const clips = gltf.animations;
    const makeAction = (pattern: RegExp): AnimationAction | null => {
      const clip = clips.find((candidate) => pattern.test(candidate.name));
      if (!clip) return null;
      const action = mixer.clipAction(clip);
      action.reset();
      action.setLoop(LoopRepeat, Infinity);
      action.play();
      action.weight = 0;
      return action;
    };
    const walk = makeAction(/walk/i);
    const run = makeAction(/run/i);
    const catAnim: CatAnim = { mixer, walk, run, idle: true, model: modelRoot, restBones };
    root.userData.catAnim = catAnim;
  } catch (error) {
    console.warn(`Cat asset unavailable for ${name}; using the procedural cat`, error);
    for (const part of createCatParts(variant)) root.add(createMesh(part));
  }
  return root;
}

function resetCatRest(cat: CatAnim): void {
  for (const rest of cat.restBones) {
    rest.bone.position.copy(rest.position);
    rest.bone.quaternion.copy(rest.quaternion);
    rest.bone.scale.copy(rest.scale);
  }
}

function updateCat(root: Group, state: CharacterState, dt: number, walkSpeed: number, runSpeed: number): void {
  const cat = root.userData.catAnim as CatAnim | undefined;
  if (!cat) return;
  cat.mixer.update(dt);
  const moving = state.grounded && state.speed > 0.05;
  if (moving) {
    const safeWalk = Math.max(0.001, walkSpeed);
    const safeRun = Math.max(safeWalk + 0.001, runSpeed);
    const runWeight = Math.min(1, Math.max(0, (state.speed - safeWalk) / (safeRun - safeWalk)));
    if (cat.walk) {
      cat.walk.weight = 1 - runWeight;
      cat.walk.timeScale = Math.min(1.6, Math.max(0.5, state.speed / safeWalk));
    }
    if (cat.run) {
      cat.run.weight = runWeight;
      cat.run.timeScale = Math.min(1.6, Math.max(0.5, state.speed / safeRun));
    }
    cat.idle = false;
    return;
  }
  if (cat.walk) cat.walk.weight = 0;
  if (cat.run) cat.run.weight = 0;
  if (state.grounded) {
    resetCatRest(cat);
    cat.idle = true;
  } else {
    cat.idle = false;
  }
}

const focusMeshes = new Map<string, Mesh>();
for (const descriptor of createStaticPrimitives()) {
  const mesh = createMesh(descriptor);
  scene.add(mesh);
  if (descriptor.name?.startsWith('focus-')) focusMeshes.set(descriptor.name, mesh);
}

const grid = new GridHelper(80, 40, 0x295745, 0x295745);
grid.position.y = 0.012;
scene.add(grid);

const npcSpec = DEMO_LAYOUT.npc;
const npcStartRotation = Math.atan2(-npcSpec.x, -npcSpec.z);
const [playerRoot, npcRoot] = await Promise.all([
  createCatRig(
    'player',
    { x: 0, y: playerGroundHeightAt(0, 0, 0), z: 0 },
    0,
    'player',
  ),
  createCatRig(
    'npc',
    { x: npcSpec.x, y: npcSpec.y, z: npcSpec.z },
    npcStartRotation,
    'npc',
  ),
]);
scene.add(playerRoot);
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
  updateCat(
    playerRoot,
    runtime.controller.state,
    dt,
    runtime.controller.config.walkSpeed,
    runtime.controller.config.runSpeed,
  );
  renderer.render(scene, camera);
  if (firstFrame) {
    firstFrame = false;
    runtime.hideLoading();
  }
});
