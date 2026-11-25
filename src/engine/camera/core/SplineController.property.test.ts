// Feature: camera-system-improvements
// Property 19: Spline tethered camera tracks closest point
// Property 20: Catmull-Rom passes through control points
// Property 21: Timed spline disables player input
// **Validates: Requirements 14.2, 14.5, 15.2**

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { SplineController, catmullRom } from './SplineController';
import type { Vector3Like, SplinePath } from './types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Compute squared distance between two Vector3Like values. */
function distanceSq(a: Vector3Like, b: Vector3Like): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

/** Compute distance between two Vector3Like values. */
function distance(a: Vector3Like, b: Vector3Like): number {
  return Math.sqrt(distanceSq(a, b));
}

/**
 * Sample the spline densely and find the closest point to a target position.
 * Returns the distance from the target to the closest sampled point.
 */
function findClosestDistanceOnSpline(spline: SplinePath, target: Vector3Like, samplesPerSegment: number = 32): number {
  const points = spline.controlPoints;
  const numSegments = points.length - 1;
  let bestDistSq = Infinity;
  const sample: Vector3Like = { x: 0, y: 0, z: 0 };

  for (let seg = 0; seg < numSegments; seg++) {
    const p0 = points[Math.max(0, seg - 1)];
    const p1 = points[seg];
    const p2 = points[seg + 1];
    const p3 = points[Math.min(points.length - 1, seg + 2)];

    for (let s = 0; s <= samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      catmullRom(sample, p0, p1, p2, p3, t);
      const dSq = distanceSq(sample, target);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
      }
    }
  }

  return Math.sqrt(bestDistSq);
}

// ─── Arbitraries ─────────────────────────────────────────────────────────────

/** A single Vector3Like with reasonable coordinate range. */
const vector3Arb = fc.record({
  x: fc.double({ min: -50, max: 50, noNaN: true, noDefaultInfinity: true }),
  y: fc.double({ min: -50, max: 50, noNaN: true, noDefaultInfinity: true }),
  z: fc.double({ min: -50, max: 50, noNaN: true, noDefaultInfinity: true }),
});

/** Array of 4-8 control points for a spline. */
const controlPointsArb = fc.array(vector3Arb, { minLength: 4, maxLength: 8 });

/** A player position (can be anywhere in a reasonable range). */
const playerPosArb = fc.record({
  x: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
  y: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
  z: fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
});

/** Segment duration (positive, reasonable). */
const segmentDurationArb = fc.double({ min: 0.5, max: 5.0, noNaN: true, noDefaultInfinity: true });

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('SplineController Property Tests', () => {
  describe('Property 19: Spline tethered camera tracks closest point', () => {
    it('in tethered mode, camera position is on the spline close to the closest point to the player', () => {
      fc.assert(
        fc.property(controlPointsArb, playerPosArb, (controlPoints, playerPos) => {
          const spline: SplinePath = { controlPoints };
          const ctrl = new SplineController();

          ctrl.enterTethered(spline, playerPos);
          const result = ctrl.update(playerPos, 0.016);

          expect(result).not.toBeNull();
          if (!result) return;

          // The returned position should be on the spline.
          // Verify by checking that the returned position is close to the
          // independently computed closest point on the spline.
          const closestDist = findClosestDistanceOnSpline(spline, playerPos, 64);
          const resultDistToPlayer = distance(result.position, playerPos);

          // The controller's result should be within interpolation tolerance
          // of the closest point. The controller uses 16 samples per segment,
          // so we allow a tolerance based on the sampling resolution.
          // The result distance to player should be close to the independently
          // computed closest distance (within sampling tolerance).
          // Use a generous tolerance since the controller samples at 16/segment
          // while our reference uses 64/segment — different sampling can find
          // slightly different closest points on curved splines.
          const tolerance = 5.0; // Allow up to 5 units difference due to sampling resolution
          expect(Math.abs(resultDistToPlayer - closestDist)).toBeLessThan(tolerance);
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('Property 20: Catmull-Rom passes through control points', () => {
    it('evaluating at t=0 produces p1 and at t=1 produces p2', () => {
      fc.assert(
        fc.property(controlPointsArb, (controlPoints) => {
          const numSegments = controlPoints.length - 1;
          const out: Vector3Like = { x: 0, y: 0, z: 0 };

          for (let seg = 0; seg < numSegments; seg++) {
            const p0 = controlPoints[Math.max(0, seg - 1)];
            const p1 = controlPoints[seg];
            const p2 = controlPoints[seg + 1];
            const p3 = controlPoints[Math.min(controlPoints.length - 1, seg + 2)];

            // At t=0, the spline should pass through p1
            catmullRom(out, p0, p1, p2, p3, 0);
            expect(out.x).toBeCloseTo(p1.x, 10);
            expect(out.y).toBeCloseTo(p1.y, 10);
            expect(out.z).toBeCloseTo(p1.z, 10);

            // At t=1, the spline should pass through p2
            catmullRom(out, p0, p1, p2, p3, 1);
            expect(out.x).toBeCloseTo(p2.x, 10);
            expect(out.y).toBeCloseTo(p2.y, 10);
            expect(out.z).toBeCloseTo(p2.z, 10);
          }
        }),
        { numRuns: 100 },
      );
    });
  });

  describe('Property 21: Timed spline disables player input', () => {
    it('update() returns non-null regardless of player position changes during timed mode', () => {
      fc.assert(
        fc.property(
          controlPointsArb,
          fc.array(playerPosArb, { minLength: 3, maxLength: 10 }),
          fc.array(segmentDurationArb, { minLength: 3, maxLength: 7 }),
          (controlPoints, playerPositions, durations) => {
            const spline: SplinePath = {
              controlPoints,
              segmentDurations: durations.slice(0, controlPoints.length - 1),
            };

            const ctrl = new SplineController();
            ctrl.enterTimed(spline);

            // Simulate multiple frames with different player positions
            // The camera should always return a non-null result while active
            // and the position should NOT be affected by player position changes
            const results: { position: Vector3Like; lookAt: Vector3Like }[] = [];

            for (const playerPos of playerPositions) {
              const result = ctrl.update(playerPos, 0.1);
              if (result) {
                results.push({
                  position: { ...result.position },
                  lookAt: { ...result.lookAt },
                });
              }
            }

            // At least some results should be non-null (spline is active)
            expect(results.length).toBeGreaterThan(0);

            // Now verify that the same spline with different player positions
            // produces the same camera positions (player input doesn't affect it)
            const ctrl2 = new SplineController();
            ctrl2.enterTimed(spline);

            for (let i = 0; i < playerPositions.length; i++) {
              // Use a completely different player position
              const differentPlayerPos: Vector3Like = {
                x: playerPositions[i].x + 999,
                y: playerPositions[i].y + 999,
                z: playerPositions[i].z + 999,
              };
              const result2 = ctrl2.update(differentPlayerPos, 0.1);

              if (i < results.length && result2) {
                // Camera position should be identical regardless of player position
                expect(result2.position.x).toBeCloseTo(results[i].position.x, 10);
                expect(result2.position.y).toBeCloseTo(results[i].position.y, 10);
                expect(result2.position.z).toBeCloseTo(results[i].position.z, 10);
              }
            }
          },
        ),
        { numRuns: 100 },
      );
    });
  });
});
