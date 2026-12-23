import type { Vector3Like } from './types';

/** Camera pose used by the composer. */
export interface ComposedCameraFrame {
  position: Vector3Like;
  target: Vector3Like;
  fovDeg: number;
  rollDeg?: number;
  nearPlane?: number;
}

/** Per-channel blend weights for a composer layer. */
export interface CameraChannelWeights {
  position?: number;
  target?: number;
  fov?: number;
  roll?: number;
}

/** One frame layer passed to the composer. */
export interface CameraComposerLayer {
  frame: ComposedCameraFrame;
  weight: number;
  channels?: CameraChannelWeights;
}

/** One candidate camera in a clear-shot group. */
export interface ClearShotCandidate {
  id: string;
  priority: number;
  visible: boolean;
}

const finiteNonNegative = (value: number | undefined, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const lerpVec = (a: Vector3Like, b: Vector3Like, t: number): Vector3Like => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t),
});

/** Blend an arbitrary stack of camera frames with per-channel weights. */
export class CameraComposer {
  compose(layers: CameraComposerLayer[]): ComposedCameraFrame | null {
    if (layers.length === 0) return null;
    let totalPosition = 0;
    let totalTarget = 0;
    let totalFov = 0;
    let totalRoll = 0;
    let position = { x: 0, y: 0, z: 0 };
    let target = { x: 0, y: 0, z: 0 };
    let fov = 0;
    let roll = 0;
    let near = layers[layers.length - 1].frame.nearPlane ?? 0.3;

    for (const layer of layers) {
      const weight = finiteNonNegative(layer.weight, 0);
      if (weight <= 0) continue;
      const channels = layer.channels ?? {};
      const wp = finiteNonNegative(channels.position, weight);
      const wt = finiteNonNegative(channels.target, weight);
      const wf = finiteNonNegative(channels.fov, weight);
      const wr = finiteNonNegative(channels.roll, weight);
      if (wp > 0) {
        position.x += layer.frame.position.x * wp;
        position.y += layer.frame.position.y * wp;
        position.z += layer.frame.position.z * wp;
        totalPosition += wp;
      }
      if (wt > 0) {
        target.x += layer.frame.target.x * wt;
        target.y += layer.frame.target.y * wt;
        target.z += layer.frame.target.z * wt;
        totalTarget += wt;
      }
      if (wf > 0) {
        fov += layer.frame.fovDeg * wf;
        totalFov += wf;
      }
      if (wr > 0) {
        roll += (layer.frame.rollDeg ?? 0) * wr;
        totalRoll += wr;
      }
      if (layer.frame.nearPlane !== undefined) near = layer.frame.nearPlane;
    }

    if (totalPosition === 0) {
      position = { ...layers[layers.length - 1].frame.position };
      totalPosition = 1;
    }
    if (totalTarget === 0) {
      target = { ...layers[layers.length - 1].frame.target };
      totalTarget = 1;
    }
    if (totalFov === 0) {
      fov = layers[layers.length - 1].frame.fovDeg;
      totalFov = 1;
    }

    return {
      position: {
        x: position.x / totalPosition,
        y: position.y / totalPosition,
        z: position.z / totalPosition,
      },
      target: {
        x: target.x / totalTarget,
        y: target.y / totalTarget,
        z: target.z / totalTarget,
      },
      fovDeg: fov / totalFov,
      rollDeg: totalRoll > 0 ? roll / totalRoll : 0,
      nearPlane: near,
    };
  }
}

/** Serialize a blend curve for transition configuration. */
export type CameraBlendCurveName = 'linear' | 'smooth' | 'smoother' | 'easeIn' | 'easeOut';

export function applyCameraBlendCurve(t: number, curve: CameraBlendCurveName = 'smooth'): number {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  switch (curve) {
    case 'linear':
      return x;
    case 'smoother':
      return x * x * x * (x * (x * 6 - 15) + 10);
    case 'easeIn':
      return x * x;
    case 'easeOut':
      return 1 - (1 - x) * (1 - x);
    default:
      return x * x * (3 - 2 * x);
  }
}

/**
 * Choose between competing cameras with priority hysteresis. A currently
 * visible candidate is kept until another visible candidate beats it by more
 * than `hysteresis`.
 */
export function evaluateClearShot(
  candidates: ClearShotCandidate[],
  currentId: string | null,
  hysteresis = 0.1,
): string | null {
  const visible = candidates.filter((candidate) => candidate.visible);
  if (visible.length === 0) return null;
  visible.sort((a, b) => b.priority - a.priority);
  const best = visible[0];
  if (!currentId) return best.id;
  const current = visible.find((candidate) => candidate.id === currentId);
  if (!current) return best.id;
  const safeHysteresis = Number.isFinite(hysteresis) && hysteresis >= 0 ? hysteresis : 0;
  return best.priority > current.priority + safeHysteresis ? best.id : current.id;
}

/** Blend two frames with an easing curve. */
export function blendCameraFrames(
  a: ComposedCameraFrame,
  b: ComposedCameraFrame,
  t: number,
  curve: CameraBlendCurveName = 'smooth',
): ComposedCameraFrame {
  const s = applyCameraBlendCurve(t, curve);
  return {
    position: lerpVec(a.position, b.position, s),
    target: lerpVec(a.target, b.target, s),
    fovDeg: lerp(a.fovDeg, b.fovDeg, s),
    rollDeg: lerp(a.rollDeg ?? 0, b.rollDeg ?? 0, s),
    nearPlane: b.nearPlane ?? a.nearPlane,
  };
}
