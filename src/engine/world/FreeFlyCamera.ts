// src/engine/world/FreeFlyCamera.ts
// Noclip free-fly camera for Level Editor Dev Mode.
// Takes over the existing ArcRotateCamera and drives it directly each frame
// via WASD + mouse look, with no physics or terrain constraints.
// CLIENT-ONLY — no server state or multiplayer visibility.

import { ArcRotateCamera, Vector3, Scene, KeyboardEventTypes, type Observer } from '@babylonjs/core';
import type { InputManager } from '../core/InputManager';

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export interface FreeFlyCameraOptions {
  /** Base movement speed in units/sec. Default: 20 */
  moveSpeed: number;
  /** Sprint multiplier applied when Shift is held. Default: 3 */
  sprintMultiplier: number;
  /**
   * Mouse sensitivity in radians per look unit. `lookX`/`lookY` arrive from
   * InputManager as pointer pixels / 8, so the default of π/180 reproduces the
   * gameplay camera's turning rate of ~1° per look unit.
   */
  mouseSensitivity: number;
  /**
   * Velocity smoothing rate in 1/s. The fly velocity blends toward the
   * requested velocity exponentially (frame-rate independent), giving gradual
   * starts/stops. 0 disables smoothing (instant velocity). Default: 14.
   */
  acceleration: number;
  /**
   * Look smoothing rate in 1/s. Raw per-frame look deltas are low-pass
   * filtered before rotating the camera, removing jitter without lag.
   * 0 disables smoothing (raw deltas). Default: 18.
   */
  lookSmoothing: number;
}

const DEFAULT_OPTIONS: FreeFlyCameraOptions = {
  moveSpeed: 20,
  sprintMultiplier: 3,
  mouseSensitivity: Math.PI / 180,
  acceleration: 14,
  lookSmoothing: 18,
};

// Elevation clamp limits (±89° in radians, with a small epsilon to avoid gimbal flip)
const ELEVATION_MAX = Math.PI / 2 - 0.01;
const ELEVATION_MIN = -Math.PI / 2 + 0.01;

// World-space up vector (constant — never mutated)
const WORLD_UP = Vector3.Up();

// ---------------------------------------------------------------------------
// FreeFlyCamera
// ---------------------------------------------------------------------------

export class FreeFlyCamera {
  private readonly _camera: ArcRotateCamera;
  private readonly _scene: Scene;
  private readonly _inputManager: InputManager;
  private _options: FreeFlyCameraOptions;

  private _active = false;

  // Internal camera state
  private _azimuth = 0;    // horizontal angle (radians)
  private _elevation = 0;  // vertical angle (radians)

  // Pre-allocated scratch Vector3s to avoid per-frame GC pressure (sub-task 1.10)
  private readonly _scratchPosition = Vector3.Zero();
  private readonly _scratchTarget = Vector3.Zero();
  private readonly _scratchForward = Vector3.Zero();
  private readonly _scratchRight = Vector3.Zero();
  private readonly _scratchVelocity = Vector3.Zero();
  private readonly _scratchDesiredVelocity = Vector3.Zero();

  // Track vertical movement separately from InputManager's gameplay actions.
  private _keyUp = false;    // Space
  private _keyDown = false;  // X
  private _inputEnabled = true;
  private _keyObserver: Observer<{ type: number; event: KeyboardEvent }> | null = null;

  // Smoothed look deltas — low-pass filtered versions of the raw per-frame
  // lookX/lookY (0 when idle). Reset on activate/deactivate.
  private _smoothLookX = 0;
  private _smoothLookY = 0;

  // Stored position at deactivation so the caller can snap the camera back (sub-task 1.9)
  private _lastPosition: Vector3 | null = null;

