import { DEMO_ARCH, DEMO_LAYOUT } from '../../src/demo-collision';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface DemoBox {
  kind: 'box';
  name?: string;
  position: Vec3;
  scale: Vec3;
  rotation?: Vec3;
  color: number;
}

export interface DemoSphere {
  kind: 'sphere';
  name?: string;
  position: Vec3;
  radius: number;
  rotation?: Vec3;
  color: number;
}

export interface DemoCylinder {
  kind: 'cylinder';
  name?: string;
  position: Vec3;
  radius: number;
  height: number;
  rotation?: Vec3;
  color: number;
}

export type DemoPrimitive = DemoBox | DemoSphere | DemoCylinder;

export const DEMO_COLORS = {
  ground: 0x1d2a24,
  prop: 0x263633,
  propLight: 0x324a44,
  ramp: 0x314640,
  accent: 0x2ee6a8,
  catCream: 0xe7d7bd,
  catWhite: 0xf4ead8,
  catDark: 0x34353a,
  catOrange: 0xd88a3a,
  catPink: 0xd58a8a,
  catEye: 0x151515,
  catCollar: 0x9f3a35,
} as const;

export const DEMO_FOCUS_HEIGHT = 2.24;

const box = (
  name: string | undefined,
  position: Vec3,
  scale: Vec3,
  color: number,
  rotation?: Vec3,
): DemoBox => ({ kind: 'box', name, position, scale, color, rotation });

const sphere = (
  name: string | undefined,
  position: Vec3,
  radius: number,
  color: number,
): DemoSphere => ({ kind: 'sphere', name, position, radius, color });

const cylinder = (
  name: string | undefined,
  position: Vec3,
  radius: number,
  height: number,
  color: number,
  rotation?: Vec3,
): DemoCylinder => ({ kind: 'cylinder', name, position, radius, height, color, rotation });

function buildLowArch(): DemoPrimitive[] {
  const parts: DemoPrimitive[] = [];
  const segmentWidth = ((Math.PI * DEMO_ARCH.radius) / DEMO_ARCH.segments) * 1.08;
  for (let index = 0; index < DEMO_ARCH.segments; index += 1) {
    const angle = Math.PI - ((index + 0.5) / DEMO_ARCH.segments) * Math.PI;
    parts.push(
      box(
        `low-arch-segment-${index}`,
        {
          x: Math.cos(angle) * DEMO_ARCH.radius,
          y: DEMO_ARCH.springY + Math.sin(angle) * DEMO_ARCH.radius,
          z: DEMO_ARCH.z,
        },
        { x: segmentWidth, y: DEMO_ARCH.thickness, z: DEMO_ARCH.depth },
        DEMO_COLORS.prop,
        { x: 0, y: 0, z: angle + Math.PI / 2 },
      ),
    );
  }
  for (const side of [-1, 1]) {
    parts.push(
      box(
        `low-arch-leg-${side}`,
        { x: side * DEMO_ARCH.radius, y: DEMO_ARCH.springY / 2, z: DEMO_ARCH.z },
        { x: DEMO_ARCH.thickness, y: DEMO_ARCH.springY, z: DEMO_ARCH.depth },
        DEMO_COLORS.prop,
      ),
    );
    parts.push(
      box(
        `tunnel-wall-${side}`,
        { x: side * DEMO_ARCH.radius, y: DEMO_ARCH.springY / 2, z: DEMO_ARCH.z },
        { x: DEMO_ARCH.thickness, y: DEMO_ARCH.springY, z: DEMO_ARCH.length },
        DEMO_COLORS.prop,
      ),
    );
  }
  return parts;
}

/** Build the same static props as the Babylon demo from DEMO_LAYOUT. */
export function createStaticPrimitives(): DemoPrimitive[] {
  const primitives: DemoPrimitive[] = [];
  const layout = DEMO_LAYOUT;

  primitives.push(
    box('ground', { x: 0, y: -0.1, z: 0 }, { x: 84, y: 0.2, z: 84 }, DEMO_COLORS.ground),
    cylinder('dais', { x: 0, y: layout.dais.height / 2, z: 0 }, layout.dais.radius, layout.dais.height, DEMO_COLORS.prop),
  );

  for (const [index, pillar] of layout.pillars.entries()) {
    primitives.push(
      box(
        `pillar-${index}`,
        { x: pillar.x, y: pillar.height / 2, z: pillar.z },
        { x: pillar.width, y: pillar.height, z: pillar.width },
        DEMO_COLORS.prop,
      ),
    );
  }

  primitives.push(
    box(
      'arch-lintel',
      { x: 0, y: 7, z: layout.lowBar.z },
      { x: 13.4, y: 1, z: layout.lowBar.depth },
      DEMO_COLORS.prop,
    ),
    box(
      'back-wall',
      { x: layout.backWall.x, y: layout.backWall.height / 2, z: layout.backWall.z },
      { x: layout.backWall.width, y: layout.backWall.height, z: layout.backWall.depth },
      DEMO_COLORS.prop,
    ),
    box(
      'ramp',
      { x: layout.ramp.x, y: layout.ramp.centerY, z: layout.ramp.z },
      { x: layout.ramp.width, y: layout.ramp.height, z: layout.ramp.depth },
      DEMO_COLORS.ramp,
      { x: 0, y: 0, z: layout.ramp.rotationZ },
    ),
  );

  for (const [index, platform] of layout.platforms.entries()) {
    primitives.push(
      box(
        `platform-${index}`,
        { x: platform.x, y: platform.top / 2, z: platform.z },
        { x: platform.width, y: platform.top, z: platform.depth },
        DEMO_COLORS.propLight,
      ),
    );
  }

  primitives.push(...buildLowArch());

  primitives.push(
    sphere('focus-orb', { x: 7.5, y: 2.4, z: -7 }, 0.7, DEMO_COLORS.accent),
    box('focus-cube', { x: -7.5, y: 1.4, z: 7.5 }, { x: 1.2, y: 1.2, z: 1.2 }, DEMO_COLORS.accent),
    sphere('focus-crystal', { x: 12.5, y: 2.6, z: 10 }, 0.5, DEMO_COLORS.accent),
  );

  return primitives;
}

