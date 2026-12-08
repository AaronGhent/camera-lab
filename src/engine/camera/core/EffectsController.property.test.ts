// Feature: camera-system-improvements
// Property 5: FOV clamping invariant
// Property 6: Speed-FOV monotonicity
// Property 15: Camera shake decay
// Property 16: Combined shake clamping
// **Validates: Requirements 3.2, 3.3, 3.4, 9.1, 9.2, 9.3, 9.4**

import { describe, it, expect, vi } from 'vitest';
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

            // Controller for s1: settle to steady state
            const ctrl1 = new EffectsController();
            const result1 = settleController(ctrl1, profile, s1);

            // Controller for s2: settle to steady state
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

describe('EffectsController shake axisMask defaults', () => {
  const noAmbient = makeProfile({
    shake: { shakeMaxDisplacement: 1000, enableIdleShake: false, enableMovementShake: false },
  });

  /** Params without a mask. */
  const shakeBaseArb = fc.record({
    amplitude: fc.double({ min: 0.1, max: 5.0, noNaN: true, noDefaultInfinity: true }),
    frequency: fc.double({ min: 0.5, max: 20.0, noNaN: true, noDefaultInfinity: true }),
    decayRate: fc.double({ min: 0.5, max: 10.0, noNaN: true, noDefaultInfinity: true }),
    duration: fc.double({ min: 1.0, max: 10.0, noNaN: true, noDefaultInfinity: true }),
  });

  /** A mask that may leave out any axis. */
  const partialMaskArb = fc.record({
    x: fc.option(fc.boolean(), { nil: undefined }),
    y: fc.option(fc.boolean(), { nil: undefined }),
    z: fc.option(fc.boolean(), { nil: undefined }),
  });

  /**
   * Step a fresh controller through 20 frames and copy each offset.
   * The shake seed comes from Math.random, so fix it to make two runs comparable.
   */
  function offsetsFor(params: ShakeParams): { x: number; y: number; z: number }[] {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.25);
    try {
      const ctrl = new EffectsController();
      ctrl.addShake(params);
      const frames: { x: number; y: number; z: number }[] = [];
      for (let i = 0; i < 20; i++) {
        frames.push({ ...ctrl.update(noAmbient, 0, 0, 0.016).shakeOffset });
      }
      return frames;
    } finally {
      random.mockRestore();
    }
  }

  it('treats an omitted axisMask as all three axes enabled', () => {
    fc.assert(
      fc.property(shakeBaseArb, (base) => {
        expect(offsetsFor(base)).toEqual(
          offsetsFor({ ...base, axisMask: { x: true, y: true, z: true } }),
        );
      }),
      { numRuns: 100 },
    );
  });

  it('enables each axis the mask leaves out', () => {
    fc.assert(
      fc.property(shakeBaseArb, partialMaskArb, (base, partial) => {
        const resolved = { x: partial.x ?? true, y: partial.y ?? true, z: partial.z ?? true };
        expect(offsetsFor({ ...base, axisMask: partial })).toEqual(
          offsetsFor({ ...base, axisMask: resolved }),
        );
      }),
      { numRuns: 100 },
    );
  });

  it('moves the camera when the mask is omitted', () => {
    const frames = offsetsFor({ amplitude: 1, frequency: 5, decayRate: 1, duration: 2 });
    const peak = Math.max(...frames.map(magnitude));
    expect(peak).toBeGreaterThan(0.01);
  });

  it('still leaves every axis still when each one is explicitly false', () => {
    const frames = offsetsFor({
      amplitude: 1,
      frequency: 5,
      decayRate: 1,
      duration: 2,
      axisMask: { x: false, y: false, z: false },
    });
    expect(Math.max(...frames.map(magnitude))).toBe(0);
  });
});

// ─── Golden output with the body mount disabled ──────────────────────────────
//
// These values were recorded from EffectsController before the body mount existed.
// With `bodyMount.enabled` false (the default), the controller must reproduce them.

