import { describe, expect, it } from 'vitest';
import {
  DEMO_LAYOUT,
  STANDING_HEIGHT,
  STEP_HEIGHT,
  groundHeightAt,
  ceilingHeightAt,
  isInTightSpace,
  playerGroundHeightAt,
  rampTopAt,
  resolveDemoCollisions,
} from './demo-collision';

describe('groundHeightAt', () => {
  it('returns the dais top inside the platform', () => {
    expect(groundHeightAt(0, 0)).toBeCloseTo(DEMO_LAYOUT.dais.height);
    expect(groundHeightAt(4.4, 0)).toBeCloseTo(DEMO_LAYOUT.dais.height);
    expect(groundHeightAt(0, -4.4)).toBeCloseTo(DEMO_LAYOUT.dais.height);
  });

  it('returns zero on open ground', () => {
    expect(groundHeightAt(18, 0)).toBe(0);
    expect(groundHeightAt(0, 12)).toBe(0);
  });

  it('reports the focus cube and ramp tops', () => {
    const platform = DEMO_LAYOUT.platforms[0];
    expect(groundHeightAt(platform.x, platform.z)).toBeCloseTo(platform.top);

    const rampTop = rampTopAt(DEMO_LAYOUT.ramp.x, DEMO_LAYOUT.ramp.z);
    expect(rampTop).not.toBeNull();
    expect(groundHeightAt(DEMO_LAYOUT.ramp.x, DEMO_LAYOUT.ramp.z)).toBeCloseTo(rampTop!);
  });
});

describe('playerGroundHeightAt', () => {
  it('steps onto the dais from the ground', () => {
    expect(playerGroundHeightAt(0, 0, 0)).toBeCloseTo(DEMO_LAYOUT.dais.height);
  });

  it('does not step onto a platform above the step height', () => {
    const platform = DEMO_LAYOUT.platforms[0];
    expect(playerGroundHeightAt(platform.x, platform.z, 0)).toBe(0);
    expect(playerGroundHeightAt(platform.x, platform.z, platform.top)).toBeCloseTo(platform.top);
  });

  it('only reports the ramp when it is within the step height', () => {
    const rampTop = rampTopAt(DEMO_LAYOUT.ramp.x, DEMO_LAYOUT.ramp.z)!;
    expect(playerGroundHeightAt(DEMO_LAYOUT.ramp.x, DEMO_LAYOUT.ramp.z, 0)).toBe(0);
    expect(
      playerGroundHeightAt(
        DEMO_LAYOUT.ramp.x,
        DEMO_LAYOUT.ramp.z,
        rampTop - STEP_HEIGHT + 0.01,
      ),
    ).toBeCloseTo(rampTop);
  });
});

describe('isInTightSpace', () => {
  it('marks the tunnel and the close pillar gap as squeeze space', () => {
    expect(isInTightSpace(0, -10.5)).toBe(true);
    expect(isInTightSpace(0.9, -10.5)).toBe(true);
    expect(isInTightSpace(1.4, -10.5)).toBe(false);
    expect(isInTightSpace(5.1, 6.5)).toBe(true);
    expect(isInTightSpace(5.1, 0)).toBe(false);
    expect(isInTightSpace(0, 0)).toBe(false);
  });
});

describe('ceilingHeightAt', () => {
  it('reports the tunnel clearance only inside the tunnel', () => {
    expect(ceilingHeightAt(0, -10.5)).toBeCloseTo(DEMO_LAYOUT.lowBar.clearance);
    expect(ceilingHeightAt(0, -7)).toBe(Infinity);
  });
});

describe('npc placement', () => {
  it('stands off the dais and clear of every prop collider', () => {
    const npc = DEMO_LAYOUT.npc;
    expect(Math.hypot(npc.x, npc.z)).toBeGreaterThan(DEMO_LAYOUT.dais.radius + npc.radius);
    expect(groundHeightAt(npc.x, npc.z)).toBe(0);

    const layout = { ...DEMO_LAYOUT, npc: { ...npc, x: 1000 } };
    const resolved = resolveDemoCollisions(npc.x, npc.z, 0, STANDING_HEIGHT, layout);
    expect(resolved.x).toBeCloseTo(npc.x);
    expect(resolved.z).toBeCloseTo(npc.z);
  });
});

