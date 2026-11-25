// Feature: camera-system-improvements
// Property 8: Yaw follow uses shortest path
// Property 9: Yaw follow is idle when stationary
// Property 10: Manual input suspends yaw follow
// Property 11: Pitch follow clamping
// Property 31: Soft constraint reduces input near limits
// **Validates: Requirements 5.2, 5.3, 5.5, 6.2, 23.1, 23.2**

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { RotationFollow } from './RotationFollow';
import { DEFAULT_PROFILES, type SettingsProfile } from './SettingsProfile';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Create a deep copy of the exploration profile with optional overrides. */
function makeProfile(overrides?: Partial<{ rotation: Partial<SettingsProfile['rotation']> }>): SettingsProfile {
  const base = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  if (overrides?.rotation) {
    Object.assign(base.rotation, overrides.rotation);
  }
  return base;
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Azimuth angle in degrees [-360, 360]. */
const azimuthArb = fc.double({ min: -360, max: 360, noNaN: true, noDefaultInfinity: true });

/** Elevation angle in degrees within typical pitch range. */
const elevationArb = fc.double({ min: -60, max: 60, noNaN: true, noDefaultInfinity: true });

/** Movement direction angle in radians [0, 2π). Used to generate a normalized direction vector. */
const directionAngleArb = fc.double({ min: 0, max: Math.PI * 2, noNaN: true, noDefaultInfinity: true });

/** Small positive deltaTime for a single frame. */
const deltaTimeArb = fc.double({ min: 0.001, max: 0.1, noNaN: true, noDefaultInfinity: true });

/** Vertical velocity — can be positive (going up) or negative (falling). */
const verticalVelocityArb = fc.double({ min: -50, max: 50, noNaN: true, noDefaultInfinity: true });

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('RotationFollow Property Tests', () => {
  describe('Property 8: Yaw follow uses shortest path', () => {
    it('angular distance of yaw follow rotation shall never exceed 180° (π radians)', () => {
      fc.assert(
        fc.property(azimuthArb, directionAngleArb, deltaTimeArb, (currentAzimuth, dirAngle, dt) => {
          const movementDirection = {
            x: Math.sin(dirAngle),
            y: 0,
            z: Math.cos(dirAngle),
          };

          // Profile with yaw follow enabled, no angle threshold, no time threshold
          const profile = makeProfile({
            rotation: {
              enableYawFollow: true,
              yawFollowAngleThreshold: 0,
              yawFollowTimeThreshold: 0,
            },
          });

          const rf = new RotationFollow();

          // First call to initialize internal timers (manual input timer starts at Infinity,
          // so yaw follow is immediately active)
          const result = rf.update(
            currentAzimuth,
            0,
            movementDirection,
            0,
            false,
            false,
            profile,
            dt,
          );

          // The change in azimuth should never exceed 180°
          const azimuthChange = Math.abs(result.azimuth - currentAzimuth);
          expect(azimuthChange).toBeLessThanOrEqual(180 + 1e-10);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('Property 9: Yaw follow is idle when stationary', () => {
    it('calling update with isStationary=true returns azimuth unchanged', () => {
      fc.assert(
        fc.property(azimuthArb, elevationArb, directionAngleArb, deltaTimeArb, (azimuth, elevation, dirAngle, dt) => {
          const movementDirection = {
            x: Math.sin(dirAngle),
            y: 0,
            z: Math.cos(dirAngle),
          };

          const profile = makeProfile({
            rotation: {
              enableYawFollow: true,
              yawFollowAngleThreshold: 0,
              yawFollowTimeThreshold: 0,
            },
          });

          const rf = new RotationFollow();

          const result = rf.update(
            azimuth,
            elevation,
            movementDirection,
            0,
            false,
            true, // isStationary = true
            profile,
            dt,
          );

          // Azimuth should be unchanged when stationary
          expect(result.azimuth).toBe(azimuth);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('Property 10: Manual input suspends yaw follow', () => {
    it('providing manual input prevents yaw follow from modifying azimuth for at least the idle timeout', () => {
      fc.assert(
        fc.property(azimuthArb, directionAngleArb, deltaTimeArb, (azimuth, dirAngle, dt) => {
          const movementDirection = {
            x: Math.sin(dirAngle),
            y: 0,
            z: Math.cos(dirAngle),
          };

          const yawFollowTimeThreshold = 1.0; // 1 second idle timeout
          const profile = makeProfile({
            rotation: {
              enableYawFollow: true,
              yawFollowAngleThreshold: 0,
              yawFollowTimeThreshold,
            },
          });

          const rf = new RotationFollow();

          // First call with manual input to set the timer
          rf.update(
            azimuth,
            0,
            movementDirection,
            0,
            true, // hasManualInput = true
            false,
            profile,
            dt,
          );

          // Second call without manual input but with deltaTime less than threshold
          // The accumulated time since manual input = dt (from this call), which is < 1.0
          const result = rf.update(
            azimuth,
            0,
            movementDirection,
            0,
            false, // hasManualInput = false
            false,
            profile,
            dt, // dt is at most 0.1, well below the 1.0 threshold
          );

          // Azimuth should be unchanged because we're still within the idle timeout
          expect(result.azimuth).toBe(azimuth);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('Property 11: Pitch follow clamping', () => {
    it('pitch adjustment never causes elevation to exceed pitch limits', () => {
      fc.assert(
        fc.property(
          elevationArb,
          verticalVelocityArb,
          deltaTimeArb,
          fc.double({ min: -80, max: -10, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: 10, max: 80, noNaN: true, noDefaultInfinity: true }),
          (elevation, verticalVelocity, dt, minPitch, maxPitch) => {
            const profile = makeProfile({
              rotation: {
                enablePitchFollow: true,
                pitchFollowTimeThreshold: 0,
                pitchFollowMinSpeedThreshold: 0,
                minPitch,
                maxPitch,
              },
            });

            const rf = new RotationFollow();

            // Run multiple updates to let pitch follow accumulate
            let currentElevation = elevation;
            for (let i = 0; i < 20; i++) {
              const result = rf.update(
                0,
                currentElevation,
                null,
                verticalVelocity,
                false,
                true, // stationary so yaw doesn't change
                profile,
                dt,
              );
              currentElevation = result.elevation;
            }

            // Elevation must always be within [minPitch, maxPitch]
            expect(currentElevation).toBeGreaterThanOrEqual(minPitch - 1e-10);
            expect(currentElevation).toBeLessThanOrEqual(maxPitch + 1e-10);
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe('Property 31: Soft constraint reduces input near limits', () => {
    /**
     * **Validates: Requirements 23.1, 23.2**
     *
     * For any pitch angle within the soft zone, the effective rotation input
     * shall be less than the raw input, and the reduction shall increase as
     * the angle approaches the hard limit.
     *
     * Strategy: Compare the effective elevation change when the previous position
     * is inside the soft zone vs. outside it. When inside the soft zone and moving
     * toward the limit, the effective delta must be <= the same raw delta applied
     * from outside the soft zone.
     */
    it('within the soft zone, effective elevation change toward the limit is reduced compared to outside the zone', () => {
      const tolerance = 10; // soft zone is 10° before the hard limit
      const minPitch = -60;
      const maxPitch = 60;
      // Soft zone upper boundary: maxPitch - tolerance = 50°

      // Arbitrary for starting position inside the soft zone (50° to 59°)
      const insideSoftZoneArb = fc.double({ min: 50.5, max: 58, noNaN: true, noDefaultInfinity: true });
      // Arbitrary for positive delta pushing toward the max limit
      const positiveDeltaArb = fc.double({ min: 0.5, max: 5, noNaN: true, noDefaultInfinity: true });

      fc.assert(
        fc.property(insideSoftZoneArb, positiveDeltaArb, deltaTimeArb, (startInZone, rawDelta, dt) => {
          const profile = makeProfile({
            rotation: {
              enablePitchConstraints: true,
              pitchConstraintTolerance: tolerance,
              minPitch,
              maxPitch,
              // Disable all follow systems so only soft constraints affect elevation
              enablePitchFollow: false,
              enableYawFollow: false,
              enableCeilingAnticipation: false,
            },
          });

          // ── Test inside soft zone ──
          // First call establishes prevElevation at startInZone
          const rfInZone = new RotationFollow();
          rfInZone.update(0, startInZone, null, 0, false, true, profile, dt);
          // Second call pushes elevation further toward the limit
          const resultInZone = rfInZone.update(0, startInZone + rawDelta, null, 0, false, true, profile, dt);
          const effectiveDeltaInZone = resultInZone.elevation - startInZone;

          // ── Test outside soft zone (well within bounds) ──
          // Start at 20° — far from any limit, no soft constraint applies
          const startOutside = 20;
          const rfOutside = new RotationFollow();
          rfOutside.update(0, startOutside, null, 0, false, true, profile, dt);
          const resultOutside = rfOutside.update(0, startOutside + rawDelta, null, 0, false, true, profile, dt);
          const effectiveDeltaOutside = resultOutside.elevation - startOutside;

          // Outside the soft zone, the delta should pass through unmodified
          // Inside the soft zone, the delta should be reduced
          expect(effectiveDeltaInZone).toBeLessThanOrEqual(effectiveDeltaOutside + 1e-10);
        }),
        { numRuns: 200 },
      );
    });

    it('reduction increases as angle approaches the hard limit (deeper penetration = more reduction)', () => {
      const tolerance = 10;
      const minPitch = -60;
      const maxPitch = 60;
      const rawDelta = 2; // fixed delta for comparison

      // Two positions in the soft zone: one closer to boundary, one closer to limit
      // Soft zone: 50° to 60°
      const nearBoundaryArb = fc.double({ min: 50.5, max: 53, noNaN: true, noDefaultInfinity: true });
      const nearLimitArb = fc.double({ min: 55, max: 58, noNaN: true, noDefaultInfinity: true });

      fc.assert(
        fc.property(nearBoundaryArb, nearLimitArb, deltaTimeArb, (nearBoundary, nearLimit, dt) => {
          const profile = makeProfile({
            rotation: {
              enablePitchConstraints: true,
              pitchConstraintTolerance: tolerance,
              minPitch,
              maxPitch,
              enablePitchFollow: false,
              enableYawFollow: false,
              enableCeilingAnticipation: false,
            },
          });

          // Near boundary (less penetration)
          const rfNearBoundary = new RotationFollow();
          rfNearBoundary.update(0, nearBoundary, null, 0, false, true, profile, dt);
          const resultNearBoundary = rfNearBoundary.update(0, nearBoundary + rawDelta, null, 0, false, true, profile, dt);
          const deltaNearBoundary = resultNearBoundary.elevation - nearBoundary;

          // Near limit (more penetration)
          const rfNearLimit = new RotationFollow();
          rfNearLimit.update(0, nearLimit, null, 0, false, true, profile, dt);
          const resultNearLimit = rfNearLimit.update(0, nearLimit + rawDelta, null, 0, false, true, profile, dt);
          const deltaNearLimit = resultNearLimit.elevation - nearLimit;

          // Deeper penetration should result in more reduction (smaller effective delta)
          expect(deltaNearLimit).toBeLessThanOrEqual(deltaNearBoundary + 1e-10);
        }),
        { numRuns: 200 },
      );
    });
  });
});
