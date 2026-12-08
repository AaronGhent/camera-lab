/**
 * SplineController: engine-agnostic Catmull-Rom spline camera controller.
 *
 * Supports two modes:
 * - Tethered: camera tracks the closest point on the spline to the player
 * - Timed: camera moves along the spline at per-segment timing (cutscenes)
 *
 * Pure math: no engine imports. Uses Vector3Like for all 3D operations.
 *
 * Satisfies Requirements 14.1, 14.2, 14.3, 14.4, 14.5, 15.1, 15.2, 15.3, 15.4, 15.5
 */

import type { Vector3Like, SplinePath, ISplineController } from './types';

// ─── Vector3 Helpers ─────────────────────────────────────────────────────────

function vec3(x: number, y: number, z: number): Vector3Like {
  return { x, y, z };
}

function vec3Copy(out: Vector3Like, src: Vector3Like): Vector3Like {
  out.x = src.x;
  out.y = src.y;
  out.z = src.z;
  return out;
}

function vec3Lerp(out: Vector3Like, a: Vector3Like, b: Vector3Like, t: number): Vector3Like {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

function vec3DistanceSq(a: Vector3Like, b: Vector3Like): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

// ─── Catmull-Rom Interpolation ───────────────────────────────────────────────

/**
 * Evaluate a Catmull-Rom spline segment at parameter t ∈ [0, 1].
 *
 * Formula: 0.5 * ((2*p1) + (-p0+p2)*t + (2*p0-5*p1+4*p2-p3)*t² + (-p0+3*p1-3*p2+p3)*t³)
 *
 * @param out - Pre-allocated output vector
 * @param p0 - Control point before segment start
 * @param p1 - Segment start point
 * @param p2 - Segment end point
 * @param p3 - Control point after segment end
 * @param t - Parameter [0, 1]
 */
export function catmullRom(
  out: Vector3Like,
  p0: Vector3Like,
  p1: Vector3Like,
  p2: Vector3Like,
  p3: Vector3Like,
  t: number,
): Vector3Like {
  const t2 = t * t;
  const t3 = t2 * t;

  out.x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * t +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);

  out.y =
    0.5 *
    (2 * p1.y +
      (-p0.y + p2.y) * t +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);

  out.z =
    0.5 *
    (2 * p1.z +
      (-p0.z + p2.z) * t +
      (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
      (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);

  return out;
}

// ─── SplineController ────────────────────────────────────────────────────────

/** Number of samples per segment for closest-point search in tethered mode */
const TETHERED_SAMPLES_PER_SEGMENT = 16;

/** Evaluates authored camera splines and returns pose overrides. */
export class SplineController implements ISplineController {
  // ─── State ───────────────────────────────────────────────────────────────
  private _isActive: boolean = false;
  private _isTimed: boolean = false;
  private _currentSpline: SplinePath | null = null;
  private _elapsed: number = 0;
  private _currentSegment: number = 0;
  private _totalDuration: number = 0;

  // ─── Runtime Override State ──────────────────────────────────────────────
  private _playbackSpeed: number = 1.0;
  private _targetPlaybackSpeed: number = 1.0;
  private _paused: boolean = false;
  private _lookAtOverride: Vector3Like | null = null;
  private _targetLookAtOverride: Vector3Like | null = null;
  private _lookAtOverrideBlend: number = 0; // 0 = no override, 1 = full override

  /** Interpolation speed for runtime overrides (units/sec) */
  private _overrideInterpSpeed: number = 5.0;

  // ─── Scratch objects (pre-allocated to avoid GC pressure) ────────────────
  private readonly _scratchPosition: Vector3Like = vec3(0, 0, 0);
  private readonly _scratchLookAt: Vector3Like = vec3(0, 0, 0);
  private readonly _scratchSample: Vector3Like = vec3(0, 0, 0);

  // ─── Public readonly accessors ───────────────────────────────────────────

  get isActive(): boolean {
    return this._isActive;
  }

  get isTimed(): boolean {
    return this._isTimed;
  }

  /** Current segment index (useful for debug/runtime overrides) */
  get currentSegment(): number {
    return this._currentSegment;
  }

  /** Elapsed time in timed mode */
  get elapsed(): number {
    return this._elapsed;
  }

  /** Total duration of the current timed spline */
  get totalDuration(): number {
    return this._totalDuration;
  }

  // ─── Mode Entry ──────────────────────────────────────────────────────────

  /**
   * Enter tethered mode: camera tracks closest point on spline to player.
   * Satisfies Requirements 14.1, 14.2, 14.3
   */
  enterTethered(spline: SplinePath, playerPos: Vector3Like): void {
    if (spline.controlPoints.length < 2) return;
    this._currentSpline = spline;
    this._isActive = true;
    this._isTimed = false;
    this._elapsed = 0;
    this._currentSegment = 0;

    // Initialize position to closest point on spline
    this._findClosestPointOnSpline(playerPos);
  }

  /**
   * Enter timed mode: camera moves along spline at per-segment timing.
   * Satisfies Requirements 15.1, 15.2
   */
  enterTimed(spline: SplinePath): void {
    if (spline.controlPoints.length < 2) return;
    this._currentSpline = spline;
    this._isActive = true;
    this._isTimed = true;
    this._elapsed = 0;
    this._currentSegment = 0;

    // Compute total duration from segment durations
    const numSegments = spline.controlPoints.length - 1;
    this._totalDuration = 0;
    for (let i = 0; i < numSegments; i++) {
      this._totalDuration += this._getSegmentDuration(i);
    }
  }

  /**
   * Skip: immediately transition to end state of timed sequence.
   * Satisfies Requirement 15.5
   */
  skip(): void {
    if (!this._isActive || !this._isTimed || !this._currentSpline) return;

    // Jump to end of spline
    this._elapsed = this._totalDuration;
    this._currentSegment = this._currentSpline.controlPoints.length - 2;

    // Deactivate: orchestrator will handle transition back
    this._isActive = false;
    this._isTimed = false;
    this._currentSpline = null;
  }

  /**
   * Exit: transition back to standard follow.
   * The orchestrator uses TransitionEngine to blend back smoothly.
   * Satisfies Requirements 14.4, 15.4
   */
  exit(): void {
    this._isActive = false;
    this._isTimed = false;
    this._currentSpline = null;
    this._elapsed = 0;
    this._currentSegment = 0;
    this._resetOverrides();
  }

  // ─── Runtime Override Methods ─────────────────────────────────────────────

  /**
   * Set the playback speed for timed spline playback.
   * Takes effect smoothly using configurable interpolation.
   * A speed of 1.0 is normal, 0.5 is half speed, 2.0 is double speed.
   *
   * Satisfies Requirement 34.1
   */
  setPlaybackSpeed(speed: number): void {
    this._targetPlaybackSpeed = Math.max(0, speed);
  }

  /**
   * Set a look-at target override. While active, the camera will smoothly
   * blend toward looking at this target instead of the segment-defined target.
   * Pass null to clear the override.
   *
   * Satisfies Requirement 34.2
   */
  setLookAtOverride(target: Vector3Like | null): void {
    if (target) {
      this._targetLookAtOverride = { x: target.x, y: target.y, z: target.z };
    } else {
      this._targetLookAtOverride = null;
    }
  }

  /**
   * Pause spline playback. The camera remains at its current position.
   *
   * Satisfies Requirement 34.3
   */
  pause(): void {
    this._paused = true;
  }

  /**
   * Resume spline playback after a pause.
   *
   * Satisfies Requirement 34.3
   */
  resume(): void {
    this._paused = false;
  }

  /** Whether playback is currently paused */
  get isPaused(): boolean {
    return this._paused;
  }

  /** Current effective playback speed */
  get playbackSpeed(): number {
    return this._playbackSpeed;
  }

  /** Current look-at override target (or null if none) */
  get lookAtOverride(): Vector3Like | null {
    return this._lookAtOverride;
  }

  /** Reset all runtime overrides to defaults */
  private _resetOverrides(): void {
    this._playbackSpeed = 1.0;
    this._targetPlaybackSpeed = 1.0;
    this._paused = false;
    this._lookAtOverride = null;
    this._targetLookAtOverride = null;
    this._lookAtOverrideBlend = 0;
  }

  // ─── Per-Frame Update ────────────────────────────────────────────────────

  /**
   * Update the spline controller. Returns camera position and lookAt target,
   * or null when inactive (orchestrator uses standard follow).
   *
   * Satisfies Requirements 14.2, 14.3, 15.1, 15.2, 15.3, 34.1, 34.2, 34.3, 34.4
   *
   * `deltaTime` is in seconds.
   */
  update(
    playerPos: Vector3Like,
    deltaTime: number,
  ): { position: Vector3Like; lookAt: Vector3Like } | null {
    if (!this._isActive || !this._currentSpline) {
      return null;
    }

    // ─── Update runtime overrides smoothly ─────────────────────────────────
    const interpT = 1 - Math.exp(-this._overrideInterpSpeed * deltaTime);

    // Smooth playback speed interpolation
    this._playbackSpeed += (this._targetPlaybackSpeed - this._playbackSpeed) * interpT;

    // Smooth look-at override blend
    if (this._targetLookAtOverride) {
      if (!this._lookAtOverride) {
        this._lookAtOverride = { x: this._targetLookAtOverride.x, y: this._targetLookAtOverride.y, z: this._targetLookAtOverride.z };
      } else {
        this._lookAtOverride.x += (this._targetLookAtOverride.x - this._lookAtOverride.x) * interpT;
        this._lookAtOverride.y += (this._targetLookAtOverride.y - this._lookAtOverride.y) * interpT;
        this._lookAtOverride.z += (this._targetLookAtOverride.z - this._lookAtOverride.z) * interpT;
      }
      this._lookAtOverrideBlend = Math.min(1, this._lookAtOverrideBlend + interpT);
    } else {
      this._lookAtOverrideBlend = Math.max(0, this._lookAtOverrideBlend - interpT);
      if (this._lookAtOverrideBlend <= 0.001) {
        this._lookAtOverride = null;
        this._lookAtOverrideBlend = 0;
      }
    }

    // ─── Compute effective delta time (paused = 0, scaled by playback speed)
    const effectiveDt = this._paused ? 0 : deltaTime * this._playbackSpeed;

    if (this._isTimed) {
      return this._updateTimed(playerPos, effectiveDt);
    } else {
      return this._updateTethered(playerPos);
    }
  }

  // ─── Tethered Mode ───────────────────────────────────────────────────────

  /**
   * In tethered mode, find the closest point on the spline to the player
   * and look at the player (follow target).
   */
  private _updateTethered(
    playerPos: Vector3Like,
  ): { position: Vector3Like; lookAt: Vector3Like } {
    this._findClosestPointOnSpline(playerPos);

    // Look at the follow target (player position)
    vec3Copy(this._scratchLookAt, playerPos);

    return {
      position: this._scratchPosition,
      lookAt: this._scratchLookAt,
    };
  }

  /**
   * Find the closest point on the spline to the given position by sampling.
   * Writes result into _scratchPosition.
   */
  private _findClosestPointOnSpline(targetPos: Vector3Like): void {
    const spline = this._currentSpline!;
    const points = spline.controlPoints;
    const numSegments = points.length - 1;

    let bestDistSq = Infinity;

    for (let seg = 0; seg < numSegments; seg++) {
      const p0 = this._getControlPoint(seg - 1);
      const p1 = points[seg];
      const p2 = points[seg + 1];
      const p3 = this._getControlPoint(seg + 2);

      for (let s = 0; s <= TETHERED_SAMPLES_PER_SEGMENT; s++) {
        const t = s / TETHERED_SAMPLES_PER_SEGMENT;
        catmullRom(this._scratchSample, p0, p1, p2, p3, t);

        const distSq = vec3DistanceSq(this._scratchSample, targetPos);
        if (distSq < bestDistSq) {
          bestDistSq = distSq;
          vec3Copy(this._scratchPosition, this._scratchSample);
        }
      }
    }
  }

  // ─── Timed Mode ──────────────────────────────────────────────────────────

  /**
   * In timed mode, advance elapsed time and compute position along spline
   * based on segment durations.
   */
  private _updateTimed(
    playerPos: Vector3Like,
    deltaTime: number,
  ): { position: Vector3Like; lookAt: Vector3Like } | null {
    const spline = this._currentSpline!;
    const points = spline.controlPoints;
    const numSegments = points.length - 1;

    this._elapsed += deltaTime;

    // Check if sequence is complete
    if (this._elapsed >= this._totalDuration) {
      this._elapsed = this._totalDuration;
      // Deactivate: orchestrator handles transition back
      this._isActive = false;
      this._isTimed = false;

      // Return final position (last control point)
      const lastPoint = points[points.length - 1];
      vec3Copy(this._scratchPosition, lastPoint);
      this._computeLookAt(numSegments - 1, 1.0, playerPos);

      // Clear spline reference after returning final frame
      const result = {
        position: this._scratchPosition,
        lookAt: this._scratchLookAt,
      };
      this._currentSpline = null;
      return result;
    }

    // Find current segment and local t
    let accumulatedTime = 0;
    let segment = 0;
    let localT = 0;

    for (let i = 0; i < numSegments; i++) {
      const segDuration = this._getSegmentDuration(i);
      if (this._elapsed < accumulatedTime + segDuration) {
        segment = i;
        localT = segDuration > 0 ? (this._elapsed - accumulatedTime) / segDuration : 0;
        break;
      }
      accumulatedTime += segDuration;
      segment = i;
    }

    this._currentSegment = segment;

    // Compute position using Catmull-Rom
    const p0 = this._getControlPoint(segment - 1);
    const p1 = points[segment];
    const p2 = points[segment + 1];
    const p3 = this._getControlPoint(segment + 2);

    catmullRom(this._scratchPosition, p0, p1, p2, p3, localT);

    // Compute look-at target based on segment configuration
    this._computeLookAt(segment, localT, playerPos);

    return {
      position: this._scratchPosition,
      lookAt: this._scratchLookAt,
    };
  }

  // ─── Look-At Computation ─────────────────────────────────────────────────

  /**
   * Compute the look-at target for the current segment.
   * Supports: 'follow' (player), 'fixed' (static point), 'interpolated' (between fixed points).
   * Applies look-at override if active.
   *
   * Satisfies Requirement 15.3, 34.2
   */
  private _computeLookAt(segment: number, localT: number, playerPos: Vector3Like): void {
    const spline = this._currentSpline!;
    const lookAtType = spline.lookAtTargets?.[segment] ?? 'follow';

    switch (lookAtType) {
      case 'follow':
        vec3Copy(this._scratchLookAt, playerPos);
        break;

      case 'fixed': {
        const fixedPoint = spline.fixedLookAtPoints?.[segment];
        if (fixedPoint) {
          vec3Copy(this._scratchLookAt, fixedPoint);
        } else {
          // Fallback to follow if no fixed point defined
          vec3Copy(this._scratchLookAt, playerPos);
        }
        break;
      }

      case 'interpolated': {
        // Interpolate between current segment's fixed point and next segment's fixed point
        const currentFixed = spline.fixedLookAtPoints?.[segment];
        const nextFixed = spline.fixedLookAtPoints?.[segment + 1];

        if (currentFixed && nextFixed) {
          vec3Lerp(this._scratchLookAt, currentFixed, nextFixed, localT);
        } else if (currentFixed) {
          vec3Copy(this._scratchLookAt, currentFixed);
        } else {
          // Fallback to follow
          vec3Copy(this._scratchLookAt, playerPos);
        }
        break;
      }

      default:
        vec3Copy(this._scratchLookAt, playerPos);
        break;
    }

    // Apply look-at override blend if active
    if (this._lookAtOverride && this._lookAtOverrideBlend > 0) {
      vec3Lerp(this._scratchLookAt, this._scratchLookAt, this._lookAtOverride, this._lookAtOverrideBlend);
    }
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────

  /**
   * Get a control point by index, clamping to valid range.
   * For Catmull-Rom, we need points before the first and after the last segment.
   * We clamp to the first/last point to avoid out-of-bounds.
   */
  private _getControlPoint(index: number): Vector3Like {
    const points = this._currentSpline!.controlPoints;
    const clamped = Math.max(0, Math.min(points.length - 1, index));
    return points[clamped];
  }

  /**
   * Get the duration for a given segment.
   * Falls back to 1.0 second if no segment durations are defined.
   */
  private _getSegmentDuration(segmentIndex: number): number {
    const durations = this._currentSpline?.segmentDurations;
    if (durations && segmentIndex < durations.length) {
      return Math.max(0, durations[segmentIndex]);
    }
    return 1.0; // Default 1 second per segment
  }
}
