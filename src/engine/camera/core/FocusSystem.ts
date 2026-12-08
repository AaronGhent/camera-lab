/**
 * FocusSystem: engine-agnostic lock-on targeting subsystem.
 *
 * Manages hard and soft lock-on: finding valid targets, tracking them with camera
 * azimuth/elevation, and releasing when targets exceed range, become invalid,
 * or lose line-of-sight for too long.
 *
 * Supports:
 * - Hard lock: fully centers camera on target
 * - Soft lock: biases camera toward target by configurable weight (0-1)
 * - Per-focus profile overrides
 * - Focus event callbacks (focusStart, focusChange, focusEnd)
 * - Visibility-based auto-clear with grace period
 *
 * Zero engine dependencies: uses only Vector3Like and FocusTarget from types.ts.
 * Pre-allocates scratch objects to avoid per-frame GC pressure.
 *
 * Satisfies Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 25.1-25.5, 26.1-26.4, 27.1-27.5, 28.1-28.4
 */

import type { Vector3Like, FocusTarget, IFocusSystem, SettingsProfileLike } from './types';
import type { SettingsProfile } from './SettingsProfile';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

const RAD_TO_DEG = 180 / Math.PI;

// ─── Types ───────────────────────────────────────────────────────────────────

/** Reason a focus lock was released */
export type FocusEndReason = 'manual' | 'range' | 'destroyed' | 'visibility';

/** Focus event types */
export interface FocusEvents {
  focusStart: (target: FocusTarget, mode: 'hard' | 'soft') => void;
  focusChange: (oldTarget: FocusTarget, newTarget: FocusTarget) => void;
  focusEnd: (target: FocusTarget, reason: FocusEndReason) => void;
}

/** Per-focus completion callback */
export type FocusCompletionCallback = (target: FocusTarget, reason: FocusEndReason) => void;

// ─── FocusSystem ─────────────────────────────────────────────────────────────

/** Tracks lock-on targets and returns the camera angles to face them. */
export class FocusSystem implements IFocusSystem {
  // ── Public readonly state ──────────────────────────────────────────────────

  private _isLocked: boolean = false;
  private _lockTarget: FocusTarget | null = null;

  get isLocked(): boolean {
    return this._isLocked;
  }

  get lockTarget(): FocusTarget | null {
    return this._lockTarget;
  }

  // ── Transition state ───────────────────────────────────────────────────────

  /** Progress of the lock-on transition (0 = not started, 1 = fully locked) */
  private _transitionProgress: number = 0;

  /** Whether we are transitioning in (true) or out (false) */
  private _transitioningIn: boolean = false;

  // ── Soft lock state ────────────────────────────────────────────────────────

  /** Whether manual input is currently overriding soft lock */
  private _manualOverrideActive: boolean = false;

  // ── Per-focus override ─────────────────────────────────────────────────────

  /** Partial profile override attached to the current focus target */
  private _profileOverride: Partial<SettingsProfile> | null = null;

  // ── Event callbacks ────────────────────────────────────────────────────────

  private _onFocusStart: ((target: FocusTarget, mode: 'hard' | 'soft') => void) | null = null;
  private _onFocusChange: ((oldTarget: FocusTarget, newTarget: FocusTarget) => void) | null = null;
  private _onFocusEnd: ((target: FocusTarget, reason: FocusEndReason) => void) | null = null;
  private _completionCallback: FocusCompletionCallback | null = null;

  // ── Visibility tracking ────────────────────────────────────────────────────

  /** Time (seconds) since last confirmed line-of-sight */
  private _timeSinceLastLOS: number = 0;

  /** Whether we currently have line-of-sight to the target */
  private _hasLineOfSight: boolean = true;

  // ── Pre-allocated scratch result ───────────────────────────────────────────

  private readonly _scratchResult: { azimuth: number; elevation: number } = {
    azimuth: 0,
    elevation: 0,
  };

  // ── Event Registration ─────────────────────────────────────────────────────

  /**
   * Register a callback for focusStart events.
   */
  onFocusStart(callback: (target: FocusTarget, mode: 'hard' | 'soft') => void): void {
    this._onFocusStart = callback;
  }

  /**
   * Register a callback for focusChange events.
   */
  onFocusChange(callback: (oldTarget: FocusTarget, newTarget: FocusTarget) => void): void {
    this._onFocusChange = callback;
  }

  /**
   * Register a callback for focusEnd events.
   */
  onFocusEnd(callback: (target: FocusTarget, reason: FocusEndReason) => void): void {
    this._onFocusEnd = callback;
  }

  /**
   * Register a per-focus completion callback that fires when the current lock is released.
   */
  setCompletionCallback(callback: FocusCompletionCallback | null): void {
    this._completionCallback = callback;
  }

