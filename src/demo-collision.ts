export interface DemoPillar {
  x: number;
  z: number;
  width: number;
  height: number;
}

export interface DemoDais {
  radius: number;
  height: number;
}

export interface DemoRamp {
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  centerY: number;
  rotationZ: number;
}

export interface DemoPlatform {
  x: number;
  z: number;
  width: number;
  depth: number;
  top: number;
}

export interface DemoCircleCollider {
  x: number;
  z: number;
  radius: number;
}

export interface DemoTightSpace {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
}

export interface DemoNpc {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface DemoLowBar {
  x: number;
  z: number;
  width: number;
  depth: number;
  length: number;
  clearance: number;
  height: number;
}

export interface DemoBackWall {
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
}

export interface DemoLayout {
  dais: DemoDais;
  pillars: DemoPillar[];
  backWall: DemoBackWall;
  ramp: DemoRamp;
  platforms: DemoPlatform[];
  circles: DemoCircleCollider[];
  tightSpaces: DemoTightSpace[];
  npc: DemoNpc;
  lowBar: DemoLowBar;
  bounds: number;
}

export interface PlanarPoint {
  x: number;
  z: number;
}

export const STEP_HEIGHT = 0.45;

const LOW_BAR = {
  x: 0,
  z: -10.5,
  width: 2.6,
  depth: 1.1,
  length: 6,
  clearance: 2.7,
  height: 0.3,
};

const ARCH_RADIUS = LOW_BAR.width / 2 + LOW_BAR.height / 2;
const ARCH_SPRING_Y = LOW_BAR.clearance + LOW_BAR.height / 2 - ARCH_RADIUS;

const TIGHT_PILLARS = { x: 4, z: 6.5, width: 0.8, height: 5.5, gap: 1.4 };
const TIGHT_PILLAR_CENTER_X = TIGHT_PILLARS.x + TIGHT_PILLARS.width / 2 + TIGHT_PILLARS.gap / 2;

export const DEMO_ARCH = {
  z: LOW_BAR.z,
  radius: ARCH_RADIUS,
  springY: ARCH_SPRING_Y,
  thickness: LOW_BAR.height,
  depth: LOW_BAR.depth,
  length: LOW_BAR.length,
  segments: 18,
};

function tunnelWallCircles(): DemoCircleCollider[] {
  const circles: DemoCircleCollider[] = [];
  const half = LOW_BAR.length / 2 - 0.3;
  const steps = Math.max(1, Math.round((half * 2) / 1));
  for (let index = 0; index <= steps; index += 1) {
    const z = LOW_BAR.z - half + (index * (half * 2)) / steps;
    circles.push({ x: -ARCH_RADIUS, z, radius: LOW_BAR.height / 2 });
    circles.push({ x: ARCH_RADIUS, z, radius: LOW_BAR.height / 2 });
  }
  return circles;
}

export const DEMO_LAYOUT: DemoLayout = {
  dais: { radius: 4.5, height: 0.4 },
  pillars: [
    { x: -5.6, z: -10.5, width: 1.1, height: 6.5 },
    { x: 5.6, z: -10.5, width: 1.1, height: 6.5 },
    { x: -11, z: 3, width: 1.4, height: 4.5 },
    { x: 11.5, z: 5.5, width: 1.2, height: 7.5 },
    { x: 9, z: -3, width: 1.6, height: 3.2 },
    { x: TIGHT_PILLARS.x, z: TIGHT_PILLARS.z, width: TIGHT_PILLARS.width, height: TIGHT_PILLARS.height },
    {
      x: TIGHT_PILLAR_CENTER_X + TIGHT_PILLARS.gap / 2 + TIGHT_PILLARS.width / 2,
      z: TIGHT_PILLARS.z,
      width: TIGHT_PILLARS.width,
      height: TIGHT_PILLARS.height,
    },
  ],
  backWall: { x: 0, z: 16, width: 34, height: 9, depth: 1 },
  ramp: {
    x: -9.5,
    z: -2,
    width: 4.2,
    depth: 8.2,
    height: 0.6,
    centerY: 1.1,
    rotationZ: -0.32,
  },
  platforms: [{ x: -7.5, z: 7.5, width: 1.2, depth: 1.2, top: 2 }],
  circles: [
    { x: 7.5, z: -7, radius: 0.7 },
    { x: 12.5, z: 10, radius: 0.5 },
    ...tunnelWallCircles(),
  ],
  tightSpaces: [
    { x: 0, z: LOW_BAR.z, halfWidth: 1, halfDepth: LOW_BAR.length / 2 },
    { x: TIGHT_PILLAR_CENTER_X, z: TIGHT_PILLARS.z, halfWidth: 0.3, halfDepth: 0.8 },
  ],
  npc: { x: 8.5, y: 0, z: 1.5, radius: 0.55 },
  lowBar: LOW_BAR,
  bounds: 34,
};

export const PLAYER_RADIUS = 0.45;
export const STANDING_HEIGHT = 3.4;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export function rampTopAt(
  x: number,
  z: number,
  ramp: DemoRamp = DEMO_LAYOUT.ramp,
): number | null {
  const cos = Math.cos(ramp.rotationZ);
  const sin = Math.sin(ramp.rotationZ);
  if (Math.abs(cos) < 1e-6) return null;

  const localZ = z - ramp.z;
  if (Math.abs(localZ) > ramp.depth / 2) return null;

  const localX = (x - ramp.x + (ramp.height / 2) * sin) / cos;
  if (Math.abs(localX) > ramp.width / 2) return null;

  return ramp.centerY + localX * sin + (ramp.height / 2) * cos;
}

function insidePlatform(x: number, z: number, platform: DemoPlatform): boolean {
  return (
    Math.abs(x - platform.x) <= platform.width / 2 &&
    Math.abs(z - platform.z) <= platform.depth / 2
  );
}

export function isInTightSpace(
  x: number,
  z: number,
  layout: DemoLayout = DEMO_LAYOUT,
): boolean {
  return layout.tightSpaces.some(
    (volume) =>
      Math.abs(x - volume.x) <= volume.halfWidth &&
      Math.abs(z - volume.z) <= volume.halfDepth,
  );
}

export function ceilingHeightAt(
  x: number,
  z: number,
  layout: DemoLayout = DEMO_LAYOUT,
): number {
  const bar = layout.lowBar;
  if (Math.abs(x - bar.x) <= bar.width / 2 && Math.abs(z - bar.z) <= bar.length / 2) {
    return bar.clearance;
  }
  return Infinity;
}

export function groundHeightAt(
  x: number,
  z: number,
  layout: DemoLayout = DEMO_LAYOUT,
): number {
  let height =
    x * x + z * z <= layout.dais.radius * layout.dais.radius ? layout.dais.height : 0;

  const rampTop = rampTopAt(x, z, layout.ramp);
  if (rampTop !== null) height = Math.max(height, rampTop);

  for (const platform of layout.platforms) {
    if (insidePlatform(x, z, platform)) height = Math.max(height, platform.top);
  }

  return height;
}

export function playerGroundHeightAt(
  x: number,
  z: number,
  currentY: number,
  layout: DemoLayout = DEMO_LAYOUT,
): number {
  const reachable = currentY + STEP_HEIGHT;
  let height = 0;

  if (x * x + z * z <= layout.dais.radius * layout.dais.radius) {
    if (layout.dais.height <= reachable) height = Math.max(height, layout.dais.height);
  }

  const rampTop = rampTopAt(x, z, layout.ramp);
  if (rampTop !== null && rampTop <= reachable) {
    height = Math.max(height, rampTop);
  }

  for (const platform of layout.platforms) {
    if (insidePlatform(x, z, platform) && platform.top <= reachable) {
      height = Math.max(height, platform.top);
    }
  }

  return height;
}

function pushOut(
  x: number,
  z: number,
  centerX: number,
  centerZ: number,
  halfWidth: number,
  halfDepth: number,
  radius: number,
): PlanarPoint {
  const minX = centerX - halfWidth - radius;
  const maxX = centerX + halfWidth + radius;
  const minZ = centerZ - halfDepth - radius;
  const maxZ = centerZ + halfDepth + radius;
  if (x <= minX || x >= maxX || z <= minZ || z >= maxZ) {
    return { x, z };
  }

  const pushX = Math.min(x - minX, maxX - x);
  const pushZ = Math.min(z - minZ, maxZ - z);
  if (pushX <= pushZ) {
    return { x: x - centerX >= 0 ? maxX : minX, z };
  }
  return { x, z: z - centerZ >= 0 ? maxZ : minZ };
}

function pushOutCircle(
  x: number,
  z: number,
  centerX: number,
  centerZ: number,
  colliderRadius: number,
  playerRadius: number,
): PlanarPoint {
  const dx = x - centerX;
  const dz = z - centerZ;
  const minimum = colliderRadius + playerRadius;
  const distanceSquared = dx * dx + dz * dz;
  if (distanceSquared >= minimum * minimum) {
    return { x, z };
  }

  const distance = Math.sqrt(distanceSquared);
  if (distance < 0.0001) {
    return { x: centerX + minimum, z: centerZ };
  }
  return {
    x: centerX + (dx / distance) * minimum,
    z: centerZ + (dz / distance) * minimum,
  };
}

export function resolveDemoCollisions(
  x: number,
  z: number,
  currentY: number = 0,
  height: number = STANDING_HEIGHT,
  layout: DemoLayout = DEMO_LAYOUT,
  radius: number = PLAYER_RADIUS,
): PlanarPoint {
  let px = clamp(x, -layout.bounds, layout.bounds);
  let pz = clamp(z, -layout.bounds, layout.bounds);
  const reachable = currentY + STEP_HEIGHT;

  for (let pass = 0; pass < 2; pass += 1) {
    for (const pillar of layout.pillars) {
      if (reachable >= pillar.height) continue;
      const resolved = pushOut(
        px,
        pz,
        pillar.x,
        pillar.z,
        pillar.width / 2,
        pillar.width / 2,
        radius,
      );
      px = resolved.x;
      pz = resolved.z;
    }

    const wall = layout.backWall;
    if (reachable < wall.height) {
      const resolved = pushOut(
        px,
        pz,
        wall.x,
        wall.z,
        wall.width / 2,
        wall.depth / 2,
        radius,
      );
      px = resolved.x;
      pz = resolved.z;
    }

    const ramp = layout.ramp;
    const rampTop = rampTopAt(px, pz, ramp);
    if (rampTop !== null && reachable < rampTop) {
      const resolved = pushOut(
        px,
        pz,
        ramp.x,
        ramp.z,
        ramp.width / 2,
        ramp.depth / 2,
        radius,
      );
      px = resolved.x;
      pz = resolved.z;
    }

    for (const platform of layout.platforms) {
      if (reachable >= platform.top) continue;
      const resolved = pushOut(
        px,
        pz,
        platform.x,
        platform.z,
        platform.width / 2,
        platform.depth / 2,
        radius,
      );
      px = resolved.x;
      pz = resolved.z;
    }

    const lowBar = layout.lowBar;
    if (height > lowBar.clearance) {
      const resolved = pushOut(
        px,
        pz,
        lowBar.x,
        lowBar.z,
        lowBar.width / 2,
        lowBar.depth / 2,
        radius,
      );
      px = resolved.x;
      pz = resolved.z;
    }

    for (const circle of layout.circles) {
      const resolved = pushOutCircle(px, pz, circle.x, circle.z, circle.radius, radius);
      px = resolved.x;
      pz = resolved.z;
    }

    const npc = layout.npc;
    const npcResolved = pushOutCircle(px, pz, npc.x, npc.z, npc.radius, radius);
    px = npcResolved.x;
    pz = npcResolved.z;
  }

  return { x: px, z: pz };
}