  constructor(
    camera: ArcRotateCamera,
    scene: Scene,
    inputManager: InputManager,
    options: Partial<FreeFlyCameraOptions> = {},
  ) {
    this._camera = camera;
    this._scene = scene;
    this._inputManager = inputManager;
    this._options = { ...DEFAULT_OPTIONS, ...options };
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  get isActive(): boolean {
    return this._active;
  }

  /**
   * Returns the camera position at the time of the last `deactivate()` call,
   * so the caller can snap the camera back to the player position.
   * Null if `deactivate()` has not been called yet.
   */
  get lastPosition(): Vector3 | null {
    return this._lastPosition ? this._lastPosition.clone() : null;
  }

  /**
   * Activate the free-fly camera.
   * Seeds azimuth/elevation from the direction `startTarget - startPosition` (sub-task 1.8).
   */
  activate(startPosition: Vector3, startTarget: Vector3): void {
    if (this._active) return;
    this._active = true;
    this._inputEnabled = true;

    // Copy start position into internal state
    this._scratchPosition.copyFrom(startPosition);
    this._scratchTarget.copyFrom(startTarget);

    // Start from rest — no residual velocity or look smoothing from a
    // previous activation
    this._scratchVelocity.setAll(0);
    this._smoothLookX = 0;
    this._smoothLookY = 0;

    // Seed azimuth and elevation from the initial look direction (sub-task 1.8)
    // Use scratchForward temporarily to compute the direction without allocation
    this._scratchForward.copyFrom(startTarget).subtractInPlace(startPosition);
    const horizontalLen = Math.sqrt(
      this._scratchForward.x * this._scratchForward.x +
      this._scratchForward.z * this._scratchForward.z,
    );
    this._azimuth = Math.atan2(this._scratchForward.x, this._scratchForward.z);
    this._elevation = Math.atan2(this._scratchForward.y, horizontalLen);
    // Clamp immediately in case the seeded direction is extreme
    this._elevation = Math.max(ELEVATION_MIN, Math.min(ELEVATION_MAX, this._elevation));

    // Register vertical movement keys.
    this._attachKeyboard();

    // Immediately write to camera so there's no one-frame jump
    this._camera.position.copyFrom(this._scratchPosition);
    this._camera.setTarget(this._scratchTarget);
    // ArcRotateCamera derives its rendered position from spherical
    // (alpha, beta, radius) on every view-matrix compute — rebuild them from
    // the just-written position/target so the render matches (same pattern as
    // BabylonCameraSystem).
    this._camera.rebuildAnglesAndRadius();
  }

  /**
   * Deactivate the free-fly camera.
   * Stores the current position so the caller can snap the camera back (sub-task 1.9).
   */
  deactivate(): void {
    if (!this._active) return;
    this._active = false;

    // Store position for the caller to use when snapping back (sub-task 1.9)
    this._lastPosition = this._scratchPosition.clone();

    this._detachKeyboard();
    this._keyUp = false;
    this._keyDown = false;
    this._scratchVelocity.setAll(0);
    this._smoothLookX = 0;
    this._smoothLookY = 0;
  }

  /** Pause movement while the editor cursor belongs to its tools. */
  setInputEnabled(enabled: boolean): void {
    this._inputEnabled = enabled;
    this._keyUp = false;
    this._keyDown = false;
    this._scratchVelocity.setAll(0);
    this._smoothLookX = 0;
    this._smoothLookY = 0;
  }

  /**
   * Teleport to a position (optionally looking at a target), resetting
   * velocity/look state. Works whether active or not — writes the camera
   * directly, exactly like `update()` does. Used by the editor's structure
   * browser focus.
   */
  teleportTo(
    position: { x: number; y: number; z: number },
    lookAt?: { x: number; y: number; z: number },
  ): void {
    this._scratchPosition.set(position.x, position.y, position.z);
    if (lookAt) {
      this._scratchForward.set(
        lookAt.x - position.x,
        lookAt.y - position.y,
        lookAt.z - position.z,
      );
      const horizontalLen = Math.sqrt(
        this._scratchForward.x * this._scratchForward.x +
        this._scratchForward.z * this._scratchForward.z,
      );
      this._azimuth = Math.atan2(this._scratchForward.x, this._scratchForward.z);
      this._elevation = Math.atan2(this._scratchForward.y, horizontalLen);
      this._elevation = Math.max(ELEVATION_MIN, Math.min(ELEVATION_MAX, this._elevation));
      const cosEl = Math.cos(this._elevation);
      this._scratchForward.set(
        cosEl * Math.sin(this._azimuth),
        Math.sin(this._elevation),
        cosEl * Math.cos(this._azimuth),
      );
      this._scratchTarget.set(lookAt.x, lookAt.y, lookAt.z);
    } else {
      this._scratchTarget.copyFrom(this._scratchPosition).addInPlace(this._scratchForward);
    }
    this._scratchVelocity.setAll(0);
    this._smoothLookX = 0;
    this._smoothLookY = 0;

    this._camera.position.copyFrom(this._scratchPosition);
    this._camera.setTarget(this._scratchTarget);
    this._camera.rebuildAnglesAndRadius();
  }

  /**
   * Update the camera for this frame.
   * Must be called once per frame while active.
   * @param deltaTime Time since last frame in seconds.
   */
  update(deltaTime: number): void {
    if (!this._inputEnabled) return;
    if (!this._active) return;

    const input = this._inputManager.state;

    // Effective speed (sprint multiplier when Shift is held). Vertical
    // movement (Space/X) shares this speed so it tracks the Fly Speed
    // slider and sprint like the horizontal axes.
    const speed = input.sprint
      ? this._options.moveSpeed * this._options.sprintMultiplier
      : this._options.moveSpeed;

    // Mouse look — low-pass the raw per-frame delta before applying it
    // (frame-rate independent exponential smoothing, sub-task 1.5)
    const lookT = this._options.lookSmoothing > 0
      ? 1 - Math.exp(-this._options.lookSmoothing * deltaTime)
      : 1;
    this._smoothLookX += (input.lookX - this._smoothLookX) * lookT;
    this._smoothLookY += (input.lookY - this._smoothLookY) * lookT;

    // Mouse right (positive lookX) turns the view toward the camera's right
    // (+X when looking along +Z); mouse down (positive lookY) pitches down.
    this._azimuth += this._smoothLookX * this._options.mouseSensitivity;
    this._elevation -= this._smoothLookY * this._options.mouseSensitivity;

    // Clamp elevation to prevent gimbal flip (sub-task 1.6)
    this._elevation = Math.max(ELEVATION_MIN, Math.min(ELEVATION_MAX, this._elevation));

    // Recompute forward vector from updated spherical angles
    const cosEl = Math.cos(this._elevation);
    this._scratchForward.set(
      cosEl * Math.sin(this._azimuth),
      Math.sin(this._elevation),
      cosEl * Math.cos(this._azimuth),
    );

    // Compute right vector as cross(worldUp, forward), then normalise.
    // cross(worldUp, forward) gives the camera-right direction in a right-handed system.
    Vector3.CrossToRef(WORLD_UP, this._scratchForward, this._scratchRight);
    this._scratchRight.normalize();

    // Accumulate the requested movement direction from WASD (sub-task 1.2),
    // Space/X, then normalise the combined direction so
    // diagonal input (e.g. W+D, or forward+up) is not faster than a single axis.
    const desired = this._scratchDesiredVelocity;
    desired.setAll(0);
    if (input.forward) {
      desired.addInPlace(this._scratchForward);
    }
    if (input.back) {
      desired.subtractInPlace(this._scratchForward);
    }
    if (input.right) {
      desired.addInPlace(this._scratchRight);
    }
    if (input.left) {
      desired.subtractInPlace(this._scratchRight);
    }
    if (this._keyUp) {
      desired.y += 1;
    }
    if (this._keyDown) {
      desired.y -= 1;
    }
    const desiredLen = desired.length();
    if (desiredLen > 1) {
      desired.scaleInPlace(1 / desiredLen);
    }
    desired.scaleInPlace(speed);

    // Blend the current velocity toward the requested velocity exponentially
    // so movement starts and stops smoothly (frame-rate independent)
    if (this._options.acceleration > 0) {
      const velT = 1 - Math.exp(-this._options.acceleration * deltaTime);
      this._scratchVelocity.x += (desired.x - this._scratchVelocity.x) * velT;
      this._scratchVelocity.y += (desired.y - this._scratchVelocity.y) * velT;
      this._scratchVelocity.z += (desired.z - this._scratchVelocity.z) * velT;
      // Snap residual velocity to zero once input stops to avoid drift
      if (desiredLen === 0 && this._scratchVelocity.lengthSquared() < 1e-6) {
        this._scratchVelocity.setAll(0);
      }
    } else {
      this._scratchVelocity.copyFrom(desired);
    }

    // Integrate position (velocity is in units/sec)
    this._scratchVelocity.scaleAndAddToRef(deltaTime, this._scratchPosition);

    // Recompute target as position + forward (unit vector)
    this._scratchTarget.copyFrom(this._scratchPosition).addInPlace(this._scratchForward);

    // Write directly to camera, bypassing CameraSystem (sub-task 1.7)
    this._camera.position.copyFrom(this._scratchPosition);
    this._camera.setTarget(this._scratchTarget);
    // Rebuild alpha/beta/radius from the written position/target. Required:
    // setTarget() with the same Vector3 reference short-circuits (value
    // equality) without rebuilding, which would freeze the rendered camera
    // orientation at the activation frame and leave the written position
    // overwritten by stale spherical params at render time.
    this._camera.rebuildAnglesAndRadius();
  }

  /** Update the base movement speed (e.g. from the DebugMenu speed slider). */
  setMoveSpeed(value: number): void {
    this._options.moveSpeed = value;
  }

  /** Update the mouse sensitivity (radians per look unit) from the DebugMenu. */
  setMouseSensitivity(value: number): void {
    this._options.mouseSensitivity = value;
  }

  /** Update the velocity smoothing rate (1/s; 0 = instant). */
  setAcceleration(value: number): void {
    this._options.acceleration = value;
  }

  /** Update the look smoothing rate (1/s; 0 = raw deltas). */
  setLookSmoothing(value: number): void {
    this._options.lookSmoothing = value;
  }

  get moveSpeed(): number {
    return this._options.moveSpeed;
  }

  get mouseSensitivity(): number {
    return this._options.mouseSensitivity;
  }

  get acceleration(): number {
    return this._options.acceleration;
  }

  get lookSmoothing(): number {
    return this._options.lookSmoothing;
  }

  /** Clean up all resources. Safe to call multiple times. */
  dispose(): void {
    if (this._active) {
      this.deactivate();
    }
    this._detachKeyboard();
  }

  // ---------------------------------------------------------------------------
  // Private helpers
  // ---------------------------------------------------------------------------

  /** Track Space (up) and X (down); Ctrl+W is the browser's close shortcut. */
  private _attachKeyboard(): void {
    if (this._keyObserver) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this._keyObserver = (this._scene.onKeyboardObservable as any).add(
      (info: { type: number; event: KeyboardEvent }) => {
        const down = info.type === KeyboardEventTypes.KEYDOWN;
        if (down && !this._inputEnabled) return;
        switch (info.event.code) {
          case 'Space':
            this._keyUp = down;
            break;
          case 'KeyX':
            this._keyDown = down && !info.event.ctrlKey && !info.event.metaKey && !info.event.altKey
              && !FreeFlyCamera._isEditableTarget(info.event.target);
            break;
        }
      },
    );
  }

  private static _isEditableTarget(target: EventTarget | null): boolean {
    const el = target as { tagName?: unknown; isContentEditable?: boolean } | null | undefined;
    if (!el || typeof el.tagName !== 'string') return false;
    return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable === true;
  }

  private _detachKeyboard(): void {
    if (this._keyObserver) {
      this._scene.onKeyboardObservable.remove(this._keyObserver as never);
      this._keyObserver = null;
    }
  }
}
