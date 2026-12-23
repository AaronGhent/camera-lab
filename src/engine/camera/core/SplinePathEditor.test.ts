import { describe, expect, it } from 'vitest';
import {
  addSplineControlPoint,
  createPlanarSplineProjection,
  sampleSplinePath,
  removeSplineControlPoint,
  setSplineLookAtTarget,
  setSplineSegmentDuration,
  updateSplineControlPoint,
} from './SplinePathEditor';
import type { SplinePath } from './types';

const base: SplinePath = {
  controlPoints: [
    { x: 0, y: 2, z: 0 },
    { x: 0, y: 3, z: 4 },
  ],
};

describe('SplinePathEditor', () => {
  it('adds, updates and removes control points while keeping segment metadata', () => {
    let path = addSplineControlPoint(base);
    expect(path.controlPoints).toHaveLength(3);
    expect(path.segmentDurations).toEqual([1, 1]);

    path = updateSplineControlPoint(path, 1, { y: 5 });
    expect(path.controlPoints[1].y).toBe(5);

    path = removeSplineControlPoint(path, 1);
    expect(path.controlPoints).toHaveLength(2);
    expect(path.segmentDurations).toEqual([1]);
  });

  it('samples curves and round-trips planar gizmo points', () => {
    const path = addSplineControlPoint(base, { x: 2, y: 4, z: 8 });
    const samples = sampleSplinePath(path, 8);
    expect(samples).toHaveLength(17);
    expect(samples[0]).toEqual({ x: 0, y: 2, z: 0 });
    expect(samples[samples.length - 1]).toEqual({ x: 2, y: 4, z: 8 });

    const projection = createPlanarSplineProjection(path, { width: 400, height: 300 });
    const point = { x: 1, y: 3, z: 4 };
    const screen = projection.project(point);
    expect(screen).not.toBeNull();
    const world = projection.unproject(screen!, 3, point);
    expect(world?.x).toBeCloseTo(point.x, 2);
    expect(world?.y).toBe(3);
    expect(world?.z).toBeCloseTo(point.z, 2);
  });

  it('updates segment duration and look-at mode', () => {
    let path = setSplineSegmentDuration(base, 0, 2.5);
    expect(path.segmentDurations).toEqual([2.5]);
    path = setSplineLookAtTarget(path, 0, 'fixed');
    expect(path.lookAtTargets).toEqual(['fixed']);
    expect(setSplineSegmentDuration(path, 0, -1).segmentDurations).toEqual([2.5]);
  });
});