describe('resolveDemoCollisions', () => {
  it('leaves open ground unchanged', () => {
    const resolved = resolveDemoCollisions(2, 2);
    expect(resolved.x).toBeCloseTo(2);
    expect(resolved.z).toBeCloseTo(2);
  });

  it('pushes the player out of a pillar', () => {
    const pillar = DEMO_LAYOUT.pillars[0];
    const resolved = resolveDemoCollisions(pillar.x, pillar.z);
    const outsideX = Math.abs(resolved.x - pillar.x) >= pillar.width / 2 + 0.44;
    const outsideZ = Math.abs(resolved.z - pillar.z) >= pillar.width / 2 + 0.44;
    expect(outsideX || outsideZ).toBe(true);
  });

  it('blocks the focus cube from the ground but not from above it', () => {
    const platform = DEMO_LAYOUT.platforms[0];
    const blocked = resolveDemoCollisions(platform.x, platform.z, 0);
    expect(
      Math.abs(blocked.x - platform.x) >= platform.width / 2 + 0.44 ||
        Math.abs(blocked.z - platform.z) >= platform.depth / 2 + 0.44,
    ).toBe(true);

    const above = resolveDemoCollisions(platform.x, platform.z, platform.top);
    expect(above.x).toBeCloseTo(platform.x);
    expect(above.z).toBeCloseTo(platform.z);
  });

  it('blocks the ramp from below but not from above it', () => {
    const ramp = DEMO_LAYOUT.ramp;
    const top = rampTopAt(ramp.x, ramp.z)!;
    const blocked = resolveDemoCollisions(ramp.x, ramp.z, 0);
    expect(
      Math.abs(blocked.x - ramp.x) >= ramp.width / 2 + 0.44 ||
        Math.abs(blocked.z - ramp.z) >= ramp.depth / 2 + 0.44,
    ).toBe(true);

    const above = resolveDemoCollisions(ramp.x, ramp.z, top);
    expect(above.x).toBeCloseTo(ramp.x);
    expect(above.z).toBeCloseTo(ramp.z);
  });

  it('pushes the player out of the orb and crystal', () => {
    for (const circle of DEMO_LAYOUT.circles) {
      const resolved = resolveDemoCollisions(circle.x, circle.z);
      const distance = Math.hypot(resolved.x - circle.x, resolved.z - circle.z);
      expect(distance).toBeGreaterThanOrEqual(circle.radius + 0.44);
    }
  });

  it('blocks the low bar while standing but allows a crouched height', () => {
    const bar = DEMO_LAYOUT.lowBar;
    const standing = resolveDemoCollisions(bar.x, bar.z, 0, 3.4);
    expect(
      Math.abs(standing.x - bar.x) >= bar.width / 2 + 0.44 ||
        Math.abs(standing.z - bar.z) >= bar.depth / 2 + 0.44,
    ).toBe(true);

    const crouched = resolveDemoCollisions(bar.x, bar.z, 0, 2.2);
    expect(crouched.x).toBeCloseTo(bar.x);
    expect(crouched.z).toBeCloseTo(bar.z);
  });

  it('pushes the player out of the NPC', () => {
    const npc = DEMO_LAYOUT.npc;
    const resolved = resolveDemoCollisions(npc.x, npc.z);
    const distance = Math.hypot(resolved.x - npc.x, resolved.z - npc.z);
    expect(distance).toBeGreaterThanOrEqual(npc.radius + 0.44);
  });

  it('keeps the player in front of the back wall', () => {
    const resolved = resolveDemoCollisions(0, 15.4);
    expect(resolved.z).toBeLessThanOrEqual(15.06);
  });

  it('clamps the player to the world bounds', () => {
    const resolved = resolveDemoCollisions(50, -50);
    expect(resolved.x).toBeCloseTo(DEMO_LAYOUT.bounds);
    expect(resolved.z).toBeCloseTo(-DEMO_LAYOUT.bounds);
  });
});
