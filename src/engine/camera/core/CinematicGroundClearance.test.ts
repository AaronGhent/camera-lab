import { describe, expect, it } from 'vitest';
import {
  CINEMATIC_GROUND_CLEARANCE,
  CINEMATIC_GROUND_HARD_FLOOR,
  CINEMATIC_GROUND_REST,
  cinematicGroundFloor,
  stepCinematicGroundClearance,
} from './CinematicGroundClearance';

describe('CINEMATIC_GROUND_REST', () => {
  it('starts with no lift and no dolly', () => {
    expect(CINEMATIC_GROUND_REST).toEqual({ lift: 0, dolly: 1 });
    expect(Object.isFrozen(CINEMATIC_GROUND_REST)).toBe(true);
  });
});

describe('stepCinematicGroundClearance', () => {
  it('settles the lift toward a small deficit without pulling back', () => {
    const next = stepCinematicGroundClearance(2, CINEMATIC_GROUND_REST, 1 / 60);
    expect(next.lift).toBeGreaterThan(0);
    expect(next.lift).toBeLessThan(2);
    expect(next.dolly).toBe(1);
  });

  it('caps the lift and starts the dolly on a large deficit', () => {
    const next = stepCinematicGroundClearance(8, CINEMATIC_GROUND_REST, 1 / 60);
    expect(next.lift).toBeGreaterThan(0);
    expect(next.lift).toBeLessThan(4);
    expect(next.dolly).toBeGreaterThan(1);
    expect(next.dolly).toBeLessThanOrEqual(1.25);
  });

  it('decays a lift after the ground drops away', () => {
    const next = stepCinematicGroundClearance(0, { lift: 2, dolly: 1.2 }, 1 / 60);
    expect(next.lift).toBeGreaterThan(0);
    expect(next.lift).toBeLessThan(2);
    expect(next.dolly).toBeGreaterThan(1);
    expect(next.dolly).toBeLessThan(1.2);
  });

  it('is stable for a zero or invalid step', () => {
    expect(stepCinematicGroundClearance(2, CINEMATIC_GROUND_REST, 0)).toEqual(
      CINEMATIC_GROUND_REST,
    );
    expect(stepCinematicGroundClearance(2, CINEMATIC_GROUND_REST, Number.NaN)).toEqual(
      CINEMATIC_GROUND_REST,
    );
  });

  it('treats a non-finite deficit as no deficit', () => {
    expect(stepCinematicGroundClearance(Number.NaN, CINEMATIC_GROUND_REST, 1 / 60)).toEqual(
      CINEMATIC_GROUND_REST,
    );
  });
});

describe('cinematicGroundFloor', () => {
  it('never puts the lens below the hard floor', () => {
    expect(cinematicGroundFloor(1, 5)).toBe(5 + CINEMATIC_GROUND_HARD_FLOOR);
    expect(cinematicGroundFloor(10, 5)).toBe(10);
  });

  it('leaves the camera alone when the ground is unknown', () => {
    expect(cinematicGroundFloor(3, Number.NaN)).toBe(3);
  });

  it('keeps the clearance constant used by the floor', () => {
    expect(CINEMATIC_GROUND_CLEARANCE).toBe(0.6);
    expect(CINEMATIC_GROUND_HARD_FLOOR).toBe(0.2);
  });
});
