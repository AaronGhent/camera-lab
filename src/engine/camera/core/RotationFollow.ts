/**
 * RotationFollow: engine-agnostic rotation follow subsystem.
 *
 * Computes yaw (azimuth) follow toward player movement direction and
 * pitch (elevation) follow based on vertical velocity. Replaces the
 * legacy AutoFollow.ts with configurable speeds, idle timeouts,
 * shortest-path rotation, and ceiling anticipation.
 *
 * All angles in the public interface are in DEGREES (matching SettingsProfile).
 * Internal math converts to radians where needed.
 *
 * Zero engine dependencies: uses only Vector3Like from types.ts.
 * Pre-allocates scratch objects to avoid per-frame GC pressure.
 *
 * Satisfies Requirements 5.1, 5.2, 5.3, 5.4, 5.5, 6.1, 6.2, 6.3, 6.4
 */

import type { Vector3Like, IRotationFollow, SettingsProfileLike } from './types';
import type { SettingsProfile } from './SettingsProfile';

// ─── Constants ───────────────────────────────────────────────────────────────

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const TWO_PI = Math.PI * 2;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

/**
 * Compute shortest-path angular delta in radians.
 * Result is always in (-π, π].
 */
function shortestAngleDelta(target: number, current: number): number {
  let delta = target - current;
  // Normalize to (-π, π]
  delta = ((delta % TWO_PI) + TWO_PI + Math.PI) % TWO_PI - Math.PI;
  return delta;
}

// ─── RotationFollow ──────────────────────────────────────────────────────────

/** Smooths azimuth and elevation toward movement and look input. */
export class RotationFollow implements IRotationFollow {
  // ── Internal state ─────────────────────────────────────────────────────────

  /** Time since last manual yaw input (seconds) */
  private _timeSinceManualYawInput = Infinity;

  /** Time since last manual pitch input (seconds) */
  private _timeSinceManualPitchInput = Infinity;

  /** Current pitch ease-back progress: tracks easing back to resting pitch */
  private _pitchEaseBackActive = false;

  /** Smoothed ceiling pitch bias: lerps toward target to avoid snapping */
  private _currentCeilingBias = 0;

  /** Previous elevation for soft constraint delta tracking */
  private _prevElevation: number | null = null;

  /** Previous azimuth for soft constraint delta tracking */
  private _prevAzimuth: number | null = null;

  // ── Pre-allocated scratch result ───────────────────────────────────────────

  private readonly _scratchResult = { azimuth: 0, elevation: 0 };

  // ── IRotationFollow interface ──────────────────────────────────────────────

  /** `deltaTime` is in seconds. */
  update(
    currentAzimuth: number,
    currentElevation: number,
    movementDirection: Vector3Like | null,
    verticalVelocity: number,
    hasManualInput: boolean,
    isStationary: boolean,
    profile: SettingsProfileLike,
    deltaTime: number,
    ceilingDistance?: number | null,
  ): { azimuth: number; elevation: number } {
    const p = (profile as unknown as SettingsProfile).rotation;
    const result = this._scratchResult;

    let azimuth = currentAzimuth;
    let elevation = currentElevation;

    // ── Update manual input timers ─────────────────────────────────────────

    if (hasManualInput) {
      this._timeSinceManualYawInput = 0;
      this._timeSinceManualPitchInput = 0;
    } else {
      this._timeSinceManualYawInput += deltaTime;
      this._timeSinceManualPitchInput += deltaTime;
    }

    // ── Yaw Follow ─────────────────────────────────────────────────────────

    azimuth = this._updateYawFollow(
      azimuth,
      movementDirection,
      isStationary,
      p,
      deltaTime,
    );

    // ── Pitch Follow ───────────────────────────────────────────────────────

    elevation = this._updatePitchFollow(
      elevation,
      verticalVelocity,
      p,
      deltaTime,
    );

    // ── Ceiling Anticipation ───────────────────────────────────────────────

    if (
      p.enableCeilingAnticipation &&
      ceilingDistance != null &&
      ceilingDistance > 0
    ) {
      elevation = this._applyCeilingBias(elevation, ceilingDistance, p, deltaTime);
    } else {
      // No ceiling detected: ease bias back to zero
      this._currentCeilingBias = lerp(this._currentCeilingBias, 0, clamp(p.pitchFollowSpeed * deltaTime, 0, 1));
    }

    // ── Soft Constraints ───────────────────────────────────────────────────

    const softResult = this._applySoftConstraints(azimuth, elevation, p);
    azimuth = softResult.azimuth;
    elevation = softResult.elevation;

    // ── Update previous values for next frame's delta tracking ─────────────

    this._prevElevation = elevation;
    this._prevAzimuth = azimuth;

    // ── Clamp within pitch limits ──────────────────────────────────────────

    elevation = clamp(elevation, p.minPitch, p.maxPitch);

    result.azimuth = azimuth;
    result.elevation = elevation;
    return result;
  }

