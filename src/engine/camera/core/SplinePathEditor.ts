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

/** Canvas-space point used by the spline gizmo. */
export interface SplineScreenPoint {
  /** Horizontal pixel position. */
  x: number;
  /** Vertical pixel position. */
  y: number;
}

/** Engine-supplied projection for 3D spline gizmo handles. */
export interface SplineGizmoProjection {
  /** Project a world point to canvas pixels, or return null when behind the camera. */
  project(point: { x: number; y: number; z: number }): SplineScreenPoint | null;
  /** Convert a canvas point back to world space on the horizontal plane at `planeY`. */
  unproject(
    screen: SplineScreenPoint,
    planeY: number,
    reference: { x: number; y: number; z: number },
  ): { x: number; y: number; z: number } | null;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

/** Build sampled Catmull-Rom points for gizmo drawing. */
export function sampleSplinePath(
  path: SplinePath,
  samplesPerSegment = 12,
): { x: number; y: number; z: number }[] {
  const points = path.controlPoints;
  if (points.length < 2) return points.map(clonePoint);
  const count = Math.max(1, Math.round(samplesPerSegment));
  const result: { x: number; y: number; z: number }[] = [];
  const scratch = { x: 0, y: 0, z: 0 };
  for (let segment = 0; segment < points.length - 1; segment += 1) {
    const p0 = points[Math.max(0, segment - 1)];
    const p1 = points[segment];
    const p2 = points[segment + 1];
    const p3 = points[Math.min(points.length - 1, segment + 2)];
    for (let step = 0; step < count; step += 1) {
      const t = step / count;
      const t2 = t * t;
      const t3 = t2 * t;
      scratch.x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      scratch.y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      scratch.z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      result.push({ x: scratch.x, y: scratch.y, z: scratch.z });
    }
  }
  const last = points[points.length - 1];
  result.push(clonePoint(last));
  return result;
}

/** Planar XZ projection used when no engine camera projection is supplied. */
export function createPlanarSplineProjection(
  path: SplinePath,
  bounds: { width: number; height: number },
  padding = 24,
): SplineGizmoProjection {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const point of path.controlPoints) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
  }
  if (!Number.isFinite(minX)) {
    minX = -1;
    maxX = 1;
    minZ = -1;
    maxZ = 1;
  }
  if (maxX - minX < 1) {
    const center = (minX + maxX) / 2;
    minX = center - 0.5;
    maxX = center + 0.5;
  }
  if (maxZ - minZ < 1) {
    const center = (minZ + maxZ) / 2;
    minZ = center - 0.5;
    maxZ = center + 0.5;
  }
  const marginX = (maxX - minX) * 0.12;
  const marginZ = (maxZ - minZ) * 0.12;
  minX -= marginX;
  maxX += marginX;
  minZ -= marginZ;
  maxZ += marginZ;
  return {
    project(point) {
      const usableWidth = Math.max(1, bounds.width - padding * 2);
      const usableHeight = Math.max(1, bounds.height - padding * 2);
      const spanX = Math.max(1e-3, maxX - minX);
      const spanZ = Math.max(1e-3, maxZ - minZ);
      return {
        x: padding + ((point.x - minX) / spanX) * usableWidth,
        y: padding + ((point.z - minZ) / spanZ) * usableHeight,
      };
    },
    unproject(screen, planeY) {
      const usableWidth = Math.max(1, bounds.width - padding * 2);
      const usableHeight = Math.max(1, bounds.height - padding * 2);
      const spanX = Math.max(1e-3, maxX - minX);
      const spanZ = Math.max(1e-3, maxZ - minZ);
      const nx = clamp((screen.x - padding) / usableWidth, 0, 1);
      const nz = clamp((screen.y - padding) / usableHeight, 0, 1);
      return { x: minX + nx * spanX, y: planeY, z: minZ + nz * spanZ };
    },
  };
}
