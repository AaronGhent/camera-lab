import {
  Color3,
  DirectionalLight,
  HemisphericLight,
  Mesh,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core';
import { CatModel, CatModelAsset } from './engine/player/babylonjs/CatModel';
import { DEFAULT_CHARACTER_CONFIG } from './engine/player/CharacterController';
import {
  DEMO_ARCH,
  DEMO_LAYOUT,
  ceilingHeightAt,
  groundHeightAt,
  isInTightSpace,
  playerGroundHeightAt,
  resolveDemoCollisions,
  type PlanarPoint,
} from './demo-collision';

export interface DemoWorld {
  playerRoot: Mesh;
  avatar: CatModel;
  npc: CatModel;
  focusTargets: Mesh[];
  groundHeight: (x: number, z: number) => number;
  playerGroundHeight: (x: number, z: number, currentY: number) => number;
  resolveCollisions: (
    x: number,
    z: number,
    currentY: number,
    height: number,
    heading: number,
    grounded: boolean,
  ) => PlanarPoint;
  isInTightSpace: (x: number, z: number) => boolean;
  ceilingHeight: (x: number, z: number) => number;
}

const CAT_BODY_RADIUS = 0.55;
const CAT_HEAD_OFFSET = 1.25;
const CAT_HEAD_RADIUS = 0.5;
const CAT_HEAD_HEIGHT = 1.0;

function pushCircle(
  x: number,
  z: number,
  centerX: number,
  centerZ: number,
  minimumDistance: number,
): PlanarPoint {
  const dx = x - centerX;
  const dz = z - centerZ;
  const distance = Math.hypot(dx, dz);
  if (distance >= minimumDistance) return { x, z };
  if (distance < 0.0001) return { x: centerX + minimumDistance, z: centerZ };
  return {
    x: centerX + (dx / distance) * minimumDistance,
    z: centerZ + (dz / distance) * minimumDistance,
  };
}

function material(
  scene: Scene,
  name: string,
  diffuse: Color3,
  emissive: Color3 = Color3.Black(),
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = diffuse;
  mat.emissiveColor = emissive;
  mat.specularColor = new Color3(0.12, 0.16, 0.18);
  return mat;
}

function createGrid(scene: Scene, halfSize: number, step: number): void {
  const lines: Vector3[][] = [];
  for (let i = -halfSize; i <= halfSize; i += step) {
    lines.push([new Vector3(i, 0.012, -halfSize), new Vector3(i, 0.012, halfSize)]);
    lines.push([new Vector3(-halfSize, 0.012, i), new Vector3(halfSize, 0.012, i)]);
  }
  const grid = MeshBuilder.CreateLineSystem('grid', { lines }, scene);
  grid.color = new Color3(0.16, 0.34, 0.28);
  grid.isPickable = false;
  grid.alwaysSelectAsActiveMesh = true;
}

function buildLowArch(scene: Scene, material: StandardMaterial, z: number = DEMO_ARCH.z): Mesh {
  const parts: Mesh[] = [];
  const segmentWidth = ((Math.PI * DEMO_ARCH.radius) / DEMO_ARCH.segments) * 1.08;

  for (let index = 0; index < DEMO_ARCH.segments; index += 1) {
    const angle = Math.PI - ((index + 0.5) / DEMO_ARCH.segments) * Math.PI;
    const segment = MeshBuilder.CreateBox(
      `low-arch-segment-${index}`,
      {
        width: segmentWidth,
        height: DEMO_ARCH.thickness,
        depth: DEMO_ARCH.depth,
      },
      scene,
    );
    segment.position.set(
      Math.cos(angle) * DEMO_ARCH.radius,
      DEMO_ARCH.springY + Math.sin(angle) * DEMO_ARCH.radius,
      z,
    );
    segment.rotation.z = angle + Math.PI / 2;
    segment.material = material;
    parts.push(segment);
  }

  for (const side of [-1, 1]) {
    const leg = MeshBuilder.CreateBox(
      `low-arch-leg-${side}`,
      {
        width: DEMO_ARCH.thickness,
        height: DEMO_ARCH.springY,
        depth: DEMO_ARCH.depth,
      },
      scene,
    );
    leg.position.set(side * DEMO_ARCH.radius, DEMO_ARCH.springY / 2, z);
    leg.material = material;
    parts.push(leg);
  }

  const arch = Mesh.MergeMeshes(parts, true, true);
  if (!arch) throw new Error('Failed to build the low arch');
  arch.name = 'low-arch';
  arch.material = material;
  arch.receiveShadows = true;
  arch.metadata = { nonDitherable: true };
  return arch;
}

function buildTunnel(scene: Scene, material: StandardMaterial, casters: Mesh[]): void {
  const { radius, springY, thickness, depth, length, z } = DEMO_ARCH;
  const half = length / 2;

  for (const side of [-1, 1]) {
    const wall = MeshBuilder.CreateBox(
      `tunnel-wall-${side}`,
      { width: thickness, height: springY, depth: length },
      scene,
    );
    wall.position.set(side * radius, springY / 2, z);
    wall.material = material;
    wall.receiveShadows = true;
    wall.metadata = { nonDitherable: true };
    casters.push(wall);
  }

  const roof = MeshBuilder.CreateCylinder(
    'tunnel-roof',
    {
      height: length,
      diameter: radius * 2,
      tessellation: 32,
      arc: 0.5,
      cap: Mesh.NO_CAP,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene,
  );
  roof.rotation.x = -Math.PI / 2;
  roof.position.set(0, springY, z);
  roof.material = material;
  roof.receiveShadows = true;
  roof.metadata = { nonDitherable: true };
  casters.push(roof);

  const bandOffset = half - depth / 2;
  casters.push(buildLowArch(scene, material, z - bandOffset));
  casters.push(buildLowArch(scene, material, z + bandOffset));
}

export async function createDemoWorld(scene: Scene): Promise<DemoWorld> {
  const groundMat = material(scene, 'ground-mat', new Color3(0.09, 0.105, 0.11));
  const ground = MeshBuilder.CreateGround('ground', { width: 80, height: 80 }, scene);
  ground.material = groundMat;
  ground.receiveShadows = true;
  ground.metadata = { nonDitherable: true };
  createGrid(scene, 40, 2);

  const propMat = material(scene, 'prop-mat', new Color3(0.22, 0.26, 0.27));
  const accentMat = material(
    scene,
    'prop-accent',
    new Color3(0.07, 0.16, 0.14),
    new Color3(0.12, 0.5, 0.38),
  );

  const dais = MeshBuilder.CreateCylinder(
    'dais',
    {
      diameter: DEMO_LAYOUT.dais.radius * 2,
      height: DEMO_LAYOUT.dais.height,
      tessellation: 48,
    },
    scene,
  );
  dais.position.y = DEMO_LAYOUT.dais.height / 2;
  dais.material = propMat;
  dais.receiveShadows = true;
  dais.metadata = { nonDitherable: true };

  const casters: Mesh[] = [dais];
  for (const [index, p] of DEMO_LAYOUT.pillars.entries()) {
    const pillar = MeshBuilder.CreateBox(
      `pillar-${index}`,
      { width: p.width, height: p.height, depth: p.width },
      scene,
    );
    pillar.position.set(p.x, p.height / 2, p.z);
    pillar.material = propMat;
    pillar.receiveShadows = true;
    pillar.metadata = { nonDitherable: true };
    casters.push(pillar);
  }

  const lintel = MeshBuilder.CreateBox(
    'arch-lintel',
    { width: 13.4, height: 1, depth: 1.1 },
    scene,
  );
  lintel.position.set(0, 7, -10.5);
  lintel.material = propMat;
  lintel.metadata = { nonDitherable: true };
  casters.push(lintel);

  const wallSpec = DEMO_LAYOUT.backWall;
  const backWall = MeshBuilder.CreateBox(
    'back-wall',
    { width: wallSpec.width, height: wallSpec.height, depth: wallSpec.depth },
    scene,
  );
  backWall.position.set(wallSpec.x, wallSpec.height / 2, wallSpec.z);
  backWall.material = propMat;
  backWall.receiveShadows = true;
  backWall.metadata = { nonDitherable: true };
  casters.push(backWall);

  const rampSpec = DEMO_LAYOUT.ramp;
  const ramp = MeshBuilder.CreateBox(
    'ramp',
    { width: rampSpec.width, height: rampSpec.height, depth: rampSpec.depth },
    scene,
  );
  ramp.position.set(rampSpec.x, rampSpec.centerY, rampSpec.z);
  ramp.rotation.z = rampSpec.rotationZ;
  ramp.material = propMat;
  ramp.receiveShadows = true;
  ramp.metadata = { nonDitherable: true };
  casters.push(ramp);

  buildTunnel(scene, propMat, casters);

  const focusTargets: Mesh[] = [];
  const focusSpecs = [
    { name: 'focus-orb', x: 7.5, y: 2.4, z: -7 },
    { name: 'focus-cube', x: -7.5, y: 1.4, z: 7.5 },
    { name: 'focus-crystal', x: 12.5, y: 2.6, z: 10 },
  ] as const;

  for (const spec of focusSpecs) {
    const target =
      spec.name === 'focus-cube'
        ? MeshBuilder.CreateBox(spec.name, { size: 1.2 }, scene)
        : spec.name === 'focus-crystal'
          ? MeshBuilder.CreatePolyhedron(spec.name, { type: 1, size: 0.8 }, scene)
          : MeshBuilder.CreateSphere(spec.name, { diameter: 1.4, segments: 16 }, scene);
    target.position.set(spec.x, spec.y, spec.z);
    target.material = accentMat;
    target.metadata = { focusable: true };
    focusTargets.push(target);
  }

  const hemi = new HemisphericLight('hemi', new Vector3(0.2, 1, 0.1), scene);
  hemi.intensity = 0.95;
  hemi.groundColor = new Color3(0.03, 0.045, 0.05);

  const sun = new DirectionalLight('sun', new Vector3(-0.45, -1, 0.35), scene);
  sun.position.set(24, 42, -24);
  sun.intensity = 1.7;

  const shadows = new ShadowGenerator(1024, sun);
  shadows.useBlurExponentialShadowMap = true;
  shadows.blurKernel = 24;
  for (const mesh of casters) shadows.addShadowCaster(mesh);
  ground.receiveShadows = true;

  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.009;
  scene.fogColor = new Color3(0.043, 0.051, 0.059);

  const catAsset = await CatModelAsset.load(scene);
  const catHeight = DEFAULT_CHARACTER_CONFIG.standHeight;

  const avatar = catAsset.create('cat-avatar', new Vector3(0, 0, 0), 0, catHeight);
  for (const mesh of avatar.meshes) shadows.addShadowCaster(mesh);

  const npcSpec = DEMO_LAYOUT.npc;
  const npc = catAsset.create(
    'cat-npc',
    new Vector3(npcSpec.x, npcSpec.y, npcSpec.z),
    Math.atan2(-npcSpec.x, -npcSpec.z),
    catHeight,
  );
  for (const mesh of npc.meshes) shadows.addShadowCaster(mesh);

  return {
    playerRoot: avatar.root,
    avatar,
    npc,
    focusTargets,
    groundHeight: (x, z) => groundHeightAt(x, z),
    playerGroundHeight: (x, z, currentY) => playerGroundHeightAt(x, z, currentY),
    resolveCollisions: (x, z, currentY, height, heading, grounded) => {
      const npcHeading = npc.root.rotation.y;
      const npcHeadX = npc.root.position.x + Math.sin(npcHeading) * CAT_HEAD_OFFSET;
      const npcHeadZ = npc.root.position.z + Math.cos(npcHeading) * CAT_HEAD_OFFSET;
      let px = x;
      let pz = z;

      for (let pass = 0; pass < 2; pass += 1) {
        const body = resolveDemoCollisions(
          px,
          pz,
          currentY,
          height,
          DEMO_LAYOUT,
          CAT_BODY_RADIUS,
        );
        px = body.x;
        pz = body.z;

        if (grounded) {
          const headX = px + Math.sin(heading) * CAT_HEAD_OFFSET;
          const headZ = pz + Math.cos(heading) * CAT_HEAD_OFFSET;
          const head = resolveDemoCollisions(
            headX,
            headZ,
            currentY + CAT_HEAD_HEIGHT,
            height,
            DEMO_LAYOUT,
            CAT_HEAD_RADIUS,
          );
          px += head.x - headX;
          pz += head.z - headZ;

          const bodyVsNpcHead = pushCircle(
            px,
            pz,
            npcHeadX,
            npcHeadZ,
            CAT_BODY_RADIUS + CAT_HEAD_RADIUS,
          );
          px = bodyVsNpcHead.x;
          pz = bodyVsNpcHead.z;

          const movedHeadX = px + Math.sin(heading) * CAT_HEAD_OFFSET;
          const movedHeadZ = pz + Math.cos(heading) * CAT_HEAD_OFFSET;
          const headVsNpcHead = pushCircle(
            movedHeadX,
            movedHeadZ,
            npcHeadX,
            npcHeadZ,
            CAT_HEAD_RADIUS * 2,
          );
          px += headVsNpcHead.x - movedHeadX;
          pz += headVsNpcHead.z - movedHeadZ;
        }
      }

      return resolveDemoCollisions(
        px,
        pz,
        currentY,
        height,
        DEMO_LAYOUT,
        CAT_BODY_RADIUS,
      );
    },
    isInTightSpace: (x, z) => isInTightSpace(x, z),
    ceilingHeight: (x, z) => ceilingHeightAt(x, z),
  };
}