  // ── Private: Yaw Follow ────────────────────────────────────────────────────

  private _updateYawFollow(
    currentAzimuth: number,
    movementDirection: Vector3Like | null,
    isStationary: boolean,
    p: SettingsProfile['rotation'],
    deltaTime: number,
  ): number {
    // Conditions to skip yaw follow
    if (!p.enableYawFollow) return currentAzimuth;
    if (isStationary) return currentAzimuth;
    if (this._timeSinceManualYawInput < p.yawFollowTimeThreshold) return currentAzimuth;
    if (!movementDirection) return currentAzimuth;

    // Compute target yaw from movement direction (degrees)
    // atan2(x, z) gives angle from +Z axis toward +X axis
    const targetYawRad = Math.atan2(movementDirection.x, movementDirection.z);
    const targetYawDeg = targetYawRad * RAD_TO_DEG;

    // Compute shortest-path delta in radians
    const currentRad = currentAzimuth * DEG_TO_RAD;
    const targetRad = targetYawDeg * DEG_TO_RAD;
    const deltaRad = shortestAngleDelta(targetRad, currentRad);
    const deltaDeg = deltaRad * RAD_TO_DEG;

    // Only follow when angle difference exceeds threshold
    if (Math.abs(deltaDeg) < p.yawFollowAngleThreshold) return currentAzimuth;

    // Apply yaw follow speed
    const step = p.yawFollowSpeed * deltaTime;
    const appliedDelta = Math.abs(deltaDeg) < step
      ? deltaDeg
      : Math.sign(deltaDeg) * step;

    return currentAzimuth + appliedDelta;
  }

  // ── Private: Pitch Follow ──────────────────────────────────────────────────

  private _updatePitchFollow(
    currentElevation: number,
    verticalVelocity: number,
    p: SettingsProfile['rotation'],
    deltaTime: number,
  ): number {
    if (!p.enablePitchFollow) return currentElevation;
    if (this._timeSinceManualPitchInput < p.pitchFollowTimeThreshold) {
      // Manual input suspends pitch follow: also cancel ease-back
      this._pitchEaseBackActive = false;
      return currentElevation;
    }

    const absVelocity = Math.abs(verticalVelocity);

    if (absVelocity > p.pitchFollowMinSpeedThreshold) {
      // Active vertical velocity: adjust pitch proportionally
      this._pitchEaseBackActive = false;

      // Positive velocity = going up → pitch up (negative elevation offset)
      // Negative velocity = falling → pitch down (positive elevation offset)
      let targetOffset: number;
      if (verticalVelocity > 0) {
        targetOffset = -p.maxVerticalPitchUpOffset;
      } else {
        targetOffset = p.maxVerticalPitchDownOffset;
      }

      // Scale by velocity magnitude relative to threshold
      const scale = clamp(
        (absVelocity - p.pitchFollowMinSpeedThreshold) /
          Math.max(p.pitchFollowMinSpeedThreshold, 1),
        0,
        1,
      );
      targetOffset *= scale;

      const targetElevation = p.restingCameraPitch + targetOffset;
      const t = clamp(p.pitchFollowSpeed * deltaTime, 0, 1);
      return lerp(currentElevation, targetElevation, t);
    }

    // Vertical velocity below threshold: ease back to resting pitch
    if (!this._pitchEaseBackActive) {
      this._pitchEaseBackActive = true;
    }

    const easeT = clamp(p.pitchFollowSpeed * deltaTime, 0, 1);
    return lerp(currentElevation, p.restingCameraPitch, easeT);
  }

  // ── Private: Ceiling Anticipation ──────────────────────────────────────────

  private _applyCeilingBias(
    currentElevation: number,
    ceilingDistance: number,
    p: SettingsProfile['rotation'],
    deltaTime: number,
  ): number {
    // Compute target bias: pitch downward proportionally to ceiling proximity.
    // When ceiling is at ceilingUpCheckDistance, target bias is 0.
    // When ceiling is at 0, target bias is maxCeilingPitchOffset.
    const maxDist = p.ceilingUpCheckDistance;
    if (maxDist <= 0) return currentElevation;

    const proximity = clamp(1 - ceilingDistance / maxDist, 0, 1);
    const targetBias = proximity * p.maxCeilingPitchOffset;

    // Smoothly interpolate current bias toward target using pitchFollowSpeed
    const t = clamp(p.pitchFollowSpeed * deltaTime, 0, 1);
    this._currentCeilingBias = lerp(this._currentCeilingBias, targetBias, t);

    // Bias downward means increasing elevation (looking more downward)
    return currentElevation + this._currentCeilingBias;
  }

