import type { Vector3Like } from './types';

/** Quaternion in XY ZW order. */
export interface XRQuaternion {
  x: number;
  y: number;
  z: number;
  w: number;
}

/** Head pose supplied by an XR runtime or emulator. */
export interface XRHeadPose {
  position: Vector3Like;
  orientation: XRQuaternion;
}

/** Settings for the engine-agnostic stereo rig. */
export interface XRStereoRigSettings {
  /** Interpupillary distance in metres. */
  ipdMeters: number;
  /** World scale applied to eye offsets and tracking poses. */
  worldScale: number;
  originMode: 'local' | 'local-floor';
  /** Yaw applied per snap turn, in degrees. */
  snapTurnDegrees: number;
  vignetteStrength: number;
  tunneling: boolean;
  reducedMotion: boolean;
  fovDeg: number;
  nearPlane: number;
}

/** Default stereo rig settings. */
export const DEFAULT_XR_STEREO_RIG_SETTINGS: Readonly<XRStereoRigSettings> = Object.freeze({
  ipdMeters: 0.064,
  worldScale: 1,
  originMode: 'local-floor',
  snapTurnDegrees: 30,
  vignetteStrength: 0.35,
  tunneling: true,
  reducedMotion: false,
  fovDeg: 90,
  nearPlane: 0.1,
});

/** Resolved pose for one stereo eye. */
export interface StereoEyeFrame {
  eye: 'left' | 'right';
  position: Vector3Like;
  target: Vector3Like;
  up: Vector3Like;
  fovDeg: number;
  nearPlane: number;
}

/** Optional engine XR renderer that receives stereo eye frames. */
export interface XRStereoRenderer {
  applyStereoFrame(frame: XRStereoFrame): void;
}

/** Stereo frame containing both eye poses and rig state. */
export interface XRStereoFrame {
  left: StereoEyeFrame;
  right: StereoEyeFrame;
  headPosition: Vector3Like;
  ipd: number;
  comfort: {
    vignetteStrength: number;
    tunneling: boolean;
    reducedMotion: boolean;
    snapTurnDegrees: number;
    worldScale: number;
  };
}

const clampFinite = (value: unknown, fallback: number, min: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
};

export function resolveXRStereoRigSettings(
  settings: Partial<XRStereoRigSettings> = {},
): XRStereoRigSettings {
  const defaults = DEFAULT_XR_STEREO_RIG_SETTINGS;
  return {
    ipdMeters: clampFinite(settings.ipdMeters, defaults.ipdMeters, 0.01, 0.2),
    worldScale: clampFinite(settings.worldScale, defaults.worldScale, 0.01, 100),
    originMode: settings.originMode === 'local' ? 'local' : defaults.originMode,
    snapTurnDegrees: clampFinite(settings.snapTurnDegrees, defaults.snapTurnDegrees, 0, 180),
    vignetteStrength: clampFinite(
      settings.vignetteStrength,
      defaults.vignetteStrength,
      0,
      1,
    ),
    tunneling:
      typeof settings.tunneling === 'boolean' ? settings.tunneling : defaults.tunneling,
    reducedMotion:
      typeof settings.reducedMotion === 'boolean'
        ? settings.reducedMotion
        : defaults.reducedMotion,
    fovDeg: clampFinite(settings.fovDeg, defaults.fovDeg, 1, 179),
    nearPlane: clampFinite(settings.nearPlane, defaults.nearPlane, 0.001, 10),
  };
}

const normalizeQuaternion = (q: XRQuaternion): XRQuaternion => {
  const length = Math.hypot(q.x, q.y, q.z, q.w);
  if (!Number.isFinite(length) || length < 1e-8) return { x: 0, y: 0, z: 0, w: 1 };
  return { x: q.x / length, y: q.y / length, z: q.z / length, w: q.w / length };
};

const multiplyQuaternion = (a: XRQuaternion, b: XRQuaternion): XRQuaternion => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

const yawQuaternion = (degrees: number): XRQuaternion => {
  const half = (degrees * Math.PI) / 360;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
};

const rotateVectorByQuaternion = (vector: Vector3Like, quaternion: XRQuaternion): Vector3Like => {
  const q = normalizeQuaternion(quaternion);
  const ix = q.w * vector.x + q.y * vector.z - q.z * vector.y;
  const iy = q.w * vector.y + q.z * vector.x - q.x * vector.z;
  const iz = q.w * vector.z + q.x * vector.y - q.y * vector.x;
  const iw = -q.x * vector.x - q.y * vector.y - q.z * vector.z;
  return {
    x: ix * q.w + iw * -q.x + iy * -q.z - iz * -q.y,
    y: iy * q.w + iw * -q.y + iz * -q.x - ix * -q.z,
    z: iz * q.w + iw * -q.z + ix * -q.y - iy * -q.x,
  };
};

