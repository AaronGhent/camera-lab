import { describe, expect, it } from 'vitest';
import {
  addSplineControlPoint,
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

  it('updates segment duration and look-at mode', () => {
    let path = setSplineSegmentDuration(base, 0, 2.5);
    expect(path.segmentDurations).toEqual([2.5]);
    path = setSplineLookAtTarget(path, 0, 'fixed');
    expect(path.lookAtTargets).toEqual(['fixed']);
    expect(setSplineSegmentDuration(path, 0, -1).segmentDurations).toEqual([2.5]);
  });
});
