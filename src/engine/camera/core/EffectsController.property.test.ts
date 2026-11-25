// Feature: camera-system-improvements
// Property 5: FOV clamping invariant
// Property 6: Speed-FOV monotonicity
// Property 15: Camera shake decay
// Property 16: Combined shake clamping
// **Validates: Requirements 3.2, 3.3, 3.4, 9.1, 9.2, 9.3, 9.4**

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { EffectsController } from './EffectsController';
import { DEFAULT_PROFILES, type SettingsProfile } from './SettingsProfile';
import type { ShakeParams } from './types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Create a deep copy of the exploration profile with optional overrides. */
function makeProfile(overrides?: {
  speedEffects?: Partial<SettingsProfile['speedEffects']>;
  shake?: Partial<SettingsProfile['shake']>;
}): SettingsProfile {
  const base = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  if (overrides?.speedEffects) {
    Object.assign(base.speedEffects, overrides.speedEffects);
  }
  if (overrides?.shake) {
    Object.assign(base.shake, overrides.shake);
  }
  return base;
}

/** Advance the controller many frames to let interpolation settle. */
function settleController(
  ctrl: EffectsController,
  profile: SettingsProfile,
  speed: number,
  pitch: number = 0,
  frames: number = 200,
  dt: number = 1.0,
): { fovDelta: number; distanceDelta: number; shakeOffset: { x: number; y: number; z: number } } {
  let result = ctrl.update(profile, speed, pitch, dt);
  for (let i = 1; i < frames; i++) {
    result = ctrl.update(profile, speed, pitch, dt);
  }
  return result;
}

/** Compute the magnitude of a 3D vector. */
function magnitude(v: { x: number; y: number; z: number }): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Speed value in a reasonable range. */
const speedArb = fc.double({ min: 0, max: 30, noNaN: true, noDefaultInfinity: true });

/** FOV range where minFov < maxFov, both positive. */
const fovRangeArb = fc.tuple(
  fc.double({ min: 0, max: 5, noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: 5.1, max: 20, noNaN: true, noDefaultInfinity: true }),
).map(([min, max]) => ({ minFov: min, maxFov: max }));

/** Speed range where minSpeed < maxSpeed. */
const speedRangeArb = fc.tuple(
  fc.double({ min: 0.5, max: 5, noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: 5.1, max: 20, noNaN: true, noDefaultInfinity: true }),
).map(([min, max]) => ({ speedModifierMinSpeed: min, speedModifierMaxSpeed: max }));

/** Shake params with positive amplitude and decay rate. */
const shakeParamsArb: fc.Arbitrary<ShakeParams> = fc.record({
  amplitude: fc.double({ min: 0.1, max: 5.0, noNaN: true, noDefaultInfinity: true }),
  frequency: fc.double({ min: 0.5, max: 20.0, noNaN: true, noDefaultInfinity: true }),
  decayRate: fc.double({ min: 0.5, max: 10.0, noNaN: true, noDefaultInfinity: true }),
  duration: fc.double({ min: 1.0, max: 10.0, noNaN: true, noDefaultInfinity: true }),
  axisMask: fc.record({
    x: fc.boolean(),
    y: fc.boolean(),
    z: fc.boolean(),
  }).filter(mask => mask.x || mask.y || mask.z), // At least one axis enabled
});