/** Build a procedural calico cat matching the demo avatar scale. */
export function createCatParts(variant: 'player' | 'npc' = 'player'): DemoPrimitive[] {
  const cream = DEMO_COLORS.catCream;
  const white = DEMO_COLORS.catWhite;
  const dark = DEMO_COLORS.catDark;
  const orange = variant === 'npc' ? 0xb86c32 : DEMO_COLORS.catOrange;

  const parts: DemoPrimitive[] = [
    box('body', { x: 0, y: 1.35, z: 0 }, { x: 1.0, y: 1.15, z: 1.9 }, cream),
    box('back-patch', { x: 0, y: 1.78, z: -0.2 }, { x: 0.78, y: 0.45, z: 1.25 }, dark),
    box('side-patch', { x: 0.46, y: 1.55, z: 0.05 }, { x: 0.12, y: 0.65, z: 0.85 }, orange),
    box('chest', { x: 0, y: 1.45, z: 0.88 }, { x: 0.62, y: 0.7, z: 0.28 }, white),

    sphere('head', { x: 0, y: 2.55, z: 0.72 }, 0.5, cream),
    sphere('head-patch', { x: -0.2, y: 2.7, z: 0.7 }, 0.32, orange),
    sphere('muzzle', { x: 0, y: 2.38, z: 1.1 }, 0.24, white),
    sphere('nose', { x: 0, y: 2.44, z: 1.32 }, 0.07, DEMO_COLORS.catPink),
    sphere('eye-l', { x: -0.18, y: 2.62, z: 1.15 }, 0.075, DEMO_COLORS.catEye),
    sphere('eye-r', { x: 0.18, y: 2.62, z: 1.15 }, 0.075, DEMO_COLORS.catEye),

    box('ear-l', { x: -0.3, y: 3.02, z: 0.68 }, { x: 0.2, y: 0.42, z: 0.2 }, orange, { x: 0, y: 0, z: 0.2 }),
    box('ear-r', { x: 0.3, y: 3.02, z: 0.68 }, { x: 0.2, y: 0.42, z: 0.2 }, dark, { x: 0, y: 0, z: -0.2 }),
    box('ear-inner-l', { x: -0.3, y: 3.0, z: 0.79 }, { x: 0.1, y: 0.24, z: 0.06 }, DEMO_COLORS.catPink),
    box('ear-inner-r', { x: 0.3, y: 3.0, z: 0.79 }, { x: 0.1, y: 0.24, z: 0.06 }, DEMO_COLORS.catPink),

    box('leg-fl', { x: -0.3, y: 0.58, z: 0.58 }, { x: 0.24, y: 1.16, z: 0.24 }, cream),
    box('leg-fr', { x: 0.3, y: 0.58, z: 0.58 }, { x: 0.24, y: 1.16, z: 0.24 }, cream),
    box('leg-bl', { x: -0.32, y: 0.58, z: -0.62 }, { x: 0.26, y: 1.16, z: 0.28 }, dark),
    box('leg-br', { x: 0.32, y: 0.58, z: -0.62 }, { x: 0.26, y: 1.16, z: 0.28 }, orange),
    box('paw-fl', { x: -0.3, y: 0.08, z: 0.66 }, { x: 0.28, y: 0.16, z: 0.34 }, white),
    box('paw-fr', { x: 0.3, y: 0.08, z: 0.66 }, { x: 0.28, y: 0.16, z: 0.34 }, white),
    box('paw-bl', { x: -0.32, y: 0.08, z: -0.54 }, { x: 0.3, y: 0.16, z: 0.34 }, white),
    box('paw-br', { x: 0.32, y: 0.08, z: -0.54 }, { x: 0.3, y: 0.16, z: 0.34 }, white),

    box('tail-1', { x: 0, y: 1.5, z: -1.1 }, { x: 0.22, y: 0.22, z: 0.5 }, cream, { x: 0.25, y: 0, z: 0 }),
    box('tail-2', { x: 0.06, y: 1.68, z: -1.45 }, { x: 0.22, y: 0.22, z: 0.5 }, orange, { x: 0.55, y: 0, z: 0 }),
    box('tail-3', { x: 0.1, y: 1.95, z: -1.68 }, { x: 0.22, y: 0.22, z: 0.46 }, dark, { x: 0.9, y: 0, z: 0 }),
    box('tail-4', { x: 0.12, y: 2.2, z: -1.78 }, { x: 0.2, y: 0.2, z: 0.38 }, cream, { x: 1.2, y: 0, z: 0 }),
  ];

  if (variant === 'npc') {
    parts.push(
      box('collar', { x: 0, y: 2.12, z: 0.82 }, { x: 0.65, y: 0.12, z: 0.15 }, DEMO_COLORS.catCollar),
    );
  }

  return parts;
}

export function formatColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}
