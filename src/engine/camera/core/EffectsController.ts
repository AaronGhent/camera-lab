/**
 * EffectsController — engine-agnostic camera effects subsystem.
 *
 * Manages speed-based FOV changes, pitch-based distance adjustments,
 * and camera shake with multiple simultaneous instances.
 *
 * Zero engine dependencies — uses only Vector3Like from types.ts.
 * Pre-allocates scratch objects to avoid per-frame GC pressure.
 *
 * Satisfies Requirements 3.1, 3.2, 3.3, 3.4, 9.1, 9.2, 9.3, 9.4, 9.5, 10.1, 10.2, 10.3, 10.4
 */

import type { Vector3Like, IEffectsController, ShakeParams, SettingsProfileLike } from './types';
import type { SettingsProfile } from './SettingsProfile';

// ─── Constants ───────────────────────────────────────────────────────────────

const TWO_PI = 2 * Math.PI;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

// ─── Internal Types ──────────────────────────────────────────────────────────

/** A shake with its axis mask resolved, so `update()` never meets a missing axis. */
interface ResolvedShakeParams extends Omit<ShakeParams, 'axisMask'> {
  axisMask: { x: boolean; y: boolean; z: boolean };
}

interface ShakeInstance {
  params: ResolvedShakeParams;
  elapsed: number;
  seed: number;
}

// ─── EffectsController ───────────────────────────────────────────────────────

export class EffectsController implements IEffectsController {
  // ── Internal state ─────────────────────────────────────────────────────────

  /** Active shake instances */
  private _shakes: ShakeInstance[] = [];

  /** Current interpolated FOV delta for smooth transitions */
  private _currentFovDelta: number = 0;

  /** Current interpolated distance delta for smooth pitch-based transitions */
  private _currentDistanceDelta: number = 0;

  /** Current interpolated speed-based distance delta */
  private _currentSpeedDistanceDelta: number = 0;

  /** Accumulated time for ambient shake noise */
  private _ambientTime: number = 0;

  /** Current interpolated movement shake scale (blends between idle and movement) */
  private _currentMovementShakeScale: number = 0;

  /** Pre-allocated scratch for shake offset computation */
  private readonly _scratchShakeOffset: Vector3Like = { x: 0, y: 0, z: 0 };

  /** Pre-allocated scratch for the result returned each frame */
  private readonly _scratchResult: { fovDelta: number; distanceDelta: number; shakeOffset: Vector3Like } = {
    fovDelta: 0,
    distanceDelta: 0,
    shakeOffset: { x: 0, y: 0, z: 0 },
  };

  // ── Public API ─────────────────────────────────────────────────────────────

  /**
   * Trigger a new camera shake instance.
   * Multiple shakes combine additively.
   * An omitted `axisMask`, or an omitted axis in it, moves that axis.
   */
  addShake(params: ShakeParams): void {
    const mask = params.axisMask;
    this._shakes.push({
      params: {
        ...params,
        axisMask: { x: mask?.x ?? true, y: mask?.y ?? true, z: mask?.z ?? true },
      },
      elapsed: 0,
      seed: Math.random() * 1000,
    });
  }

