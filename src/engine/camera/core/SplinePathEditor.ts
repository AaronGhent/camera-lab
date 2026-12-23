import type { SplinePath } from './types';

const clonePoint = (point: { x: number; y: number; z: number }) => ({
  x: point.x,
  y: point.y,
  z: point.z,
});

export function cloneSplinePath(path: SplinePath): SplinePath {
  return {
    controlPoints: path.controlPoints.map(clonePoint),
    segmentDurations: path.segmentDurations ? [...path.segmentDurations] : undefined,
    lookAtTargets: path.lookAtTargets ? [...path.lookAtTargets] : undefined,
    fixedLookAtPoints: path.fixedLookAtPoints?.map(clonePoint),
  };
}

/** Clamp point counts and fill missing per-segment metadata. */
export function normalizeSplinePath(path: SplinePath): SplinePath {
  const controlPoints = path.controlPoints.map(clonePoint);
  const segments = Math.max(0, controlPoints.length - 1);
  const segmentDurations = Array.from({ length: segments }, (_, index) => {
    const value = path.segmentDurations?.[index];
    return typeof value === 'number' && Number.isFinite(value) ? Math.max(0.1, value) : 1;
  });
  const lookAtTargets = Array.from({ length: segments }, (_, index) =>
    path.lookAtTargets?.[index] ?? 'follow',
  );
  return {
    controlPoints,
    segmentDurations,
    lookAtTargets,
    fixedLookAtPoints: path.fixedLookAtPoints?.map(clonePoint),
  };
}

export function addSplineControlPoint(
  path: SplinePath,
  point?: { x: number; y: number; z: number },
): SplinePath {
  const previous = path.controlPoints[path.controlPoints.length - 1];
  return normalizeSplinePath({
    ...cloneSplinePath(path),
    controlPoints: [
      ...path.controlPoints,
      point ? clonePoint(point) : previous ? { x: previous.x, y: previous.y, z: previous.z + 2 } : { x: 0, y: 2, z: 0 },
    ],
  });
}

export function updateSplineControlPoint(
  path: SplinePath,
  index: number,
  patch: Partial<{ x: number; y: number; z: number }>,
): SplinePath {
  if (index < 0 || index >= path.controlPoints.length) return path;
  const points = path.controlPoints.map((point, pointIndex) =>
    pointIndex === index ? { ...point, ...patch } : clonePoint(point),
  );
  return normalizeSplinePath({ ...cloneSplinePath(path), controlPoints: points });
}

export function removeSplineControlPoint(path: SplinePath, index: number): SplinePath {
  if (index < 0 || index >= path.controlPoints.length) return path;
  return normalizeSplinePath({
    ...cloneSplinePath(path),
    controlPoints: path.controlPoints.filter((_, pointIndex) => pointIndex !== index),
  });
}

export function setSplineSegmentDuration(
  path: SplinePath,
  segment: number,
  duration: number,
): SplinePath {
  const normalized = normalizeSplinePath(path);
  if (segment < 0 || segment >= (normalized.segmentDurations?.length ?? 0)) return normalized;
  if (!Number.isFinite(duration) || duration <= 0) return normalized;
  const durations = [...(normalized.segmentDurations ?? [])];
  durations[segment] = duration;
  return { ...normalized, segmentDurations: durations };
}

export function setSplineLookAtTarget(
  path: SplinePath,
  segment: number,
  target: 'follow' | 'fixed' | 'interpolated',
): SplinePath {
  const normalized = normalizeSplinePath(path);
  if (segment < 0 || segment >= (normalized.lookAtTargets?.length ?? 0)) return normalized;
  const targets = [...(normalized.lookAtTargets ?? [])];
  targets[segment] = target;
  return { ...normalized, lookAtTargets: targets };
}