  // ── Private: Soft Constraints ──────────────────────────────────────────────

  /**
   * Apply soft pitch and yaw constraints.
   *
   * Within the soft zone (tolerance degrees before the hard limit), the
   * effective rotation delta is scaled linearly from 1.0 at the soft zone
   * boundary down to 0.0 at the hard limit. This creates gradual resistance
   * without a perceptible discontinuity at the boundary.
   *
   * The approach tracks the previous frame's angles and scales only the
   * "into the zone" portion of the delta, preserving continuity.
   */
  private _applySoftConstraints(
    azimuth: number,
    elevation: number,
    p: SettingsProfile['rotation'],
  ): { azimuth: number; elevation: number } {
    let resultElevation = elevation;
    let resultAzimuth = azimuth;

    // ── Pitch soft constraints ─────────────────────────────────────────────

    if (p.enablePitchConstraints && p.pitchConstraintTolerance > 0) {
      resultElevation = this._applySoftConstraintAxis(
        elevation,
        this._prevElevation,
        p.minPitch,
        p.maxPitch,
        p.pitchConstraintTolerance,
      );
    }

    // ── Yaw soft constraints ───────────────────────────────────────────────

    if (p.enableYawConstraints && p.yawConstraintTolerance > 0) {
      resultAzimuth = this._applySoftConstraintAxis(
        azimuth,
        this._prevAzimuth,
        p.minYaw,
        p.maxYaw,
        p.yawConstraintTolerance,
      );
    }

    return { azimuth: resultAzimuth, elevation: resultElevation };
  }

  /**
   * Apply soft constraint on a single axis using delta-based scaling.
   *
   * If the angle is within the soft zone (tolerance degrees before the hard
   * limit), the delta that moves further into the zone is scaled by
   * (1 - penetration), where penetration is 0 at the soft zone boundary
   * and 1 at the hard limit. This creates linear resistance that smoothly
   * reduces effective input to zero at the limit.
   */
  private _applySoftConstraintAxis(
    currentAngle: number,
    prevAngle: number | null,
    min: number,
    max: number,
    tolerance: number,
  ): number {
    // If no previous angle tracked yet, just clamp and return
    if (prevAngle === null) {
      return clamp(currentAngle, min, max);
    }

    const delta = currentAngle - prevAngle;
    let result = currentAngle;

    const upperSoftBoundary = max - tolerance;
    const lowerSoftBoundary = min + tolerance;

    // ── Upper soft zone (approaching max) ────────────────────────────────

    if (result > upperSoftBoundary && delta > 0) {
      // Only scale the portion of delta that's within the soft zone
      const entryPoint = Math.max(prevAngle, upperSoftBoundary);
      const deltaInZone = result - entryPoint;

      if (deltaInZone > 0) {
        // Penetration: how far into the soft zone the entry point is (0..1)
        const penetrationAtEntry = clamp(
          (entryPoint - upperSoftBoundary) / tolerance,
          0,
          1,
        );
        // Scale factor decreases linearly from 1 to 0 as penetration goes 0 to 1
        const scaleFactor = 1 - penetrationAtEntry;
        const scaledDelta = deltaInZone * scaleFactor;
        result = entryPoint + scaledDelta;
      }
    }

    // ── Lower soft zone (approaching min) ────────────────────────────────

    if (result < lowerSoftBoundary && delta < 0) {
      // Only scale the portion of delta that's within the soft zone
      const entryPoint = Math.min(prevAngle, lowerSoftBoundary);
      const deltaInZone = entryPoint - result;

      if (deltaInZone > 0) {
        // Penetration: how far into the soft zone the entry point is (0..1)
        const penetrationAtEntry = clamp(
          (lowerSoftBoundary - entryPoint) / tolerance,
          0,
          1,
        );
        // Scale factor decreases linearly from 1 to 0 as penetration goes 0 to 1
        const scaleFactor = 1 - penetrationAtEntry;
        const scaledDelta = deltaInZone * scaleFactor;
        result = entryPoint - scaledDelta;
      }
    }

    // Final hard clamp as safety net
    return clamp(result, min, max);
  }
}
