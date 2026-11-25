// Feature: camera-system-improvements
// Property 14: Focus lock-on range boundary
// **Validates: Requirements 8.3**

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { FocusSystem } from './FocusSystem';
import { DEFAULT_PROFILES, type SettingsProfile } from './SettingsProfile';
import type { FocusTarget, Vector3Like } from './types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function createTarget(pos: Vector3Like, valid = true): FocusTarget {
  return {
    id: 'target-1',
    getPosition: () => pos,
    isValid: () => valid,
  };
}

/** Create a deep copy of the exploration profile with optional focus overrides. */
function makeProfile(overrides?: Partial<SettingsProfile['focus']>): SettingsProfile {
  const base = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  if (overrides) {
    Object.assign(base.focus, overrides);
  }
  return base;
}

/** Compute Euclidean distance between two Vector3Like positions. */
function distance(a: Vector3Like, b: Vector3Like): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** A finite 3D position within reasonable game-world bounds. */
const positionArb = fc.record({
  x: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
  y: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
  z: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
});

/** A positive autoClearDistance value. */
const autoClearDistanceArb = fc.double({ min: 1, max: 100, noNaN: true, noDefaultInfinity: true });

/** A unit direction vector (normalized). */
const directionArb = fc.tuple(
  fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: -1, max: 1, noNaN: true, noDefaultInfinity: true }),
).filter(([x, y, z]) => {
  const len = Math.sqrt(x * x + y * y + z * z);
  return len > 0.01;
}).map(([x, y, z]) => {
  const len = Math.sqrt(x * x + y * y + z * z);
  return { x: x / len, y: y / len, z: z / len };
});

