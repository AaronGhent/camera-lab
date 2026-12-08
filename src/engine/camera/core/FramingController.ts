/**
 * FramingController: engine-agnostic framing subsystem.
 *
 * Computes lateral shoulder offset, dynamic distance (aim state),
 * and pitch-to-height curve. All outputs are pure numbers consumed
 * by the orchestrator to position the camera.
 *
 * Zero engine dependencies: uses only Vector3Like from types.ts.
 * Pre-allocates scratch objects to avoid per-frame GC pressure.
 *
 */

import { ShoulderSide } from './types';
import type { IFramingController, SettingsProfileLike } from './types';
import type { SettingsProfile } from './SettingsProfile';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

// ─── FramingController ───────────────────────────────────────────────────────

/** Blends profile framing into radius, pivot height and shoulder offset. */
export class FramingController implements IFramingController {
  // ── Public readonly state ──────────────────────────────────────────────────

  private _shoulderSide: ShoulderSide = ShoulderSide.Right;
  private _currentLateralOffset = 0;
  private _currentDistance = -1; // -1 = uninitialized, will snap to profile on first update
  private _currentHeightOffset = 0;

  // ── Internal transition state ──────────────────────────────────────────────

  /** Target lateral offset based on shoulder side */
  private _targetLateralOffset = 0;

  /** Shoulder swap transition progress [0, 1]: 1 means complete */
  private _shoulderTransitionProgress = 1;

  /** Lateral offset at the start of a shoulder swap */
  private _shoulderTransitionFrom = 0;

  /** Duration of the shoulder swap in seconds (from profile) */
  private _shoulderSwapDuration = 0.3;

  /** Target distance (aim vs normal) */
  private _targetDistance = 5;

  /** Target height offset from pitch curve */
  private _targetHeightOffset = 0;

  // ── Pre-allocated scratch (for future expansion) ───────────────────────────

  private readonly _scratchFraming = { radius: 0, heightOffset: 0, lateralOffset: 0 };

  // ── IFramingController interface ───────────────────────────────────────────

  get shoulderSide(): ShoulderSide {
    return this._shoulderSide;
  }

  get currentLateralOffset(): number {
    return this._currentLateralOffset;
  }

  get currentDistance(): number {
    return this._currentDistance;
  }

  get currentHeightOffset(): number {
    return this._currentHeightOffset;
  }

  // ── Update ─────────────────────────────────────────────────────────────────