/** Max displacement for shake clamping tests. */
const maxDisplacementArb = fc.double({ min: 0.1, max: 2.0, noNaN: true, noDefaultInfinity: true });

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('EffectsController Property Tests', () => {
  describe('Property 5: FOV clamping invariant', () => {
    it('for any speed, the settled fovDelta is always within [minFov, maxFov]', () => {
      fc.assert(
        fc.property(speedArb, fovRangeArb, speedRangeArb, (speed, fovRange, speedRange) => {
          const profile = makeProfile({
            speedEffects: {
              modifyFov: true,
              minFov: fovRange.minFov,
              maxFov: fovRange.maxFov,
              speedModifierMinSpeed: speedRange.speedModifierMinSpeed,
              speedModifierMaxSpeed: speedRange.speedModifierMaxSpeed,
              fovInterpSpeed: 10.0, // Fast interp for settling
            },
          });

          const ctrl = new EffectsController();
          const result = settleController(ctrl, profile, speed);

          // FOV delta must be within [minFov, maxFov]
          expect(result.fovDelta).toBeGreaterThanOrEqual(fovRange.minFov - 1e-6);
          expect(result.fovDelta).toBeLessThanOrEqual(fovRange.maxFov + 1e-6);
        }),
        { numRuns: 200 },
      );
    });
  });

  describe('Property 6: Speed-FOV monotonicity', () => {
    it('for s1 > s2 both above minSpeed, fovDelta(s1) >= fovDelta(s2)', () => {
      fc.assert(
        fc.property(
          speedRangeArb,
          fovRangeArb,
          fc.tuple(
            fc.double({ min: 0.01, max: 15, noNaN: true, noDefaultInfinity: true }),
            fc.double({ min: 0.01, max: 15, noNaN: true, noDefaultInfinity: true }),
          ).filter(([a, b]) => a !== b),
          (speedRange, fovRange, [rawS1, rawS2]) => {
            // Ensure both speeds are above minSpeed
            const minSpeed = speedRange.speedModifierMinSpeed;
            const s1 = Math.max(rawS1, rawS2) + minSpeed;
            const s2 = Math.min(rawS1, rawS2) + minSpeed;

            const profile = makeProfile({
              speedEffects: {
                modifyFov: true,
                minFov: fovRange.minFov,
                maxFov: fovRange.maxFov,
                speedModifierMinSpeed: speedRange.speedModifierMinSpeed,
                speedModifierMaxSpeed: speedRange.speedModifierMaxSpeed,
                fovInterpSpeed: 10.0,
              },
            });

            // Controller for s1
            const ctrl1 = new EffectsController();
            const result1 = settleController(ctrl1, profile, s1);

            // Controller for s2
            const ctrl2 = new EffectsController();
            const result2 = settleController(ctrl2, profile, s2);

            // s1 > s2 → fovDelta(s1) >= fovDelta(s2)
            expect(result1.fovDelta).toBeGreaterThanOrEqual(result2.fovDelta - 1e-6);
          },
        ),
        { numRuns: 200 },
      );
    });
  });

  describe('Property 15: Camera shake decay', () => {
    it('shake envelope at t2 > t1 is less than or equal to envelope at t1', () => {
      fc.assert(
        fc.property(
          shakeParamsArb,
          fc.integer({ min: 0, max: 10 }),
          fc.integer({ min: 1, max: 10 }),
          (params, n1, nDelta) => {
            // Compare at equivalent oscillation phase by choosing times at peaks
            // of the sine wave. sin(2π * freq * t) = 1 when t = (0.25 + n) / freq.
            // At these peaks, displacement = amplitude * exp(-decayRate * t) * 1.
            //
            // We use a SINGLE controller to ensure the same random seed is used,
            // advancing from t1 to t2 (both at sine peaks, integer periods apart).
            const period = 1.0 / params.frequency;
            const t1 = (0.25 + n1) * period;       // peak at cycle n1
            const t2 = (0.25 + n1 + nDelta) * period; // peak at cycle n1 + nDelta

            // Ensure both times are within duration
            if (t1 <= 0 || t2 >= params.duration) return;

            const profile = makeProfile({
              shake: { shakeMaxDisplacement: 1000, enableIdleShake: false, enableMovementShake: false }, // Large max so clamping doesn't interfere; disable ambient shake
            });

            const ctrl = new EffectsController();
            ctrl.addShake(params);

            // Advance to t1 in a single step and record magnitude
            const result1 = ctrl.update(profile, 0, 0, t1);
            const mag1 = magnitude(result1.shakeOffset);

            // Advance from t1 to t2 (difference is nDelta full periods)
            const dt = t2 - t1;
            const result2 = ctrl.update(profile, 0, 0, dt);
            const mag2 = magnitude(result2.shakeOffset);

            // At equivalent phase (both at sin peaks), magnitude at t2 <= magnitude at t1
            // due to exponential decay of the envelope
            expect(mag2).toBeLessThanOrEqual(mag1 + 1e-10);
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  describe('Property 16: Combined shake clamping', () => {
    it('total combined displacement never exceeds shakeMaxDisplacement', () => {
      fc.assert(
        fc.property(
          fc.array(shakeParamsArb, { minLength: 2, maxLength: 6 }),
          maxDisplacementArb,
          fc.integer({ min: 1, max: 50 }),
          (shakeList, maxDisplacement, frameCount) => {
            const profile = makeProfile({
              shake: { shakeMaxDisplacement: maxDisplacement },
            });

            const ctrl = new EffectsController();

            // Add all shakes simultaneously
            for (const params of shakeList) {
              ctrl.addShake(params);
            }

            // Advance multiple frames and verify clamping each frame
            const dt = 0.016; // ~60fps
            for (let i = 0; i < frameCount; i++) {
              const result = ctrl.update(profile, 0, 0, dt);
              const mag = magnitude(result.shakeOffset);

              // Combined displacement must never exceed shakeMaxDisplacement
              expect(mag).toBeLessThanOrEqual(maxDisplacement + 1e-6);
            }
          },
        ),
        { numRuns: 100 },
      );
    });
  });
});


// Property 37: Speed-distance monotonicity
// **Validates: Requirements 31.1, 31.2**

describe('EffectsController Property Tests (Extended)', () => {
  describe('Property 37: Speed-distance monotonicity', () => {
    it('for s1 > s2 both above threshold, distanceDelta(s1) >= distanceDelta(s2)', () => {
      fc.assert(
        fc.property(
          speedRangeArb,
          fc.tuple(
            fc.double({ min: 0.01, max: 15, noNaN: true, noDefaultInfinity: true }),
            fc.double({ min: 0.01, max: 15, noNaN: true, noDefaultInfinity: true }),
          ).filter(([a, b]) => a !== b),
          fc.double({ min: 0, max: 2, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: 2.1, max: 8, noNaN: true, noDefaultInfinity: true }),
          (speedRange, [rawS1, rawS2], minDist, maxDist) => {
            // Ensure both speeds are above minSpeed
            const minSpeed = speedRange.speedModifierMinSpeed;
            const s1 = Math.max(rawS1, rawS2) + minSpeed;
            const s2 = Math.min(rawS1, rawS2) + minSpeed;

            const profile = makeProfile({
              speedEffects: {
                modifyCameraDistance: true,
                minCameraDistance: minDist,
                maxCameraDistance: maxDist,
                speedModifierMinSpeed: speedRange.speedModifierMinSpeed,
                speedModifierMaxSpeed: speedRange.speedModifierMaxSpeed,
                cameraDistanceInterpSpeed: 10.0,
              },
            });

            // Controller for s1 — settle to steady state
            const ctrl1 = new EffectsController();
            const result1 = settleController(ctrl1, profile, s1);

            // Controller for s2 — settle to steady state
            const ctrl2 = new EffectsController();
            const result2 = settleController(ctrl2, profile, s2);

            // s1 > s2 → distanceDelta(s1) >= distanceDelta(s2)
            expect(result1.distanceDelta).toBeGreaterThanOrEqual(result2.distanceDelta - 1e-6);
          },
        ),
        { numRuns: 200 },
      );
    });
  });
});
