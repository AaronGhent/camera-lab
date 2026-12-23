import { Application, Color, Entity, StandardMaterial } from 'playcanvas';
import {
  PlayCanvasCameraSystem,
  PlayCanvasFocusTarget,
  PlayCanvasSceneQuery,
} from '../../src/engine/camera/playcanvas';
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

const appOptions: NonNullable<ConstructorParameters<typeof Application>[1]> & { devtools?: boolean } = {
  devtools: true,
};
const app = new Application(canvas, appOptions);
app.setCanvasFillMode('FILL_WINDOW');
app.setCanvasResolution('AUTO');
app.resizeCanvas();
addEventListener('resize', () => app.resizeCanvas());
app.scene.ambientLight = new Color(0.24, 0.27, 0.3);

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
  intensity: 1.3,
  castShadows: false,
});
sun.setEulerAngles(45, 30, 0);
app.root.addChild(sun);

const materials = new Map<number, StandardMaterial>();
function materialFor(color: number): StandardMaterial {
  let material = materials.get(color);
  if (!material) {
    material = new StandardMaterial();
    material.diffuse = new Color(
      ((color >> 16) & 255) / 255,
      ((color >> 8) & 255) / 255,
      (color & 255) / 255,
    );
    materials.set(color, material);
  }
  return material;
}

const DEG = 180 / Math.PI;

function createEntity(desc: DemoPrimitive): Entity {
  const entity = new Entity(desc.name ?? 'prop');
  entity.addComponent('render', { type: desc.kind });
  if (desc.kind === 'box') {
    entity.setLocalScale(desc.scale.x, desc.scale.y, desc.scale.z);
  } else if (desc.kind === 'sphere') {
    const diameter = desc.radius * 2;
    entity.setLocalScale(diameter, diameter, diameter);
  } else {
    entity.setLocalScale(desc.radius * 2, desc.height, desc.radius * 2);
  }
  entity.setPosition(desc.position.x, desc.position.y, desc.position.z);
  if (desc.rotation) {
    entity.setEulerAngles(
      desc.rotation.x * DEG,
      desc.rotation.y * DEG,
      desc.rotation.z * DEG,
    );
  }
  entity.render!.material = materialFor(desc.color);
  return entity;
}

const focusEntities = new Map<string, Entity>();
for (const descriptor of createStaticPrimitives()) {
  const entity = createEntity(descriptor);
  app.root.addChild(entity);
  if (descriptor.name?.startsWith('focus-')) focusEntities.set(descriptor.name, entity);
}

const playerRoot = new Entity('player');
for (const part of createCatParts('player')) playerRoot.addChild(createEntity(part));
playerRoot.setPosition(0, playerGroundHeightAt(0, 0, 0), 0);
app.root.addChild(playerRoot);

const npcSpec = DEMO_LAYOUT.npc;
const npcRoot = new Entity('npc');
for (const part of createCatParts('npc')) npcRoot.addChild(createEntity(part));
npcRoot.setPosition(npcSpec.x, npcSpec.y, npcSpec.z);
const npcStartRotation = Math.atan2(-npcSpec.x, -npcSpec.z);
npcRoot.setEulerAngles(0, npcStartRotation * DEG, 0);
app.root.addChild(npcRoot);

const orb = focusEntities.get('focus-orb');
const cube = focusEntities.get('focus-cube');
const crystal = focusEntities.get('focus-crystal');
if (!orb || !cube || !crystal) throw new Error('Missing focus targets');
const focusTargets = [
  new PlayCanvasFocusTarget(orb),
  new PlayCanvasFocusTarget(cube),
  new PlayCanvasFocusTarget(crystal),
];

const query = new PlayCanvasSceneQuery(app.root, { excludedEntities: [playerRoot] });
const input = new LabInputManager(canvas);
const motion = { velocity: { x: 0, y: 0, z: 0 }, yawRate: 0 };

const cameraSystem = new PlayCanvasCameraSystem(cameraEntity, playerRoot, input, {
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
    playerRoot.setPosition(x, y, z);
  },
  setRotationY(radians) {
    playerRoot.setEulerAngles(0, radians * DEG, 0);
  },
  setCrouch(amount) {
    playerRoot.setLocalScale(1, 1 - 0.28 * amount, 1);
  },
};
const npcTransform: DemoTransform = {
  setPosition(x, y, z) {
    npcRoot.setPosition(x, y, z);
  },
  setRotationY(radians) {
    npcRoot.setEulerAngles(0, radians * DEG, 0);
  },
};

const runtime: DemoApp = createDemoApp(canvas, {
  input,
  camera: cameraSystem,
  player: playerTransform,
  npc: npcTransform,
  npcStartRotation,
  getCameraForward: () => {
    const forward = cameraEntity.forward;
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
  engineLabel: 'PlayCanvas',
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
  getState: () => {
    const position = cameraEntity.getPosition();
    return {
      mode: cameraSystem.activeMode,
      position: { x: position.x, y: position.y, z: position.z },
      fov: cameraEntity.camera?.fov ?? 0,
    };
  },
};

let firstFrame = true;
app.on('update', (dt: number) => {
  runtime.update(dt);
  if (firstFrame) {
    firstFrame = false;
    requestAnimationFrame(() => runtime.hideLoading());
  }
});
app.start();