  /** `deltaTime` is in seconds. */
  update(profile: SettingsProfileLike, pitch: number, isAiming: boolean, deltaTime: number): void {
    const p = profile as unknown as SettingsProfile;
    const framing = p.framing;
    const rotation = p.rotation;

    // ── 1. Shoulder lateral offset ───────────────────────────────────────────
    this._shoulderSwapDuration = framing.shoulderSwapDuration;

    // Compute target lateral offset based on current shoulder side
    const offsetX = framing.cameraOffset.x;
    switch (this._shoulderSide) {
      case ShoulderSide.Left:
        this._targetLateralOffset = -Math.abs(offsetX);
        break;
      case ShoulderSide.Right:
        this._targetLateralOffset = Math.abs(offsetX);
        break;
      case ShoulderSide.Center:
        this._targetLateralOffset = 0;
        break;
    }

    // Advance shoulder swap transition
    if (this._shoulderTransitionProgress < 1) {
      const duration = this._shoulderSwapDuration > 0 ? this._shoulderSwapDuration : 0.001;
      this._shoulderTransitionProgress += deltaTime / duration;
      this._shoulderTransitionProgress = clamp(this._shoulderTransitionProgress, 0, 1);

      // Smoothstep for nicer transition
      const t = this._shoulderTransitionProgress;
      const smooth = t * t * (3 - 2 * t);
      this._currentLateralOffset = lerp(this._shoulderTransitionFrom, this._targetLateralOffset, smooth);
    } else {
      this._currentLateralOffset = this._targetLateralOffset;
    }

    // ── 2. Dynamic distance (aim state) ──────────────────────────────────────
    const aimDistance = framing.distanceMin + 1;
    const normalDistance = framing.cameraDistance;

    if (isAiming) {
      this._targetDistance = aimDistance;
    } else {
      this._targetDistance = normalDistance;
    }

    // Smooth distance transition using exponential easing
    // On first frame, snap to target distance immediately (no lerp from uninitialized value)
    if (this._currentDistance < 0) {
      this._currentDistance = this._targetDistance;
    } else {
      // Use 1 - exp(-speed * dt) for frame-rate independent smoothing
      // Speed of 5.0 gives ~95% convergence in 0.6 seconds
      const speed = 5.0;
      const distanceLerpFactor = 1 - Math.exp(-speed * deltaTime);
      this._currentDistance = lerp(this._currentDistance, this._targetDistance, distanceLerpFactor);
    }

    // Clamp distance to [distanceMin, distanceMax]
    this._currentDistance = clamp(this._currentDistance, framing.distanceMin, framing.distanceMax);

    // ── 3. Pitch-to-height curve ─────────────────────────────────────────────
    // Normalize pitch to [-1, 1] using minPitch/maxPitch from rotation settings
    const minPitch = rotation.minPitch;
    const maxPitch = rotation.maxPitch;

    let normalizedPitch = 0;
    if (maxPitch !== minPitch) {
      // Map pitch into [-1, 1]: minPitch → -1, maxPitch → +1
      normalizedPitch = clamp(
        (pitch - minPitch) / (maxPitch - minPitch) * 2 - 1,
        -1,
        1,
      );
    }

    // Lower pitch (looking down, negative normalizedPitch) → positive height addition
    // Higher pitch (looking up, positive normalizedPitch) → negative height addition
    // Use pivotHeight as the base height scale factor
    const heightRange = framing.pivotHeight;
    this._targetHeightOffset = -normalizedPitch * heightRange;

    // ── 4. Height smoothing ──────────────────────────────────────────────────
    const heightSpeed = 1.0 / Math.max(framing.framingBlendTime, 0.01);
    const heightLerpFactor = 1 - Math.exp(-heightSpeed * deltaTime);
    this._currentHeightOffset = lerp(this._currentHeightOffset, this._targetHeightOffset, heightLerpFactor);
  }

  // ── Shoulder control ───────────────────────────────────────────────────────

  /**
   * Snap the internal distance state to an exact value, bypassing the distance
   * lerp. Used for cinematic hard cuts where the distance must change instantly.
   */
  snapDistance(distance: number): void {
    this._currentDistance = distance;
    this._targetDistance = distance;
  }

  swapShoulder(): void {
    // Cycle: Right → Left → Right (or Center → Right if center)
    switch (this._shoulderSide) {
      case ShoulderSide.Right:
        this._beginShoulderTransition(ShoulderSide.Left);
        break;
      case ShoulderSide.Left:
        this._beginShoulderTransition(ShoulderSide.Right);
        break;
      case ShoulderSide.Center:
        this._beginShoulderTransition(ShoulderSide.Right);
        break;
    }
  }

  setShoulder(side: ShoulderSide): void {
    if (side === this._shoulderSide) return;
    this._beginShoulderTransition(side);
  }

  // ── Get framing output ─────────────────────────────────────────────────────

  getFraming(): { radius: number; heightOffset: number; lateralOffset: number } {
    this._scratchFraming.radius = this._currentDistance;
    this._scratchFraming.heightOffset = this._currentHeightOffset;
    this._scratchFraming.lateralOffset = this._currentLateralOffset;
    return this._scratchFraming;
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private _beginShoulderTransition(newSide: ShoulderSide): void {
    this._shoulderTransitionFrom = this._currentLateralOffset;
    this._shoulderSide = newSide;
    this._shoulderTransitionProgress = 0;
  }
}