const GOLDEN_FRAMES = 300;
const GOLDEN_DT = 1 / 60;
const GOLDEN_DIGEST = 'ee4aac9a';

interface GoldenFrame {
  fovDelta: number;
  distanceDelta: number;
  x: number;
  y: number;
  z: number;
}

/** A speed ramp, a slow pitch sweep and two shakes with fixed seeds. */
function runGoldenSequence(): GoldenFrame[] {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.25);
  try {
    const profile = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
    profile.speedEffects.modifyCameraDistance = true;
    profile.pitchEffects.enablePitchDistanceModifier = true;
    const ctrl = new EffectsController();
    const frames: GoldenFrame[] = [];
    for (let i = 0; i < GOLDEN_FRAMES; i++) {
      const t = i * GOLDEN_DT;
      if (i === 40) {
        ctrl.addShake({ amplitude: 0.2, frequency: 5, decayRate: 1, duration: 2, axisMask: { x: true, y: false } });
      }
      if (i === 150) ctrl.addShake({ amplitude: 0.4, frequency: 12, decayRate: 3, duration: 1.2 });
      const speed = t < 2 ? 4 * t : 8 + 3 * Math.sin(t);
      const pitch = ((-20 + 25 * Math.sin(0.7 * t)) * Math.PI) / 180;
      const r = ctrl.update(profile, speed, pitch, GOLDEN_DT);
      frames.push({
        fovDelta: r.fovDelta,
        distanceDelta: r.distanceDelta,
        x: r.shakeOffset.x,
        y: r.shakeOffset.y,
        z: r.shakeOffset.z,
      });
    }
    return frames;
  } finally {
    random.mockRestore();
  }
}

/** FNV-1a over the shortest exact text of every output value, so any bit-level change shows. */
function goldenDigest(frames: GoldenFrame[]): string {
  let hash = 0x811c9dc5;
  for (const frame of frames) {
    for (const value of [frame.fovDelta, frame.distanceDelta, frame.x, frame.y, frame.z]) {
      const text = value.toPrecision(17);
      for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
      hash = Math.imul(hash ^ 0x2c, 0x01000193) >>> 0;
    }
  }
  return hash.toString(16).padStart(8, '0');
}

const GOLDEN_SAMPLES: Array<[number, GoldenFrame]> = [
  [0, { fovDelta: 0, distanceDelta: 0.2222222222222222, x: 0.0002510335299969465, y: 0.0029322164189310176, z: -0.000126511924124217 }],
  [1, { fovDelta: 0, distanceDelta: 0.4263889624051924, x: 0.0005003062401483069, y: 0.0028688710151204186, z: -0.00037687844529926483 }],
  [39, { fovDelta: 0, distanceDelta: 1.8898310206648286, x: -0.0011811668021254101, y: -0.002576100360803206, z: 0.0011449803100087672 }],
  [40, { fovDelta: 0, distanceDelta: 1.8610889857993957, x: 0.022205834302102496, y: -0.0022818943552511185, z: 0.07830807528519779 }],
  [41, { fovDelta: 0, distanceDelta: 1.8313774395253315, x: 0.03861798238753592, y: -0.0019467446273542049, z: 0.13258969053726405 }],
  [100, { fovDelta: 1.9673754339661398, distanceDelta: 1.4633286244404495, x: 0.011870126829068923, y: 0.0014598130760328223, z: 0.02421424905337714 }],
  [149, { fovDelta: 4.7107690045162345, distanceDelta: 3.3496760995490065, x: 0.00905176963672858, y: 0.00372261555977213, z: 0.0176026901166863 }],
  [150, { fovDelta: 4.720308996230003, distanceDelta: 3.3545905864313053, x: 0.08709430389609193, y: -0.10077026742397202, z: 0.2688120820055459 }],
  [151, { fovDelta: 4.727293717833086, distanceDelta: 3.3576283867731718, x: 0.06191255570384362, y: -0.066745510168741, z: 0.1824190518598081 }],
  [200, { fovDelta: 3.6344972388237324, distanceDelta: 2.3788499903881464, x: 0.010385598737817065, y: -0.006881897849319055, z: 0.018779670639228252 }],
  [299, { fovDelta: 1.4902972084896613, distanceDelta: 4.983473286668197, x: 0.0014591779992437026, y: 0.0034336837113408823, z: -0.0024416964089991246 }],
];

