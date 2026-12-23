import {
  Application,
  Color,
  Entity,
  FOG_EXP2,
  StandardMaterial,
  meshoptInitialize,
  type AnimComponent,
  type AnimComponentLayer,
  type Asset,
} from 'playcanvas';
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
app.scene.ambientLight = new Color(0.64, 0.68, 0.72);
app.scene.fog.type = FOG_EXP2;
app.scene.fog.color = new Color(0.043, 0.051, 0.059);
app.scene.fog.density = 0.009;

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
  intensity: 2.1,
  castShadows: true,
});
sun.setEulerAngles(-45, -35, 0);
app.root.addChild(sun);
if (sun.light) {
  sun.light.shadowBias = -0.0005;
  sun.light.normalOffsetBias = 0.02;
}

function materialFor(color: number): StandardMaterial {
  const material = new StandardMaterial();
  material.diffuse = new Color(
    ((color >> 16) & 255) / 255,
    ((color >> 8) & 255) / 255,
    (color & 255) / 255,
  );
  return material;
}

const DEG = 180 / Math.PI;
const CAT_TARGET_HEIGHT = 3.4;
const CAT_RAW_HEIGHT = 9.284390092894121;
const CAT_RAW_MIN_Y = -2.8846911123483268;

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
  if (desc.nonDitherable) entity.tags.add('nonDitherable');
  entity.render!.material = materialFor(desc.color);
  const isGround = desc.name === 'ground';
  const isFocus = desc.name?.startsWith('focus-') === true;
  entity.render!.castShadows = !isGround && !isFocus;
  entity.render!.receiveShadows = !isFocus;
  return entity;
}

interface PlayCanvasCat {
  root: Entity;
  baseScale: number;
  anim: AnimComponent | null;
  runLayer: AnimComponentLayer | null;
}

let meshoptReady: Promise<void> | null = null;

function ensureMeshopt(): Promise<void> {
  if (!meshoptReady) {
    meshoptReady = new Promise<void>((resolve, reject) => {
      const global = window as unknown as { MeshoptDecoder?: unknown };
      const setup = (): void => {
        if (!global.MeshoptDecoder) {
          reject(new Error('MeshoptDecoder is unavailable'));
          return;
        }
        meshoptInitialize({ decoder: global.MeshoptDecoder as never });
        resolve();
      };
      if (global.MeshoptDecoder) {
        setup();
        return;
      }
      const script = document.createElement('script');
      script.src = new URL('../../vendor/meshopt_decoder.js', document.baseURI).href;
      script.onload = setup;
      script.onerror = () => reject(new Error('Failed to load the meshopt decoder'));
      document.head.append(script);
    });
  }
  return meshoptReady;
}

async function createCatEntity(
  name: string,
  position: { x: number; y: number; z: number },
  rotationY: number,
  variant: 'player' | 'npc',
): Promise<PlayCanvasCat> {
  const root = new Entity(name);
  let baseScale = 1;
  try {
    await ensureMeshopt();
    const asset = await new Promise<Asset>((resolve, reject) => {
      app.assets.loadFromUrl(
        new URL('../../cat/cat.glb', document.baseURI).href,
        'container',
        (error, loaded) => {
          if (error) reject(error);
          else if (!loaded) reject(new Error('Cat container did not load'));
          else resolve(loaded);
        },
      );
    });
    const resource = asset.resource as unknown as {
      animations?: Array<{ resource?: unknown }>;
      instantiateModelEntity(options?: object): Entity;
    };
    const model = resource.instantiateModelEntity({ castShadows: true });
    root.addChild(model);
    app.root.addChild(root);
    for (const render of model.findComponents('render')) {
      render.castShadows = true;
      render.receiveShadows = false;
    }
    let anim: AnimComponent | null = null;
    let runLayer: AnimComponentLayer | null = null;
    const tracks = resource.animations ?? [];
    // Only the player cat receives animation layers. The NPC stays in the
    // rest pose like the Babylon and three.js examples; an anim component on
    // the NPC would otherwise loop the default walk clip in place.
    if (variant === 'player' && tracks.length >= 2) {
      model.addComponent('anim', { activate: true, speed: 1 });
      anim = model.anim ?? null;
      if (anim) {
        // cat.glb: animation 0 is the run clip, animation 1 is the walk clip.
        anim.assignAnimation('walk', tracks[1].resource as never, undefined, 1, true);
        anim.addLayer('run', 0);
        anim.assignAnimation('run', tracks[0].resource as never, 'run', 1, true);
        if (anim.baseLayer) anim.baseLayer.weight = 0;
        runLayer = anim.findLayer('run');
      }
    }
    // PlayCanvas reports a normalised skinned-mesh AABB for cat.glb. These are
    // the authored raw bounds measured from the asset in the shared scene.
    baseScale = CAT_TARGET_HEIGHT / CAT_RAW_HEIGHT;
    model.setLocalPosition(0, -CAT_RAW_MIN_Y, 0);
    root.setLocalScale(baseScale, baseScale, baseScale);
    root.setPosition(position.x, position.y, position.z);
    root.setEulerAngles(0, rotationY * DEG, 0);
    return { root, baseScale, anim, runLayer };
  } catch (error) {
    console.warn(`Cat asset unavailable for ${name}; using the procedural cat`, error);
    for (const part of createCatParts(variant)) root.addChild(createEntity(part));
    root.setPosition(position.x, position.y, position.z);
    root.setEulerAngles(0, rotationY * DEG, 0);
    app.root.addChild(root);
    return { root, baseScale, anim: null, runLayer: null };
  }
}

