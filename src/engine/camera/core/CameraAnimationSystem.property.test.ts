// Feature: camera-system-improvements
// Property 34: Camera animation is additive
// Property 35: Multiple animations combine additively
// **Validates: Requirements 29.2, 29.3**

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { CameraAnimationSystem } from './CameraAnimationSystem';
import type { CameraAnimation, CameraAnimationKeyframe, Vector3Like } from './types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Compute the magnitude of a Vector3Like. */
function magnitude(v: Vector3Like): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

/** Check if a Vector3Like is approximately zero. */
function isZero(v: Vector3Like, epsilon = 1e-9): boolean {
  return magnitude(v) < epsilon;
}

/** Create a simple animation with a single non-zero keyframe. */
function makeAnimation(
  posOffset: Vector3Like,
  rotOffset: Vector3Like,
  fovOffset: number,
  duration: number,
  blendIn = 0,
  blendOut = 0,
  loop = false,
): CameraAnimation {
  return {
    name: 'test-anim',
    keyframes: [
      { time: 0, positionOffset: { x: 0, y: 0, z: 0 }, rotationOffset: { x: 0, y: 0, z: 0 }, fovOffset: 0 },
      { time: duration, positionOffset: posOffset, rotationOffset: rotOffset, fovOffset },
    ],
    duration,
    blendInDuration: blendIn,
    blendOutDuration: blendOut,
    loop,
  };
}

/** Create a constant animation (same offset at all keyframes). */
function makeConstantAnimation(
  name: string,
  posOffset: Vector3Like,
  rotOffset: Vector3Like,
  fovOffset: number,
  duration: number,
): CameraAnimation {
  return {
    name,
    keyframes: [
      { time: 0, positionOffset: posOffset, rotationOffset: rotOffset, fovOffset },
      { time: duration, positionOffset: posOffset, rotationOffset: rotOffset, fovOffset },
    ],
    duration,
    blendInDuration: 0,
    blendOutDuration: 0,
    loop: false,
  };
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** Arbitrary for a finite, non-zero component value. */
const componentArb = fc.double({ min: -10, max: 10, noNaN: true, noDefaultInfinity: true });

/** Arbitrary for a non-zero Vector3Like. */
const vec3Arb = fc.record({
  x: componentArb,
  y: componentArb,
  z: componentArb,
});

/** Arbitrary for a non-zero Vector3Like (at least one component non-zero). */
const nonZeroVec3Arb = vec3Arb.filter((v) => Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z) > 0.01);

/** Arbitrary for FOV offset. */
const fovArb = fc.double({ min: -20, max: 20, noNaN: true, noDefaultInfinity: true });

/** Arbitrary for animation duration (positive). */
const durationArb = fc.double({ min: 0.5, max: 5, noNaN: true, noDefaultInfinity: true });

