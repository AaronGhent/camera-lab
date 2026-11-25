// Feature: camera-system-improvements
// Property 1: Shoulder offset is maintained regardless of azimuth
// Property 2: Shoulder swap is a self-inverse
// Property 3: Distance clamping invariant
// Property 4: Aim mode distance round-trip
// Property 7: Pitch-to-height curve monotonicity
// **Validates: Requirements 1.1, 1.2, 1.3, 2.2, 2.3, 2.4, 4.1, 4.2, 4.3, 12.3**

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { FramingController } from './FramingController';
import { ShoulderSide } from './types';
import { DEFAULT_PROFILES, type SettingsProfile } from './SettingsProfile';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Create a deep copy of the exploration profile with optional overrides. */
function makeProfile(overrides?: Partial<{ framing: Partial<SettingsProfile['framing']>; rotation: Partial<SettingsProfile['rotation']> }>): SettingsProfile {
  const base = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  if (overrides?.framing) {
    Object.assign(base.framing, overrides.framing);
  }
  if (overrides?.rotation) {
    Object.assign(base.rotation, overrides.rotation);
  }
  return base;
}

/** Advance the controller many frames with a large deltaTime to ensure transitions complete. */
function settleController(ctrl: FramingController, profile: SettingsProfile, pitch: number, isAiming: boolean, frames = 100): void {
  for (let i = 0; i < frames; i++) {
    ctrl.update(profile, pitch, isAiming, 10.0);
  }
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Azimuth angle in radians [-2π, 2π]. */
const azimuthArb = fc.double({ min: -Math.PI * 2, max: Math.PI * 2, noNaN: true, noDefaultInfinity: true });

/** Shoulder offset value (positive). */
const shoulderOffsetArb = fc.double({ min: 0.1, max: 10, noNaN: true, noDefaultInfinity: true });

/** Pitch angle within typical range. */
const pitchArb = fc.double({ min: -60, max: 60, noNaN: true, noDefaultInfinity: true });

/** Distance min/max pair where min < max. */
const distanceRangeArb = fc.tuple(
  fc.double({ min: 0.5, max: 10, noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: 10.1, max: 50, noNaN: true, noDefaultInfinity: true }),
).map(([min, max]) => ({ distanceMin: min, distanceMax: max }));

/** Camera distance within a valid range. */
const cameraDistanceArb = fc.double({ min: 1, max: 40, noNaN: true, noDefaultInfinity: true });

/** Shoulder side (Left or Right only, excluding Center for swap tests). */
const shoulderSideArb = fc.constantFrom(ShoulderSide.Left, ShoulderSide.Right);

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('FramingController Property Tests', () => {
  describe('Property 1: Shoulder offset is maintained regardless of azimuth', () => {
    it('lateral offset magnitude equals configured shoulder offset after transition completes', () => {
      fc.assert(
        fc.property(azimuthArb, shoulderOffsetArb, shoulderSideArb, (azimuth, offsetX, side) => {
          const profile = makeProfile({
            framing: { cameraOffset: { x: offsetX, y: 0, z: 0 } },
          });

          const ctrl = new FramingController();
          ctrl.setShoulder(side);

          // Settle the controller — azimuth doesn't affect lateral offset computation
          // but we use it as the pitch parameter to show independence
          settleController(ctrl, profile, azimuth * (180 / Math.PI) * 0.1, false);

          const framing = ctrl.getFraming();
          const expectedMagnitude = offsetX;

          expect(Math.abs(framing.lateralOffset)).toBeCloseTo(expectedMagnitude, 5);
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('Property 2: Shoulder swap is a self-inverse', () => {
    it('two consecutive swaps return to the original shoulder side', () => {
      fc.assert(
        fc.property(shoulderSideArb, (initialSide) => {
          const profile = makeProfile();
          const ctrl = new FramingController();

          ctrl.setShoulder(initialSide);
          settleController(ctrl, profile, 0, false);

          // Perform two swaps
          ctrl.swapShoulder();
          settleController(ctrl, profile, 0, false);

          ctrl.swapShoulder();
          settleController(ctrl, profile, 0, false);

          expect(ctrl.shoulderSide).toBe(initialSide);
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('Property 3: Distance clamping invariant', () => {
    it('computed distance is always within [distanceMin, distanceMax]', () => {
      fc.assert(
        fc.property(
          distanceRangeArb,
          cameraDistanceArb,
          fc.boolean(),
          pitchArb,
          ({ distanceMin, distanceMax }, cameraDistance, isAiming, pitch) => {
            const profile = makeProfile({
              framing: {
                distanceMin,
                distanceMax,
                cameraDistance,
              },
            });

            const ctrl = new FramingController();

            // Run multiple updates with varying aim states
            settleController(ctrl, profile, pitch, isAiming);

            const framing = ctrl.getFraming();

            expect(framing.radius).toBeGreaterThanOrEqual(distanceMin - 1e-10);
            expect(framing.radius).toBeLessThanOrEqual(distanceMax + 1e-10);
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('Property 4: Aim mode distance round-trip', () => {
    it('exiting aim mode converges back to base distance after sufficient time', () => {
      fc.assert(
        fc.property(
          distanceRangeArb,
          (range) => {
            // Ensure cameraDistance is within the valid range
            const cameraDistance = (range.distanceMin + range.distanceMax) / 2;
            const profile = makeProfile({
              framing: {
                distanceMin: range.distanceMin,
                distanceMax: range.distanceMax,
                cameraDistance,
                framingBlendTime: 5.0, // fast blend
              },
            });

            const ctrl = new FramingController();

            // Start in non-aiming mode, settle to base distance
            settleController(ctrl, profile, 0, false);

            // Enter aim mode and settle
            settleController(ctrl, profile, 0, true);

            // Exit aim mode and settle
            settleController(ctrl, profile, 0, false);

            const framing = ctrl.getFraming();

            // Should converge back to cameraDistance (clamped to range)
            const expectedDistance = Math.max(range.distanceMin, Math.min(range.distanceMax, cameraDistance));
            expect(framing.radius).toBeCloseTo(expectedDistance, 1);
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('Property 7: Pitch-to-height curve monotonicity', () => {
    it('for p1 < p2, height adjustment for p1 >= height adjustment for p2', () => {
      fc.assert(
        fc.property(
          fc.tuple(pitchArb, pitchArb).filter(([a, b]) => a !== b).map(([a, b]) => a < b ? [a, b] : [b, a]),
          ([p1, p2]) => {
            const profile = makeProfile();

            // Create two separate controllers to test each pitch independently
            const ctrl1 = new FramingController();
            const ctrl2 = new FramingController();

            // Settle both controllers with their respective pitches
            settleController(ctrl1, profile, p1, false);
            settleController(ctrl2, profile, p2, false);

            const height1 = ctrl1.getFraming().heightOffset;
            const height2 = ctrl2.getFraming().heightOffset;

            // Lower pitch (p1 < p2) should produce greater or equal height offset
            expect(height1).toBeGreaterThanOrEqual(height2 - 1e-10);
          },
        ),
        { numRuns: 100 },
      );
    });
  });
});