/** A factor > 1 to place target beyond autoClearDistance. */
const beyondFactorArb = fc.double({ min: 1.01, max: 5.0, noNaN: true, noDefaultInfinity: true });

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('FocusSystem — Property 14: Focus lock-on range boundary', () => {
  it('releases lock when target distance exceeds autoClearDistance', () => {
    fc.assert(
      fc.property(
        positionArb,
        directionArb,
        autoClearDistanceArb,
        beyondFactorArb,
        (playerPos, dir, autoClearDist, beyondFactor) => {
          const focusSystem = new FocusSystem();

          // Create a profile with the generated autoClearDistance
          const profile = makeProfile({
            autoClearByDistance: true,
            autoClearDistance: autoClearDist,
          });

          // Place initial target within range (at half the autoClearDistance)
          const withinDist = autoClearDist * 0.4;
          const nearTarget = createTarget({
            x: playerPos.x + dir.x * withinDist,
            y: playerPos.y + dir.y * withinDist,
            z: playerPos.z + dir.z * withinDist,
          });

          // Lock on to the near target
          const locked = focusSystem.tryLockOn(playerPos, [nearTarget], profile);
          expect(locked).toBe(true);
          expect(focusSystem.isLocked).toBe(true);

          // Now create a target beyond autoClearDistance
          const farDist = autoClearDist * beyondFactor;
          const farTarget = createTarget({
            x: playerPos.x + dir.x * farDist,
            y: playerPos.y + dir.y * farDist,
            z: playerPos.z + dir.z * farDist,
          });

          // Replace the lock target by releasing and re-locking to the far target
          // (simulating target movement beyond range)
          // Instead, we directly test the update() path:
          // The FocusSystem checks distance in update(), so we need the locked target
          // to report a position beyond range.

          // Release and lock onto a mutable target
          focusSystem.releaseLock();

          // Create a mutable target that starts within range then "moves" beyond
          let currentPos: Vector3Like = {
            x: playerPos.x + dir.x * withinDist,
            y: playerPos.y + dir.y * withinDist,
            z: playerPos.z + dir.z * withinDist,
          };
          const mutableTarget: FocusTarget = {
            id: 'target-mutable',
            getPosition: () => currentPos,
            isValid: () => true,
          };

          // Lock on while target is within range
          const locked2 = focusSystem.tryLockOn(playerPos, [mutableTarget], profile);
          expect(locked2).toBe(true);
          expect(focusSystem.isLocked).toBe(true);

          // Move target beyond autoClearDistance
          currentPos = {
            x: playerPos.x + dir.x * farDist,
            y: playerPos.y + dir.y * farDist,
            z: playerPos.z + dir.z * farDist,
          };

          // Verify the target is actually beyond autoClearDistance
          const actualDist = distance(playerPos, currentPos);
          expect(actualDist).toBeGreaterThan(autoClearDist);

          // Call update — should release the lock
          const result = focusSystem.update(playerPos, profile, 0.016);
          expect(result).toBeNull();
          expect(focusSystem.isLocked).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('maintains lock when target distance is within autoClearDistance', () => {
    fc.assert(
      fc.property(
        positionArb,
        directionArb,
        autoClearDistanceArb,
        fc.double({ min: 0.1, max: 0.95, noNaN: true, noDefaultInfinity: true }),
        (playerPos, dir, autoClearDist, withinFactor) => {
          const focusSystem = new FocusSystem();

          const profile = makeProfile({
            autoClearByDistance: true,
            autoClearDistance: autoClearDist,
          });

          // Place target within range
          const targetDist = autoClearDist * withinFactor;
          const target = createTarget({
            x: playerPos.x + dir.x * targetDist,
            y: playerPos.y + dir.y * targetDist,
            z: playerPos.z + dir.z * targetDist,
          });

          // Lock on
          const locked = focusSystem.tryLockOn(playerPos, [target], profile);
          expect(locked).toBe(true);
          expect(focusSystem.isLocked).toBe(true);

          // Update — should remain locked since target is within range
          const result = focusSystem.update(playerPos, profile, 0.016);
          expect(result).not.toBeNull();
          expect(focusSystem.isLocked).toBe(true);
        },
      ),
      { numRuns: 200 },
    );
  });
});


// ─── Property 32: Soft lock weight blends between follow and lock ────────────
// **Validates: Requirements 25.1, 25.2**

describe('FocusSystem — Property 32: Soft lock weight blends between follow and lock', () => {
  it('in soft lock mode, returned azimuth/elevation is between follow and lock angles proportional to weight', () => {
    fc.assert(
      fc.property(
        positionArb,
        directionArb,
        fc.double({ min: 0.01, max: 0.99, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: -180, max: 180, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: -80, max: 80, noNaN: true, noDefaultInfinity: true }),
        (playerPos, dir, softWeight, currentAzimuth, currentElevation) => {
          const focusSystem = new FocusSystem();

          // Place target at a known position within range
          const targetDist = 5;
          const targetPos: Vector3Like = {
            x: playerPos.x + dir.x * targetDist,
            y: playerPos.y + dir.y * targetDist,
            z: playerPos.z + dir.z * targetDist,
          };

          const profile = makeProfile({
            focusMode: 'soft',
            autoClearByDistance: true,
            autoClearDistance: 50,
            softReturnSpeed: softWeight,
            transitionDuration: 0,
          });

          const target = createTarget(targetPos);

          // Lock on
          const locked = focusSystem.tryLockOn(playerPos, [target], profile);
          expect(locked).toBe(true);

          // Update with current camera angles
          const result = focusSystem.update(playerPos, profile, 0.016, currentAzimuth, currentElevation);
          expect(result).not.toBeNull();

          if (result) {
            // Compute expected lock angles
            const dx = targetPos.x - playerPos.x;
            const dy = targetPos.y - playerPos.y;
            const dz = targetPos.z - playerPos.z;
            const lockAzimuth = Math.atan2(dx, dz) * (180 / Math.PI);
            const horizontalDist = Math.sqrt(dx * dx + dz * dz);
            const lockElevation = Math.atan2(dy, horizontalDist) * (180 / Math.PI);

            // Expected blended values
            const expectedAzimuth = currentAzimuth + (lockAzimuth - currentAzimuth) * softWeight;
            const expectedElevation = currentElevation + (lockElevation - currentElevation) * softWeight;

            // The result should match the linear blend
            expect(result.azimuth).toBeCloseTo(expectedAzimuth, 5);
            expect(result.elevation).toBeCloseTo(expectedElevation, 5);

            // Verify the result is between follow and lock (or equal to one if weight is 0 or 1)
            // For weight in (0,1), the result should be strictly between the two
            // (unless follow and lock are the same angle)
            if (Math.abs(lockAzimuth - currentAzimuth) > 0.01) {
              const minAz = Math.min(currentAzimuth, lockAzimuth);
              const maxAz = Math.max(currentAzimuth, lockAzimuth);
              // The blended value should be between min and max (inclusive)
              expect(result.azimuth).toBeGreaterThanOrEqual(minAz - 0.001);
              expect(result.azimuth).toBeLessThanOrEqual(maxAz + 0.001);
            }
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('soft lock returns null when manual input is active (override)', () => {
    fc.assert(
      fc.property(
        positionArb,
        directionArb,
        (playerPos, dir) => {
          const focusSystem = new FocusSystem();

          const targetDist = 5;
          const targetPos: Vector3Like = {
            x: playerPos.x + dir.x * targetDist,
            y: playerPos.y + dir.y * targetDist,
            z: playerPos.z + dir.z * targetDist,
          };

          const profile = makeProfile({
            focusMode: 'soft',
            autoClearByDistance: true,
            autoClearDistance: 50,
            softReturnSpeed: 0.5,
            transitionDuration: 0,
          });

          const target = createTarget(targetPos);
          focusSystem.tryLockOn(playerPos, [target], profile);

          // Set manual input active
          focusSystem.setManualInputActive(true);

          // Update should return null (manual override)
          const result = focusSystem.update(playerPos, profile, 0.016, 0, 0);
          expect(result).toBeNull();

          // Lock should still be active
          expect(focusSystem.isLocked).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});

// ─── Property 33: Visibility timeout releases lock ───────────────────────────
// **Validates: Requirements 28.1, 28.2**

describe('FocusSystem — Property 33: Visibility timeout releases lock', () => {
  it('releases lock when LOS blocked for longer than autoClearVisibilityDelay', () => {
    fc.assert(
      fc.property(
        positionArb,
        directionArb,
        fc.double({ min: 0.1, max: 5.0, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 1.1, max: 3.0, noNaN: true, noDefaultInfinity: true }),
        (playerPos, dir, visibilityDelay, beyondFactor) => {
          const focusSystem = new FocusSystem();

          const targetDist = 5;
          const targetPos: Vector3Like = {
            x: playerPos.x + dir.x * targetDist,
            y: playerPos.y + dir.y * targetDist,
            z: playerPos.z + dir.z * targetDist,
          };

          const profile = makeProfile({
            focusMode: 'hard',
            autoClearByDistance: false,
            autoClearDistance: 100,
            autoClearByVisibility: true,
            autoClearVisibilityDelay: visibilityDelay,
            transitionDuration: 0,
          });

          const target = createTarget(targetPos);
          focusSystem.tryLockOn(playerPos, [target], profile);
          expect(focusSystem.isLocked).toBe(true);

          // Set LOS blocked
          focusSystem.setLineOfSight(false);

          // Simulate time passing beyond the visibility delay
          const totalTime = visibilityDelay * beyondFactor;
          const dt = 0.016;
          const steps = Math.ceil(totalTime / dt);

          for (let i = 0; i < steps; i++) {
            const result = focusSystem.update(playerPos, profile, dt);
            if (result === null && !focusSystem.isLocked) {
              // Lock was released due to visibility timeout
              break;
            }
          }

          // After exceeding the visibility delay, lock should be released
          expect(focusSystem.isLocked).toBe(false);
        },
      ),
      { numRuns: 200 },
    );
  });

  it('does NOT release lock when LOS is briefly blocked (within grace period)', () => {
    fc.assert(
      fc.property(
        positionArb,
        directionArb,
        fc.double({ min: 1.0, max: 5.0, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.01, max: 0.45, noNaN: true, noDefaultInfinity: true }),
        (playerPos, dir, visibilityDelay, graceFraction) => {
          const focusSystem = new FocusSystem();

          const targetDist = 5;
          const targetPos: Vector3Like = {
            x: playerPos.x + dir.x * targetDist,
            y: playerPos.y + dir.y * targetDist,
            z: playerPos.z + dir.z * targetDist,
          };

          const profile = makeProfile({
            focusMode: 'hard',
            autoClearByDistance: false,
            autoClearDistance: 100,
            autoClearByVisibility: true,
            autoClearVisibilityDelay: visibilityDelay,
            transitionDuration: 0,
          });

          const target = createTarget(targetPos);
          focusSystem.tryLockOn(playerPos, [target], profile);
          expect(focusSystem.isLocked).toBe(true);

          // Block LOS for a brief time (less than grace period = half of visibilityDelay)
          focusSystem.setLineOfSight(false);
          const briefTime = visibilityDelay * graceFraction; // Always less than half
          const dt = 0.016;
          const steps = Math.ceil(briefTime / dt);

          for (let i = 0; i < steps; i++) {
            focusSystem.update(playerPos, profile, dt);
          }

          // Lock should still be active (brief occlusion within grace period)
          expect(focusSystem.isLocked).toBe(true);

          // Restore LOS
          focusSystem.setLineOfSight(true);

          // Update once more — should still be locked
          const result = focusSystem.update(playerPos, profile, dt);
          expect(result).not.toBeNull();
          expect(focusSystem.isLocked).toBe(true);
        },
      ),
      { numRuns: 200 },
    );
  });
});