  /**
   * Update all effects for this frame.
   *
   * Algorithm:
   * 1. Compute speed-based FOV delta (if enabled)
   * 2. Compute pitch-based distance delta (if enabled)
   * 3. Compute speed-based distance delta (if enabled)
   * 4. Compute ambient shake (idle + movement blend)
   * 5. Advance all shake instances, compute combined offset, remove expired
   * 6. Clamp total combined shake to shakeMaxDisplacement
   *
   * `deltaTime` is in seconds.
   */
  update(
    profile: SettingsProfileLike,
    speed: number,
    pitch: number,
    deltaTime: number,
  ): { fovDelta: number; distanceDelta: number; shakeOffset: Vector3Like } {
    const settings = profile as unknown as SettingsProfile;
    const speedEffects = settings.speedEffects;
    const pitchEffects = settings.pitchEffects;
    const shakeSettings = settings.shake;

    // ── 1. Speed-based FOV ─────────────────────────────────────────────────

    let targetFovDelta = 0;

    if (speedEffects.modifyFov) {
      const minSpeed = speedEffects.speedModifierMinSpeed;
      const maxSpeed = speedEffects.speedModifierMaxSpeed;
      const minFov = speedEffects.minFov;
      const maxFov = speedEffects.maxFov;

      if (speed > minSpeed && maxSpeed > minSpeed) {
        // Proportional mapping: speed in [minSpeed, maxSpeed] → FOV in [minFov, maxFov]
        const t = clamp((speed - minSpeed) / (maxSpeed - minSpeed), 0, 1);
        targetFovDelta = lerp(minFov, maxFov, t);
      } else {
        targetFovDelta = minFov;
      }

      // Clamp within [minFov, maxFov]
      targetFovDelta = clamp(targetFovDelta, minFov, maxFov);
    }

    // Smooth interpolation toward target FOV delta
    const fovInterpSpeed = speedEffects.fovInterpSpeed;
    const fovT = clamp(fovInterpSpeed * deltaTime, 0, 1);
    this._currentFovDelta = lerp(this._currentFovDelta, targetFovDelta, fovT);

    // ── 2. Pitch-based distance ────────────────────────────────────────────

    let targetDistanceDelta = 0;

    if (pitchEffects.enablePitchDistanceModifier) {
      // pitch is in radians: negative = looking down, positive = looking up
      // Normalize pitch to [-1, 1] range where -1 = straight down, +1 = straight up
      const normalizedPitch = clamp(pitch / (Math.PI / 2), -1, 1);

      if (normalizedPitch < 0) {
        // Looking down: increase distance by pitchDistanceDownPercent
        targetDistanceDelta = -normalizedPitch * pitchEffects.pitchDistanceDownPercent;
      } else {
        // Looking up: decrease distance by pitchDistanceUpPercent (negative = decrease)
        targetDistanceDelta = -normalizedPitch * pitchEffects.pitchDistanceUpPercent;
      }
    }

    // Smooth interpolation toward target distance delta
    // Use a reasonable interp speed (reuse fovInterpSpeed as a general smoothing factor)
    const distT = clamp(fovInterpSpeed * deltaTime, 0, 1);
    this._currentDistanceDelta = lerp(this._currentDistanceDelta, targetDistanceDelta, distT);

    // ── 3. Speed-based distance ────────────────────────────────────────────

    let targetSpeedDistanceDelta = 0;

    if (speedEffects.modifyCameraDistance) {
      const minSpeed = speedEffects.speedModifierMinSpeed;
      const maxSpeed = speedEffects.speedModifierMaxSpeed;
      const minDist = speedEffects.minCameraDistance;
      const maxDist = speedEffects.maxCameraDistance;

      if (speed > minSpeed && maxSpeed > minSpeed) {
        const t = clamp((speed - minSpeed) / (maxSpeed - minSpeed), 0, 1);
        targetSpeedDistanceDelta = lerp(minDist, maxDist, t);
      } else {
        targetSpeedDistanceDelta = minDist;
      }

      // Clamp within [minDist, maxDist]
      targetSpeedDistanceDelta = clamp(targetSpeedDistanceDelta, minDist, maxDist);
    }

    // Smooth interpolation toward target speed distance delta
    const speedDistT = clamp(speedEffects.cameraDistanceInterpSpeed * deltaTime, 0, 1);
    this._currentSpeedDistanceDelta = lerp(this._currentSpeedDistanceDelta, targetSpeedDistanceDelta, speedDistT);

    // ── 4. Ambient shake (idle + movement) ─────────────────────────────────

    this._ambientTime += deltaTime;

    // Reset scratch offset
    this._scratchShakeOffset.x = 0;
    this._scratchShakeOffset.y = 0;
    this._scratchShakeOffset.z = 0;

    // Determine movement shake scale based on speed
    let targetMovementScale = 0;
    if (shakeSettings.enableMovementShake) {
      const minSpd = shakeSettings.movementShakeMinSpeed;
      const maxSpd = shakeSettings.movementShakeMaxSpeed;
      if (speed >= minSpd && maxSpd > minSpd) {
        const t = clamp((speed - minSpd) / (maxSpd - minSpd), 0, 1);
        targetMovementScale = lerp(shakeSettings.movementShakeMinScale, shakeSettings.movementShakeMaxScale, t);
      } else if (speed >= maxSpd) {
        targetMovementScale = shakeSettings.movementShakeMaxScale;
      }
    }

    // Smooth blend between idle and movement shake
    const shakeInterpT = clamp(shakeSettings.movementShakeInterpSpeed * deltaTime, 0, 1);
    this._currentMovementShakeScale = lerp(this._currentMovementShakeScale, targetMovementScale, shakeInterpT);

    // Compute idle shake contribution (low-frequency sine-based noise)
    if (shakeSettings.enableIdleShake) {
      const idleAmp = shakeSettings.idleShakeAmplitude * shakeSettings.idleShakeScale;
      const idleFreq = shakeSettings.idleShakeFrequency;
      // Use different phase offsets per axis for variety
      const idleX = idleAmp * Math.sin(this._ambientTime * idleFreq * TWO_PI);
      const idleY = idleAmp * Math.sin(this._ambientTime * idleFreq * TWO_PI + 1.7);
      const idleZ = idleAmp * Math.sin(this._ambientTime * idleFreq * TWO_PI + 3.1);

      // Blend idle shake: full when stationary, reduced when moving
      const idleWeight = 1.0 - clamp(this._currentMovementShakeScale / (shakeSettings.movementShakeMaxScale || 1), 0, 1);
      this._scratchShakeOffset.x += idleX * idleWeight;
      this._scratchShakeOffset.y += idleY * idleWeight;
      this._scratchShakeOffset.z += idleZ * idleWeight;
    }

    // Compute movement shake contribution (higher frequency, speed-scaled)
    if (shakeSettings.enableMovementShake && this._currentMovementShakeScale > 0) {
      // Movement shake uses a faster frequency tied to footstep cadence
      const moveFreq = shakeSettings.idleShakeFrequency * 3.0; // ~3x idle frequency for footsteps
      const moveAmp = shakeSettings.idleShakeAmplitude * this._currentMovementShakeScale;
      const moveX = moveAmp * Math.sin(this._ambientTime * moveFreq * TWO_PI + 0.5);
      const moveY = moveAmp * Math.sin(this._ambientTime * moveFreq * TWO_PI + 2.3);
      const moveZ = moveAmp * Math.sin(this._ambientTime * moveFreq * TWO_PI + 4.1);

      this._scratchShakeOffset.x += moveX;
      this._scratchShakeOffset.y += moveY;
      this._scratchShakeOffset.z += moveZ;
    }

    // ── 5. Camera shake instances ──────────────────────────────────────────

    // Process all active shake instances
    let i = 0;
    while (i < this._shakes.length) {
      const shake = this._shakes[i];
      shake.elapsed += deltaTime;

      // Remove expired instances
      if (shake.elapsed >= shake.params.duration) {
        // Swap with last and pop for O(1) removal
        this._shakes[i] = this._shakes[this._shakes.length - 1];
        this._shakes.pop();
        continue;
      }

      // Compute decayed amplitude: amplitude * exp(-decayRate * elapsed)
      const decayedAmplitude = shake.params.amplitude * Math.exp(-shake.params.decayRate * shake.elapsed);

      // Compute oscillation: sin(2π * frequency * elapsed)
      const oscillation = Math.sin(TWO_PI * shake.params.frequency * shake.elapsed);

      // Compute displacement for this instance
      const displacement = decayedAmplitude * oscillation;

      // Apply axis mask and add to combined offset
      // Use seed to offset each axis slightly for variety
      if (shake.params.axisMask.x) {
        this._scratchShakeOffset.x += displacement * Math.cos(shake.seed);
      }
      if (shake.params.axisMask.y) {
        this._scratchShakeOffset.y += displacement * Math.sin(shake.seed + 1.0);
      }
      if (shake.params.axisMask.z) {
        this._scratchShakeOffset.z += displacement * Math.cos(shake.seed + 2.0);
      }

      i++;
    }

    // ── 6. Clamp combined shake displacement ───────────────────────────────

    const maxDisplacement = shakeSettings.shakeMaxDisplacement;
    const shakeMag = Math.sqrt(
      this._scratchShakeOffset.x * this._scratchShakeOffset.x +
      this._scratchShakeOffset.y * this._scratchShakeOffset.y +
      this._scratchShakeOffset.z * this._scratchShakeOffset.z,
    );

    if (shakeMag > maxDisplacement && shakeMag > 0) {
      const scale = maxDisplacement / shakeMag;
      this._scratchShakeOffset.x *= scale;
      this._scratchShakeOffset.y *= scale;
      this._scratchShakeOffset.z *= scale;
    }

    // ── Assemble result ────────────────────────────────────────────────────

    // Combine pitch-based and speed-based distance deltas additively
    const combinedDistanceDelta = this._currentDistanceDelta + this._currentSpeedDistanceDelta;

    this._scratchResult.fovDelta = this._currentFovDelta;
    this._scratchResult.distanceDelta = combinedDistanceDelta;
    this._scratchResult.shakeOffset.x = this._scratchShakeOffset.x;
    this._scratchResult.shakeOffset.y = this._scratchShakeOffset.y;
    this._scratchResult.shakeOffset.z = this._scratchShakeOffset.z;

    return this._scratchResult;
  }
}
