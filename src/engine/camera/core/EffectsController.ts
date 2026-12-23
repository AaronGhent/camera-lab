/**
 * EffectsController: engine-agnostic camera effects subsystem.
 *
 * Manages speed-based FOV changes, pitch-based distance adjustments,
 * and camera shake with multiple simultaneous instances.
 *
 * Zero engine dependencies: uses only Vector3Like from types.ts.
 * Pre-allocates scratch objects to avoid per-frame GC pressure.
 */

import type { Vector3Like, IEffectsController, ShakeParams, SettingsProfileLike, EffectsMotion } from './types';
import { DEFAULT_BODY_MOUNT, type BodyMountSettings, type SettingsProfile } from './SettingsProfile';
import { stepSpring, type SpringState } from './SpringDamper';

// ─── Constants ───────────────────────────────────────────────────────────────

const TWO_PI = 2 * Math.PI;
const DEG_TO_RAD = Math.PI / 180;
/** Seconds for strain to close about 63% of the gap to its target. */
const STRAIN_TIME_CONSTANT = 0.25;
/** At full strain every shake amplitude is multiplied by 1 + this. */
const STRAIN_SHAKE_GAIN = 1;
/** Correlation time of the handheld drift, in seconds. Longer means a slower wander. */
const DRIFT_TIME_CONSTANT = 0.8;
/** The re-seat jolt is gone after this many seconds, with a short attack and a fast decay. */
const RESEAT_DURATION = 0.5;
const RESEAT_ATTACK = 0.04;
const RESEAT_DECAY = 0.07;
/** Drift seed used when the constructor gets none. Any fixed value keeps the drift reproducible. */
const DEFAULT_MOUNT_SEED = 0x2f6b9d1;
/** Frame steps longer than this are clamped, matching the 100 ms convention in AGENTS.md. */
const MAX_MOUNT_STEP = 0.1;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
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

