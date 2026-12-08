/**
 * AnticipationController: engine-agnostic movement anticipation subsystem.
 *
 * Offsets the follow target in the player's movement direction, proportional
 * to speed, creating a "look-ahead" effect. The offset builds up smoothly
 * using configurable interpolation speed and eases back to zero when the
 * player stops.
 *
 * Zero engine dependencies: uses only Vector3Like from types.ts.
 * Pre-allocates scratch objects to avoid per-frame GC pressure.
 *
 * Satisfies Requirements 7.1, 7.2, 7.3, 7.4
 */

import type { Vector3Like, IAnticipationController, SettingsProfileLike } from './types';
import type { SettingsProfile } from './SettingsProfile';

// ─── Constants ───────────────────────────────────────────────────────────────

/** Speed below this threshold is considered "stopped" */
const SPEED_EPSILON = 0.01;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function magnitude(v: Vector3Like): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

// ─── AnticipationController ──────────────────────────────────────────────────

/** Computes the eased look-ahead offset for the follow target. */
export class AnticipationController implements IAnticipationController {
  // ── Internal state ─────────────────────────────────────────────────────────

  /** Current interpolated offset (world-space) */
  private _currentOffset: Vector3Like = { x: 0, y: 0, z: 0 };

  /** Pre-allocated scratch for the result returned each frame */
  private readonly _scratchResult: Vector3Like = { x: 0, y: 0, z: 0 };

  /** Pre-allocated scratch for target offset computation */
  private readonly _scratchTarget: Vector3Like = { x: 0, y: 0, z: 0 };

  // ── Public API ─────────────────────────────────────────────────────────────

  /**
   * Compute the world-space offset to apply to the follow target.
   *
   * Algorithm:
   * 1. Compute target offset = normalize(movementDirection) * min(speed / anticipationFullSpeed, 1.0) * anticipationStrength
   * 2. If player stopped (movementDirection is null or speed ≈ 0), target offset = {0, 0, 0}
   * 3. Lerp current offset toward target offset using anticipationInterpSpeed * deltaTime
   * 4. If lateralOnly, zero out the z component
   * 5. Clamp magnitude to anticipationStrength
   *
   * `deltaTime` is in seconds.
   */
  update(
    movementDirection: Vector3Like | null,
    speed: number,
    profile: SettingsProfileLike,
    deltaTime: number,
  ): Vector3Like {
    const settings = (profile as unknown as SettingsProfile).anticipation;

    // If anticipation is disabled, decay to zero and return
    if (!settings.enableMovementAnticipation) {
      this._currentOffset.x = 0;
      this._currentOffset.y = 0;
      this._currentOffset.z = 0;
      this._scratchResult.x = 0;
      this._scratchResult.y = 0;
      this._scratchResult.z = 0;
      return this._scratchResult;
    }

    const maxOffset = settings.anticipationStrength;
    const interpSpeed = settings.anticipationInterpSpeed;
    const fullSpeed = settings.anticipationFullSpeed;

    // Step 1 & 2: Compute target offset
    const isStopped = movementDirection === null || speed < SPEED_EPSILON;

    if (isStopped) {
      // Target is zero: ease back to center
      this._scratchTarget.x = 0;
      this._scratchTarget.y = 0;
      this._scratchTarget.z = 0;
    } else {
      // Normalize movement direction
      const dirMag = magnitude(movementDirection);
      if (dirMag < SPEED_EPSILON) {
        this._scratchTarget.x = 0;
        this._scratchTarget.y = 0;
        this._scratchTarget.z = 0;
      } else {
        const invMag = 1.0 / dirMag;
        const speedFactor = Math.min(speed / fullSpeed, 1.0);
        const scale = speedFactor * maxOffset;

        this._scratchTarget.x = movementDirection.x * invMag * scale;
        this._scratchTarget.y = movementDirection.y * invMag * scale;
        this._scratchTarget.z = movementDirection.z * invMag * scale;
      }
    }

    // Step 3: Lerp current offset toward target
    const t = clamp(interpSpeed * deltaTime, 0, 1);
    this._currentOffset.x = lerp(this._currentOffset.x, this._scratchTarget.x, t);
    this._currentOffset.y = lerp(this._currentOffset.y, this._scratchTarget.y, t);
    this._currentOffset.z = lerp(this._currentOffset.z, this._scratchTarget.z, t);

    // Step 4: If lateralOnly, zero out z (forward/back component)
    if (settings.lateralOnly) {
      this._currentOffset.z = 0;
    }

    // Step 5: Clamp magnitude to maxOffset
    const currentMag = magnitude(this._currentOffset);
    if (currentMag > maxOffset && currentMag > SPEED_EPSILON) {
      const clampScale = maxOffset / currentMag;
      this._currentOffset.x *= clampScale;
      this._currentOffset.y *= clampScale;
      this._currentOffset.z *= clampScale;
    }

    // Copy to scratch result for return
    this._scratchResult.x = this._currentOffset.x;
    this._scratchResult.y = this._currentOffset.y;
    this._scratchResult.z = this._currentOffset.z;

    return this._scratchResult;
  }
}
