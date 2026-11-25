// Feature: camera-system-improvements
// Property 38: Multi-camera blend interpolates all parameters
// **Validates: Requirements 33.3**

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { CameraRegistry } from './CameraRegistry';
import type { CameraInstanceConfig, Vector3Like } from './types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Create a camera config with given values. */
function makeConfig(name: string, pos: Vector3Like, target: Vector3Like, fov: number): CameraInstanceConfig {
  return { name, position: { ...pos }, target: { ...target }, fov };
}

/** Linear interpolation for a number. */
function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smoothstep function matching the CameraRegistry implementation. */
function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Arbitrary for a 3D position in reasonable range. */
const vec3Arb = fc.record({
  x: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
  y: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
  z: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
});

/** Arbitrary for FOV in reasonable range. */
const fovArb = fc.double({ min: 30, max: 120, noNaN: true, noDefaultInfinity: true });

/** Arbitrary for blend duration. */
const blendDurationArb = fc.double({ min: 0.1, max: 5.0, noNaN: true, noDefaultInfinity: true });

/** Arbitrary for blend progress (0-1 exclusive of endpoints for mid-blend). */
const blendProgressArb = fc.double({ min: 0.01, max: 0.99, noNaN: true, noDefaultInfinity: true });

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('CameraRegistry Property Tests', () => {
  describe('Property 38: Multi-camera blend interpolates all parameters', () => {
    it('during a blend, position/target/FOV are interpolated between source and target cameras', () => {
      fc.assert(
        fc.property(
          vec3Arb,
          vec3Arb,
          fovArb,
          vec3Arb,
          vec3Arb,
          fovArb,
          blendDurationArb,
          blendProgressArb,
          (pos1, target1, fov1, pos2, target2, fov2, duration, progress) => {
            const registry = new CameraRegistry();

            const config1 = makeConfig('cam1', pos1, target1, fov1);
            const config2 = makeConfig('cam2', pos2, target2, fov2);

            registry.register(config1);
            registry.register(config2);

            // Start blend from cam1 to cam2
            registry.switchCamera('cam2', duration);

            // Advance to the desired progress point
            const elapsed = progress * duration;
            const result = registry.update(elapsed);

            expect(result).not.toBeNull();
            if (!result) return;

            // Compute expected values using smoothstep interpolation
            const t = smoothstep(progress);

            const expectedPosX = lerpNum(pos1.x, pos2.x, t);
            const expectedPosY = lerpNum(pos1.y, pos2.y, t);
            const expectedPosZ = lerpNum(pos1.z, pos2.z, t);
            const expectedTargetX = lerpNum(target1.x, target2.x, t);
            const expectedTargetY = lerpNum(target1.y, target2.y, t);
            const expectedTargetZ = lerpNum(target1.z, target2.z, t);
            const expectedFov = lerpNum(fov1, fov2, t);

            // Verify interpolation with tolerance for floating point
            expect(result.position.x).toBeCloseTo(expectedPosX, 4);
            expect(result.position.y).toBeCloseTo(expectedPosY, 4);
            expect(result.position.z).toBeCloseTo(expectedPosZ, 4);
            expect(result.target.x).toBeCloseTo(expectedTargetX, 4);
            expect(result.target.y).toBeCloseTo(expectedTargetY, 4);
            expect(result.target.z).toBeCloseTo(expectedTargetZ, 4);
            expect(result.fov).toBeCloseTo(expectedFov, 4);
          },
        ),
        { numRuns: 200 },
      );
    });

    it('instant switch (blendDuration=0) immediately shows target camera values', () => {
      fc.assert(
        fc.property(
          vec3Arb,
          vec3Arb,
          fovArb,
          vec3Arb,
          vec3Arb,
          fovArb,
          (pos1, target1, fov1, pos2, target2, fov2) => {
            const registry = new CameraRegistry();

            const config1 = makeConfig('cam1', pos1, target1, fov1);
            const config2 = makeConfig('cam2', pos2, target2, fov2);

            registry.register(config1);
            registry.register(config2);

            // Instant switch
            registry.switchCamera('cam2', 0);

            const result = registry.update(0.016);

            expect(result).not.toBeNull();
            if (!result) return;

            // Should be exactly at target camera values
            expect(result.position.x).toBeCloseTo(pos2.x, 6);
            expect(result.position.y).toBeCloseTo(pos2.y, 6);
            expect(result.position.z).toBeCloseTo(pos2.z, 6);
            expect(result.target.x).toBeCloseTo(target2.x, 6);
            expect(result.target.y).toBeCloseTo(target2.y, 6);
            expect(result.target.z).toBeCloseTo(target2.z, 6);
            expect(result.fov).toBeCloseTo(fov2, 6);
          },
        ),
        { numRuns: 200 },
      );
    });
  });
});
