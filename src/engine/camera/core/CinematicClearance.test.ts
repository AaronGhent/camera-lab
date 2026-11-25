import { describe, expect, it } from 'vitest';
import {
  CINEMATIC_LENS_CLEARANCE,
  CINEMATIC_MAX_LIFT,
  CINEMATIC_SIGHTLINE_CLEARANCE,
  cinematicLensLift,
} from './CinematicClearance';

const flat = () => 0;
const target = { x: 0, y: 2.3, z: 0 };

describe('cinematicLensLift', () => {
  it('leaves shots that already clear the grass untouched', () => {
    expect(cinematicLensLift({ x: 0, y: 6, z: 12 }, target, flat)).toBe(0);
  });

  it('lifts a lens sitting in the grass above the blade tips', () => {
    const camera = { x: 0, y: 0.5, z: 7 };
    const lift = cinematicLensLift(camera, target, flat);
    expect(camera.y + lift).toBeGreaterThanOrEqual(CINEMATIC_LENS_CLEARANCE - 1e-9);
  });

  it('lifts a low long-lens shot whose sightline crosses a grassy rise', () => {
    // A smooth 2-unit hill centred halfway between the lens and the player.
    const hill = (_x: number, z: number) =>
      Math.abs(z - 10) < 4 ? 1 + Math.cos(((z - 10) / 4) * Math.PI) : 0;
    const camera = { x: 0, y: 2, z: 20 };
    const lift = cinematicLensLift(camera, target, hill);
    expect(lift).toBeGreaterThan(0);

    // After lifting, the sightline clears the grass over the whole hill.
    const lifted = { ...camera, y: camera.y + lift };
    for (let z = 6; z <= 14; z += 0.25) {
      const t = (lifted.z - z) / (lifted.z - target.z);
      const y = lifted.y + (target.y - lifted.y) * t;
      expect(y - hill(0, z)).toBeGreaterThanOrEqual(CINEMATIC_SIGHTLINE_CLEARANCE - 0.05);
    }
  });

  it('ignores the grass the player is standing in', () => {
    // Ground rises right at the player's feet only (last 20% of the sightline).
    const atFeet = (_x: number, z: number) => (z < 1.5 ? 1.5 : 0);
    expect(cinematicLensLift({ x: 0, y: 5, z: 10 }, target, atFeet)).toBe(0);
  });

  it('caps the lift and tolerates missing terrain samples', () => {
    const cliff = () => 100;
    expect(cinematicLensLift({ x: 0, y: 0, z: 10 }, target, cliff)).toBe(CINEMATIC_MAX_LIFT);
    expect(cinematicLensLift({ x: 0, y: 6, z: 10 }, target, () => NaN)).toBe(0);
  });
});