/** Arbitrary for a deltaTime that advances to mid-animation (between 0.3 and 0.7 of duration). */
const midProgressFactorArb = fc.double({ min: 0.3, max: 0.7, noNaN: true, noDefaultInfinity: true });

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('CameraAnimationSystem Property Tests', () => {
  describe('Property 34: Camera animation is additive', () => {
    it('playing a single animation produces non-zero offsets added to the base (zero) state', () => {
      fc.assert(
        fc.property(nonZeroVec3Arb, nonZeroVec3Arb, fovArb, durationArb, (posOffset, rotOffset, fovOffset, duration) => {
          // Skip if fovOffset is essentially zero and we rely on it for non-zero check
          const hasNonZeroOffset = magnitude(posOffset) > 0.01 || magnitude(rotOffset) > 0.01 || Math.abs(fovOffset) > 0.01;
          if (!hasNonZeroOffset) return; // skip trivial case

          const system = new CameraAnimationSystem();

          // Create a constant animation (same offset throughout)
          const anim = makeConstantAnimation('test', posOffset, rotOffset, fovOffset, duration);
          system.play(anim);

          // Advance to mid-animation (no blend-in/out, so full weight)
          const result = system.update(duration * 0.5);

          // The result should be non-zero — the animation contributes additively to the base (zero) state
          const totalMagnitude = magnitude(result.positionOffset) + magnitude(result.rotationOffset) + Math.abs(result.fovOffset);
          expect(totalMagnitude).toBeGreaterThan(0);

          // The offsets should match the animation's constant values (since blend weight is 1.0)
          expect(result.positionOffset.x).toBeCloseTo(posOffset.x, 4);
          expect(result.positionOffset.y).toBeCloseTo(posOffset.y, 4);
          expect(result.positionOffset.z).toBeCloseTo(posOffset.z, 4);
          expect(result.rotationOffset.x).toBeCloseTo(rotOffset.x, 4);
          expect(result.rotationOffset.y).toBeCloseTo(rotOffset.y, 4);
          expect(result.rotationOffset.z).toBeCloseTo(rotOffset.z, 4);
          expect(result.fovOffset).toBeCloseTo(fovOffset, 4);
        }),
        { numRuns: 100 },
      );
    });

    it('with no active animations, update returns zero offsets', () => {
      const system = new CameraAnimationSystem();
      const result = system.update(0.016);

      expect(result.positionOffset.x).toBe(0);
      expect(result.positionOffset.y).toBe(0);
      expect(result.positionOffset.z).toBe(0);
      expect(result.rotationOffset.x).toBe(0);
      expect(result.rotationOffset.y).toBe(0);
      expect(result.rotationOffset.z).toBe(0);
      expect(result.fovOffset).toBe(0);
    });
  });

  describe('Property 35: Multiple animations combine additively', () => {
    it('two simultaneous animations produce offsets equal to the sum of individual contributions', () => {
      fc.assert(
        fc.property(
          nonZeroVec3Arb,
          nonZeroVec3Arb,
          fovArb,
          nonZeroVec3Arb,
          nonZeroVec3Arb,
          fovArb,
          durationArb,
          (posA, rotA, fovA, posB, rotB, fovB, duration) => {
            // Run animation A alone
            const systemA = new CameraAnimationSystem();
            const animA = makeConstantAnimation('animA', posA, rotA, fovA, duration);
            systemA.play(animA);
            const resultA = systemA.update(duration * 0.5);

            // Run animation B alone
            const systemB = new CameraAnimationSystem();
            const animB = makeConstantAnimation('animB', posB, rotB, fovB, duration);
            systemB.play(animB);
            const resultB = systemB.update(duration * 0.5);

            // Run both animations simultaneously
            const systemBoth = new CameraAnimationSystem();
            const animA2 = makeConstantAnimation('animA', posA, rotA, fovA, duration);
            const animB2 = makeConstantAnimation('animB', posB, rotB, fovB, duration);
            systemBoth.play(animA2);
            systemBoth.play(animB2);
            const resultBoth = systemBoth.update(duration * 0.5);

            // Combined result should equal sum of individual results
            expect(resultBoth.positionOffset.x).toBeCloseTo(resultA.positionOffset.x + resultB.positionOffset.x, 4);
            expect(resultBoth.positionOffset.y).toBeCloseTo(resultA.positionOffset.y + resultB.positionOffset.y, 4);
            expect(resultBoth.positionOffset.z).toBeCloseTo(resultA.positionOffset.z + resultB.positionOffset.z, 4);
            expect(resultBoth.rotationOffset.x).toBeCloseTo(resultA.rotationOffset.x + resultB.rotationOffset.x, 4);
            expect(resultBoth.rotationOffset.y).toBeCloseTo(resultA.rotationOffset.y + resultB.rotationOffset.y, 4);
            expect(resultBoth.rotationOffset.z).toBeCloseTo(resultA.rotationOffset.z + resultB.rotationOffset.z, 4);
            expect(resultBoth.fovOffset).toBeCloseTo(resultA.fovOffset + resultB.fovOffset, 4);
          },
        ),
        { numRuns: 100 },
      );
    });
  });
});