/** Computes FOV, distance, shake and body-mount effects for a frame. */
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

  /** Eased strain in [0, 1]. The target comes from `setStrain`. */
  private _strain: number = 0;
  private _strainTarget: number = 0;

  /** Comfort scale for the body mount, in [0, 1]. Applied to the mount only. */
  private _motionScale: number = 1;

  /** Host override of `bodyMount.enabled`. Null means the profile decides. */
  private _bodyMountOverride: boolean | null = null;

  /** Body mount spring per axis, in units. */
  private readonly _mountX: SpringState = { position: 0, velocity: 0 };
  private readonly _mountY: SpringState = { position: 0, velocity: 0 };
  private readonly _mountZ: SpringState = { position: 0, velocity: 0 };

  /** Handheld drift per axis, in units. */
  private _driftX: number = 0;
  private _driftY: number = 0;
  private _driftZ: number = 0;

  /** Re-seat jolt: seconds since its trigger (Infinity when idle), direction, re-arm flag and value. */
  private _joltElapsed: number = Infinity;
  private _joltSign: number = 1;
  private _joltArmed: boolean = true;
  private _joltOffset: number = 0;

  /** Body velocity and horizontal speed from the previous frame. */
  private readonly _previousVelocity: Vector3Like = { x: 0, y: 0, z: 0 };
  private _hasPreviousVelocity: boolean = false;
  private _previousSpeed: number = 0;
  private _hasPreviousSpeed: boolean = false;

  /** Generator state for the drift noise. It advances only while the mount is active. */
  private _rngState: number;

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
   * @param options.seed Seed for the handheld drift. Two controllers with the same seed and the
   * same inputs produce the same offsets.
   */
  constructor(options?: { seed?: number }) {
    this._rngState = (options?.seed ?? DEFAULT_MOUNT_SEED) | 0;
  }

  /**
   * Set the strain target, clamped to [0, 1]. `strain` eases toward it. Strain scales every shake
   * amplitude (ambient, `addShake` and body mount) by up to 2x at full strain.
   */
  setStrain(value: number): void {
    this._strainTarget = clamp(finiteOr(value, 0), 0, 1);
  }

  /** Current eased strain in [0, 1]. */
  get strain(): number {
    return this._strain;
  }

  get lastShakeOffset(): Vector3Like {
    const offset = this._scratchResult.shakeOffset;
    return { x: offset.x, y: offset.y, z: offset.z };
  }

  /**
   * Comfort scale for all camera shake and the body mount, clamped to [0, 1]. The default of 1
   * applies the profile as written. At 0 every shake term is zero. The mount keeps tracking the
   * body, so it carries on from where it was when the scale rises again.
   */
  setMotionScale(value: number): void {
    this._motionScale = clamp(finiteOr(value, 1), 0, 1);
  }

  /** Current motion scale in [0, 1]. */
  get motionScale(): number {
    return this._motionScale;
  }

  /**
   * Force the body mount on or off for every profile. Pass null to follow `bodyMount.enabled`
   * again. Profile objects are never edited.
   */
  setBodyMountOverride(enabled: boolean | null): void {
    this._bodyMountOverride = enabled;
  }

  /** The forced state set by `setBodyMountOverride`, or null when the profile decides. */
  get bodyMountOverride(): boolean | null {
    return this._bodyMountOverride;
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
    motion?: EffectsMotion,
  ): { fovDelta: number; distanceDelta: number; shakeOffset: Vector3Like } {
    const settings = profile as unknown as SettingsProfile;
    const speedEffects = settings.speedEffects;
    const pitchEffects = settings.pitchEffects;
    const shakeSettings = settings.shake;

    // ── 0. Strain: ease toward the target, then scale every shake term by it ─

    const strainDt = deltaTime > 0 ? deltaTime : 0;
    this._strain += (this._strainTarget - this._strain) * (1 - Math.exp(-strainDt / STRAIN_TIME_CONSTANT));
    const strainFactor = 1 + STRAIN_SHAKE_GAIN * this._strain;
    // Motion scale and strain both scale every shake term, the body mount included.
    const shakeFactor = this._motionScale * strainFactor;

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
      this._scratchShakeOffset.x += idleX * idleWeight * shakeFactor;
      this._scratchShakeOffset.y += idleY * idleWeight * shakeFactor;
      this._scratchShakeOffset.z += idleZ * idleWeight * shakeFactor;
    }

    // Compute movement shake contribution (higher frequency, speed-scaled)
    if (shakeSettings.enableMovementShake && this._currentMovementShakeScale > 0) {
      // Movement shake uses a faster frequency tied to footstep cadence
      const moveFreq = shakeSettings.idleShakeFrequency * 3.0; // ~3x idle frequency for footsteps
      const moveAmp = shakeSettings.idleShakeAmplitude * this._currentMovementShakeScale;
      const moveX = moveAmp * Math.sin(this._ambientTime * moveFreq * TWO_PI + 0.5);
      const moveY = moveAmp * Math.sin(this._ambientTime * moveFreq * TWO_PI + 2.3);
      const moveZ = moveAmp * Math.sin(this._ambientTime * moveFreq * TWO_PI + 4.1);

      this._scratchShakeOffset.x += moveX * shakeFactor;
      this._scratchShakeOffset.y += moveY * shakeFactor;
      this._scratchShakeOffset.z += moveZ * shakeFactor;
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
      const displacement = decayedAmplitude * oscillation * shakeFactor;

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

    // ── 5b. Body mount: lag, sway, handheld drift and re-seat jolt ───────────

    const mountSettings = settings.bodyMount ?? DEFAULT_BODY_MOUNT;
    const mountEnabled = this._bodyMountOverride ?? settings.bodyMount?.enabled === true;
    if (mountEnabled) {
      this._stepBodyMount(mountSettings, speed, motion, deltaTime);
      const mountScale = shakeFactor;
      this._scratchShakeOffset.x += mountScale * (this._mountX.position + this._driftX);
      this._scratchShakeOffset.y += mountScale * (this._mountY.position + this._driftY + this._joltOffset);
      this._scratchShakeOffset.z += mountScale * (this._mountZ.position + this._driftZ);
    } else {
      this._resetBodyMount();
    }
    this._rememberBodyMotion(speed, motion);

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

  // ── Body mount ─────────────────────────────────────────────────────────────

  /**
   * Advance the body mount by one frame. The spring follows a target with two parts: the
   * longitudinal and vertical acceleration of the body (the camera lags it) and the centripetal
   * acceleration of a turn (the camera is pushed outward). The drift and the re-seat jolt are
   * added when the spring is read.
   */
  private _stepBodyMount(
    params: BodyMountSettings,
    speed: number,
    motion: EffectsMotion | undefined,
    deltaTime: number,
  ): void {
    const dt = deltaTime > 0 ? Math.min(deltaTime, MAX_MOUNT_STEP) : 0;
    const vx = finiteOr(motion?.velocity?.x ?? 0, 0);
    const vy = finiteOr(motion?.velocity?.y ?? 0, 0);
    const vz = finiteOr(motion?.velocity?.z ?? 0, 0);
    const bodySpeed = finiteOr(speed, 0);
    const yawRate = finiteOr(motion?.yawRate ?? 0, 0);

    // Accelerations come from the change in velocity over this frame.
    let accelX = 0;
    let accelY = 0;
    let accelZ = 0;
    if (dt > 0 && this._hasPreviousVelocity) {
      accelX = (vx - this._previousVelocity.x) / dt;
      accelY = (vy - this._previousVelocity.y) / dt;
      accelZ = (vz - this._previousVelocity.z) / dt;
    }

    // Only the part of the horizontal acceleration along the motion lags the camera. The sideways
    // part is the turn, and the sway term below already covers it. Counting it twice would double
    // the turn response.
    const horizontalSpeedSquared = vx * vx + vz * vz;
    let along = 0;
    if (horizontalSpeedSquared > 1e-8) {
      along = (accelX * vx + accelZ * vz) / horizontalSpeedSquared;
    }

    // Centripetal acceleration of the turn: the yaw rate crossed with the horizontal velocity.
    const omega = yawRate * DEG_TO_RAD;
    const centripetalX = omega * vz;
    const centripetalZ = -omega * vx;

    const lagGain = Math.max(0, finiteOr(params.lagGain, 0));
    const swayGain = Math.max(0, finiteOr(params.swayGain, 0));
    const targetX = -lagGain * along * vx - swayGain * centripetalX;
    const targetY = -lagGain * accelY;
    const targetZ = -lagGain * along * vz - swayGain * centripetalZ;

    const frequency = finiteOr(params.naturalFrequencyHz, 0);
    const damping = finiteOr(params.dampingRatio, 0);
    stepSpring(this._mountX, targetX, frequency, damping, dt);
    stepSpring(this._mountY, targetY, frequency, damping, dt);
    stepSpring(this._mountZ, targetZ, frequency, damping, dt);

    // Handheld drift: a unit-variance Ornstein-Uhlenbeck process. The exact update keeps the
    // variance at noiseAmplitude squared whatever the frame rate, and the wander stays at low
    // frequencies.
    const decay = Math.exp(-dt / DRIFT_TIME_CONSTANT);
    const sigma = Math.max(0, finiteOr(params.noiseAmplitude, 0));
    const drive = sigma * Math.sqrt(Math.max(0, 1 - decay * decay));
    this._driftX = this._driftX * decay + drive * this._nextGaussian();
    this._driftY = this._driftY * decay + drive * this._nextGaussian();
    this._driftZ = this._driftZ * decay + drive * this._nextGaussian();

    // Re-seat: one jolt per sharp change in speed. It re-arms only after the rate has fallen to
    // half the threshold, so a long sprint start does not fire every frame.
    if (this._joltElapsed !== Infinity) this._joltElapsed += dt;
    const speedRate = dt > 0 && this._hasPreviousSpeed ? (bodySpeed - this._previousSpeed) / dt : 0;
    const threshold = Math.max(finiteOr(params.speedChangeThreshold, 0), 1e-6);
    const rate = Math.abs(speedRate);
    if (this._joltArmed && rate >= threshold) {
      this._joltArmed = false;
      this._joltSign = speedRate > 0 ? -1 : 1;
      this._joltElapsed = 0;
    } else if (!this._joltArmed && rate < threshold * 0.5) {
      this._joltArmed = true;
    }
    this._joltOffset = 0;
    if (this._joltElapsed < RESEAT_DURATION) {
      const elapsed = this._joltElapsed;
      const envelope =
        elapsed < RESEAT_ATTACK ? elapsed / RESEAT_ATTACK : Math.exp(-(elapsed - RESEAT_ATTACK) / RESEAT_DECAY);
      this._joltOffset = this._joltSign * Math.max(0, finiteOr(params.reseatStrength, 0)) * envelope;
    }
  }

  /** Next sample from the seeded generator, uniform in [0, 1). */
  private _nextUniform(): number {
    this._rngState = (this._rngState + 0x6d2b79f5) | 0;
    let t = this._rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Standard normal sample built from two uniforms (Box-Muller). */
  private _nextGaussian(): number {
    const u1 = Math.max(this._nextUniform(), 1e-12);
    const u2 = this._nextUniform();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  /** Return the mount to rest, so enabling it later starts from the profile pose. */
  private _resetBodyMount(): void {
    this._mountX.position = 0;
    this._mountX.velocity = 0;
    this._mountY.position = 0;
    this._mountY.velocity = 0;
    this._mountZ.position = 0;
    this._mountZ.velocity = 0;
    this._driftX = 0;
    this._driftY = 0;
    this._driftZ = 0;
    this._joltElapsed = Infinity;
    this._joltOffset = 0;
    this._joltArmed = true;
  }

  /** Store this frame's body velocity and speed, so the next frame can take differences. */
  private _rememberBodyMotion(speed: number, motion: EffectsMotion | undefined): void {
    this._previousVelocity.x = finiteOr(motion?.velocity?.x ?? 0, 0);
    this._previousVelocity.y = finiteOr(motion?.velocity?.y ?? 0, 0);
    this._previousVelocity.z = finiteOr(motion?.velocity?.z ?? 0, 0);
    this._hasPreviousVelocity = true;
    this._previousSpeed = finiteOr(speed, 0);
    this._hasPreviousSpeed = true;
  }
}