function updateCatAnimation(
  cat: PlayCanvasCat,
  state: { speed: number; grounded: boolean },
  walkSpeed: number,
  runSpeed: number,
): void {
  if (!cat.anim) return;
  const moving = state.grounded && state.speed > 0.05;
  if (!moving) {
    if (cat.anim.baseLayer) cat.anim.baseLayer.weight = 0;
    if (cat.runLayer) cat.runLayer.weight = 0;
    return;
  }
  const safeWalk = Math.max(0.001, walkSpeed);
  const safeRun = Math.max(safeWalk + 0.001, runSpeed);
  const runWeight = Math.min(1, Math.max(0, (state.speed - safeWalk) / (safeRun - safeWalk)));
  if (cat.anim.baseLayer) cat.anim.baseLayer.weight = 1 - runWeight;
  if (cat.runLayer) cat.runLayer.weight = runWeight;
  cat.anim.speed = Math.min(1.6, Math.max(0.5, state.speed / safeWalk));
}

const focusEntities = new Map<string, Entity>();
for (const descriptor of createStaticPrimitives()) {
  const entity = createEntity(descriptor);
  app.root.addChild(entity);
  if (descriptor.name?.startsWith('focus-')) focusEntities.set(descriptor.name, entity);
}

const gridMaterial = new StandardMaterial();
gridMaterial.useLighting = false;
gridMaterial.diffuse = new Color(0.06, 0.13, 0.11);
for (let index = -40; index <= 40; index += 2) {
  for (const alongZ of [false, true]) {
    const line = new Entity('grid-line');
    line.addComponent('render', { type: 'box' });
    line.setLocalScale(alongZ ? 0.03 : 80, 0.01, alongZ ? 80 : 0.03);
    line.setPosition(alongZ ? index : 0, 0.012, alongZ ? 0 : index);
    line.render!.material = gridMaterial;
    line.render!.castShadows = false;
    line.render!.receiveShadows = false;
    app.root.addChild(line);
  }
}

const npcSpec = DEMO_LAYOUT.npc;
const npcStartRotation = Math.atan2(-npcSpec.x, -npcSpec.z);
const [playerCat, npcCat] = await Promise.all([
  createCatEntity(
    'player',
    { x: 0, y: playerGroundHeightAt(0, 0, 0), z: 0 },
    0,
    'player',
  ),
  createCatEntity(
    'npc',
    { x: npcSpec.x, y: npcSpec.y, z: npcSpec.z },
    npcStartRotation,
    'npc',
  ),
]);
const playerRoot = playerCat.root;
const npcRoot = npcCat.root;

const orb = focusEntities.get('focus-orb');
const cube = focusEntities.get('focus-cube');
const crystal = focusEntities.get('focus-crystal');
if (!orb || !cube || !crystal) throw new Error('Missing focus targets');
const focusTargets = [
  new PlayCanvasFocusTarget(orb),
  new PlayCanvasFocusTarget(cube),
  new PlayCanvasFocusTarget(crystal),
];

const query = new PlayCanvasSceneQuery(app.root, {
  excludedEntities: [playerRoot],
  pickPredicate: (entity) => entity.name !== 'grid-line',
});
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
    const base = playerCat.baseScale;
    playerRoot.setLocalScale(base, base * (1 - 0.28 * amount), base);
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
  updateCatAnimation(
    playerCat,
    runtime.controller.state,
    runtime.controller.config.walkSpeed,
    runtime.controller.config.runSpeed,
  );
  if (firstFrame) {
    firstFrame = false;
    requestAnimationFrame(() => runtime.hideLoading());
  }
});
app.start();