describe('EffectsController golden output (body mount disabled)', () => {
  it('reproduces the values recorded before the body mount existed', () => {
    const frames = runGoldenSequence();
    expect(goldenDigest(frames)).toBe(GOLDEN_DIGEST);
    for (const [index, expected] of GOLDEN_SAMPLES) {
      const frame = frames[index];
      // Adding 0 turns -0 into +0, so signed zeros do not fail the comparison.
      expect({
        fovDelta: frame.fovDelta + 0,
        distanceDelta: frame.distanceDelta + 0,
        x: frame.x + 0,
        y: frame.y + 0,
        z: frame.z + 0,
      }).toEqual(expected);
    }
  });
});

// ─── Body mount ──────────────────────────────────────────────────────────────

/** A profile where only the body mount moves the camera. */
function mountOnlyProfile(
  overrides: Partial<SettingsProfile['bodyMount']> = {},
  shakeMax = 1000,
): SettingsProfile {
  const profile = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  profile.shake.enableIdleShake = false;
  profile.shake.enableMovementShake = false;
  profile.shake.shakeMaxDisplacement = shakeMax;
  profile.bodyMount = {
    ...profile.bodyMount,
    enabled: true,
    noiseAmplitude: 0,
    reseatStrength: 0,
    ...overrides,
  };
  return profile;
}

interface MountFrame {
  velocity: { x: number; y: number; z: number };
  yawRate: number;
  speed: number;
}

/** Feed a motion script through a controller and collect the shake offset of every frame. */
function runMount(
  ctrl: EffectsController,
  profile: SettingsProfile,
  frames: MountFrame[],
  dt: number,
): Array<{ x: number; y: number; z: number }> {
  return frames.map((frame) => {
    const r = ctrl.update(profile, frame.speed, 0, dt, { velocity: frame.velocity, yawRate: frame.yawRate });
    return { ...r.shakeOffset };
  });
}

/** Two seconds of accelerating and turning, then `rest` seconds of standing still. */
function moveThenStop(rest: number, dt: number, speedScale: number, yawScale: number): MountFrame[] {
  const frames: MountFrame[] = [];
  const moving = Math.round(2 / dt);
  for (let i = 0; i < moving; i += 1) {
    const t = i * dt;
    const speed = Math.min(8, 4 * t) * speedScale;
    frames.push({
      velocity: { x: speed * 0.6, y: 0, z: speed * 0.8 },
      yawRate: 90 * yawScale * Math.sin(t * 2),
      speed,
    });
  }
  const still = Math.round(rest / dt);
  for (let i = 0; i < still; i += 1) frames.push({ velocity: { x: 0, y: 0, z: 0 }, yawRate: 0, speed: 0 });
  return frames;
}

