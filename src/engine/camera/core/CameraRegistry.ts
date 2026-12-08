/**
 * CameraRegistry: engine-agnostic multi-camera switching logic.
 *
 * Maintains a registry of named camera instances with their configurations.
 * Supports instant (cut) and smooth blend switching between cameras.
 * Interpolates position, rotation (as target), and FOV during smooth blend.
 *
 * Zero engine dependencies: uses only Vector3Like from types.ts.
 *
 * Satisfies Requirements 33.1, 33.2, 33.3, 33.4, 33.5
 */

import type { Vector3Like, ICameraRegistry, CameraInstanceConfig } from './types';

// ─── Helpers ─────────────────────────────────────────────────────────────────

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(out: Vector3Like, a: Vector3Like, b: Vector3Like, t: number): Vector3Like {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

// ─── Blend State ─────────────────────────────────────────────────────────────

interface BlendState {
  sourceConfig: CameraInstanceConfig;
  targetConfig: CameraInstanceConfig;
  duration: number;
  elapsed: number;
}

// ─── CameraRegistry ──────────────────────────────────────────────────────────

/** Stores named camera poses and blends between them. */
export class CameraRegistry implements ICameraRegistry {
  /** Registry of named camera configurations */
  private readonly _cameras: Map<string, CameraInstanceConfig> = new Map();

  /** Currently active camera name */
  private _activeCameraName: string = '';

  /** Active blend state (null when not blending) */
  private _blend: BlendState | null = null;

  /** Pre-allocated scratch for blended position */
  private readonly _scratchPosition: Vector3Like = { x: 0, y: 0, z: 0 };

  /** Pre-allocated scratch for blended target */
  private readonly _scratchTarget: Vector3Like = { x: 0, y: 0, z: 0 };

  // ─── ICameraRegistry Implementation ────────────────────────────────────────

  get activeCameraName(): string {
    return this._activeCameraName;
  }

  /**
   * Register a named camera instance with its configuration.
   * If a camera with the same name already exists, it is overwritten.
   */
  register(instance: CameraInstanceConfig): void {
    this._cameras.set(instance.name, { ...instance, position: { ...instance.position }, target: { ...instance.target } });
    // If this is the first camera registered, make it active
    if (this._activeCameraName === '') {
      this._activeCameraName = instance.name;
    }
  }

  /**
   * Unregister a named camera instance.
   */
  unregister(name: string): void {
    this._cameras.delete(name);
    // If the active camera was unregistered, clear blend and pick another
    if (this._activeCameraName === name) {
      this._blend = null;
      const first = this._cameras.keys().next();
      this._activeCameraName = first.done ? '' : first.value;
    }
  }

  /**
   * Switch to a named camera. If blendDuration is 0 or omitted, the switch
   * is instant (cut). Otherwise, a smooth blend is initiated.
   */
  switchCamera(name: string, blendDuration?: number): void {
    const targetConfig = this._cameras.get(name);
    if (!targetConfig) return;

    // If already active and not blending, no-op
    if (name === this._activeCameraName && !this._blend) return;

    const duration = blendDuration ?? 0;

    if (duration <= 0) {
      // Instant cut
      this._activeCameraName = name;
      this._blend = null;
    } else {
      // Smooth blend: determine source config
      const sourceConfig = this._getCurrentConfig();
      if (!sourceConfig) {
        // No source: instant switch
        this._activeCameraName = name;
        this._blend = null;
        return;
      }

      this._blend = {
        sourceConfig: { ...sourceConfig, position: { ...sourceConfig.position }, target: { ...sourceConfig.target } },
        targetConfig: { ...targetConfig, position: { ...targetConfig.position }, target: { ...targetConfig.target } },
        duration,
        elapsed: 0,
      };
      this._activeCameraName = name;
    }
  }

  /**
   * Get a registered camera configuration by name.
   */
  getCamera(name: string): CameraInstanceConfig | null {
    return this._cameras.get(name) ?? null;
  }

  // ─── Per-Frame Update ──────────────────────────────────────────────────────

  /**
   * Update blend state and return the current blended camera state.
   * Returns the interpolated position, target, and FOV.
   * If no blend is active, returns the active camera's config directly.
   *
   * `deltaTime` is in seconds.
   */
  update(deltaTime: number): { position: Vector3Like; target: Vector3Like; fov: number } | null {
    if (this._activeCameraName === '' || this._cameras.size === 0) {
      return null;
    }

    if (!this._blend) {
      // No blend active: return active camera config
      const config = this._cameras.get(this._activeCameraName);
      if (!config) return null;
      this._scratchPosition.x = config.position.x;
      this._scratchPosition.y = config.position.y;
      this._scratchPosition.z = config.position.z;
      this._scratchTarget.x = config.target.x;
      this._scratchTarget.y = config.target.y;
      this._scratchTarget.z = config.target.z;
      return { position: this._scratchPosition, target: this._scratchTarget, fov: config.fov };
    }

    // Advance blend
    this._blend.elapsed += deltaTime;
    const t = clamp(this._blend.elapsed / this._blend.duration, 0, 1);

    // Smoothstep for smoother blend
    const smoothT = t * t * (3 - 2 * t);

    // Interpolate position, target, FOV
    lerpVec3(this._scratchPosition, this._blend.sourceConfig.position, this._blend.targetConfig.position, smoothT);
    lerpVec3(this._scratchTarget, this._blend.sourceConfig.target, this._blend.targetConfig.target, smoothT);
    const fov = lerpNum(this._blend.sourceConfig.fov, this._blend.targetConfig.fov, smoothT);

    // Check if blend is complete
    if (this._blend.elapsed >= this._blend.duration) {
      this._blend = null;
    }

    return { position: this._scratchPosition, target: this._scratchTarget, fov };
  }

  /** Whether a blend is currently in progress */
  get isBlending(): boolean {
    return this._blend !== null;
  }

  /** Current blend progress (0-1), or 0 if not blending */
  get blendProgress(): number {
    if (!this._blend) return 0;
    return clamp(this._blend.elapsed / this._blend.duration, 0, 1);
  }

  // ─── Private Helpers ───────────────────────────────────────────────────────

  /**
   * Get the current effective camera config (considering active blend).
   */
  private _getCurrentConfig(): CameraInstanceConfig | null {
    if (this._blend) {
      // Mid-blend: compute current interpolated state as a config
      const t = clamp(this._blend.elapsed / this._blend.duration, 0, 1);
      const smoothT = t * t * (3 - 2 * t);
      return {
        name: '_blend_source',
        position: {
          x: lerpNum(this._blend.sourceConfig.position.x, this._blend.targetConfig.position.x, smoothT),
          y: lerpNum(this._blend.sourceConfig.position.y, this._blend.targetConfig.position.y, smoothT),
          z: lerpNum(this._blend.sourceConfig.position.z, this._blend.targetConfig.position.z, smoothT),
        },
        target: {
          x: lerpNum(this._blend.sourceConfig.target.x, this._blend.targetConfig.target.x, smoothT),
          y: lerpNum(this._blend.sourceConfig.target.y, this._blend.targetConfig.target.y, smoothT),
          z: lerpNum(this._blend.sourceConfig.target.z, this._blend.targetConfig.target.z, smoothT),
        },
        fov: lerpNum(this._blend.sourceConfig.fov, this._blend.targetConfig.fov, smoothT),
      };
    }
    return this._cameras.get(this._activeCameraName) ?? null;
  }
}