  // ── Per-Focus Override ─────────────────────────────────────────────────────

  /**
   * Attach a partial SettingsProfile override to the current focus target.
   * The override is blended into the active profile during lock and restored on release.
   */
  setProfileOverride(override: Partial<SettingsProfile> | null): void {
    this._profileOverride = override;
  }

  /**
   * Get the current per-focus profile override (if any).
   */
  getProfileOverride(): Partial<SettingsProfile> | null {
    return this._profileOverride;
  }

  // ── Visibility API ─────────────────────────────────────────────────────────

  /**
   * Set the current line-of-sight status. Called by the orchestrator each frame.
   * When LOS is true, the visibility timer resets.
   * When LOS is false, the timer accumulates.
   */
  setLineOfSight(hasLOS: boolean): void {
    this._hasLineOfSight = hasLOS;
    if (hasLOS) {
      this._timeSinceLastLOS = 0;
    }
  }

  /**
   * Get the time (seconds) since last confirmed line-of-sight.
   */
  get timeSinceLastLOS(): number {
    return this._timeSinceLastLOS;
  }

  // ── Soft Lock API ──────────────────────────────────────────────────────────

  /**
   * Notify the focus system that manual input is active this frame.
   * In soft lock mode, this temporarily overrides the soft lock bias.
   */
  setManualInputActive(active: boolean): void {
    this._manualOverrideActive = active;
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /**
   * Attempt to lock on to the closest valid candidate within range.
   *
   * Toggle behavior: if already locked, releases the lock and returns false.
   * Otherwise finds the closest valid candidate within autoClearDistance and locks on.
   *
   * @param profileOverride Optional partial profile override to attach to this focus target
   * @returns true if a lock was acquired, false if released or no valid target found
   */
  tryLockOn(
    playerPos: Vector3Like,
    candidates: FocusTarget[],
    profile: SettingsProfileLike,
    profileOverride?: Partial<SettingsProfile>,
  ): boolean {
    const settings = profile as unknown as SettingsProfile;
    const focusSettings = settings.focus;

    // Toggle behavior: if already locked, release
    if (this._isLocked) {
      this._releaseLockWithReason('manual');
      return false;
    }

    const maxRange = focusSettings.autoClearDistance;

    // Find closest valid candidate within range
    let closestTarget: FocusTarget | null = null;
    let closestDistSq = maxRange * maxRange;

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i];
      if (!candidate.isValid()) continue;

      const pos = candidate.getPosition();
      const dx = pos.x - playerPos.x;
      const dy = pos.y - playerPos.y;
      const dz = pos.z - playerPos.z;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq <= closestDistSq) {
        closestDistSq = distSq;
        closestTarget = candidate;
      }
    }

    if (closestTarget === null) {
      return false;
    }

    // Acquire lock
    this._lockTarget = closestTarget;
    this._isLocked = true;
    this._transitioningIn = true;
    this._transitionProgress = 0;
    this._timeSinceLastLOS = 0;
    this._hasLineOfSight = true;
    this._manualOverrideActive = false;

    // Attach per-focus override if provided
    this._profileOverride = profileOverride ?? null;

    // Emit focusStart event
    if (this._onFocusStart) {
      this._onFocusStart(closestTarget, focusSettings.focusMode);
    }

    return true;
  }

  /**
   * Change the lock target to a new target (e.g., cycling between targets).
   * Emits focusChange event.
   */
  changeLockTarget(
    newTarget: FocusTarget,
    profileOverride?: Partial<SettingsProfile>,
  ): void {
    if (!this._isLocked || this._lockTarget === null) return;

    const oldTarget = this._lockTarget;
    this._lockTarget = newTarget;
    this._timeSinceLastLOS = 0;
    this._hasLineOfSight = true;

    if (profileOverride !== undefined) {
      this._profileOverride = profileOverride;
    }

    // Emit focusChange event
    if (this._onFocusChange) {
      this._onFocusChange(oldTarget, newTarget);
    }
  }

  /**
   * Release the current lock-on target.
   * Begins transition out.
   */
  releaseLock(): void {
    this._releaseLockWithReason('manual');
  }

  /**
   * Update the focus system for this frame.
   *
   * In hard lock mode: returns computed azimuth/elevation (in degrees) to orient
   * the camera toward the lock target, or null if not locked.
   *
   * In soft lock mode: returns blended azimuth/elevation between the current
   * camera angles and the lock target angles, weighted by the soft lock weight.
   * If manual input is active, returns null to let the orchestrator use standard follow.
   *
   * @param currentAzimuth Current camera azimuth (degrees), used for soft lock blending
   * @param currentElevation Current camera elevation (degrees), used for soft lock blending
   * @param deltaTime Frame delta time, in seconds.
   */
  update(
    playerPos: Vector3Like,
    profile: SettingsProfileLike,
    deltaTime: number,
    currentAzimuth?: number,
    currentElevation?: number,
  ): { azimuth: number; elevation: number } | null {
    if (!this._isLocked || this._lockTarget === null) {
      return null;
    }

    const settings = profile as unknown as SettingsProfile;
    const focusSettings = settings.focus;

    // Check if target is still valid
    if (!this._lockTarget.isValid()) {
      this._releaseLockWithReason('destroyed');
      return null;
    }

    // Check distance: release if target exceeds autoClearDistance
    const targetPos = this._lockTarget.getPosition();
    const dx = targetPos.x - playerPos.x;
    const dy = targetPos.y - playerPos.y;
    const dz = targetPos.z - playerPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const maxRange = focusSettings.autoClearDistance;

    if (focusSettings.autoClearByDistance && distSq > maxRange * maxRange) {
      this._releaseLockWithReason('range');
      return null;
    }

    // ── Visibility check ─────────────────────────────────────────────────────
    if (focusSettings.autoClearByVisibility) {
      if (!this._hasLineOfSight) {
        this._timeSinceLastLOS += deltaTime;
      }
      // Release if LOS blocked longer than autoClearVisibilityDelay
      // Grace period is half of autoClearVisibilityDelay
      const graceThreshold = focusSettings.autoClearVisibilityDelay * 0.5;
      if (this._timeSinceLastLOS > focusSettings.autoClearVisibilityDelay && this._timeSinceLastLOS > graceThreshold) {
        this._releaseLockWithReason('visibility');
        return null;
      }
    }

    // Advance transition progress
    const transitionDuration = focusSettings.transitionDuration;
    if (transitionDuration > 0 && this._transitionProgress < 1) {
      this._transitionProgress = clamp(
        this._transitionProgress + deltaTime / transitionDuration,
        0,
        1,
      );
    } else {
      this._transitionProgress = 1;
    }

    // Compute azimuth and elevation from player to target
    // Azimuth: angle in the XZ plane (horizontal rotation)
    const lockAzimuth = Math.atan2(dx, dz) * RAD_TO_DEG;

    // Elevation: angle from horizontal plane to target
    const horizontalDist = Math.sqrt(dx * dx + dz * dz);
    const lockElevation = Math.atan2(dy, horizontalDist) * RAD_TO_DEG;

    // ── Soft lock mode ───────────────────────────────────────────────────────
    if (focusSettings.focusMode === 'soft') {
      // If manual input is active, let the orchestrator handle rotation
      if (this._manualOverrideActive) {
        return null;
      }

      // Blend between current camera angles and lock angles using softReturnSpeed as weight
      const weight = clamp(focusSettings.softReturnSpeed, 0, 1);
      const inputAz = currentAzimuth ?? lockAzimuth;
      const inputEl = currentElevation ?? lockElevation;

      // Linear blend between follow angles and lock angles
      const blendedAzimuth = inputAz + (lockAzimuth - inputAz) * weight;
      const blendedElevation = inputEl + (lockElevation - inputEl) * weight;

      this._scratchResult.azimuth = blendedAzimuth;
      this._scratchResult.elevation = blendedElevation;

      return this._scratchResult;
    }

    // ── Hard lock mode ───────────────────────────────────────────────────────
    // Write to pre-allocated scratch result
    this._scratchResult.azimuth = lockAzimuth;
    this._scratchResult.elevation = lockElevation;

    return this._scratchResult;
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  /**
   * Internal release with reason tracking for events.
   */
  private _releaseLockWithReason(reason: FocusEndReason): void {
    const target = this._lockTarget;

    this._isLocked = false;
    this._lockTarget = null;
    this._transitioningIn = false;
    this._transitionProgress = 0;
    this._timeSinceLastLOS = 0;
    this._hasLineOfSight = true;
    this._manualOverrideActive = false;

    // Emit focusEnd event
    if (target && this._onFocusEnd) {
      this._onFocusEnd(target, reason);
    }

    // Fire completion callback
    if (target && this._completionCallback) {
      this._completionCallback(target, reason);
      this._completionCallback = null;
    }

    // Clear per-focus override
    this._profileOverride = null;
  }

  // ── Accessors for transition state ─────────────────────────────────────────

  /** Current transition progress (0-1). Useful for blending in orchestrator. */
  get transitionProgress(): number {
    return this._transitionProgress;
  }

  /** Whether the system is currently transitioning into lock-on. */
  get isTransitioningIn(): boolean {
    return this._transitioningIn;
  }
}