describe('EffectsController body mount', () => {
  it('settles near rest after the input stops', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 2, max: 3, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0.6, max: 0.8, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 0.02, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 0.02, noNaN: true, noDefaultInfinity: true }),
        (frequency, damping, lagGain, swayGain) => {
          const profile = mountOnlyProfile({
            naturalFrequencyHz: frequency,
            dampingRatio: damping,
            lagGain,
            swayGain,
          });
          const dt = 1 / 60;
          const offsets = runMount(new EffectsController(), profile, moveThenStop(8, dt, 1, 1), dt);
          expect(magnitude(offsets[offsets.length - 1])).toBeLessThan(1e-4);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('keeps every offset within shakeMaxDisplacement at any strength and motion scale', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.05, max: 1, noNaN: true, noDefaultInfinity: true }),
        fc.array(
          fc.record({
            vx: fc.double({ min: -25, max: 25, noNaN: true, noDefaultInfinity: true }),
            vz: fc.double({ min: -25, max: 25, noNaN: true, noDefaultInfinity: true }),
            yawRate: fc.double({ min: -720, max: 720, noNaN: true, noDefaultInfinity: true }),
          }),
          { minLength: 30, maxLength: 120 },
        ),
        fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
        (maxDisplacement, script, strain, motionScale) => {
          const profile = mountOnlyProfile(
            { noiseAmplitude: 0.3, reseatStrength: 0.5, lagGain: 0.2, swayGain: 0.2 },
            maxDisplacement,
          );
          const ctrl = new EffectsController();
          ctrl.setStrain(strain);
          ctrl.setMotionScale(motionScale);
          for (const step of script) {
            const speed = Math.hypot(step.vx, step.vz);
            const r = ctrl.update(profile, speed, 0, 1 / 30, {
              velocity: { x: step.vx, y: 0, z: step.vz },
              yawRate: step.yawRate,
            });
            expect(magnitude(r.shakeOffset)).toBeLessThanOrEqual(maxDisplacement + 1e-9);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it('stays finite and bounded over 10 s of 100 ms steps', () => {
    const profile = mountOnlyProfile({ noiseAmplitude: 0.02 }, 0.3);
    const ctrl = new EffectsController();
    const dt = 0.1;
    let peakEarly = 0;
    let peakLate = 0;
    for (let i = 0; i < 100; i += 1) {
      const t = i * dt;
      const speed = 6 + 4 * Math.sin(1.3 * t);
      const r = ctrl.update(profile, Math.abs(speed), 0, dt, {
        velocity: { x: speed, y: 1.5 * Math.sin(2 * t), z: 0.5 * speed },
        yawRate: 180 * Math.sin(0.9 * t),
      });
      expect(Number.isFinite(r.shakeOffset.x)).toBe(true);
      expect(Number.isFinite(r.shakeOffset.y)).toBe(true);
      expect(Number.isFinite(r.shakeOffset.z)).toBe(true);
      const m = magnitude(r.shakeOffset);
      if (i < 20) peakEarly = Math.max(peakEarly, m);
      if (i >= 80) peakLate = Math.max(peakLate, m);
    }
    expect(peakLate).toBeLessThanOrEqual(0.3 + 1e-9);
    expect(peakLate).toBeLessThanOrEqual(peakEarly * 2 + 0.02);
  });

  it('gives the same drift for the same seed and inputs', () => {
    const profile = mountOnlyProfile({ noiseAmplitude: 0.05 });
    const script = moveThenStop(2, 0.1, 1, 1);
    const first = runMount(new EffectsController({ seed: 42 }), profile, script, 0.1);
    const again = runMount(new EffectsController({ seed: 42 }), profile, script, 0.1);
    const other = runMount(new EffectsController({ seed: 43 }), profile, script, 0.1);
    expect(again).toEqual(first);
    expect(other).not.toEqual(first);
  });

  it('never calls Math.random inside update()', () => {
    const random = vi.spyOn(Math, 'random');
    try {
      runMount(new EffectsController(), mountOnlyProfile({ noiseAmplitude: 0.05 }), moveThenStop(1, 0.1, 1, 1), 0.1);
      expect(random).not.toHaveBeenCalled();
    } finally {
      random.mockRestore();
    }
  });

  it('decays the re-seat jolt within its duration', () => {
    const profile = mountOnlyProfile({ reseatStrength: 0.05, speedChangeThreshold: 8 });
    const ctrl = new EffectsController();
    const dt = 1 / 60;
    const trigger = 30;
    const ys: number[] = [];
    for (let i = 0; i < 120; i += 1) {
      // A sprint start: speed jumps from 0 to 8 in one frame, then holds.
      const speed = i < trigger ? 0 : 8;
      ys.push(ctrl.update(profile, speed, 0, dt).shakeOffset.y);
    }
    const peak = Math.max(...ys.map((y) => Math.abs(y)));
    expect(Math.min(...ys)).toBeLessThan(0);
    expect(peak).toBeGreaterThan(0.01);
    expect(Math.abs(ys[trigger + 24])).toBeLessThan(0.01 * peak);
    expect(Math.abs(ys[trigger + 31])).toBe(0);
  });

  it('ignores body motion while the group is disabled', () => {
    const profile = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
    const frames = moveThenStop(1, 1 / 60, 1, 1);
    const withMotion = runMount(new EffectsController(), profile, frames, 1 / 60);
    const plain = new EffectsController();
    const without = frames.map((frame) => ({
      ...plain.update(profile, frame.speed, 0, 1 / 60).shakeOffset,
    }));
    expect(withMotion).toEqual(without);
  });

  it('eases strain toward its target with a time constant and clamps the target', () => {
    const ctrl = new EffectsController();
    ctrl.setStrain(3);
    for (let i = 0; i < 25; i += 1) ctrl.update(DEFAULT_PROFILES.exploration, 0, 0, 0.01);
    expect(ctrl.strain).toBeCloseTo(1 - Math.exp(-1), 6);
  });

  it('hides the body mount at motion scale zero', () => {
    const ctrl = new EffectsController();
    ctrl.setMotionScale(0);
    const profile = mountOnlyProfile({ lagGain: 0.02 });
    for (const offset of runMount(ctrl, profile, moveThenStop(0.5, 1 / 60, 1, 1), 1 / 60)) {
      expect(magnitude(offset)).toBe(0);
    }
  });
});

/**
 * Shake offsets over 1.5 s: standing still for 0.75 s, then walking. The shake clamp is lifted
 * because it is not linear in the scale, so the scaling property cannot hold through it.
 */
function shakeFrames(
  motionScale: number,
  strain: number,
  shake?: ShakeParams,
): Array<{ x: number; y: number; z: number }> {
  const profile = JSON.parse(JSON.stringify(DEFAULT_PROFILES.exploration)) as SettingsProfile;
  profile.shake.shakeMaxDisplacement = 1000;
  const ctrl = new EffectsController();
  ctrl.setMotionScale(motionScale);
  ctrl.setStrain(strain);
  if (shake) {
    // addShake draws its phase from Math.random, so pin it to make the controllers comparable.
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.25);
    try {
      ctrl.addShake(shake);
    } finally {
      random.mockRestore();
    }
  }
  const frames: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < 90; i += 1) {
    const speed = i < 45 ? 0 : 5;
    frames.push({ ...ctrl.update(profile, speed, 0, 1 / 60).shakeOffset });
  }
  return frames;
}

describe('EffectsController motion scale', () => {
  it('turns off every shake term at motion scale zero, ambient and addShake included', () => {
    const shake: ShakeParams = { amplitude: 0.4, frequency: 12, decayRate: 3, duration: 1.2 };
    // Controls: at full scale both the ambient shake and the addShake move the camera.
    expect(Math.max(...shakeFrames(1, 0).map(magnitude))).toBeGreaterThan(0);
    expect(Math.max(...shakeFrames(1, 0, shake).map(magnitude))).toBeGreaterThan(0.1);
    for (const offset of shakeFrames(0, 0, shake)) expect(magnitude(offset)).toBe(0);
  });

  it('scales ambient and addShake offsets linearly with the motion scale', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
        fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true }),
        shakeParamsArb,
        (scale, strain, shake) => {
          const full = shakeFrames(1, strain, shake);
          const scaled = shakeFrames(scale, strain, shake);
          for (let i = 0; i < full.length; i += 1) {
            expect(scaled[i].x).toBeCloseTo(scale * full[i].x, 9);
            expect(scaled[i].y).toBeCloseTo(scale * full[i].y, 9);
            expect(scaled[i].z).toBeCloseTo(scale * full[i].z, 9);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