const leftAxis = { x: 1, y: 0, z: 0 };
const upAxis = { x: 0, y: 1, z: 0 };
const forwardAxis = { x: 0, y: 0, z: -1 };

/** Engine-agnostic stereo rig that turns head poses into left and right eye frames. */
export class XRStereoRig {
  private _settings: XRStereoRigSettings;
  private _yawOffsetDeg = 0;
  private _recenterX = 0;
  private _recenterZ = 0;
  private _lastHeadPose: XRHeadPose | null = null;

  constructor(settings: Partial<XRStereoRigSettings> = {}) {
    this._settings = resolveXRStereoRigSettings(settings);
  }

  get settings(): Readonly<XRStereoRigSettings> {
    return this._settings;
  }

  get yawOffsetDeg(): number {
    return this._yawOffsetDeg;
  }

  setSettings(settings: Partial<XRStereoRigSettings>): void {
    this._settings = resolveXRStereoRigSettings({ ...this._settings, ...settings });
  }

  /** Rotate the rig by one snap turn. `1` turns right, `-1` turns left. */
  snapTurn(direction: -1 | 1): void {
    if (this._settings.snapTurnDegrees <= 0) return;
    this._yawOffsetDeg += direction * this._settings.snapTurnDegrees;
  }

  /** Re-align the current head position with the world origin and clear yaw. */
  recenter(origin: Vector3Like = { x: 0, y: 0, z: 0 }): void {
    this._yawOffsetDeg = 0;
    if (this._lastHeadPose) {
      this._recenterX = origin.x - this._lastHeadPose.position.x;
      this._recenterZ = origin.z - this._lastHeadPose.position.z;
    } else {
      this._recenterX = origin.x;
      this._recenterZ = origin.z;
    }
  }

  reset(): void {
    this._yawOffsetDeg = 0;
    this._recenterX = 0;
    this._recenterZ = 0;
    this._lastHeadPose = null;
  }

  /** Build left and right eye frames from a head pose. */
  frameFromHeadPose(
    head: XRHeadPose,
    options: { fovDeg?: number; nearPlane?: number } = {},
  ): XRStereoFrame {
    const settings = this._settings;
    const orientation = normalizeQuaternion(head.orientation);
    const turn = yawQuaternion(this._yawOffsetDeg);
    const worldOrientation = normalizeQuaternion(multiplyQuaternion(turn, orientation));
    const turned = rotateVectorByQuaternion(head.position, turn);
    const headPosition: Vector3Like = {
      x: (turned.x + this._recenterX) * settings.worldScale,
      y: turned.y * settings.worldScale,
      z: (turned.z + this._recenterZ) * settings.worldScale,
    };
    const forward = rotateVectorByQuaternion(forwardAxis, worldOrientation);
    const up = rotateVectorByQuaternion(upAxis, worldOrientation);
    const left = rotateVectorByQuaternion(leftAxis, worldOrientation);
    const halfIpd = (settings.ipdMeters * settings.worldScale) / 2;
    const eyeForward = { x: forward.x, y: forward.y, z: forward.z };
    const eyeUp = { x: up.x, y: up.y, z: up.z };
    const fovDeg = clampFinite(options.fovDeg, settings.fovDeg, 1, 179);
    const nearPlane = clampFinite(options.nearPlane, settings.nearPlane, 0.001, 10);

    const makeEye = (
      eye: 'left' | 'right',
      sign: number,
    ): StereoEyeFrame => {
      const position = {
        x: headPosition.x + left.x * halfIpd * sign,
        y: headPosition.y + left.y * halfIpd * sign,
        z: headPosition.z + left.z * halfIpd * sign,
      };
      return {
        eye,
        position,
        target: {
          x: position.x + eyeForward.x,
          y: position.y + eyeForward.y,
          z: position.z + eyeForward.z,
        },
        up: { ...eyeUp },
        fovDeg,
        nearPlane,
      };
    };

    this._lastHeadPose = {
      position: { x: head.position.x, y: head.position.y, z: head.position.z },
      orientation: { ...orientation },
    };

    return {
      left: makeEye('left', -1),
      right: makeEye('right', 1),
      headPosition,
      ipd: settings.ipdMeters * settings.worldScale,
      comfort: {
        vignetteStrength: settings.vignetteStrength,
        tunneling: settings.tunneling,
        reducedMotion: settings.reducedMotion,
        snapTurnDegrees: settings.snapTurnDegrees,
        worldScale: settings.worldScale,
      },
    };
  }
}
