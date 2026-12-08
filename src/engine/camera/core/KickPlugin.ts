/**
 * KickPlugin: flinches and landing dips.
 *
 * The game calls `kick()` when a hit or blast lands close, or when the player lands hard. The
 * plugin then moves the view with a short spring envelope:
 *
 * - With a `source`, the view turns away from it. The turn follows the source's sideways bearing
 *   from the camera, so a source straight ahead or behind gives no turn. The lens also steps away
 *   from the source.
 * - Without a source, the view pitches down and the lens dips, then both recover.
 *
 * A turn is a target offset: the aim point moves by distance × tan(angle), which turns the view by
 * that angle about the lens. The lens offset is capped at KICK_MAX_LENS_OFFSET world units. The
 * plugin runs after occlusion, so a larger lens step could push the lens through geometry. Every
 * offset is scaled by the motion scale, so a motion scale of 0 means no kick.
 */

import type { CameraFrameState, CameraPipelinePlugin, Vector3Like } from './types';
import { stepSpring, type SpringState } from './SpringDamper';

/** A kick request. Angles are in degrees, durations in seconds. */
export interface KickRequest {
  /** Peak turn in degrees. Clamped to 0 to 30. */
  strengthDeg: number;
  /** Seconds the kick holds before it recovers. Clamped to 0.1 to 1.5. */
  durationSeconds: number;
  /** World-space point that caused the kick. Omit it for a vertical dip. */
  source?: Vector3Like;
}

/** Options for KickPlugin. */
export interface KickPluginOptions {
  /** Comfort scale in [0, 1], read every frame. Defaults to 1. */
  getMotionScale?: () => number;
}

/** Largest turn a kick can request, in degrees. */
export const KICK_MAX_STRENGTH_DEG = 30;
/** Largest lens displacement a kick may cause, in world units. */
export const KICK_MAX_LENS_OFFSET = 0.25;

const MIN_DURATION_SECONDS = 0.1;
const MAX_DURATION_SECONDS = 1.5;
/** Envelope spring. Stiff enough that the recovery is over well inside half a second. */
const ENVELOPE_FREQUENCY_HZ = 5;
const ENVELOPE_DAMPING_RATIO = 0.7;
const MAX_STEP_SECONDS = 0.1;
const DEG_TO_RAD = Math.PI / 180;
/** Keeps the camera-to-target distance away from zero, where the target shift would be undefined. */
const MIN_DISTANCE = 0.5;

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

interface PendingKick {
  strengthDeg: number;
  durationSeconds: number;
  source: Vector3Like | null;
}

export class KickPlugin implements CameraPipelinePlugin {
  readonly id = 'kick';

  private readonly _getMotionScale: () => number;
  private _pending: PendingKick | null = null;

  /** Rises to 1 while a kick holds, then recovers through a damped overshoot to 0. */
  private readonly _envelope: SpringState = { position: 0, velocity: 0 };
  private _holdRemaining = 0;

  /** Signed offsets for the current kick. Positive yaw turns right, negative pitch looks down. */
  private _yawDeg = 0;
  private _pitchDeg = 0;
  /** Lens displacement for the current kick, along the camera's right and up axes. */
  private _lensRight = 0;
  private _lensUp = 0;

  constructor(options: KickPluginOptions = {}) {
    this._getMotionScale = options.getMotionScale ?? (() => 1);
  }

  /**
   * Fire a kick. It starts on the next frame, when the camera's pose is known, so a source is
   * measured from where the camera really is. A new kick replaces one that is still running.
   */
  kick(request: KickRequest): void {
    const source = request.source;
    const usableSource =
      source !== undefined && Number.isFinite(source.x) && Number.isFinite(source.y) && Number.isFinite(source.z)
        ? { x: source.x, y: source.y, z: source.z }
        : null;
    this._pending = {
      strengthDeg: clamp(finiteOr(request.strengthDeg, 0), 0, KICK_MAX_STRENGTH_DEG),
      durationSeconds: clamp(
        finiteOr(request.durationSeconds, MIN_DURATION_SECONDS),
        MIN_DURATION_SECONDS,
        MAX_DURATION_SECONDS,
      ),
      source: usableSource,
    };
  }

