/**
 * FirstPersonController: engine-agnostic first-person camera subsystem.
 *
 * Computes head bob oscillation and viewmodel offset/rotation each frame.
 * Head bob is a periodic vertical + horizontal oscillation synchronized to
 * movement speed, with sprint multiplier and smooth decay when stopping.
 * Viewmodel offset positions an equipped item relative to the camera with
 * a reduced bob applied via a configurable lag factor.
 *
 * Zero engine dependencies: uses only Vector3Like from types.ts.
 * Pre-allocates scratch objects to avoid per-frame GC pressure.
 *
 * Satisfies Requirements 16.1, 16.2, 16.3, 16.4, 16.5, 18.1, 18.2, 18.4
 */

import type { Vector3Like, IFirstPersonController, SettingsProfileLike } from './types';
import type { SettingsProfile } from './SettingsProfile';

// ─── Constants ───────────────────────────────────────────────────────────────

/** Speed below this threshold is considered "stopped" */
const SPEED_EPSILON = 0.01;

/** Two pi constant */
const TWO_PI = Math.PI * 2;

/** Maximum amplitude cap (prevents extreme values from bad config) */
const MAX_AMPLITUDE_CAP = 0.5;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

// ─── FirstPersonController ───────────────────────────────────────────────────

/** Computes head bob and viewmodel motion for first person. */
export class FirstPersonController implements IFirstPersonController {
  // ── Internal state ─────────────────────────────────────────────────────────

  /** Oscillation phase (radians), advances with movement */
  private _phase = 0;

  /** Current effective amplitude (smoothed for decay) */
  private _currentAmplitude = 0;

  // ── Pre-allocated scratch objects ──────────────────────────────────────────

  private readonly _scratchHeadBob: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly _scratchViewmodelOffset: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly _scratchViewmodelRotation: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly _scratchResult = {
    headBobOffset: null as unknown as Vector3Like,
    viewmodelOffset: null as unknown as Vector3Like,
    viewmodelRotation: null as unknown as Vector3Like,
  };

  constructor() {
    this._scratchResult.headBobOffset = this._scratchHeadBob;
    this._scratchResult.viewmodelOffset = this._scratchViewmodelOffset;
    this._scratchResult.viewmodelRotation = this._scratchViewmodelRotation;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /**
   * Compute head bob offset, viewmodel offset, and viewmodel rotation.
   *
   * Algorithm:
   * 1. Compute effective amplitude = min(speed * baseAmplitude, maxCap) * sprintMultiplier
   * 2. When speed ≈ 0, decay _currentAmplitude toward zero over decayDuration
   * 3. Advance phase: _phase += speed * baseFrequency * deltaTime * 2π
   * 4. Head bob: vertical = sin(phase) * amplitudeV, horizontal = cos(phase * 2) * amplitudeH
   * 5. Viewmodel offset = static offset + headBob * viewmodelBobLagFactor
   * 6. Viewmodel rotation = small tilt based on horizontal bob
   *
   * `deltaTime` is in seconds.
   */
  update(
    speed: number,
    isSprinting: boolean,
    profile: SettingsProfileLike,
    deltaTime: number,
  ): { headBobOffset: Vector3Like; viewmodelOffset: Vector3Like; viewmodelRotation: Vector3Like } {
    const fp = (profile as unknown as SettingsProfile).firstPerson;

    const amplitudeV = fp.headBobAmplitudeV;
    const amplitudeH = fp.headBobAmplitudeH;
    const baseFrequency = fp.headBobBaseFrequency;
    const sprintMultiplier = fp.headBobSprintMultiplier;
    const decayDuration = fp.headBobDecayDuration;
    const viewmodelBobLag = fp.viewmodelBobLagFactor;

    // Step 1: Compute target amplitude
    const isMoving = speed > SPEED_EPSILON;
    let targetAmplitude: number;

    if (isMoving) {
      // Scale amplitude with speed, cap at maximum
      targetAmplitude = Math.min(speed * 1.0, MAX_AMPLITUDE_CAP);
      // Apply sprint multiplier
      if (isSprinting) {
        targetAmplitude *= sprintMultiplier;
        // Re-cap after sprint multiplier
        targetAmplitude = Math.min(targetAmplitude, MAX_AMPLITUDE_CAP);
      }
    } else {
      targetAmplitude = 0;
    }

    // Step 2: Smooth amplitude transition (decay when stopping)
    if (isMoving) {
      // Snap to target when moving (responsive feel)
      this._currentAmplitude = targetAmplitude;
    } else {
      // Decay toward zero over decayDuration
      const decayRate = decayDuration > SPEED_EPSILON ? deltaTime / decayDuration : 1.0;
      this._currentAmplitude = lerp(this._currentAmplitude, 0, clamp(decayRate, 0, 1));
    }

    // Step 3: Advance phase (only when amplitude is non-zero to avoid drift)
    if (this._currentAmplitude > SPEED_EPSILON) {
      this._phase += speed * baseFrequency * deltaTime * TWO_PI;
      // Keep phase in [0, 2π] to avoid floating point issues over time
      if (this._phase > TWO_PI) {
        this._phase -= TWO_PI * Math.floor(this._phase / TWO_PI);
      }
    }

    // Step 4: Compute head bob offset
    const verticalBob = Math.sin(this._phase) * amplitudeV * this._currentAmplitude;
    const horizontalBob = Math.cos(this._phase * 2) * amplitudeH * this._currentAmplitude;

    this._scratchHeadBob.x = horizontalBob;
    this._scratchHeadBob.y = verticalBob;
    this._scratchHeadBob.z = 0;

    // Step 5: Compute viewmodel offset = static offset + headBob * lagFactor
    this._scratchViewmodelOffset.x = fp.viewmodelOffsetX + horizontalBob * viewmodelBobLag;
    this._scratchViewmodelOffset.y = fp.viewmodelOffsetY + verticalBob * viewmodelBobLag;
    this._scratchViewmodelOffset.z = fp.viewmodelOffsetZ;

    // Step 6: Viewmodel rotation, small tilt based on horizontal bob
    // Roll tilt proportional to horizontal bob for weapon sway effect
    this._scratchViewmodelRotation.x = 0;
    this._scratchViewmodelRotation.y = 0;
    this._scratchViewmodelRotation.z = horizontalBob * viewmodelBobLag * 0.5;

    return this._scratchResult;
  }
}
