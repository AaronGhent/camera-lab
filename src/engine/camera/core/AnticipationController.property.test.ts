// Feature: camera-system-improvements
// Property 12: Anticipation offset proportional to speed with maximum
// Property 13: Anticipation converges to zero when stopped
// **Validates: Requirements 7.1, 7.3**

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { AnticipationController } from './AnticipationController';
import { DEFAULT_PROFILES, type SettingsProfile } from './SettingsProfile';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Create a deep copy of the exploration profile with optional anticipation overrides. */
function makeProfile(overrides?: Partial<SettingsProfile['anticipation']>): SettingsProfile {
  const base = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  if (overrides) {
    Object.assign(base.anticipation, overrides);
  }
  return base;
}

/** Compute the magnitude of a Vector3Like. */
function magnitude(v: { x: number; y: number; z: number }): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

/** Create a normalized direction from an angle (in the XZ plane). */
function directionFromAngle(angle: number): { x: number; y: number; z: number } {
  return { x: Math.sin(angle), y: 0, z: Math.cos(angle) };
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Movement speed (positive, reasonable range). */
const speedArb = fc.double({ min: 0.1, max: 20, noNaN: true, noDefaultInfinity: true });

/** Pair of speeds where s1 > s2. */
const orderedSpeedPairArb = fc.tuple(
  fc.double({ min: 0.1, max: 20, noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: 0.1, max: 20, noNaN: true, noDefaultInfinity: true }),
).filter(([a, b]) => Math.abs(a - b) > 0.5).map(([a, b]) => a > b ? [a, b] as const : [b, a] as const);

/** Angle in radians for movement direction. */
const angleArb = fc.double({ min: -Math.PI, max: Math.PI, noNaN: true, noDefaultInfinity: true });

/** Anticipation strength (maxOffset) — positive value. */
const strengthArb = fc.double({ min: 0.5, max: 10, noNaN: true, noDefaultInfinity: true });

/** Anticipation full speed — the speed at which offset reaches maximum. */
const fullSpeedArb = fc.double({ min: 2, max: 15, noNaN: true, noDefaultInfinity: true });

/** Interpolation speed — how fast the offset converges. */
const interpSpeedArb = fc.double({ min: 1, max: 20, noNaN: true, noDefaultInfinity: true });

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('AnticipationController Property Tests', () => {
  describe('Property 12: Anticipation offset proportional to speed with maximum', () => {
    it('offset magnitude is always <= anticipationStrength (maxOffset)', () => {
      fc.assert(
        fc.property(speedArb, angleArb, strengthArb, fullSpeedArb, interpSpeedArb, (speed, angle, strength, fullSpeed, interpSpeed) => {
          const profile = makeProfile({
            enableMovementAnticipation: true,
            anticipationStrength: strength,
            anticipationFullSpeed: fullSpeed,
            anticipationInterpSpeed: interpSpeed,
            lateralOnly: false,
          });

          const ctrl = new AnticipationController();
          const direction = directionFromAngle(angle);

          // Advance many frames with large deltaTime to ensure convergence
          let result = { x: 0, y: 0, z: 0 };
          for (let i = 0; i < 200; i++) {
            result = ctrl.update(direction, speed, profile, 1.0);
          }

          const offsetMag = magnitude(result);
          expect(offsetMag).toBeLessThanOrEqual(strength + 1e-6);
        }),
        { numRuns: 100 },
      );
    });

    it('for speeds s1 > s2, offset(s1) >= offset(s2) (monotonicity)', () => {
      fc.assert(
        fc.property(orderedSpeedPairArb, angleArb, strengthArb, fullSpeedArb, interpSpeedArb, ([s1, s2], angle, strength, fullSpeed, interpSpeed) => {
          const profile = makeProfile({
            enableMovementAnticipation: true,
            anticipationStrength: strength,
            anticipationFullSpeed: fullSpeed,
            anticipationInterpSpeed: interpSpeed,
            lateralOnly: false,
          });

          const direction = directionFromAngle(angle);

          // Controller for higher speed s1
          const ctrl1 = new AnticipationController();
          let result1 = { x: 0, y: 0, z: 0 };
          for (let i = 0; i < 200; i++) {
            result1 = ctrl1.update(direction, s1, profile, 1.0);
          }

          // Controller for lower speed s2
          const ctrl2 = new AnticipationController();
          let result2 = { x: 0, y: 0, z: 0 };
          for (let i = 0; i < 200; i++) {
            result2 = ctrl2.update(direction, s2, profile, 1.0);
          }

          const mag1 = magnitude(result1);
          const mag2 = magnitude(result2);

          // Higher speed should produce >= offset than lower speed
          expect(mag1).toBeGreaterThanOrEqual(mag2 - 1e-6);
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('Property 13: Anticipation converges to zero when stopped', () => {
    it('after stopping, offset magnitude decays below epsilon', () => {
      fc.assert(
        fc.property(speedArb, angleArb, strengthArb, fullSpeedArb, interpSpeedArb, (speed, angle, strength, fullSpeed, interpSpeed) => {
          const profile = makeProfile({
            enableMovementAnticipation: true,
            anticipationStrength: strength,
            anticipationFullSpeed: fullSpeed,
            anticipationInterpSpeed: interpSpeed,
            lateralOnly: false,
          });

          const ctrl = new AnticipationController();
          const direction = directionFromAngle(angle);

          // Build up offset by moving
          for (let i = 0; i < 100; i++) {
            ctrl.update(direction, speed, profile, 1.0);
          }

          // Now stop (null direction) and advance many frames
          let result = { x: 0, y: 0, z: 0 };
          for (let i = 0; i < 200; i++) {
            result = ctrl.update(null, 0, profile, 1.0);
          }

          const offsetMag = magnitude(result);
          expect(offsetMag).toBeLessThan(0.01);
        }),
        { numRuns: 100 },
      );
    });
  });
});