  afterPosition(state: CameraFrameState, deltaTime: number): void {
    const step = deltaTime > 0 ? Math.min(deltaTime, MAX_STEP_SECONDS) : 0;
    if (this._pending !== null) {
      this._start(state, this._pending);
      this._pending = null;
    }

    this._holdRemaining = Math.max(0, this._holdRemaining - step);
    stepSpring(this._envelope, this._holdRemaining > 0 ? 1 : 0, ENVELOPE_FREQUENCY_HZ, ENVELOPE_DAMPING_RATIO, step);

    const motion = clamp(finiteOr(this._getMotionScale(), 1), 0, 1);
    const scale = motion * this._envelope.position;
    if (scale === 0) return;

    // Camera basis on the horizontal plane. The right axis is up × forward, which points to +X
    // for a camera looking down +Z, the same convention the rest of the camera code uses.
    const forward = forwardOf(state);
    const right = rightOf(forward);

    const distance = Math.max(
      MIN_DISTANCE,
      Math.hypot(state.target.x - state.position.x, state.target.y - state.position.y, state.target.z - state.position.z),
    );
    const aimSideways = distance * Math.tan(this._yawDeg * DEG_TO_RAD * scale);
    const aimVertical = distance * Math.tan(this._pitchDeg * DEG_TO_RAD * scale);
    state.target.x += right.x * aimSideways;
    state.target.z += right.z * aimSideways;
    state.target.y += aimVertical;

    // The lens step is capped on its length, so spring overshoot cannot exceed the cap either.
    const lensX = this._lensRight * scale * right.x;
    const lensY = this._lensUp * scale;
    const lensZ = this._lensRight * scale * right.z;
    const lensLength = Math.hypot(lensX, lensY, lensZ);
    const limit = lensLength > KICK_MAX_LENS_OFFSET ? KICK_MAX_LENS_OFFSET / lensLength : 1;
    state.position.x += lensX * limit;
    state.position.y += lensY * limit;
    state.position.z += lensZ * limit;
  }

  /** Work out this kick's offsets from the camera pose on the frame it starts. */
  private _start(state: CameraFrameState, kick: PendingKick): void {
    this._holdRemaining = kick.durationSeconds;
    this._yawDeg = 0;
    this._pitchDeg = 0;
    this._lensRight = 0;
    this._lensUp = 0;

    if (kick.source === null) {
      // Landing dip: look down and drop the lens by the same fraction of the cap.
      const fraction = kick.strengthDeg / KICK_MAX_STRENGTH_DEG;
      this._pitchDeg = -kick.strengthDeg;
      this._lensUp = -fraction * KICK_MAX_LENS_OFFSET;
      return;
    }

    // Sideways bearing of the source on the horizontal plane: +1 is straight to the right and -1
    // straight to the left. A source ahead or behind has no sideways component, so it gives no turn.
    const forward = forwardOf(state);
    const right = rightOf(forward);
    const toSourceX = kick.source.x - state.position.x;
    const toSourceZ = kick.source.z - state.position.z;
    const sideways = toSourceX * right.x + toSourceZ * right.z;
    const ahead = toSourceX * forward.x + toSourceZ * forward.z;
    const planar = Math.hypot(sideways, ahead);
    const bearing = planar > 1e-6 ? sideways / planar : 0;

    const fraction = kick.strengthDeg / KICK_MAX_STRENGTH_DEG;
    this._yawDeg = -kick.strengthDeg * bearing;
    this._lensRight = -fraction * KICK_MAX_LENS_OFFSET * bearing;
  }
}

/** Horizontal unit vector the camera looks along. Falls back to +Z when the view is vertical. */
function forwardOf(state: CameraFrameState): Vector3Like {
  const x = state.target.x - state.position.x;
  const z = state.target.z - state.position.z;
  const length = Math.hypot(x, z);
  return length > 1e-9 ? { x: x / length, y: 0, z: z / length } : { x: 0, y: 0, z: 1 };
}

/** Horizontal unit vector to the camera's right, which is up × forward. */
function rightOf(forward: Vector3Like): Vector3Like {
  return { x: forward.z, y: 0, z: -forward.x };
}
