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

export interface DemoWorld {
  playerRoot: Mesh;
  focusTargets: Mesh[];
  groundHeight: (x: number, z: number) => number;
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

function createConstruct(scene: Scene): Mesh {
  const root = MeshBuilder.CreateBox('playerRoot', { width: 0.1, height: 0.1, depth: 0.1 }, scene);
  root.isVisible = false;
  root.isPickable = false;

  const bodyMat = material(scene, 'construct-body', new Color3(0.26, 0.3, 0.32));
  const accentMat = material(
    scene,
    'construct-accent',
    new Color3(0.08, 0.2, 0.16),
    new Color3(0.26, 0.93, 0.67),
  );
  const visorMat = material(
    scene,
    'construct-visor',
    new Color3(0.04, 0.08, 0.08),
    new Color3(0.26, 0.93, 0.67),
  );

  const torso = MeshBuilder.CreateCapsule(
    'construct-torso',
    { radius: 0.42, height: 1.0, tessellation: 20 },
    scene,
  );
  torso.position.y = 1.95;
  torso.material = bodyMat;
  torso.parent = root;

  const head = MeshBuilder.CreateSphere('construct-head', { diameter: 0.78, segments: 20 }, scene);
  head.position.y = 3.16;
  head.material = bodyMat;
  head.parent = root;

  const visor = MeshBuilder.CreateBox(
    'construct-visor',
    { width: 0.42, height: 0.12, depth: 0.08 },
    scene,
  );
  visor.position.set(0, 3.2, 0.36);
  visor.material = visorMat;
  visor.parent = root;

  const ring = MeshBuilder.CreateTorus(
    'construct-ring',
    { diameter: 1.05, thickness: 0.07, tessellation: 32 },
    scene,
  );
  ring.position.y = 2.45;
  ring.rotation.x = Math.PI / 2;
  ring.material = accentMat;
  ring.parent = root;

  const hips = MeshBuilder.CreateBox(
    'construct-hips',
    { width: 0.62, height: 0.32, depth: 0.42 },
    scene,
  );
  hips.position.y = 0.98;
  hips.material = bodyMat;
  hips.parent = root;

  for (const side of [-1, 1]) {
    const leg = MeshBuilder.CreateCapsule(
      `construct-leg-${side}`,
      { radius: 0.15, height: 0.62, tessellation: 12 },
      scene,
    );
    leg.position.set(0.2 * side, 0.52, 0);
    leg.material = bodyMat;
    leg.parent = root;

    const arm = MeshBuilder.CreateCapsule(
      `construct-arm-${side}`,
      { radius: 0.12, height: 0.66, tessellation: 12 },
      scene,
    );
    arm.position.set(0.6 * side, 1.92, 0);
    arm.rotation.z = 0.08 * side;
    arm.material = bodyMat;
    arm.parent = root;
  }

  return root;
}

export function createDemoWorld(scene: Scene): DemoWorld {
  const groundMat = material(scene, 'ground-mat', new Color3(0.09, 0.105, 0.11));
  const ground = MeshBuilder.CreateGround('ground', { width: 80, height: 80 }, scene);
  ground.material = groundMat;
  ground.receiveShadows = true;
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
    { diameter: 9, height: 0.4, tessellation: 48 },
    scene,
  );
  dais.position.y = 0.2;
  dais.material = propMat;
  dais.receiveShadows = true;

  const pillars = [
    { x: -5.6, z: -10.5, h: 6.5, w: 1.1 },
    { x: 5.6, z: -10.5, h: 6.5, w: 1.1 },
    { x: -11, z: 3, h: 4.5, w: 1.4 },
    { x: 11.5, z: 5.5, h: 7.5, w: 1.2 },
    { x: 9, z: -3, h: 3.2, w: 1.6 },
  ];

  const casters: Mesh[] = [dais];
  for (const [index, p] of pillars.entries()) {
    const pillar = MeshBuilder.CreateBox(
      `pillar-${index}`,
      { width: p.w, height: p.h, depth: p.w },
      scene,
    );
    pillar.position.set(p.x, p.h / 2, p.z);
    pillar.material = propMat;
    pillar.receiveShadows = true;
    casters.push(pillar);
  }

  const lintel = MeshBuilder.CreateBox(
    'arch-lintel',
    { width: 13.4, height: 1, depth: 1.1 },
    scene,
  );
  lintel.position.set(0, 7, -10.5);
  lintel.material = propMat;
  casters.push(lintel);

  const backWall = MeshBuilder.CreateBox(
    'back-wall',
    { width: 34, height: 9, depth: 1 },
    scene,
  );
  backWall.position.set(0, 4.5, 16);
  backWall.material = propMat;
  backWall.receiveShadows = true;
  casters.push(backWall);

  const ramp = MeshBuilder.CreateBox('ramp', { width: 4, height: 0.6, depth: 8 }, scene);
  ramp.position.set(-9.5, 1.1, -2);
  ramp.rotation.z = -0.32;
  ramp.material = propMat;
  ramp.receiveShadows = true;
  casters.push(ramp);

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

  const playerRoot = createConstruct(scene);

  return {
    playerRoot,
    focusTargets,
    groundHeight: () => 0,
  };
}
